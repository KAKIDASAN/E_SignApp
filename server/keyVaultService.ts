/**
 * Key Vault Service
 * Handles RSA/ECC key generation and AES-256-CBC encrypted private key storage.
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

export function encryptPrivateKey(privateKeyPem: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(16);
  const key = deriveKey(VAULT_PASSPHRASE, salt);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKeyPem, "utf8"), cipher.final()]);
  return JSON.stringify({
    salt: salt.toString("hex"),
    iv: iv.toString("hex"),
    data: encrypted.toString("hex"),
  });
}

export function decryptPrivateKey(encryptedJson: string): string {
  const { salt, iv, data } = JSON.parse(encryptedJson);
  const key = deriveKey(VAULT_PASSPHRASE, Buffer.from(salt, "hex"));
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, Buffer.from(iv, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]);
  return decrypted.toString("utf8");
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
  const ecdh = crypto.createECDH(curveMap[curve]);
  ecdh.generateKeys();
  const publicKeyDer = ecdh.getPublicKey("hex");
  const privateKeyDer = ecdh.getPrivateKey("hex");
  const publicKeyPem = `-----BEGIN PUBLIC KEY-----\n${Buffer.from(publicKeyDer, "hex").toString("base64").match(/.{1,64}/g)?.join("\n")}\n-----END PUBLIC KEY-----`;
  const privateKeyPem = `-----BEGIN EC PRIVATE KEY-----\n${Buffer.from(privateKeyDer, "hex").toString("base64").match(/.{1,64}/g)?.join("\n")}\n-----END EC PRIVATE KEY-----`;
  const keySizeMap: Record<EccCurve, number> = { "P-256": 256, "P-384": 384, "P-521": 521 };
  return {
    publicKeyPem,
    encryptedPrivateKey: encryptPrivateKey(privateKeyPem),
    fingerprint: computeKeyFingerprint(publicKeyPem),
    algorithm: `ECC-${curve}`,
    keySize: keySizeMap[curve],
  };
}
