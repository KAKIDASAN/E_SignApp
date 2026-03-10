/**
 * cryptoEngine.ts
 * ───────────────────────────────────────────────────────────────────────────
 * Central cryptographic helper built exclusively on Node.js 18+ built-in
 * `crypto` module (backed by OpenSSL 3 / FIPS 140-2).
 *
 * Replaces ALL node-forge usage across the codebase.
 *
 * Capabilities:
 *   - Key pair generation (RSA 2048/4096, EC P-256/P-384/P-521)
 *   - PKCS#12 / PFX parsing (via openssl subprocess — Node.js 18 crypto
 *     does not expose a JS PKCS#12 parser, so we use the bundled openssl CLI)
 *   - X.509 certificate creation (self-signed + CA-signed)
 *   - CSR generation
 *   - Digital signing (RSA-PSS, RSA-PKCS1v15, ECDSA)
 *   - Signature verification
 *   - Hashing (SHA-256/384/512, SHA3-256, MD5)
 *   - AES-256-GCM encryption / decryption
 *   - PKCS#7 / CMS SignedData building (DER)
 *   - PEM ↔ DER conversion
 *   - Certificate attribute extraction
 */

import crypto, {
  type KeyObject,
  type X509Certificate,
} from "crypto";
import { execSync, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface KeyPair {
  privateKeyPem: string;
  publicKeyPem: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
}

export interface CertificateInfo {
  subject: Record<string, string>;
  issuer: Record<string, string>;
  serialNumber: string;
  notBefore: Date;
  notAfter: Date;
  fingerprint: string;
  fingerprint256: string;
  subjectAltNames: string[];
  keyUsage: string[];
  extKeyUsage: string[];
  isCA: boolean;
  pem: string;
  der: Buffer;
}

export interface P12Contents {
  certificatePem: string;
  privateKeyPem: string;
  caCertsPem: string[];
  certInfo: CertificateInfo;
}

export interface SignedData {
  signatureHex: string;
  signatureB64: string;
  algorithm: string;
  documentHash: string;
  signingTime: Date;
}

export interface CmsSignedData {
  der: Buffer;
  base64: string;
}

// ─── Hash Utilities ───────────────────────────────────────────────────────────

export function hash(data: Buffer | string, algorithm: "sha256" | "sha384" | "sha512" | "sha1" | "md5" | "sha3-256" = "sha256"): string {
  return crypto.createHash(algorithm).update(data).digest("hex").toUpperCase();
}

export function hashBuffer(data: Buffer, algorithm = "sha256"): Buffer {
  return crypto.createHash(algorithm).update(data).digest();
}

export function computeAllHashes(data: Buffer): Record<string, string> {
  return {
    sha256: hash(data, "sha256"),
    sha384: hash(data, "sha384"),
    sha512: hash(data, "sha512"),
    sha1: hash(data, "sha1"),
    md5: hash(data, "md5"),
  };
}

// ─── Key Generation ───────────────────────────────────────────────────────────

export async function generateRsaKeyPair(bits: 2048 | 3072 | 4096 = 2048): Promise<KeyPair> {
  return new Promise((resolve, reject) => {
    crypto.generateKeyPair(
      "rsa",
      {
        modulusLength: bits,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      },
      (err, publicKey, privateKey) => {
        if (err) return reject(err);
        resolve({
          privateKeyPem: privateKey as string,
          publicKeyPem: publicKey as string,
          privateKey: crypto.createPrivateKey(privateKey as string),
          publicKey: crypto.createPublicKey(publicKey as string),
        });
      }
    );
  });
}

export async function generateEcKeyPair(
  namedCurve: "P-256" | "P-384" | "P-521" = "P-256"
): Promise<KeyPair> {
  return new Promise((resolve, reject) => {
    crypto.generateKeyPair(
      "ec",
      {
        namedCurve,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      },
      (err, publicKey, privateKey) => {
        if (err) return reject(err);
        resolve({
          privateKeyPem: privateKey as string,
          publicKeyPem: publicKey as string,
          privateKey: crypto.createPrivateKey(privateKey as string),
          publicKey: crypto.createPublicKey(publicKey as string),
        });
      }
    );
  });
}

// ─── PEM / DER Conversion ─────────────────────────────────────────────────────

export function pemToDer(pem: string): Buffer {
  const lines = pem.split("\n").filter(l => !l.startsWith("-----"));
  return Buffer.from(lines.join(""), "base64");
}

export function derToPem(der: Buffer, label: string): string {
  const b64 = der.toString("base64");
  const lines = b64.match(/.{1,64}/g)?.join("\n") ?? b64;
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----\n`;
}

// ─── Certificate Parsing ──────────────────────────────────────────────────────

export function parseCertificate(pemOrDer: string | Buffer): CertificateInfo {
  let pem: string;
  if (Buffer.isBuffer(pemOrDer)) {
    // Try to detect if it's DER (starts with 0x30) or PEM
    if (pemOrDer[0] === 0x30) {
      pem = derToPem(pemOrDer, "CERTIFICATE");
    } else {
      pem = pemOrDer.toString("utf8");
    }
  } else {
    pem = pemOrDer;
  }

  const x509 = new crypto.X509Certificate(pem);

  const parseAttributes = (dn: string): Record<string, string> => {
    const result: Record<string, string> = {};
    // Node.js X509Certificate uses newlines as separators: "CN=Alice\nemailAddress=alice@example.com"
    // Also handle comma-separated format: "CN=Alice, O=Org, C=US"
    const parts = dn.split(/\n|,(?=\s*[A-Za-z]+\s*=)/);
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq > 0) {
        const key = part.slice(0, eq).trim();
        const val = part.slice(eq + 1).trim();
        result[key] = val;
      }
    }
    return result;
  };

  const der = pemToDer(pem);

  // Extract SANs from raw string representation
  const sanRaw = x509.subjectAltName ?? "";
  const subjectAltNames = typeof sanRaw === "string"
    ? sanRaw.split(",").map((s: string) => s.trim()).filter(Boolean)
    : [];

  // Key usage — string[] in Node.js 18 X509Certificate
  const keyUsage: string[] = Array.isArray(x509.keyUsage)
    ? (x509.keyUsage as string[])
    : typeof x509.keyUsage === "string"
    ? (x509.keyUsage as string).split(",").map((s: string) => s.trim()).filter(Boolean)
    : [];

  return {
    subject: parseAttributes(x509.subject),
    issuer: parseAttributes(x509.issuer),
    serialNumber: x509.serialNumber,
    notBefore: new Date(x509.validFrom),
    notAfter: new Date(x509.validTo),
    fingerprint: x509.fingerprint,
    fingerprint256: x509.fingerprint256,
    subjectAltNames,
    keyUsage,
    extKeyUsage: [],
    isCA: x509.ca,
    pem,
    der,
  };
}

// ─── Self-Signed Certificate Generation ──────────────────────────────────────

export interface SelfSignedCertOptions {
  commonName: string;
  organization?: string;
  organizationalUnit?: string;
  country?: string;
  state?: string;
  locality?: string;
  email?: string;
  validDays?: number;
  keyBits?: 2048 | 3072 | 4096;
  isCA?: boolean;
  subjectAltNames?: string[];
  streetAddress?: string;
  postalCode?: string;
  title?: string;
  /** If provided, use this existing private key instead of generating a new one */
  privateKeyPem?: string;
  /** If provided, sign the cert with this CA cert+key instead of self-signing */
  signerCertPem?: string;
  signerKeyPem?: string;
}

export async function generateSelfSignedCert(
  opts: SelfSignedCertOptions
): Promise<{ certPem: string; privateKeyPem: string; certInfo: CertificateInfo }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cert-"));
  const keyPath = path.join(tmpDir, "key.pem");
  const certPath = path.join(tmpDir, "cert.pem");
  const cnfPath = path.join(tmpDir, "openssl.cnf");

  try {
    const bits = opts.keyBits ?? 2048;
    const days = opts.validDays ?? 365;
    const cn = opts.commonName.replace(/['"\\]/g, "");
    const org = (opts.organization ?? "Digital Signature Platform").replace(/['"\\]/g, "");
    const ou = (opts.organizationalUnit ?? "PKI").replace(/['"\\]/g, "");
    const country = opts.country ?? "US";
    const state = opts.state ?? "";
    const locality = opts.locality ?? "";
    const email = opts.email ?? "";
    const streetAddress = (opts.streetAddress ?? "").replace(/['"\\]/g, "");
    const postalCode = (opts.postalCode ?? "").replace(/['"\\]/g, "");
    const title = (opts.title ?? "").replace(/['"\\]/g, "");

    const sanLines = opts.subjectAltNames?.length
      ? `subjectAltName = ${opts.subjectAltNames.map((s, i) =>
          s.startsWith("IP:") ? s : `DNS.${i + 1} = ${s.replace(/^DNS:/, "")}`
        ).join(", ")}`
      : "";

    const basicConstraints = opts.isCA
      ? "basicConstraints = critical, CA:TRUE"
      : "basicConstraints = CA:FALSE";

    const cnfContent = `
[req]
default_bits = ${bits}
prompt = no
default_md = sha256
distinguished_name = dn
x509_extensions = v3_req

[dn]
CN = ${cn}
O = ${org}
OU = ${ou}
C = ${country}
${state ? `ST = ${state}` : ""}
${locality ? `L = ${locality}` : ""}
${streetAddress ? `street = ${streetAddress}` : ""}
${postalCode ? `postalCode = ${postalCode}` : ""}
${title ? `title = ${title}` : ""}
${email ? `emailAddress = ${email}` : ""}

[v3_req]
${basicConstraints}
keyUsage = critical, digitalSignature, nonRepudiation, keyEncipherment
extendedKeyUsage = emailProtection, codeSigning
subjectKeyIdentifier = hash
${sanLines}
`;

    fs.writeFileSync(cnfPath, cnfContent);

    // Use existing private key if provided
    if (opts.privateKeyPem) {
      fs.writeFileSync(keyPath, opts.privateKeyPem);
    }

    if (opts.signerCertPem && opts.signerKeyPem) {
      // CA-signed certificate: generate CSR first, then sign with CA
      const csrPath = path.join(tmpDir, "csr.pem");
      const caKeyPath = path.join(tmpDir, "ca.key");
      const caCertPath = path.join(tmpDir, "ca.crt");
      const extPath = path.join(tmpDir, "ext.cnf");
      fs.writeFileSync(caKeyPath, opts.signerKeyPem);
      fs.writeFileSync(caCertPath, opts.signerCertPem);
      let csrResult;
      if (opts.privateKeyPem) {
        csrResult = spawnSync("openssl", [
          "req", "-new", "-key", keyPath, "-out", csrPath, "-config", cnfPath
        ], { encoding: "utf8" });
      } else {
        csrResult = spawnSync("openssl", [
          "req", "-new", "-newkey", `rsa:${bits}`, "-keyout", keyPath,
          "-out", csrPath, "-nodes", "-config", cnfPath
        ], { encoding: "utf8" });
      }
      if (csrResult.status !== 0) throw new Error(`openssl CSR failed: ${csrResult.stderr}`);
      const extLines = [
        "[v3_req]",
        opts.isCA ? "basicConstraints = critical, CA:TRUE" : "basicConstraints = CA:FALSE",
        "keyUsage = critical, digitalSignature, nonRepudiation, keyEncipherment",
        "extendedKeyUsage = emailProtection, codeSigning",
        "subjectKeyIdentifier = hash",
        "authorityKeyIdentifier = keyid:always",
        ...(opts.subjectAltNames?.length
          ? [`subjectAltName = ${opts.subjectAltNames.map((s, i) => s.startsWith("IP:") ? s : `DNS.${i + 1} = ${s.replace(/^DNS:/, "")}`).join(", ")}`]
          : []),
      ];
      fs.writeFileSync(extPath, extLines.join("\n"));
      const signResult = spawnSync("openssl", [
        "x509", "-req", "-in", csrPath, "-CA", caCertPath, "-CAkey", caKeyPath,
        "-CAcreateserial", "-out", certPath, "-days", String(days),
        "-sha256", "-extfile", extPath, "-extensions", "v3_req"
      ], { encoding: "utf8" });
      if (signResult.status !== 0) throw new Error(`openssl sign failed: ${signResult.stderr}`);
    } else {
      // Self-signed certificate
      let result;
      if (opts.privateKeyPem) {
        result = spawnSync("openssl", [
          "req", "-x509", "-key", keyPath, "-out", certPath,
          "-days", String(days), "-config", cnfPath,
        ], { encoding: "utf8" });
      } else {
        result = spawnSync("openssl", [
          "req", "-x509", "-newkey", `rsa:${bits}`,
          "-keyout", keyPath, "-out", certPath,
          "-days", String(days), "-nodes", "-config", cnfPath,
        ], { encoding: "utf8" });
      }
      if (result.status !== 0) throw new Error(`openssl failed: ${result.stderr}`);
    }

    const certPem = fs.readFileSync(certPath, "utf8");
    const privateKeyPem = opts.privateKeyPem ?? fs.readFileSync(keyPath, "utf8");
    const certInfo = parseCertificate(certPem);

    return { certPem, privateKeyPem, certInfo };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ─── CSR Generation ───────────────────────────────────────────────────────────

export interface CsrOptions {
  commonName: string;
  organization?: string;
  organizationalUnit?: string;
  country?: string;
  state?: string;
  locality?: string;
  email?: string;
  subjectAltNames?: string[];
  keyBits?: 2048 | 3072 | 4096;
  existingPrivateKeyPem?: string;
  /** Alias for existingPrivateKeyPem */
  privateKeyPem?: string;
}

export async function generateCSR(
  opts: CsrOptions
): Promise<{ csrPem: string; privateKeyPem: string }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "csr-"));
  const keyPath = path.join(tmpDir, "key.pem");
  const csrPath = path.join(tmpDir, "csr.pem");
  const cnfPath = path.join(tmpDir, "openssl.cnf");

  try {
    const bits = opts.keyBits ?? 2048;
    const cn = opts.commonName.replace(/['"\\]/g, "");
    const org = (opts.organization ?? "").replace(/['"\\]/g, "");
    const ou = (opts.organizationalUnit ?? "").replace(/['"\\]/g, "");
    const country = opts.country ?? "US";
    const state = opts.state ?? "";
    const locality = opts.locality ?? "";
    const email = opts.email ?? "";

    const sanLines = opts.subjectAltNames?.length
      ? `subjectAltName = ${opts.subjectAltNames.map((s, i) =>
          s.startsWith("IP:") || s.startsWith("DNS:") ? s : `DNS.${i + 1} = ${s}`
        ).join(", ")}`
      : "";

    const cnfContent = `
[req]
default_bits = ${bits}
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = v3_req

[dn]
CN = ${cn}
${org ? `O = ${org}` : ""}
${ou ? `OU = ${ou}` : ""}
C = ${country}
${state ? `ST = ${state}` : ""}
${locality ? `L = ${locality}` : ""}
${email ? `emailAddress = ${email}` : ""}

[v3_req]
keyUsage = critical, digitalSignature, nonRepudiation, keyEncipherment
extendedKeyUsage = emailProtection, codeSigning
${sanLines}
`;

    fs.writeFileSync(cnfPath, cnfContent);

    // Use existing key or generate new one
    if (opts.existingPrivateKeyPem) {
      fs.writeFileSync(keyPath, opts.existingPrivateKeyPem);
    }

    const args = opts.existingPrivateKeyPem
      ? ["req", "-new", "-key", keyPath, "-out", csrPath, "-config", cnfPath]
      : ["req", "-new", "-newkey", `rsa:${bits}`, "-keyout", keyPath, "-out", csrPath, "-nodes", "-config", cnfPath];

    const result = spawnSync("openssl", args, { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`openssl CSR failed: ${result.stderr}`);
    }

    const csrPem = fs.readFileSync(csrPath, "utf8");
    const privateKeyPem = opts.existingPrivateKeyPem ?? fs.readFileSync(keyPath, "utf8");

    return { csrPem, privateKeyPem };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ─── PKCS#12 Parsing ──────────────────────────────────────────────────────────
// Uses node-forge (pure JS) instead of OpenSSL subprocess to handle ALL P12
// formats: legacy SHA-1 MAC (OpenSSL <3.x), modern AES-256 (OpenSSL 3.x),
// and Windows-generated PFX files — no -legacy flag issues, no subprocess.

export async function parseP12(p12Buffer: Buffer, password: string): Promise<P12Contents> {
  const forgeModule = await import("node-forge");
  const forge = forgeModule.default ?? forgeModule;

  let p12: ReturnType<typeof forge.pkcs12.pkcs12FromAsn1>;
  try {
    const p12Asn1 = forge.asn1.fromDer(p12Buffer.toString("binary"));
    p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, password);
  } catch (err: any) {
    // node-forge gives a clear message on wrong password
    throw new Error(`Failed to extract certificate from P12: ${err.message}`);
  }

  // ── Extract end-entity certificate ──────────────────────────────────────
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const allCertBags: any[] = certBags[forge.pki.oids.certBag] ?? [];
  if (allCertBags.length === 0) {
    throw new Error("Failed to extract certificate from P12: no certificate bags found");
  }
  // End-entity cert = the one that is NOT a CA (isCA false or no basicConstraints)
  const endEntityBag = allCertBags.find((b: any) => {
    if (!b.cert) return false;
    const bc = b.cert.getExtension("basicConstraints") as any;
    return !bc || !bc.cA;
  }) ?? allCertBags[0];
  const endEntityCert = endEntityBag.cert!;
  const certificatePem = forge.pki.certificateToPem(endEntityCert);

  // ── Extract private key ──────────────────────────────────────────────────
  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  let keyBag = (keyBags[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [])[0];
  if (!keyBag) {
    // Some P12s store the key as keyBag (unencrypted)
    const kb2 = p12.getBags({ bagType: forge.pki.oids.keyBag });
    keyBag = (kb2[forge.pki.oids.keyBag] ?? [])[0];
  }
  if (!keyBag || !keyBag.key) {
    throw new Error("Failed to extract private key from P12: no key bag found");
  }
  const privateKeyPem = forge.pki.privateKeyToPem(keyBag.key as any);

  // ── Extract CA / chain certs ─────────────────────────────────────────────
  const caCertsPem: string[] = allCertBags
    .filter((b: any) => b.cert && b !== endEntityBag)
    .map((b: any) => forge.pki.certificateToPem(b.cert!));

  const certInfo = parseCertificate(certificatePem);
  return { certificatePem, privateKeyPem, caCertsPem, certInfo };
}

// ─── P12 Creation ─────────────────────────────────────────────────────────────

export function createP12(
  certPem: string,
  privateKeyPem: string,
  password: string,
  caCertsPem?: string[]
): Buffer {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "p12out-"));
  const certPath = path.join(tmpDir, "cert.pem");
  const keyPath = path.join(tmpDir, "key.pem");
  const p12Path = path.join(tmpDir, "output.p12");
  const caPath = path.join(tmpDir, "ca.pem");

  try {
    fs.writeFileSync(certPath, certPem);
    fs.writeFileSync(keyPath, privateKeyPem);

    const args = [
      "pkcs12", "-export",
      "-in", certPath,
      "-inkey", keyPath,
      "-out", p12Path,
      "-passout", `pass:${password}`,
    ];

    if (caCertsPem?.length) {
      fs.writeFileSync(caPath, caCertsPem.join("\n"));
      args.push("-certfile", caPath);
    }

    const result = spawnSync("openssl", args, { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`Failed to create P12: ${result.stderr}`);
    }

    return fs.readFileSync(p12Path);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ─── Digital Signing ──────────────────────────────────────────────────────────

export function signData(
  data: Buffer,
  privateKeyPem: string,
  algorithm: "SHA256" | "SHA384" | "SHA512" | "SHA3-256" = "SHA256"
): SignedData {
  const signingTime = new Date();
  const nodeAlg = algorithm === "SHA3-256" ? "SHA3-256" : algorithm;

  // Compute document hash
  const hashAlg = algorithm.toLowerCase().replace("-", "");
  const documentHash = crypto.createHash(hashAlg).update(data).digest("hex").toUpperCase();

  // Sign with RSA-PSS (modern, recommended) or ECDSA
  const privateKey = crypto.createPrivateKey(privateKeyPem);
  const keyType = privateKey.asymmetricKeyType;

  let signatureBuffer: Buffer;
  let usedAlgorithm: string;

  if (keyType === "rsa" || keyType === "rsa-pss") {
    signatureBuffer = crypto.sign(nodeAlg, data, {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
      saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST,
    });
    usedAlgorithm = `RSA-PSS with ${algorithm}`;
  } else if (keyType === "ec") {
    signatureBuffer = crypto.sign(nodeAlg, data, privateKey);
    usedAlgorithm = `ECDSA with ${algorithm}`;
  } else {
    signatureBuffer = crypto.sign(nodeAlg, data, privateKey);
    usedAlgorithm = `${keyType?.toUpperCase()} with ${algorithm}`;
  }

  return {
    signatureHex: signatureBuffer.toString("hex").toUpperCase(),
    signatureB64: signatureBuffer.toString("base64"),
    algorithm: usedAlgorithm,
    documentHash,
    signingTime,
  };
}

// ─── Signature Verification ───────────────────────────────────────────────────

export function verifySignature(
  data: Buffer,
  signatureB64: string,
  publicKeyPem: string,
  algorithm: "SHA256" | "SHA384" | "SHA512" | "SHA3-256" = "SHA256"
): boolean {
  try {
    const nodeAlg = algorithm === "SHA3-256" ? "SHA3-256" : algorithm;
    const publicKey = crypto.createPublicKey(publicKeyPem);
    const signature = Buffer.from(signatureB64, "base64");
    const keyType = publicKey.asymmetricKeyType;

    if (keyType === "rsa" || keyType === "rsa-pss") {
      return crypto.verify(nodeAlg, data, {
        key: publicKey,
        padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
        saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST,
      }, signature);
    } else {
      return crypto.verify(nodeAlg, data, publicKey, signature);
    }
  } catch {
    return false;
  }
}

// ─── AES-256-GCM Encryption ───────────────────────────────────────────────────

export function encryptAES256GCM(
  plaintext: Buffer,
  key: Buffer
): { ciphertext: Buffer; iv: Buffer; authTag: Buffer } {
  const iv = crypto.randomBytes(12); // 96-bit IV for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { ciphertext, iv, authTag };
}

export function decryptAES256GCM(
  ciphertext: Buffer,
  key: Buffer,
  iv: Buffer,
  authTag: Buffer
): Buffer {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function deriveKey(password: string, salt: Buffer, iterations = 100000): Buffer {
  return crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
}

// ─── CMS / PKCS#7 SignedData Builder ─────────────────────────────────────────
// Builds a minimal CMS SignedData DER structure using openssl smime

export function buildCmsSignedData(
  data: Buffer,
  certPem: string,
  privateKeyPem: string,
  detached = true
): CmsSignedData {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cms-"));
  const dataPath = path.join(tmpDir, "data.bin");
  const certPath = path.join(tmpDir, "cert.pem");
  const keyPath = path.join(tmpDir, "key.pem");
  const outPath = path.join(tmpDir, "signed.p7s");

  try {
    fs.writeFileSync(dataPath, data);
    fs.writeFileSync(certPath, certPem);
    fs.writeFileSync(keyPath, privateKeyPem);

    const args = [
      "cms", "-sign",
      "-in", dataPath,
      "-signer", certPath,
      "-inkey", keyPath,
      "-out", outPath,
      "-outform", "DER",
      "-binary",
      "-nodetach",
    ];
    if (detached) {
      // Replace -nodetach with nothing (detached is default)
      args.splice(args.indexOf("-nodetach"), 1);
    }

    const result = spawnSync("openssl", args, { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`CMS signing failed: ${result.stderr}`);
    }

    const der = fs.readFileSync(outPath);
    return { der, base64: der.toString("base64") };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ─── Certificate Signing (CA signs a CSR) ────────────────────────────────────

export function signCertificateWithCA(
  csrPem: string,
  caCertPem: string,
  caPrivateKeyPem: string,
  validDays = 365,
  isCA = false
): string {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "casign-"));
  const csrPath = path.join(tmpDir, "csr.pem");
  const caCertPath = path.join(tmpDir, "ca.pem");
  const caKeyPath = path.join(tmpDir, "cakey.pem");
  const certPath = path.join(tmpDir, "cert.pem");
  const serialPath = path.join(tmpDir, "serial.txt");
  const extPath = path.join(tmpDir, "ext.cnf");

  try {
    fs.writeFileSync(csrPath, csrPem);
    fs.writeFileSync(caCertPath, caCertPem);
    fs.writeFileSync(caKeyPath, caPrivateKeyPem);
    fs.writeFileSync(serialPath, crypto.randomBytes(8).toString("hex").toUpperCase());

    const extContent = isCA
      ? `basicConstraints = critical, CA:TRUE\nkeyUsage = critical, keyCertSign, cRLSign\nsubjectKeyIdentifier = hash\nauthorityKeyIdentifier = keyid:always`
      : `basicConstraints = CA:FALSE\nkeyUsage = critical, digitalSignature, nonRepudiation, keyEncipherment\nextendedKeyUsage = emailProtection, codeSigning\nsubjectKeyIdentifier = hash\nauthorityKeyIdentifier = keyid:always`;
    fs.writeFileSync(extPath, extContent);

    const result = spawnSync("openssl", [
      "x509", "-req",
      "-in", csrPath,
      "-CA", caCertPath,
      "-CAkey", caKeyPath,
      "-out", certPath,
      "-days", String(validDays),
      "-sha256",
      "-extfile", extPath,
      "-set_serial", `0x${crypto.randomBytes(8).toString("hex")}`,
    ], { encoding: "utf8" });

    if (result.status !== 0) {
      throw new Error(`CA signing failed: ${result.stderr}`);
    }

    return fs.readFileSync(certPath, "utf8");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ─── PEM Certificate Chain Builder ───────────────────────────────────────────

export function buildCertChain(certs: string[]): string {
  return certs.map(c => c.trim()).join("\n\n");
}

export function splitCertChain(chainPem: string): string[] {
  const matches = chainPem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  return matches ?? [];
}

// ─── Random Utilities ─────────────────────────────────────────────────────────

export function randomHex(bytes = 16): string {
  return crypto.randomBytes(bytes).toString("hex").toUpperCase();
}

export function randomBase64(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64");
}

export function generatePassphrase(length = 16): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%^&*";
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes).map(b => chars[b % chars.length]).join("");
}

// ─── Certificate Validity Check ───────────────────────────────────────────────

export function isCertificateValid(certPem: string): {
  valid: boolean;
  expired: boolean;
  notYetValid: boolean;
  daysRemaining: number;
  daysUntilExpiry: number;
} {
  const info = parseCertificate(certPem);
  const now = new Date();
  const expired = now > info.notAfter;
  const notYetValid = now < info.notBefore;
  const valid = !expired && !notYetValid;
  const daysRemaining = Math.floor((info.notAfter.getTime() - now.getTime()) / 86400000);

  return {
    valid,
    expired,
    notYetValid,
    daysRemaining,
    daysUntilExpiry: daysRemaining,
  };
}

// ─── Fingerprint Utilities ────────────────────────────────────────────────────

export function getCertFingerprint(certPem: string, algorithm: "sha1" | "sha256" | "sha512" = "sha256"): string {
  const der = pemToDer(certPem);
  return crypto.createHash(algorithm).update(der).digest("hex")
    .toUpperCase()
    .match(/.{2}/g)?.join(":") ?? "";
}

// ─── Verify Certificate Against CA ───────────────────────────────────────────

export function verifyCertificateChain(certPem: string, caCertPem: string): boolean {
  try {
    const cert = new crypto.X509Certificate(certPem);
    const ca = new crypto.X509Certificate(caCertPem);
    return cert.verify(ca.publicKey);
  } catch {
    return false;
  }
}

// ─── OCSP / CRL URL Extraction ────────────────────────────────────────────────

export function extractCrlUrls(certPem: string): string[] {
  // Use openssl to extract CRL distribution points
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "crl-"));
  const certPath = path.join(tmpDir, "cert.pem");
  try {
    fs.writeFileSync(certPath, certPem);
    const result = spawnSync("openssl", ["x509", "-in", certPath, "-text", "-noout"], { encoding: "utf8" });
    const text = result.stdout ?? "";
    const urls: string[] = [];
     let m: RegExpExecArray | null;
    const re = /URI:(http[^\s]+)/g;
    while ((m = re.exec(text)) !== null) {
      if (m[1] && (m[1].includes(".crl") || m[1].includes("crl"))) {
        urls.push(m[1]);
      }
    }
    return Array.from(new Set(urls));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function extractOcspUrls(certPem: string): string[] {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ocsp-"));
  const certPath = path.join(tmpDir, "cert.pem");
  try {
    fs.writeFileSync(certPath, certPem);
    const result = spawnSync("openssl", ["x509", "-in", certPath, "-text", "-noout"], { encoding: "utf8" });
    const text = result.stdout ?? "";
    const urls: string[] = [];
     let m2: RegExpExecArray | null;
    const re2 = /OCSP - URI:(http[^\s]+)/g;
    while ((m2 = re2.exec(text)) !== null) {
      if (m2[1]) urls.push(m2[1]);
    }
    return Array.from(new Set(urls));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
