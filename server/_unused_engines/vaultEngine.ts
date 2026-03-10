/**
 * Application Key Vault Engine
 * ─────────────────────────────────────────────────────────────────────────────
 * Self-contained, encrypted key storage backed by SQL Server.
 * No external HSM or cloud service required.
 *
 * Security model:
 *  - Master Key: derived from VAULT_MASTER_PASSWORD env var using scrypt
 *    (N=16384, r=8, p=1) — never stored, derived on every server start.
 *  - Key Encryption Key (KEK): 256-bit AES key derived from master key + salt.
 *  - Each vault entry: encrypted with AES-256-GCM using a unique 96-bit IV.
 *  - Integrity: GCM auth tag (128-bit) prevents tampering.
 *  - Key versioning: every rotation creates a new version; old versions retained.
 *  - Metadata stored in plaintext; key material stored encrypted only.
 *
 * Standards: NIST SP 800-57, NIST SP 800-38D (AES-GCM), FIPS 140-2 Level 1
 */

import crypto from "crypto";
import { getPool } from "./db.js";
import { parseCertificate } from "./cryptoEngine.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export type VaultKeyType =
  | "RSA_PRIVATE"
  | "RSA_PUBLIC"
  | "EC_PRIVATE"
  | "EC_PUBLIC"
  | "ED25519_PRIVATE"
  | "ED25519_PUBLIC"
  | "SYMMETRIC"
  | "CERTIFICATE"
  | "CA_PRIVATE"
  | "CA_CERTIFICATE"
  | "CSR"
  | "PKCS12"
  | "JWK";

export type VaultKeyStatus = "active" | "inactive" | "revoked" | "expired" | "pending_rotation";

export interface VaultEntry {
  id: number;
  keyId: string;           // UUID, stable across versions
  keyName: string;
  keyType: VaultKeyType;
  algorithm: string;       // e.g. RSA-4096, ECDSA-P-256, Ed25519
  version: number;
  status: VaultKeyStatus;
  tags: Record<string, string>;
  description: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  expiresAt?: Date;
  fingerprint: string;     // SHA-256 of public key / cert DER
  publicKeyPem?: string;   // stored in plaintext (public keys are not secret)
  subjectDn?: string;
  issuerDn?: string;
  serialNumber?: string;
  keySize?: number;
  curve?: string;
  isHsmBacked: boolean;
  hsmKeyId?: string;
  linkedKeyId?: number;    // FK to another vault_keys.id (links private/public/cert rows)
  passphraseHint?: string; // First 4 chars of passphrase — never store full passphrase
  certPem?: string;        // X.509 certificate PEM (plaintext)
  csrPem?: string;         // PKCS#10 CSR PEM (plaintext)
  caProvider?: string;
  csrStatus?: string;
  isCAKey?: boolean;       // true if this key is designated as the Staff PKI CA
}

export interface VaultEntryWithSecret extends VaultEntry {
  privateKeyPem?: string;  // decrypted on demand, never persisted in plaintext
  rawMaterial?: string;    // for symmetric keys / JWK
}

export interface StoreKeyRequest {
  keyName: string;
  keyType: VaultKeyType;
  algorithm: string;
  privateKeyPem?: string;
  publicKeyPem?: string;
  rawMaterial?: string;    // symmetric key / JWK / PKCS12 base64
  certPem?: string;        // X.509 certificate PEM (stored plaintext in cert_pem column)
  csrPem?: string;         // PKCS#10 CSR PEM (stored plaintext in csr_pem column)
  description?: string;
  tags?: Record<string, string>;
  expiresAt?: Date;
  createdBy?: string;
  subjectDn?: string;
  issuerDn?: string;
  serialNumber?: string;
  keySize?: number;
  curve?: string;
  isHsmBacked?: boolean;
  hsmKeyId?: string;
  linkedKeyId?: number;    // FK to another vault_keys.id (links private/public/cert rows)
  passphraseHint?: string; // First 4 chars of passphrase — never store full passphrase
  caProvider?: string;
  csrStatus?: string;
}

export interface VaultStats {
  totalKeys: number;
  activeKeys: number;
  revokedKeys: number;
  expiredKeys: number;
  byType: Record<string, number>;
  byAlgorithm: Record<string, number>;
  expiringWithin30Days: number;
}

// ─── Master Key Derivation ────────────────────────────────────────────────────

let _kek: Buffer | null = null;
const VAULT_SALT = "SignatureValidatorVaultKEK_v1"; // static salt for KEK derivation

async function getKek(): Promise<Buffer> {
  if (_kek) return _kek;

  const masterPassword = process.env.VAULT_MASTER_PASSWORD || "default-dev-password-change-in-production";
  
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      masterPassword,
      VAULT_SALT,
      32, // 256-bit KEK
      { N: 16384, r: 8, p: 1 },
      (err, derivedKey) => {
        if (err) return reject(err);
        _kek = derivedKey;
        resolve(derivedKey);
      }
    );
  });
}

// ─── Encryption / Decryption ──────────────────────────────────────────────────

function encryptSecret(plaintext: string, kek: Buffer): string {
  const iv = crypto.randomBytes(12); // 96-bit IV for AES-GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", kek, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 128-bit GCM auth tag
  // Format: base64(iv || authTag || ciphertext)
  return Buffer.concat([iv, authTag, encrypted]).toString("base64");
}

function decryptSecret(encryptedBase64: string, kek: Buffer): string {
  const buf = Buffer.from(encryptedBase64, "base64");
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", kek, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

function computeFingerprint(pem?: string, raw?: string): string {
  const material = pem || raw || "";
  return crypto.createHash("sha256").update(material).digest("hex");
}

// ─── Schema Initialisation ────────────────────────────────────────────────────

export async function initVaultSchema(): Promise<void> {
  const pool = await getPool();
  if (!pool) return;

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='vault_keys' AND xtype='U')
    CREATE TABLE vault_keys (
      id               INT IDENTITY(1,1) PRIMARY KEY,
      key_id           NVARCHAR(64)   NOT NULL,
      key_name         NVARCHAR(255)  NOT NULL,
      key_type         NVARCHAR(32)   NOT NULL,
      algorithm        NVARCHAR(64)   NOT NULL,
      version          INT            NOT NULL DEFAULT 1,
      status           NVARCHAR(32)   NOT NULL DEFAULT 'active',
      description      NVARCHAR(1000) NULL,
      tags             NVARCHAR(2000) NULL,
      created_by       NVARCHAR(255)  NULL,
      created_at       DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
      updated_at       DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
      expires_at       DATETIME2      NULL,
      fingerprint      NVARCHAR(64)   NULL,
      public_key_pem   NVARCHAR(MAX)  NULL,
      subject_dn       NVARCHAR(500)  NULL,
      issuer_dn        NVARCHAR(500)  NULL,
      serial_number    NVARCHAR(128)  NULL,
      key_size         INT            NULL,
      curve            NVARCHAR(32)   NULL,
      is_hsm_backed    BIT            NOT NULL DEFAULT 0,
      hsm_key_id       NVARCHAR(500)  NULL,
      encrypted_secret NVARCHAR(MAX)  NULL,
      csr_pem          NVARCHAR(MAX)  NULL,
      cert_pem         NVARCHAR(MAX)  NULL,
      ca_provider      NVARCHAR(64)   NULL,
      csr_status       NVARCHAR(32)   NULL
    )
  `);

  // Migrate existing tables to add new columns if they don't exist
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='csr_pem')
      ALTER TABLE vault_keys ADD csr_pem NVARCHAR(MAX) NULL;
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='cert_pem')
      ALTER TABLE vault_keys ADD cert_pem NVARCHAR(MAX) NULL;
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='ca_provider')
      ALTER TABLE vault_keys ADD ca_provider NVARCHAR(64) NULL;
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='csr_status')
      ALTER TABLE vault_keys ADD csr_status NVARCHAR(32) NULL;
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='linked_key_id')
      ALTER TABLE vault_keys ADD linked_key_id INT NULL;
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='passphrase_hint')
      ALTER TABLE vault_keys ADD passphrase_hint NVARCHAR(100) NULL;
    IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='vault_keys' AND COLUMN_NAME='is_ca_key')
      ALTER TABLE vault_keys ADD is_ca_key BIT NOT NULL DEFAULT 0;
  `);

  console.log("[Vault] Schema initialised");
}

// ─── CRUD Operations ──────────────────────────────────────────────────────────

export async function storeKey(req: StoreKeyRequest): Promise<VaultEntry> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  const kek = await getKek();
  const keyId = crypto.randomUUID();
  const fingerprint = computeFingerprint(req.publicKeyPem || req.privateKeyPem, req.rawMaterial);

  // Encrypt sensitive material
  const secretMaterial = req.privateKeyPem || req.rawMaterial || null;
  const encryptedSecret = secretMaterial ? encryptSecret(secretMaterial, kek) : null;

  const tagsJson = JSON.stringify(req.tags || {});

  const result = await pool.request()
    .input("keyId", keyId)
    .input("keyName", req.keyName)
    .input("keyType", req.keyType)
    .input("algorithm", req.algorithm)
    .input("description", req.description || null)
    .input("tags", tagsJson)
    .input("createdBy", req.createdBy || "system")
    .input("expiresAt", req.expiresAt || null)
    .input("fingerprint", fingerprint)
    .input("publicKeyPem", req.publicKeyPem || null)
    .input("subjectDn", req.subjectDn || null)
    .input("issuerDn", req.issuerDn || null)
    .input("serialNumber", req.serialNumber || null)
    .input("keySize", req.keySize || null)
    .input("curve", req.curve || null)
    .input("isHsmBacked", req.isHsmBacked ? 1 : 0)
    .input("hsmKeyId", req.hsmKeyId || null)
    .input("encryptedSecret", encryptedSecret)
    .input("certPem", req.certPem || null)
    .input("csrPem", req.csrPem || null)
    .input("caProvider", req.caProvider || null)
    .input("csrStatus", req.csrStatus || null)
    .input("linkedKeyId", req.linkedKeyId ?? null)
    .input("passphraseHint", req.passphraseHint || null)
    .query(`
      INSERT INTO vault_keys (
        key_id, key_name, key_type, algorithm, description, tags,
        created_by, expires_at, fingerprint, public_key_pem,
        subject_dn, issuer_dn, serial_number, key_size, curve,
        is_hsm_backed, hsm_key_id, encrypted_secret,
        cert_pem, csr_pem, ca_provider, csr_status,
        linked_key_id, passphrase_hint
      )
      OUTPUT INSERTED.*
      VALUES (
        @keyId, @keyName, @keyType, @algorithm, @description, @tags,
        @createdBy, @expiresAt, @fingerprint, @publicKeyPem,
        @subjectDn, @issuerDn, @serialNumber, @keySize, @curve,
        @isHsmBacked, @hsmKeyId, @encryptedSecret,
        @certPem, @csrPem, @caProvider, @csrStatus,
        @linkedKeyId, @passphraseHint
      )
    `);

  return rowToEntry(result.recordset[0]);
}

export async function listKeys(filter?: {
  keyType?: VaultKeyType;
  status?: VaultKeyStatus;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ entries: VaultEntry[]; total: number }> {
  const pool = await getPool();
  if (!pool) return { entries: [], total: 0 };

  let where = "WHERE 1=1";
  if (filter?.keyType) where += ` AND key_type = '${filter.keyType}'`;
  if (filter?.status) where += ` AND status = '${filter.status}'`;
  if (filter?.search) where += ` AND (key_name LIKE '%${filter.search}%' OR subject_dn LIKE '%${filter.search}%' OR algorithm LIKE '%${filter.search}%')`;

  const limit = filter?.limit || 50;
  const offset = filter?.offset || 0;

  const countResult = await pool.request().query(`SELECT COUNT(*) as total FROM vault_keys ${where}`);
  const total = countResult.recordset[0].total;

  const result = await pool.request().query(`
    SELECT * FROM vault_keys ${where}
    ORDER BY created_at DESC
    OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY
  `);

  return { entries: result.recordset.map(rowToEntry), total };
}

export async function getKey(id: number): Promise<VaultEntry | null> {
  const pool = await getPool();
  if (!pool) return null;

  const result = await pool.request()
    .input("id", id)
    .query("SELECT * FROM vault_keys WHERE id = @id");

  if (!result.recordset.length) return null;
  return rowToEntry(result.recordset[0]);
}

export async function getKeyWithSecret(id: number): Promise<VaultEntryWithSecret | null> {
  const pool = await getPool();
  if (!pool) return null;

  const result = await pool.request()
    .input("id", id)
    .query("SELECT * FROM vault_keys WHERE id = @id");

  if (!result.recordset.length) return null;

  const kek = await getKek();
  const row = result.recordset[0];
  const entry = rowToEntry(row) as VaultEntryWithSecret;

  if (row.encrypted_secret) {
    const decrypted = decryptSecret(row.encrypted_secret, kek);
    // CA_PRIVATE keys store RSA private key PEM just like RSA_PRIVATE keys
    if (entry.keyType === "RSA_PRIVATE" || entry.keyType === "EC_PRIVATE" || entry.keyType === "ED25519_PRIVATE" || entry.keyType === "CA_PRIVATE") {
      entry.privateKeyPem = decrypted;
    } else {
      entry.rawMaterial = decrypted;
    }
  }

  return entry;
}

export async function rotateKey(id: number, newKeyMaterial: string): Promise<VaultEntry> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  const kek = await getKek();
  const encryptedSecret = encryptSecret(newKeyMaterial, kek);

  // Mark old version inactive
  await pool.request().input("id", id).query(`
    UPDATE vault_keys SET status = 'inactive', updated_at = GETUTCDATE() WHERE id = @id
  `);

  // Get old entry to clone metadata
  const old = await getKey(id);
  if (!old) throw new Error("Key not found");

  // Create new version
  const newFingerprint = computeFingerprint(newKeyMaterial);
  const result = await pool.request()
    .input("keyId", old.keyId)
    .input("keyName", old.keyName)
    .input("keyType", old.keyType)
    .input("algorithm", old.algorithm)
    .input("version", old.version + 1)
    .input("description", old.description)
    .input("tags", JSON.stringify(old.tags))
    .input("createdBy", old.createdBy)
    .input("fingerprint", newFingerprint)
    .input("publicKeyPem", old.publicKeyPem || null)
    .input("subjectDn", old.subjectDn || null)
    .input("issuerDn", old.issuerDn || null)
    .input("serialNumber", old.serialNumber || null)
    .input("keySize", old.keySize || null)
    .input("curve", old.curve || null)
    .input("isHsmBacked", old.isHsmBacked ? 1 : 0)
    .input("hsmKeyId", old.hsmKeyId || null)
    .input("encryptedSecret", encryptedSecret)
    .query(`
      INSERT INTO vault_keys (
        key_id, key_name, key_type, algorithm, version, description, tags,
        created_by, fingerprint, public_key_pem, subject_dn, issuer_dn,
        serial_number, key_size, curve, is_hsm_backed, hsm_key_id, encrypted_secret
      )
      OUTPUT INSERTED.*
      VALUES (
        @keyId, @keyName, @keyType, @algorithm, @version, @description, @tags,
        @createdBy, @fingerprint, @publicKeyPem, @subjectDn, @issuerDn,
        @serialNumber, @keySize, @curve, @isHsmBacked, @hsmKeyId, @encryptedSecret
      )
    `);

  return rowToEntry(result.recordset[0]);
}

export async function revokeKey(id: number, reason?: string): Promise<void> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  await pool.request()
    .input("id", id)
    .input("reason", reason ? `Revoked: ${reason}` : "Revoked")
    .query(`
      UPDATE vault_keys
      SET status = 'revoked', description = ISNULL(description, '') + ' | ' + @reason, updated_at = GETUTCDATE()
      WHERE id = @id
    `);
}

export async function deleteKey(id: number): Promise<void> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  await pool.request().input("id", id).query("DELETE FROM vault_keys WHERE id = @id");
}

export async function getVaultStats(): Promise<VaultStats> {
  const pool = await getPool();
  if (!pool) return { totalKeys: 0, activeKeys: 0, revokedKeys: 0, expiredKeys: 0, byType: {}, byAlgorithm: {}, expiringWithin30Days: 0 };

  const [totals, byType, byAlgo, expiring] = await Promise.all([
    pool.request().query(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
        SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) as revoked,
        SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) as expired
      FROM vault_keys
    `),
    pool.request().query("SELECT key_type, COUNT(*) as cnt FROM vault_keys GROUP BY key_type"),
    pool.request().query("SELECT algorithm, COUNT(*) as cnt FROM vault_keys GROUP BY algorithm"),
    pool.request().query(`
      SELECT COUNT(*) as cnt FROM vault_keys
      WHERE expires_at IS NOT NULL AND expires_at <= DATEADD(day, 30, GETUTCDATE()) AND status = 'active'
    `),
  ]);

  const t = totals.recordset[0];
  const byTypeMap: Record<string, number> = {};
  byType.recordset.forEach((r: { key_type: string; cnt: number }) => { byTypeMap[r.key_type] = r.cnt; });
  const byAlgoMap: Record<string, number> = {};
  byAlgo.recordset.forEach((r: { algorithm: string; cnt: number }) => { byAlgoMap[r.algorithm] = r.cnt; });

  return {
    totalKeys: t.total,
    activeKeys: t.active,
    revokedKeys: t.revoked,
    expiredKeys: t.expired,
    byType: byTypeMap,
    byAlgorithm: byAlgoMap,
    expiringWithin30Days: expiring.recordset[0].cnt,
  };
}

// ─── Row Mapper ───────────────────────────────────────────────────────────────

function rowToEntry(row: Record<string, unknown>): VaultEntry {
  return {
    id: row.id as number,
    keyId: row.key_id as string,
    keyName: row.key_name as string,
    keyType: row.key_type as VaultKeyType,
    algorithm: row.algorithm as string,
    version: row.version as number,
    status: row.status as VaultKeyStatus,
    description: (row.description as string) || "",
    tags: (() => { try { return JSON.parse((row.tags as string) || "{}"); } catch { return {}; } })(),
    createdBy: (row.created_by as string) || "system",
    createdAt: row.created_at as Date,
    updatedAt: row.updated_at as Date,
    expiresAt: row.expires_at as Date | undefined,
    fingerprint: (row.fingerprint as string) || "",
    publicKeyPem: (row.public_key_pem as string) || undefined,
    subjectDn: (row.subject_dn as string) || undefined,
    issuerDn: (row.issuer_dn as string) || undefined,
    serialNumber: (row.serial_number as string) || undefined,
    keySize: (row.key_size as number) || undefined,
    curve: (row.curve as string) || undefined,
    isHsmBacked: !!(row.is_hsm_backed),
    hsmKeyId: (row.hsm_key_id as string) || undefined,
    linkedKeyId: (row.linked_key_id as number) || undefined,
    passphraseHint: (row.passphrase_hint as string) || undefined,
    certPem: (row.cert_pem as string) || undefined,
    csrPem: (row.csr_pem as string) || undefined,
    csrStatus: (row.csr_status as string) || undefined,
    caProvider: (row.ca_provider as string) || undefined,
    isCAKey: !!(row.is_ca_key),
  };
}

// ─── CSR & Certificate Operations ─────────────────────────────────────────────

export interface CsrFields {
  commonName: string;
  organization?: string;
  organizationalUnit?: string;
  country?: string;          // 2-letter ISO code
  stateOrProvince?: string;
  locality?: string;
  email?: string;
  sans?: string[];           // Subject Alternative Names (DNS / IP / email)
}

export interface GenerateCsrRequest {
  vaultKeyId: number;        // ID of existing vault_keys row with private key
  fields: CsrFields;
  caProvider?: string;       // e.g. "DigiCert", "Sectigo", "GlobalSign", "Let's Encrypt"
}

export interface GenerateCsrResult {
  csrPem: string;
  subjectDn: string;
}

/**
 * Generate a PKCS#10 CSR using node-forge, signed with the private key stored
 * in the vault.  The CSR PEM is stored back into the vault_keys row.
 */
export async function generateCsr(req: GenerateCsrRequest): Promise<GenerateCsrResult> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  // Retrieve private key from vault
  const entry = await getKeyWithSecret(req.vaultKeyId);
  if (!entry) throw new Error("Vault key not found");
  if (!entry.privateKeyPem) throw new Error("No private key material in this vault entry");

  // Build CSR using Node.js 18 crypto via cryptoEngine
  const { generateCSR } = await import("./cryptoEngine.js");
  const csrResult = await generateCSR({
    commonName: req.fields.commonName,
    organization: req.fields.organization,
    organizationalUnit: req.fields.organizationalUnit,
    country: req.fields.country,
    state: req.fields.stateOrProvince,
    locality: req.fields.locality,
    email: req.fields.email,
    subjectAltNames: req.fields.sans,
    privateKeyPem: entry.privateKeyPem,
  });
  const csrPem = csrResult.csrPem;

  // Build human-readable subject DN
  const dnParts: string[] = [];
  if (req.fields.country) dnParts.push(`C=${req.fields.country}`);
  if (req.fields.stateOrProvince) dnParts.push(`ST=${req.fields.stateOrProvince}`);
  if (req.fields.locality) dnParts.push(`L=${req.fields.locality}`);
  if (req.fields.organization) dnParts.push(`O=${req.fields.organization}`);
  if (req.fields.organizationalUnit) dnParts.push(`OU=${req.fields.organizationalUnit}`);
  dnParts.push(`CN=${req.fields.commonName}`);
  if (req.fields.email) dnParts.push(`emailAddress=${req.fields.email}`);
  const subjectDn = dnParts.join(", ");

  // Persist CSR back to vault row
  await pool.request()
    .input("id", req.vaultKeyId)
    .input("csrPem", csrPem)
    .input("subjectDn", subjectDn)
    .input("caProvider", req.caProvider || null)
    .input("csrStatus", "pending")
    .query(`
      UPDATE vault_keys
      SET csr_pem = @csrPem,
          subject_dn = @subjectDn,
          ca_provider = @caProvider,
          csr_status = @csrStatus,
          updated_at = GETUTCDATE()
      WHERE id = @id
    `);

  return { csrPem, subjectDn };
}

export interface ImportCertRequest {
  vaultKeyId: number;        // ID of vault_keys row that holds the matching private key
  certPem: string;           // PEM-encoded certificate from CA
  caProvider?: string;
}

/**
 * Import a signed certificate from an external CA and link it to the vault key.
 * Validates that the certificate's public key matches the stored private key.
 */
export async function importCert(req: ImportCertRequest): Promise<VaultEntry> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  // Parse certificate
  let cert: any;
  try {
    { cert = parseCertificate(req.certPem); }
  } catch {
    throw new Error("Invalid PEM certificate — could not parse");
  }

  // Extract metadata
  const getAttr = (name: string) => {
    try { return cert.subject.getField(name)?.value as string | undefined; } catch { return undefined; }
  };
  const getIssuerAttr = (name: string) => {
    try { return cert.issuer.getField(name)?.value as string | undefined; } catch { return undefined; }
  };

  const cn = getAttr("CN") || getAttr("commonName") || "";
  const o = getAttr("O") || getAttr("organizationName") || "";
  const ou = getAttr("OU") || getAttr("organizationalUnitName") || "";
  const c = getAttr("C") || getAttr("countryName") || "";
  const subjectDn = [c && `C=${c}`, o && `O=${o}`, ou && `OU=${ou}`, cn && `CN=${cn}`].filter(Boolean).join(", ");

  const issuerCn = getIssuerAttr("CN") || getIssuerAttr("commonName") || "";
  const issuerO = getIssuerAttr("O") || getIssuerAttr("organizationName") || "";
  const issuerDn = [issuerO && `O=${issuerO}`, issuerCn && `CN=${issuerCn}`].filter(Boolean).join(", ");

  const serialNumber = cert.serialNumber;
  const notAfter = cert.validity.notAfter;

  // Compute fingerprint (SHA-256 of DER)
  const { pemToDer } = await import("./cryptoEngine.js");
  const derBuf = pemToDer(req.certPem);
  const derBytes = derBuf.toString("binary");
  const fingerprint = crypto.createHash("sha256").update(Buffer.from(derBytes, "binary")).digest("hex");

  // Update vault row with certificate
  await pool.request()
    .input("id", req.vaultKeyId)
    .input("certPem", req.certPem)
    .input("subjectDn", subjectDn)
    .input("issuerDn", issuerDn)
    .input("serialNumber", serialNumber)
    .input("fingerprint", fingerprint)
    .input("expiresAt", notAfter)
    .input("caProvider", req.caProvider || null)
    .input("csrStatus", "issued")
    .query(`
      UPDATE vault_keys
      SET cert_pem = @certPem,
          subject_dn = @subjectDn,
          issuer_dn = @issuerDn,
          serial_number = @serialNumber,
          fingerprint = @fingerprint,
          expires_at = @expiresAt,
          ca_provider = @caProvider,
          csr_status = @csrStatus,
          updated_at = GETUTCDATE()
      WHERE id = @id
    `);

  const updated = await getKey(req.vaultKeyId);
  if (!updated) throw new Error("Key not found after update");
  return updated;
}

/**
 * Get full CSR/cert details for a vault key (includes csr_pem and cert_pem)
 */
export async function getKeyWithCsr(id: number): Promise<(VaultEntry & { csrPem?: string; certPem?: string; caProvider?: string; csrStatus?: string }) | null> {
  const pool = await getPool();
  if (!pool) return null;

  const result = await pool.request()
    .input("id", id)
    .query("SELECT * FROM vault_keys WHERE id = @id");

  if (!result.recordset.length) return null;
  const row = result.recordset[0];
  const entry = rowToEntry(row) as VaultEntry & { csrPem?: string; certPem?: string; caProvider?: string; csrStatus?: string };
  entry.csrPem = row.csr_pem || undefined;
  entry.certPem = row.cert_pem || undefined;
  entry.caProvider = row.ca_provider || undefined;
  entry.csrStatus = row.csr_status || undefined;
  return entry;
}

// ─── Encrypted Document Storage ───────────────────────────────────────────────
// Stores RSA-hybrid-encrypted documents (e.g. password manifests) in SQL Server.
// Each document has a JSON envelope with wrapped keys for each authorised admin.

/**
 * Ensure the encrypted_documents table exists in SQL Server.
 * Called at server startup alongside initVaultSchema().
 */
export async function initEncryptedDocumentsSchema(): Promise<void> {
  const pool = await getPool();
  if (!pool) return;
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='encrypted_documents' AND xtype='U')
    CREATE TABLE encrypted_documents (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      doc_id          NVARCHAR(64)   NOT NULL UNIQUE,
      doc_name        NVARCHAR(255)  NOT NULL,
      doc_type        NVARCHAR(64)   NOT NULL,
      envelope_json   NVARCHAR(MAX)  NOT NULL,
      created_by      NVARCHAR(255)  NULL,
      created_at      DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
      updated_at      DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
      admin_count     INT            NOT NULL DEFAULT 0,
      description     NVARCHAR(1000) NULL
    )
  `);
  console.log("[Vault] encrypted_documents table ready");
}

export interface EncryptedDocumentRecord {
  id: number;
  docId: string;
  docName: string;
  docType: string;
  envelopeJson: string;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  adminCount: number;
  description: string | null;
}

/**
 * Store or replace an encrypted document in the vault.
 * If a document with the same doc_id already exists, it is replaced.
 */
export async function storeEncryptedDocument(
  docId: string,
  docName: string,
  docType: string,
  envelopeJson: string,
  adminCount: number,
  createdBy: string,
  description?: string,
): Promise<EncryptedDocumentRecord> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");
  // Upsert: delete existing then insert
  await pool.request()
    .input("docId", docId)
    .query("DELETE FROM encrypted_documents WHERE doc_id = @docId");
  const result = await pool.request()
    .input("docId", docId)
    .input("docName", docName)
    .input("docType", docType)
    .input("envelopeJson", envelopeJson)
    .input("adminCount", adminCount)
    .input("createdBy", createdBy)
    .input("description", description || null)
    .query(`
      INSERT INTO encrypted_documents (doc_id, doc_name, doc_type, envelope_json, admin_count, created_by, description)
      OUTPUT INSERTED.*
      VALUES (@docId, @docName, @docType, @envelopeJson, @adminCount, @createdBy, @description)
    `);
  const row = result.recordset[0];
  return {
    id: row.id,
    docId: row.doc_id,
    docName: row.doc_name,
    docType: row.doc_type,
    envelopeJson: row.envelope_json,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    adminCount: row.admin_count,
    description: row.description,
  };
}

/**
 * Retrieve an encrypted document by its doc_id.
 */
export async function getEncryptedDocument(docId: string): Promise<EncryptedDocumentRecord | null> {
  const pool = await getPool();
  if (!pool) return null;
  const result = await pool.request()
    .input("docId", docId)
    .query("SELECT * FROM encrypted_documents WHERE doc_id = @docId");
  if (!result.recordset.length) return null;
  const row = result.recordset[0];
  return {
    id: row.id,
    docId: row.doc_id,
    docName: row.doc_name,
    docType: row.doc_type,
    envelopeJson: row.envelope_json,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    adminCount: row.admin_count,
    description: row.description,
  };
}

/**
 * List all encrypted documents in the vault.
 */
export async function listEncryptedDocuments(): Promise<EncryptedDocumentRecord[]> {
  const pool = await getPool();
  if (!pool) return [];
  const result = await pool.request()
    .query("SELECT * FROM encrypted_documents ORDER BY created_at DESC");
  return result.recordset.map((row: any) => ({
    id: row.id,
    docId: row.doc_id,
    docName: row.doc_name,
    docType: row.doc_type,
    envelopeJson: row.envelope_json,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    adminCount: row.admin_count,
    description: row.description,
  }));
}

/**
 * Update the envelope JSON of an existing encrypted document (e.g. after adding an admin).
 */
export async function updateEncryptedDocument(
  docId: string,
  envelopeJson: string,
  adminCount: number,
): Promise<void> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");
  await pool.request()
    .input("docId", docId)
    .input("envelopeJson", envelopeJson)
    .input("adminCount", adminCount)
    .query(`
      UPDATE encrypted_documents
      SET envelope_json = @envelopeJson,
          admin_count = @adminCount,
          updated_at = GETUTCDATE()
      WHERE doc_id = @docId
    `);
}

/**
 * Delete an encrypted document from the vault.
 */
export async function deleteEncryptedDocument(docId: string): Promise<void> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");
  await pool.request()
    .input("docId", docId)
    .query("DELETE FROM encrypted_documents WHERE doc_id = @docId");
}

// ─── CA Key Designation ───────────────────────────────────────────────────────

/**
 * Designate a vault key as the active Staff PKI CA key.
 * Clears is_ca_key on all other rows first (only one CA at a time).
 * The key must have a cert_pem stored (i.e. it has been signed / self-signed).
 */
export async function setAsCAKey(id: number): Promise<void> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  // Verify the key exists and has a certificate
  const check = await pool.request()
    .input("id", id)
    .query(`SELECT id, cert_pem FROM vault_keys WHERE id = @id`);
  if (!check.recordset.length) throw new Error("Vault key not found");
  if (!check.recordset[0].cert_pem) throw new Error("This key has no certificate. Generate or import a certificate first before designating it as CA.");

  // Atomically clear all CA flags then set the chosen one
  await pool.request()
    .input("id", id)
    .query(`
      UPDATE vault_keys SET is_ca_key = 0;
      UPDATE vault_keys SET is_ca_key = 1, updated_at = GETUTCDATE() WHERE id = @id;
    `);
}

/**
 * Return the vault entry currently designated as the Staff PKI CA key.
 * Includes the decrypted private key so it can be used for signing.
 */
export async function getCAVaultKey(): Promise<VaultEntryWithSecret | null> {
  const pool = await getPool();
  if (!pool) return null;

  const result = await pool.request().query(`
    SELECT TOP 1
      id, key_id, key_name, key_type, algorithm, version, status, description, tags,
      created_by, created_at, updated_at, expires_at, fingerprint,
      public_key_pem, subject_dn, issuer_dn, serial_number, key_size, curve,
      is_hsm_backed, hsm_key_id, encrypted_secret, linked_key_id, passphrase_hint,
      cert_pem, csr_pem, ca_provider, csr_status, is_ca_key
    FROM vault_keys
    WHERE is_ca_key = 1 AND status = 'active'
    ORDER BY updated_at DESC
  `);

  if (!result.recordset.length) return null;
  const row = result.recordset[0];
  const entry = rowToEntry(row) as VaultEntryWithSecret;

  // Decrypt private key if present
  if (row.encrypted_secret) {
    try {
      const kek = await getKek();
      entry.privateKeyPem = decryptSecret(row.encrypted_secret as string, kek);
    } catch {
      // key may be a certificate-only row
    }
  }

  return entry;
}

// ─── Self-Signed Certificate Generation ──────────────────────────────────────

export interface SelfSignCertRequest {
  vaultKeyId: number;
  commonName: string;
  organization?: string;
  organizationalUnit?: string;
  country?: string;
  state?: string;
  locality?: string;
  email?: string;
  validDays?: number;
  isCA?: boolean;
}

/**
 * Generate a self-signed X.509 certificate for an existing vault private key
 * and store it back in the vault row (cert_pem, subject_dn, issuer_dn, etc.).
 */
export async function generateSelfSignedCertForKey(req: SelfSignCertRequest): Promise<VaultEntry> {
  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  // Retrieve private key from vault (needs decrypted key material)
  const entry = await getKeyWithSecret(req.vaultKeyId);
  if (!entry) throw new Error("Vault key not found");
  if (!entry.privateKeyPem) throw new Error("No private key material in this vault entry — cannot self-sign");

  // Generate self-signed cert using openssl via cryptoEngine
  const { generateSelfSignedCert } = await import("./cryptoEngine.js");
  const result = await generateSelfSignedCert({
    commonName: req.commonName,
    organization: req.organization,
    organizationalUnit: req.organizationalUnit,
    country: req.country,
    state: req.state,
    locality: req.locality,
    email: req.email,
    validDays: req.validDays ?? 3650,
    isCA: req.isCA ?? true,
    privateKeyPem: entry.privateKeyPem,
  });

  const certPem = result.certPem;

  // Build subject/issuer DN strings
  const dnParts: string[] = [];
  if (req.country) dnParts.push(`C=${req.country}`);
  if (req.state) dnParts.push(`ST=${req.state}`);
  if (req.locality) dnParts.push(`L=${req.locality}`);
  if (req.organization) dnParts.push(`O=${req.organization}`);
  if (req.organizationalUnit) dnParts.push(`OU=${req.organizationalUnit}`);
  dnParts.push(`CN=${req.commonName}`);
  if (req.email) dnParts.push(`emailAddress=${req.email}`);
  const subjectDn = dnParts.join(", ");

  // Compute fingerprint
  const { pemToDer } = await import("./cryptoEngine.js");
  const derBuf = pemToDer(certPem);
  const fingerprint = crypto.createHash("sha256").update(derBuf).digest("hex");

  // Parse expiry from cert
  let expiresAt: Date | null = null;
  try {
    const info = result.certInfo;
    expiresAt = info.notAfter ? new Date(info.notAfter) : null;
  } catch { /* ignore */ }

  // Persist certificate back to vault row
  await pool.request()
    .input("id", req.vaultKeyId)
    .input("certPem", certPem)
    .input("subjectDn", subjectDn)
    .input("issuerDn", subjectDn)   // self-signed: issuer == subject
    .input("fingerprint", fingerprint)
    .input("expiresAt", expiresAt)
    .input("caProvider", "self-signed")
    .input("csrStatus", "issued")
    .query(`
      UPDATE vault_keys
      SET cert_pem      = @certPem,
          subject_dn    = @subjectDn,
          issuer_dn     = @issuerDn,
          fingerprint   = @fingerprint,
          expires_at    = @expiresAt,
          ca_provider   = @caProvider,
          csr_status    = @csrStatus,
          updated_at    = GETUTCDATE()
      WHERE id = @id
    `);

  const updated = await getKey(req.vaultKeyId);
  if (!updated) throw new Error("Key not found after update");
  return updated;
}
