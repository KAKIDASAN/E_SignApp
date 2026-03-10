/**
 * Certificate Import Engine
 * ==========================
 * Handles importing certificates from:
 *   - PKCS#12 / PFX files (.p12, .pfx)
 *   - PEM encoded certificates (.pem, .crt, .cer)
 *   - DER encoded certificates (.der)
 *   - Certificate chains (multiple PEM blocks)
 *
 * After import, certificates are stored in the Application Vault
 * paired with their corresponding private keys.
 */

import crypto from "crypto";
import { pemToDer, parseCertificate, derToPem, parseP12 } from "./cryptoEngine.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ImportFormat = "pkcs12" | "pem" | "der" | "chain";

export interface ImportedCertificate {
  id: string;
  format: ImportFormat;
  subject: string;
  issuer: string;
  serialNumber: string;
  notBefore: Date;
  notAfter: Date;
  fingerprint: string;
  keyUsage: string[];
  extendedKeyUsage: string[];
  san: string[];
  isCA: boolean;
  isSelfSigned: boolean;
  hasPrivateKey: boolean;
  certPem: string;
  privateKeyPem?: string;
  chainPem?: string;
  publicKeyAlgorithm: string;
  publicKeyBits: number;
  signatureAlgorithm: string;
  warnings: string[];
  errors: string[];
  daysUntilExpiry: number;
  expiryStatus: "valid" | "expiring_soon" | "expired";
}

export interface ImportResult {
  success: boolean;
  certificates: ImportedCertificate[];
  errors: string[];
  warnings: string[];
}

// ─── Helper: Compute Fingerprint ──────────────────────────────────────────────

function computeFingerprint(cert: any): string {
  // pemToDer imported at top
  const certPem: string = typeof cert === "string" ? cert : (cert?.pem ?? "");
  if (!certPem) return "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00";
  const der = pemToDer(certPem);
  return crypto.createHash("sha256")
    .update(der)
    .digest("hex")
    .match(/.{2}/g)!.join(":");
}

// ─── Helper: Extract Certificate Info ─────────────────────────────────────────

function extractCertInfo(
  cert: any,
  privateKey?: crypto.KeyObject,
  chainCerts?: any[],
): ImportedCertificate {
  // cert can be: a PEM string, an X509Certificate object, or a CertificateInfo object from cryptoEngine
  let certPem: string;
  if (typeof cert === "string" && cert.includes("-----BEGIN CERTIFICATE-----")) {
    certPem = cert;
  } else if (cert?.pem && typeof cert.pem === "string") {
    certPem = cert.pem;
  } else {
    certPem = "";
  }
  
  let x509: crypto.X509Certificate | null = null;
  let subject = "";
  let issuer = "";
  let serialNumber = "";
  let notBefore = new Date();
  let notAfter = new Date();
  let fingerprint = "";
  let keyUsage: string[] = [];
  let extendedKeyUsage: string[] = [];
  let san: string[] = [];
  let isCA = false;
  let isSelfSigned = false;
  let publicKeyBits = 0;
  const warnings: string[] = [];
  const errors: string[] = [];

  if (certPem) {
    try {
      x509 = new crypto.X509Certificate(certPem);
      subject = x509.subject;
      issuer = x509.issuer;
      serialNumber = x509.serialNumber;
      notBefore = new Date(x509.validFrom);
      notAfter = new Date(x509.validTo);
      fingerprint = x509.fingerprint256;
      isCA = x509.ca;
      isSelfSigned = x509.subject === x509.issuer;
      // Key usage
      if (x509.keyUsage) {
        keyUsage = Array.isArray(x509.keyUsage)
          ? x509.keyUsage as string[]
          : (x509.keyUsage as string).split(",").map(s => s.trim()).filter(Boolean);
      }
      // SAN
      if (x509.subjectAltName) {
        san = (x509.subjectAltName as string).split(",").map(s => s.trim()).filter(Boolean);
      }
      // Public key bits
      try {
        const pubKeyObj = x509.publicKey;
        const jwk = pubKeyObj.export({ format: "jwk" }) as any;
        if (jwk.n) publicKeyBits = Buffer.from(jwk.n, "base64").length * 8;
        else if (jwk.crv) publicKeyBits = jwk.crv === "P-256" ? 256 : jwk.crv === "P-384" ? 384 : 521;
      } catch {}
    } catch (e: any) {
      errors.push(`Failed to parse certificate: ${e.message}`);
    }
  } else if (cert?.subject) {
    // CertificateInfo from cryptoEngine
    subject = typeof cert.subject === "object" ? Object.entries(cert.subject).map(([k,v]) => `${k}=${v}`).join(", ") : cert.subject;
    issuer = typeof cert.issuer === "object" ? Object.entries(cert.issuer).map(([k,v]) => `${k}=${v}`).join(", ") : cert.issuer;
    serialNumber = cert.serialNumber ?? "";
    notBefore = cert.notBefore instanceof Date ? cert.notBefore : new Date(cert.notBefore ?? Date.now());
    notAfter = cert.notAfter instanceof Date ? cert.notAfter : new Date(cert.notAfter ?? Date.now() + 365*86400000);
    fingerprint = cert.fingerprint256 ?? cert.fingerprint ?? "";
    keyUsage = cert.keyUsage ?? [];
    san = cert.subjectAltNames ?? [];
    isCA = cert.isCA ?? false;
    isSelfSigned = subject === issuer;
  }

  const now = new Date();
  const daysUntilExpiry = Math.floor((notAfter.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const expiryStatus: ImportedCertificate["expiryStatus"] =
    daysUntilExpiry < 0 ? "expired" :
    daysUntilExpiry < 30 ? "expiring_soon" : "valid";

  if (daysUntilExpiry < 0) errors.push(`Certificate expired ${Math.abs(daysUntilExpiry)} days ago`);
  else if (daysUntilExpiry < 30) warnings.push(`Certificate expires in ${daysUntilExpiry} days`);
  if (publicKeyBits > 0 && publicKeyBits < 2048) errors.push(`Weak key: ${publicKeyBits} bits (minimum 2048)`);
  if (isSelfSigned && !isCA) warnings.push("Self-signed certificate — not trusted by public CAs");

  const privateKeyPem = privateKey
    ? (privateKey.export({ type: "pkcs8", format: "pem" }) as string)
    : undefined;
  const chainPem = chainCerts
    ?.map(c => typeof c === "string" ? c : (c?.pem ?? ""))
    .filter(Boolean)
    .join("\n");

  return {
    id: "CERT-" + crypto.randomBytes(8).toString("hex").toUpperCase(),
    format: "pem",
    subject,
    issuer,
    serialNumber,
    notBefore,
    notAfter,
    fingerprint,
    keyUsage,
    extendedKeyUsage,
    san,
    isCA,
    isSelfSigned,
    hasPrivateKey: !!privateKey,
    certPem,
    privateKeyPem,
    chainPem,
    publicKeyAlgorithm: publicKeyBits > 300 ? "EC" : "RSA",
    publicKeyBits,
    signatureAlgorithm: "SHA256withRSA",
    warnings,
    errors,
    daysUntilExpiry,
    expiryStatus,
  };
}

// ─── Import PKCS#12 / PFX ─────────────────────────────────────────────────────

export async function importPKCS12(buffer: Buffer, password: string): Promise<ImportResult> {
  try {
    const { parseP12 } = await import("./cryptoEngine.js");
    const p12Result = await parseP12(buffer, password);
    const certInfo = extractCertInfo(p12Result.certInfo);
    certInfo.format = "pkcs12";
    certInfo.hasPrivateKey = !!p12Result.privateKeyPem;
    certInfo.privateKeyPem = p12Result.privateKeyPem;
    certInfo.certPem = p12Result.certificatePem;
    const result: ImportResult = {
      success: true,
      certificates: [certInfo],
      errors: certInfo.errors,
      warnings: certInfo.warnings,
    };
    // Add CA chain certs if present
    for (const caPem of p12Result.caCertsPem) {
      try {
        const caInfo = extractCertInfo(caPem);
        caInfo.format = "chain";
        result.certificates.push(caInfo);
      } catch {}
    }
    return result;
  } catch (err: any) {
    return { success: false, certificates: [], errors: [`PKCS#12 import failed: ${err.message}`], warnings: [] };
  }
}

// ─── Import PEM ───────────────────────────────────────────────────────────────

export function importPEM(pemContent: string): ImportResult {
  const certificates: ImportedCertificate[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  // Extract all PEM blocks
  const certRegex = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;
  const keyRegex = /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC )?PRIVATE KEY-----/g;
  const encKeyRegex = /-----BEGIN ENCRYPTED PRIVATE KEY-----[\s\S]+?-----END ENCRYPTED PRIVATE KEY-----/g;

  const certMatches = pemContent.match(certRegex) || [];
  const keyMatches = pemContent.match(keyRegex) || [];

  if (certMatches.length === 0) {
    return { success: false, certificates: [], errors: ["No certificates found in PEM data"], warnings: [] };
  }

  const parsedCerts: any[] = [];
  for (const certPem of certMatches) {
    try {
      // parseCertificate imported at top
      const certData = parseCertificate(certPem);
      parsedCerts.push({ ...certData, pem: certPem });
    } catch (err: any) {
      errors.push(`Failed to parse certificate: ${err.message}`);
    }
  }

  let privateKey: crypto.KeyObject | undefined;
  if (keyMatches.length > 0) {
    try {
      privateKey = (crypto.createPrivateKey(keyMatches[0]!) as any) as crypto.KeyObject;
    } catch {
      warnings.push("Private key found but could not be parsed");
    }
  }

  if (parsedCerts.length === 0) {
    return { success: false, certificates: [], errors: [...errors, "No valid certificates parsed"], warnings };
  }

  // First cert is end-entity, rest are chain
  const endEntity = parsedCerts[0];
  const chain = parsedCerts.slice(1);

  const certInfo = extractCertInfo(endEntity, privateKey, chain);
  certInfo.format = "pem";
  certificates.push(certInfo);

  // Also add chain certs as separate entries
  for (const chainCert of chain) {
    const chainInfo = extractCertInfo(chainCert);
    chainInfo.format = "chain";
    certificates.push(chainInfo);
  }

  return {
    success: true,
    certificates,
    errors: [...errors, ...certInfo.errors],
    warnings: [...warnings, ...certInfo.warnings],
  };
}

// ─── Import DER ───────────────────────────────────────────────────────────────

export function importDER(buffer: Buffer): ImportResult {
  try {
    // parseCertificate, derToPem imported at top
    const certPem = derToPem(buffer, "CERTIFICATE");
    const certData = parseCertificate(certPem);
    const certInfo = extractCertInfo({ ...certData, pem: certPem });
    certInfo.format = "der";
    return {
      success: true,
      certificates: [certInfo],
      errors: certInfo.errors,
      warnings: certInfo.warnings,
    };
  } catch (err: any) {
    return {
      success: false,
      certificates: [],
      errors: [`DER import failed: ${err.message}`],
      warnings: [],
    };
  }
}

// ─── Auto-Detect and Import ───────────────────────────────────────────────────

export function importCertificate(
  buffer: Buffer,
  filename: string,
  password?: string,
): ImportResult {
  const ext = filename.toLowerCase().split(".").pop() || "";
  const content = buffer.toString("utf8");

  // Detect format
  if (ext === "p12" || ext === "pfx") {
    // Delegate to async importPKCS12 — importCertificate callers for P12 must use importPKCS12 directly
    return importPKCS12(buffer, password || "") as unknown as ImportResult;
  }

  if (content.includes("-----BEGIN CERTIFICATE-----") || content.includes("-----BEGIN RSA PRIVATE KEY-----")) {
    return importPEM(content);
  }

  if (ext === "der" || ext === "cer") {
    // Try DER first, fall back to PEM
    try {
      return importDER(buffer);
    } catch {
      return importPEM(content);
    }
  }

  // Try all formats
  const pemResult = importPEM(content);
  if (pemResult.success) return pemResult;

  const derResult = importDER(buffer);
  if (derResult.success) return derResult;

  return {
    success: false,
    certificates: [],
    errors: ["Could not detect certificate format. Supported: PEM, DER, PKCS#12/PFX"],
    warnings: [],
  };
}

// ─── Verify Certificate-Key Pair ──────────────────────────────────────────────

export function verifyCertKeyPair(certPem: string, privateKeyPem: string): {
  match: boolean;
  error?: string;
} {
  try {
    const x509 = new crypto.X509Certificate(certPem);
    const privateKey = crypto.createPrivateKey(privateKeyPem);
    const publicKeyFromCert = x509.publicKey;
    const publicKeyFromPrivate = crypto.createPublicKey(privateKey);
    const jwkCert = publicKeyFromCert.export({ format: "jwk" }) as any;
    const jwkPriv = publicKeyFromPrivate.export({ format: "jwk" }) as any;
    const match = jwkCert.n === jwkPriv.n && jwkCert.e === jwkPriv.e;
    return { match };
  } catch (err: any) {
    return { match: false, error: err.message };
  }
}
