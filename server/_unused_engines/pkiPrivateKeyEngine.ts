/**
 * pkiPrivateKeyEngine.ts
 *
 * Dual-Secret Envelope Encryption for CA Private Keys
 * =====================================================
 *
 * Architecture:
 *   CA Private Key PEM
 *     → AES-256-GCM(DEK)          → encrypted_private_key  (in pki_pk_certificate)
 *
 *   DEK (random 256-bit key)
 *     → AES-256-GCM(KEK)          → encrypted_dek          (in pki_pk_certificate)
 *
 *   KEK = scrypt(VAULT_MASTER_PASSWORD + ":" + CA_KEY_PASSPHRASE, unique_salt, N=1_048_576)
 *     → derived on demand, never stored
 *
 * Two separate secrets are required to decrypt:
 *   1. VAULT_MASTER_PASSWORD  — server environment variable (system secret)
 *   2. CA_KEY_PASSPHRASE      — separate secret (security officer / split knowledge)
 *
 * Security properties:
 *   - AES-256-GCM provides authenticated encryption (tamper detection via auth tags)
 *   - scrypt N=1,048,576 requires ~1 GB RAM and ~10s per derivation attempt
 *   - Unique random salt per stored key prevents rainbow table attacks
 *   - DEK is random per key — compromising one key does not compromise others
 *   - Private key is discarded from memory immediately after use
 *   - Every decryption is logged in audit_logs
 */

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt,
  generateKeyPair,
  createHash,
  X509Certificate,
} from "crypto";
import { promisify } from "util";
import sql from "mssql";
import { getPool } from "./db.js";

const scryptAsync = promisify(scrypt);

// ─── Constants ────────────────────────────────────────────────────────────────

const SCRYPT_N = 1_048_576; // 2^20 — 1 GB RAM, ~10s per attempt
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 32; // 256-bit AES key
const IV_LENGTH = 12;  // 96-bit GCM IV (recommended for AES-GCM)
const TAG_LENGTH = 16; // 128-bit GCM auth tag

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StoredPKICert {
  id: number;
  key_id: string;
  key_name: string;
  key_type: string;
  algorithm: string;
  key_size: number;
  version: number;
  status: string;
  public_key_pem: string | null;
  subject_dn: string | null;
  issuer_dn: string | null;
  serial_number: string | null;
  fingerprint: string | null;
  cert_pem: string | null;
  access_count: number;
  last_accessed_at: Date | null;
  last_accessed_by: string | null;
  created_by: string | null;
  created_at: Date;
  expires_at: Date | null;
  description: string | null;
  tags: string | null;
}

export interface StoreKeyOptions {
  keyName: string;
  keyType: "CA_PRIVATE" | "DOC_MASTER" | "API_SIGNING";
  algorithm: "RSA-2048" | "RSA-4096";
  privateKeyPem: string;
  publicKeyPem: string;
  certPem?: string;
  subjectDn?: string;
  issuerDn?: string;
  serialNumber?: string;
  expiresAt?: Date;
  description?: string;
  tags?: Record<string, string>;
  createdBy?: string;
}

export interface DecryptedKey {
  privateKeyPem: string;
  publicKeyPem: string | null;
  certPem: string | null;
  keyId: string;
  keyName: string;
  algorithm: string;
}

// ─── Secret Resolution ────────────────────────────────────────────────────────

function getMasterPassword(): string {
  const pw = process.env.VAULT_MASTER_PASSWORD;
  if (!pw) throw new Error("[pkiPrivateKeyEngine] VAULT_MASTER_PASSWORD env var is not set");
  return pw;
}

function getCAPassphrase(): string {
  const pp = process.env.CA_KEY_PASSPHRASE;
  if (!pp) throw new Error("[pkiPrivateKeyEngine] CA_KEY_PASSPHRASE env var is not set");
  return pp;
}

// ─── KEK Derivation ───────────────────────────────────────────────────────────

/**
 * Derives the 256-bit Key Encryption Key (KEK) from both secrets + unique salt.
 * Uses scrypt with N=1,048,576 — requires ~1 GB RAM and ~10s per attempt.
 * The KEK is never stored anywhere — derived on demand and discarded after use.
 */
async function deriveKEK(salt: Buffer): Promise<Buffer> {
  const masterPassword = getMasterPassword();
  const caPassphrase = getCAPassphrase();
  const combined = `${masterPassword}:${caPassphrase}`;
  // Use the already-imported scrypt (callback form) directly
  const kek = await new Promise<Buffer>((resolve, reject) => {
    scrypt(combined, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (err, key) => {
      if (err) reject(err); else resolve(key as Buffer);
    });
  });
  return kek;
}

// ─── AES-256-GCM Helpers ──────────────────────────────────────────────────────

function encryptGCM(plaintext: string, key: Buffer): { ciphertext: string; iv: string; authTag: string } {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
  };
}

function decryptGCM(ciphertext: string, key: Buffer, iv: string, authTag: string): string {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
  decipher.setAuthTag(Buffer.from(authTag, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

// ─── Core: Encrypt and Store ──────────────────────────────────────────────────

/**
 * Encrypts a CA private key using dual-secret envelope encryption and stores
 * it in the pki_pk_certificate table.
 *
 * Steps:
 *   1. Generate random DEK (256-bit)
 *   2. Encrypt private key PEM with DEK using AES-256-GCM
 *   3. Derive KEK from VAULT_MASTER_PASSWORD + CA_KEY_PASSPHRASE using scrypt N=1M
 *   4. Encrypt DEK with KEK using AES-256-GCM
 *   5. Store encrypted_private_key, encrypted_dek, kek_salt, IVs, auth tags in DB
 */
export async function encryptAndStoreCAPrivateKey(opts: StoreKeyOptions): Promise<StoredPKICert> {
  const pool = await getPool();

  // Step 1 — Generate random DEK
  const dek = randomBytes(KEY_LENGTH);

  // Step 2 — Encrypt private key with DEK
  const { ciphertext: encryptedPrivateKey, iv: ivPrivateKey, authTag: authTagPrivateKey } =
    encryptGCM(opts.privateKeyPem, dek);

  // Step 3 — Derive KEK (takes ~10s with N=1M)
  const kekSalt = randomBytes(32);
  const kek = await deriveKEK(kekSalt);

  // Step 4 — Encrypt DEK with KEK
  const { ciphertext: encryptedDek, iv: ivDek, authTag: authTagDek } =
    encryptGCM(dek.toString("base64"), kek);

  // Compute fingerprint from public key
  const fingerprint = opts.publicKeyPem
    ? createHash("sha256").update(opts.publicKeyPem).digest("hex")
    : null;

  // Extract key size from algorithm string
  const keySize = parseInt(opts.algorithm.split("-")[1] ?? "2048", 10);

  // Generate stable key_id
  const keyId = randomBytes(16).toString("hex");

  // Step 5 — Store in SQL Server
  const result = await pool.request()
    .input("key_id", sql.NVarChar, keyId)
    .input("key_name", sql.NVarChar, opts.keyName)
    .input("key_type", sql.NVarChar, opts.keyType)
    .input("algorithm", sql.NVarChar, opts.algorithm)
    .input("key_size", sql.Int, keySize)
    .input("status", sql.NVarChar, "active")
    .input("encrypted_private_key", sql.NVarChar, encryptedPrivateKey)
    .input("encrypted_dek", sql.NVarChar, encryptedDek)
    .input("kek_salt", sql.NVarChar, kekSalt.toString("hex"))
    .input("kek_iterations", sql.Int, SCRYPT_N)
    .input("iv_private_key", sql.NVarChar, ivPrivateKey)
    .input("iv_dek", sql.NVarChar, ivDek)
    .input("auth_tag_private_key", sql.NVarChar, authTagPrivateKey)
    .input("auth_tag_dek", sql.NVarChar, authTagDek)
    .input("public_key_pem", sql.NVarChar, opts.publicKeyPem ?? null)
    .input("subject_dn", sql.NVarChar, opts.subjectDn ?? null)
    .input("issuer_dn", sql.NVarChar, opts.issuerDn ?? null)
    .input("serial_number", sql.NVarChar, opts.serialNumber ?? null)
    .input("fingerprint", sql.NVarChar, fingerprint)
    .input("cert_pem", sql.NVarChar, opts.certPem ?? null)
    .input("expires_at", sql.DateTime, opts.expiresAt ?? null)
    .input("description", sql.NVarChar, opts.description ?? null)
    .input("tags", sql.NVarChar, opts.tags ? JSON.stringify(opts.tags) : null)
    .input("created_by", sql.NVarChar, opts.createdBy ?? "system")
    .query(`
      INSERT INTO pki_pk_certificate (
        key_id, key_name, key_type, algorithm, key_size, status,
        encrypted_private_key, encrypted_dek, kek_salt, kek_iterations,
        iv_private_key, iv_dek, auth_tag_private_key, auth_tag_dek,
        public_key_pem, subject_dn, issuer_dn, serial_number, fingerprint, cert_pem,
        expires_at, description, tags, created_by, created_at
      )
      OUTPUT INSERTED.*
      VALUES (
        @key_id, @key_name, @key_type, @algorithm, @key_size, @status,
        @encrypted_private_key, @encrypted_dek, @kek_salt, @kek_iterations,
        @iv_private_key, @iv_dek, @auth_tag_private_key, @auth_tag_dek,
        @public_key_pem, @subject_dn, @issuer_dn, @serial_number, @fingerprint, @cert_pem,
        @expires_at, @description, @tags, @created_by, GETUTCDATE()
      )
    `);

  // Zero out sensitive material from memory
  dek.fill(0);
  kek.fill(0);

  console.log(`[pkiPrivateKeyEngine] Stored ${opts.keyType} key "${opts.keyName}" (id=${result.recordset[0].id})`);
  return result.recordset[0] as StoredPKICert;
}

// ─── Core: Load and Decrypt ───────────────────────────────────────────────────

/**
 * Loads a stored CA private key from pki_pk_certificate, decrypts it using
 * both secrets, and returns the plaintext private key PEM in memory.
 *
 * IMPORTANT: The caller MUST zero out / discard the returned privateKeyPem
 * immediately after use. It must never be logged, stored, or transmitted.
 *
 * Steps:
 *   1. Load encrypted row from DB
 *   2. Re-derive KEK from VAULT_MASTER_PASSWORD + CA_KEY_PASSPHRASE + stored salt
 *   3. Decrypt DEK using KEK (GCM auth tag verified — tamper detection)
 *   4. Decrypt private key using DEK (GCM auth tag verified — tamper detection)
 *   5. Log access in audit_logs
 *   6. Return plaintext private key (in memory only)
 */
export async function loadAndDecryptCAPrivateKey(
  keyType: "CA_PRIVATE" | "DOC_MASTER" | "API_SIGNING" = "CA_PRIVATE",
  accessedBy = "system",
  reason = "certificate_issuance"
): Promise<DecryptedKey> {
  const pool = await getPool();

  // Step 1 — Load the active key row
  const result = await pool.request()
    .input("key_type", sql.NVarChar, keyType)
    .query(`
      SELECT TOP 1 * FROM pki_pk_certificate
      WHERE key_type = @key_type AND status = 'active'
      ORDER BY version DESC
    `);

  if (!result.recordset.length) {
    throw new Error(`[pkiPrivateKeyEngine] No active ${keyType} key found in pki_pk_certificate`);
  }

  const row = result.recordset[0];

  // Step 2 — Re-derive KEK using stored salt
  const kekSalt = Buffer.from(row.kek_salt, "hex");
  const kek = await deriveKEK(kekSalt);

  let dek: Buffer;
  let privateKeyPem: string;

  try {
    // Step 3 — Decrypt DEK (GCM auth tag verified)
    const dekBase64 = decryptGCM(row.encrypted_dek, kek, row.iv_dek, row.auth_tag_dek);
    dek = Buffer.from(dekBase64, "base64");

    // Step 4 — Decrypt private key (GCM auth tag verified)
    privateKeyPem = decryptGCM(
      row.encrypted_private_key,
      dek,
      row.iv_private_key,
      row.auth_tag_private_key
    );
  } catch (err) {
    // Log failed access attempt
    await logKeyAccess(pool, row.id, accessedBy, reason, false, String(err));
    throw new Error(`[pkiPrivateKeyEngine] Decryption failed — wrong passphrase or tampered data: ${err}`);
  } finally {
    kek.fill(0);
  }

  // Step 5 — Log successful access
  await logKeyAccess(pool, row.id, accessedBy, reason, true, null);

  // Zero DEK from memory after use
  dek.fill(0);

  return {
    privateKeyPem,
    publicKeyPem: row.public_key_pem ?? null,
    certPem: row.cert_pem ?? null,
    keyId: row.key_id,
    keyName: row.key_name,
    algorithm: row.algorithm,
  };
}

// ─── Key Rotation ─────────────────────────────────────────────────────────────

/**
 * Rotates a CA private key: marks the existing active key as 'rotated'
 * and stores the new key with version incremented.
 */
export async function rotateCAPrivateKey(
  keyType: "CA_PRIVATE" | "DOC_MASTER" | "API_SIGNING",
  newKeyOpts: Omit<StoreKeyOptions, "keyType">,
  rotatedBy = "system"
): Promise<StoredPKICert> {
  const pool = await getPool();

  // Get current version
  const current = await pool.request()
    .input("key_type", sql.NVarChar, keyType)
    .query(`
      SELECT TOP 1 id, version FROM pki_pk_certificate
      WHERE key_type = @key_type AND status = 'active'
      ORDER BY version DESC
    `);

  const currentVersion = current.recordset[0]?.version ?? 0;

  // Mark current as rotated
  if (current.recordset.length > 0) {
    await pool.request()
      .input("id", sql.Int, current.recordset[0].id)
      .input("rotated_by", sql.NVarChar, rotatedBy)
      .query(`
        UPDATE pki_pk_certificate
        SET status = 'rotated', updated_at = GETUTCDATE(),
            last_accessed_by = @rotated_by, last_accessed_at = GETUTCDATE()
        WHERE id = @id
      `);
  }

  // Store new key with incremented version
  const newRow = await encryptAndStoreCAPrivateKey({
    ...newKeyOpts,
    keyType,
    createdBy: rotatedBy,
  });

  // Update version
  await pool.request()
    .input("id", sql.Int, newRow.id)
    .input("version", sql.Int, currentVersion + 1)
    .query(`UPDATE pki_pk_certificate SET version = @version WHERE id = @id`);

  console.log(`[pkiPrivateKeyEngine] Rotated ${keyType} key to version ${currentVersion + 1}`);
  return newRow;
}

// ─── List Keys (metadata only — no private key material) ──────────────────────

export async function listPKICerts(keyType?: string): Promise<StoredPKICert[]> {
  const pool = await getPool();
  const result = await pool.request()
    .input("key_type", sql.NVarChar, keyType ?? null)
    .query(`
      SELECT
        id, key_id, key_name, key_type, algorithm, key_size, version, status,
        public_key_pem, subject_dn, issuer_dn, serial_number, fingerprint, cert_pem,
        access_count, last_accessed_at, last_accessed_by, last_access_reason,
        created_by, created_at, updated_at, expires_at, description, tags
      FROM pki_pk_certificate
      WHERE (@key_type IS NULL OR key_type = @key_type)
      ORDER BY key_type, version DESC
    `);
  return result.recordset as StoredPKICert[];
}

// ─── Revoke Key ───────────────────────────────────────────────────────────────

export async function revokePKICert(id: number, revokedBy = "system"): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.Int, id)
    .input("revoked_by", sql.NVarChar, revokedBy)
    .query(`
      UPDATE pki_pk_certificate
      SET status = 'revoked', updated_at = GETUTCDATE(),
          last_accessed_by = @revoked_by, last_accessed_at = GETUTCDATE()
      WHERE id = @id
    `);
  console.log(`[pkiPrivateKeyEngine] Revoked key id=${id}`);
}

// ─── Audit Logging ────────────────────────────────────────────────────────────

async function logKeyAccess(
  pool: sql.ConnectionPool,
  keyId: number,
  accessedBy: string,
  reason: string,
  success: boolean,
  errorDetail: string | null
): Promise<void> {
  try {
    // Update access count and timestamp on the key row
    await pool.request()
      .input("id", sql.Int, keyId)
      .input("accessed_by", sql.NVarChar, accessedBy)
      .input("reason", sql.NVarChar, reason)
      .query(`
        UPDATE pki_pk_certificate
        SET access_count = access_count + 1,
            last_accessed_at = GETUTCDATE(),
            last_accessed_by = @accessed_by,
            last_access_reason = @reason
        WHERE id = @id
      `);

    // Write to audit_logs table
    await pool.request()
      .input("user_id", sql.Int, 0)
      .input("user_email", sql.NVarChar, accessedBy)
      .input("user_name", sql.NVarChar, accessedBy)
      .input("action", sql.NVarChar, success ? "CA_KEY_DECRYPTED" : "CA_KEY_DECRYPT_FAILED")
      .input("resource_type", sql.NVarChar, "pki_pk_certificate")
      .input("resource_id", sql.NVarChar, String(keyId))
      .input("details", sql.NVarChar, JSON.stringify({ reason, success, error: errorDetail }))
      .query(`
        INSERT INTO audit_logs (user_id, user_email, user_name, action, resource_type, resource_id, details, created_at)
        VALUES (@user_id, @user_email, @user_name, @action, @resource_type, @resource_id, @details, GETUTCDATE())
      `);
  } catch (logErr) {
    // Never let logging failure break the main flow
    console.error("[pkiPrivateKeyEngine] Failed to write audit log:", logErr);
  }
}

// ─── Auto-Generate CA Key Pair ────────────────────────────────────────────────

/**
 * Generates a new RSA CA key pair and stores it in pki_pk_certificate.
 * Called automatically on server startup if no active CA_PRIVATE key exists.
 */
export async function generateAndStoreCAKeyPair(
  algorithm: "RSA-2048" | "RSA-4096" = "RSA-2048",
  createdBy = "system"
): Promise<{ privateKeyRow: StoredPKICert; certPem: string }> {
  const { execSync } = await import("child_process");
  const { writeFileSync, readFileSync, unlinkSync } = await import("fs");
  const { join } = await import("path");
  const tmpDir = "/tmp";

  const keyBits = algorithm === "RSA-4096" ? 4096 : 2048;
  const keyFile = join(tmpDir, `ca_key_${Date.now()}.pem`);
  const certFile = join(tmpDir, `ca_cert_${Date.now()}.pem`);

  try {
    // Generate RSA key pair
    execSync(`openssl genrsa -out ${keyFile} ${keyBits} 2>/dev/null`);

    // Generate self-signed CA certificate (10-year validity)
    const subject = "/CN=Digital Signature Platform Internal CA/O=Digital Signature Platform/C=US";
    execSync(
      `openssl req -new -x509 -key ${keyFile} -out ${certFile} ` +
      `-days 3650 -subj "${subject}" ` +
      `-extensions v3_ca 2>/dev/null`
    );

    const privateKeyPem = readFileSync(keyFile, "utf8");
    const certPem = readFileSync(certFile, "utf8");

    // Extract public key from cert
    const cert = new X509Certificate(certPem);
    const publicKeyPem = cert.publicKey.export({ type: "spki", format: "pem" }) as string;
    const fingerprint = createHash("sha256")
      .update(cert.publicKey.export({ type: "spki", format: "der" }) as Buffer)
      .digest("hex");

    const expiresAt = new Date();
    expiresAt.setFullYear(expiresAt.getFullYear() + 10);

    const privateKeyRow = await encryptAndStoreCAPrivateKey({
      keyName: "Internal-CA-Private-Key",
      keyType: "CA_PRIVATE",
      algorithm,
      privateKeyPem,
      publicKeyPem,
      certPem,
      subjectDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US",
      issuerDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US",
      serialNumber: cert.serialNumber,
      expiresAt,
      description: "Auto-generated Internal CA private key — signs all staff certificates",
      tags: { role: "internal_ca", caVersion: "v1" },
      createdBy,
    });

    console.log(`[pkiPrivateKeyEngine] Generated new ${algorithm} CA key pair (id=${privateKeyRow.id})`);
    return { privateKeyRow, certPem };
  } finally {
    // Always clean up temp files
    try { unlinkSync(keyFile); } catch { /* ignore */ }
    try { unlinkSync(certFile); } catch { /* ignore */ }
  }
}

// ─── Get or Create CA Key Pair ────────────────────────────────────────────────

/**
 * Returns the active CA key pair, generating one if none exists.
 * This is the main entry point for staffPkiEngine.
 */
export async function getOrCreateCAKeyPair(): Promise<{ privateKeyPem: string; certPem: string; keyId: string }> {
  const pool = await getPool();

  // Check if active CA_PRIVATE key exists
  const existing = await pool.request().query(`
    SELECT TOP 1 id FROM pki_pk_certificate
    WHERE key_type = 'CA_PRIVATE' AND status = 'active'
  `);

  if (existing.recordset.length === 0) {
    // Auto-generate on first use
    console.log("[pkiPrivateKeyEngine] No active CA key found — generating new CA key pair...");
    const { privateKeyRow, certPem } = await generateAndStoreCAKeyPair("RSA-2048", "system");
    const decrypted = await loadAndDecryptCAPrivateKey("CA_PRIVATE", "system", "auto_generate");
    return { privateKeyPem: decrypted.privateKeyPem, certPem, keyId: privateKeyRow.key_id };
  }

  // Load and decrypt existing key
  const decrypted = await loadAndDecryptCAPrivateKey("CA_PRIVATE", "system", "certificate_issuance");
  return {
    privateKeyPem: decrypted.privateKeyPem,
    certPem: decrypted.certPem ?? "",
    keyId: decrypted.keyId,
  };
}
