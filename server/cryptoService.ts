import crypto from "crypto";

/**
 * Generate SHA256 hash from a Buffer or string
 */
export function generateSHA256(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Generate an RSA key pair for a user certificate
 */
export function generateKeyPair(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return { publicKey, privateKey };
}

/**
 * Encrypt private key with a passphrase (AES-256-CBC)
 */
export function encryptPrivateKey(privateKey: string, passphrase: string): string {
  const iv = crypto.randomBytes(16);
  const key = crypto.scryptSync(passphrase, "salt", 32);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKey, "utf8"), cipher.final()]);
  return iv.toString("hex") + ":" + encrypted.toString("hex");
}

/**
 * Decrypt private key with a passphrase
 */
export function decryptPrivateKey(encryptedKey: string, passphrase: string): string {
  const [ivHex, encryptedHex] = encryptedKey.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");
  const key = crypto.scryptSync(passphrase, "salt", 32);
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

/**
 * Sign a document hash using the private key
 */
export function signDocumentHash(documentHash: string, privateKeyPem: string): string {
  const sign = crypto.createSign("SHA256");
  sign.update(documentHash);
  sign.end();
  return sign.sign(privateKeyPem, "hex");
}

/**
 * Verify a signature using the public key
 */
export function verifySignature(documentHash: string, signature: string, publicKeyPem: string): boolean {
  try {
    const verify = crypto.createVerify("SHA256");
    verify.update(documentHash);
    verify.end();
    return verify.verify(publicKeyPem, signature, "hex");
  } catch {
    return false;
  }
}

/**
 * Generate a certificate fingerprint from a public key
 */
export function generateFingerprint(publicKey: string): string {
  return crypto.createHash("sha256").update(publicKey).digest("hex").substring(0, 40);
}

/**
 * Generate a simple self-signed certificate data object
 */
export function generateCertificateData(userId: number, userName: string, publicKey: string): string {
  const cert = {
    version: "1.0",
    subject: {
      userId,
      commonName: userName,
      organization: "E-Sign Platform",
    },
    issuer: "E-Sign Internal CA",
    publicKey,
    validFrom: new Date().toISOString(),
    validTo: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    serialNumber: crypto.randomBytes(8).toString("hex").toUpperCase(),
    fingerprint: generateFingerprint(publicKey),
  };
  return JSON.stringify(cert, null, 2);
}
