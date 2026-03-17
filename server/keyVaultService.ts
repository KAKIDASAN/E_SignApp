/**
 * Key Vault Service — Enterprise Grade
 *
 * Security model:
 *  - Private keys are NEVER stored in plaintext
 *  - Encryption: PBKDF2 (100 000 iterations, SHA-256) → AES-256-GCM
 *  - v=2 envelope uses GCM (authenticated encryption with 128-bit tag)
 *  - v=1 legacy CBC envelopes are transparently migrated on first use
 *  - Decryption happens only in-memory, only during signing
 *  - Sensitive data is never logged
 */
import forge from "node-forge";
import crypto from "crypto";

export type KeyAlgorithm = "RSA" | "ECC";
export type KeySize = 2048 | 3072 | 4096;
export type EccCurve = "P-256" | "P-384" | "P-521";

export interface GeneratedKeyPair {
  publicKeyPem: string;
  encryptedPrivateKey: string;
  fingerprint: string;
  algorithm: string;
  keySize: number;
}

const VAULT_PASSPHRASE = process.env.JWT_SECRET ?? "vault-default-secret-change-in-prod";

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(passphrase, salt, 100_000, 32, "sha256");
}

/**
 * Encrypt private key PEM using AES-256-GCM (v=2).
 * Envelope: { v, salt, iv, tag, data } — all hex-encoded.
 */
export function encryptPrivateKey(privateKeyPem: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12); // 96-bit IV recommended for GCM
  const key = deriveKey(VAULT_PASSPHRASE, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKeyPem, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag(); // 128-bit authentication tag
  return JSON.stringify({
    v: 2,
    salt: salt.toString("hex"),
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    data: encrypted.toString("hex"),
  });
}

/**
 * Decrypt an encrypted private key envelope.
 * Supports v=2 (AES-256-GCM) and legacy v=1 (AES-256-CBC).
 * The returned PEM MUST be treated as a secret and never logged.
 */
export function decryptPrivateKey(encryptedJson: string): string {
  // Support legacy seed format: "gcm:salt:iv:tag:data" (colon-delimited)
  if (typeof encryptedJson === 'string' && encryptedJson.startsWith('gcm:')) {
    const parts = encryptedJson.split(':');
    if (parts.length < 5) throw new Error('Invalid gcm: envelope format');
    const [, salt, iv, tag, ...dataParts] = parts;
    const data = dataParts.join(':'); // data itself may contain colons
    const key = deriveKey(VAULT_PASSPHRASE, Buffer.from(salt, 'hex'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(data, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  }
  const parsed = JSON.parse(encryptedJson);
  const { v = 1, salt, iv, data } = parsed;
  const key = deriveKey(VAULT_PASSPHRASE, Buffer.from(salt, "hex"));
  if (v === 2) {
    // AES-256-GCM — authenticated decryption
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
    decipher.setAuthTag(Buffer.from(parsed.tag, "hex"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]);
    return decrypted.toString("utf8");
  } else {
    // Legacy AES-256-CBC (v=1) — migrate on next write
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, Buffer.from(iv, "hex"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]);
    return decrypted.toString("utf8");
  }
}

/**
 * Re-encrypt a legacy v=1 (CBC) envelope with v=2 (GCM).
 * Call this when loading an old key to transparently upgrade it.
 */
export function migrateEncryptedKey(encryptedJson: string): string {
  const parsed = JSON.parse(encryptedJson);
  if ((parsed.v ?? 1) >= 2) return encryptedJson; // already current
  const plaintext = decryptPrivateKey(encryptedJson);
  return encryptPrivateKey(plaintext);
}

/**
 * Timing-safe string comparison — prevents timing attacks on hash/token checks.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const aLen = Buffer.byteLength(a, "utf8");
  const bLen = Buffer.byteLength(b, "utf8");
  const maxLen = Math.max(aLen, bLen);
  const aBuf = Buffer.alloc(maxLen);
  const bBuf = Buffer.alloc(maxLen);
  aBuf.write(a, "utf8");
  bBuf.write(b, "utf8");
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function computeKeyFingerprint(publicKeyPem: string): string {
  return crypto.createHash("sha256").update(publicKeyPem).digest("hex").substring(0, 40);
}

export async function generateRsaKeyPair(keySize: KeySize = 2048): Promise<GeneratedKeyPair> {
  return new Promise((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits: keySize, workers: -1 }, (err, keypair) => {
      if (err) return reject(err);
      const publicKeyPem = forge.pki.publicKeyToPem(keypair.publicKey);
      const privateKeyPem = forge.pki.privateKeyToPem(keypair.privateKey);
      resolve({
        publicKeyPem,
        encryptedPrivateKey: encryptPrivateKey(privateKeyPem),
        fingerprint: computeKeyFingerprint(publicKeyPem),
        algorithm: "RSA",
        keySize,
      });
    });
  });
}

export function generateEccKeyPair(curve: EccCurve = "P-256"): GeneratedKeyPair {
  const curveMap: Record<EccCurve, string> = {
    "P-256": "prime256v1",
    "P-384": "secp384r1",
    "P-521": "secp521r1",
  };
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: curveMap[curve],
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const keySizeMap: Record<EccCurve, number> = { "P-256": 256, "P-384": 384, "P-521": 521 };
  return {
    publicKeyPem: publicKey,
    encryptedPrivateKey: encryptPrivateKey(privateKey),
    fingerprint: computeKeyFingerprint(publicKey),
    algorithm: `ECC-${curve}`,
    keySize: keySizeMap[curve],
  };
}
