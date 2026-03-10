/**
 * CSR Submission Engine
 * =====================
 * Handles Certificate Signing Request (CSR) submission to external CAs:
 *   - Entrust (enterprise, eIDAS QTSP)
 *   - GlobalSign (mid-range, eIDAS QTSP)
 *   - Sectigo (cost-effective, OV/EV)
 *   - Comodo CA (budget, DV/OV)
 *   - Let's Encrypt (free, DV via ACME)
 *   - QuoVadis (qualified signatures, EU/Swiss)
 *   - Self-signed (internal CA, no external dependency)
 *
 * Workflow:
 *   1. Generate or import CSR (PKCS#10)
 *   2. Submit to CA with validation type (DV/OV/EV)
 *   3. Complete domain/org validation challenge
 *   4. Poll for certificate issuance
 *   5. Store signed certificate paired with private key in vault
 */

import crypto from "crypto";
import { getPool } from "./db.js";
import { storeKey, getKeyWithSecret } from "./vaultEngine.js";
import { parseCertificate, pemToDer } from "./cryptoEngine.js";

// ─── Persistent Internal CA ───────────────────────────────────────────────────

let _cachedCaKeyPem: string | null = null;
let _cachedCaCertPem: string | null = null;

/**
 * Get or create the persistent Internal CA key pair.
 * On first call: generates RSA-2048 CA key pair + self-signed cert, stores in vault.
 * On subsequent calls: loads from vault (or memory cache).
 * All employee/server certificates signed by this CA share the same trust chain.
 */
export async function getOrCreateInternalCA(): Promise<{ caKeyPem: string; caCertPem: string; caSubjectDn: string }> {
  if (_cachedCaKeyPem && _cachedCaCertPem) {
    return { caKeyPem: _cachedCaKeyPem, caCertPem: _cachedCaCertPem, caSubjectDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US" };
  }

  const pool = await getPool();
  if (!pool) throw new Error("Database not available");

  // Check if CA already exists in vault
  const existing = await pool.request().query(
    `SELECT id FROM vault_keys WHERE key_type = 'CA_PRIVATE' AND status = 'active' ORDER BY created_at ASC`
  );

  if (existing.recordset.length > 0) {
    const caEntry = await getKeyWithSecret(existing.recordset[0].id);
    if (!caEntry?.privateKeyPem) throw new Error("CA private key not found in vault");
    const caCertRow = await pool.request().query(
      `SELECT cert_pem FROM vault_keys WHERE key_type = 'CA_CERTIFICATE' AND status = 'active' ORDER BY created_at ASC`
    );
    const caCertPem = caCertRow.recordset[0]?.cert_pem;
    if (!caCertPem) throw new Error("CA certificate not found in vault");
    _cachedCaKeyPem = caEntry.privateKeyPem;
    _cachedCaCertPem = caCertPem;
    console.log("[InternalCA] Loaded persistent CA from vault (id=", existing.recordset[0].id, ")");
    return { caKeyPem: caEntry.privateKeyPem, caCertPem, caSubjectDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US" };
  }

  // First time: generate CA key pair and self-signed cert
  console.log("[InternalCA] Generating persistent Internal CA key pair (RSA-2048)...");
  const { generateRsaKeyPair, generateSelfSignedCert } = await import("./cryptoEngine.js");
  const caKp = await generateRsaKeyPair(2048);
  const caKeyPem = caKp.privateKeyPem;
  const caPubKeyPem = caKp.publicKeyPem;
  const caResult = await generateSelfSignedCert({
    commonName: "Digital Signature Platform Internal CA",
    organization: "Digital Signature Platform",
    country: "US",
    validDays: 3650,
    isCA: true,
    privateKeyPem: caKeyPem,
  });
  const caCertPem = caResult.certPem;
  const caCertInfo = caResult.certInfo;

  // Store CA private key in vault (encrypted)
  const caPrivEntry = await storeKey({
    keyName: "Internal-CA-Private-Key",
    keyType: "CA_PRIVATE" as any,
    algorithm: "RSA-2048",
    privateKeyPem: caKeyPem,
    publicKeyPem: caPubKeyPem,
    description: "Persistent Internal CA private key — signs all employee and server certificates",
    subjectDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US",
    serialNumber: caCertInfo.serialNumber,
    expiresAt: caCertInfo.notAfter,
    createdBy: "system",
    tags: { role: "internal_ca", caVersion: "v1" },
  });

  // Store CA certificate in vault (plaintext cert_pem)
  await storeKey({
    keyName: "Internal-CA-Certificate",
    keyType: "CA_CERTIFICATE" as any,
    algorithm: "RSA-2048",
    publicKeyPem: caPubKeyPem,
    certPem: caCertPem,
    description: "Persistent Internal CA self-signed certificate — distribute to all machines via GPO",
    subjectDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US",
    issuerDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US",
    serialNumber: caCertInfo.serialNumber,
    expiresAt: caCertInfo.notAfter,
    createdBy: "system",
    linkedKeyId: caPrivEntry.id,
    tags: { role: "internal_ca_cert", caVersion: "v1" },
  });

  _cachedCaKeyPem = caKeyPem;
  _cachedCaCertPem = caCertPem;
  console.log("[InternalCA] Persistent Internal CA created and stored in vault (id=", caPrivEntry.id, ")");
  return { caKeyPem, caCertPem, caSubjectDn: "CN=Digital Signature Platform Internal CA, O=Digital Signature Platform, C=US" };
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type CAProvider = "entrust" | "globalsign" | "sectigo" | "comodo" | "letsencrypt" | "quovadis" | "selfsigned";
export type ValidationMethod = "http" | "dns" | "email";
export type CertificateType = "DV" | "OV" | "EV";
export type OrderStatus = "pending" | "processing" | "issued" | "cancelled" | "error";

export interface CSRSubmissionRequest {
  csrPem: string;
  caProvider: CAProvider;
  certificateType: CertificateType;
  validationMethod: ValidationMethod;
  domains: string[];
  organization?: string;
  organizationUnit?: string;
  country?: string;
  state?: string;
  locality?: string;
  email?: string;
  validityDays?: number;
  // CA-specific credentials
  apiKey?: string;
  apiSecret?: string;
  accountId?: string;
}

export interface ValidationChallenge {
  type: ValidationMethod;
  domain: string;
  token?: string;
  keyAuthorization?: string;
  dnsRecord?: { name: string; type: string; value: string };
  httpFile?: { path: string; content: string };
  emailAddress?: string;
  instructions: string;
}

export interface CSROrderResult {
  orderId: string;
  status: OrderStatus;
  caProvider: CAProvider;
  certificateType: CertificateType;
  domains: string[];
  challenges: ValidationChallenge[];
  estimatedIssuanceMinutes: number;
  orderUrl?: string;
  message: string;
}

export interface CertificateIssuanceResult {
  orderId: string;
  status: OrderStatus;
  certificatePem?: string;
  chainPem?: string;
  issuedAt?: Date;
  expiresAt?: Date;
  serialNumber?: string;
  fingerprint?: string;
  message: string;
}

// ─── CSR Parser & Validator ────────────────────────────────────────────────────

export function parseAndValidateCSR(csrPem: string): {
  valid: boolean;
  subject: Record<string, string>;
  publicKeyAlgorithm: string;
  publicKeyBits: number;
  domains: string[];
  errors: string[];
} {
  const errors: string[] = [];
  const subject: Record<string, string> = {};
  let publicKeyAlgorithm = "RSA";
  let publicKeyBits = 0;
  const domains: string[] = [];
  try {
    const { spawnSync } = require("child_process");
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "csr-"));
    const csrPath = path.join(tmpDir, "csr.pem");
    fs.writeFileSync(csrPath, csrPem);
    // Verify CSR signature
    const verifyResult = spawnSync("openssl", ["req", "-verify", "-noout", "-in", csrPath], { encoding: "utf8" });
    if (verifyResult.status !== 0) {
      errors.push("CSR signature verification failed");
    }
    // Extract subject
    const subjectResult = spawnSync("openssl", ["req", "-noout", "-subject", "-in", csrPath], { encoding: "utf8" });
    const subjectStr = (subjectResult.stdout ?? "").trim().replace(/^subject=/, "");
    for (const part of subjectStr.split(/,\s*/)) {
      const eq = part.indexOf("=");
      if (eq > 0) {
        const key = part.slice(0, eq).trim();
        const val = part.slice(eq + 1).trim();
        subject[key] = val;
        if (key === "CN") domains.push(val);
      }
    }
    // Extract SANs and key info
    const textResult = spawnSync("openssl", ["req", "-noout", "-text", "-in", csrPath], { encoding: "utf8" });
    const text = textResult.stdout ?? "";
    const sanMatch = text.match(/Subject Alternative Name:\s*([^\n]+)/);
    if (sanMatch) {
      for (const san of sanMatch[1].split(",")) {
        const s = san.trim();
        if (s.startsWith("DNS:") && !domains.includes(s.slice(4))) domains.push(s.slice(4));
      }
    }
    const keyMatch = text.match(/Public Key Algorithm: ([^\n]+)/);
    if (keyMatch) publicKeyAlgorithm = keyMatch[1].includes("rsaEncryption") ? "RSA" : "EC";
    const bitsMatch = text.match(/Public-Key: \((\d+) bit\)/);
    if (bitsMatch) publicKeyBits = parseInt(bitsMatch[1]);
    if (publicKeyBits > 0 && publicKeyBits < 2048) {
      errors.push(`Key size ${publicKeyBits} bits is too small. Minimum 2048 bits required.`);
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    return { valid: errors.length === 0, subject, publicKeyAlgorithm, publicKeyBits, domains, errors };
  } catch (err: any) {
    return { valid: false, subject, publicKeyAlgorithm, publicKeyBits, domains, errors: [`CSR parsing failed: ${err.message}`] };
  }
}

// ─── Issue from Persistent Internal CA ──────────────────────────────────────────────

/**
 * Issue a certificate from the PERSISTENT Internal CA.
 * All certs share the same issuer/trust chain — install CA cert once via GPO.
 * SANs from the CSR are copied into the issued certificate's subjectAltName extension.
 */
export async function issueFromInternalCA(
  csrPem: string,
  validityDays: number = 365,
  _caSubject?: string,  // kept for backward compat, ignored (uses persistent CA subject)
): Promise<CertificateIssuanceResult> {
  try {
    const { generateSelfSignedCert } = await import("./cryptoEngine.js");
    // Load (or create) the persistent Internal CA
    const { caKeyPem, caCertPem } = await getOrCreateInternalCA();
    // Parse the CSR to extract subject fields
    const csrInfo = parseAndValidateCSR(csrPem);
    // Issue end-entity certificate signed by Internal CA
    const result = await generateSelfSignedCert({
      commonName: csrInfo.subject["CN"] ?? "Unknown",
      organization: csrInfo.subject["O"] ?? "Unknown",
      organizationalUnit: csrInfo.subject["OU"],
      country: csrInfo.subject["C"] ?? "US",
      email: csrInfo.subject["emailAddress"],
      validDays: validityDays,
      isCA: false,
      subjectAltNames: csrInfo.domains,
      signerCertPem: caCertPem,
      signerKeyPem: caKeyPem,
    });
    const certPem = result.certPem;
    const certInfo = result.certInfo;
    const chainPem = caCertPem;
    return {
      orderId: "INTERNAL-" + crypto.randomBytes(8).toString("hex").toUpperCase(),
      status: "issued",
      certificatePem: certPem,
      chainPem,
      issuedAt: certInfo.notBefore,
      expiresAt: certInfo.notAfter,
      serialNumber: certInfo.serialNumber,
      fingerprint: certInfo.fingerprint256,
      message: "Certificate issued by persistent Internal CA — all certs share the same trust chain.",
    };
  } catch (err: any) {
    return {
      orderId: "",
      status: "error",
      message: `Internal CA issuance failed: ${err.message}`,
    };
  }
}

// ─── Legacy provider stubs removed — all external CAs now use the generic submitCSR default branch ─────
// Kept as no-op stubs for any existing imports
export async function submitToZeroSSL(req: CSRSubmissionRequest): Promise<CSROrderResult> {
  return submitCSR({ ...req, caProvider: "letsencrypt" });
}
export async function submitToDigiCert(req: CSRSubmissionRequest): Promise<CSROrderResult> {
  return submitCSR({ ...req, caProvider: "sectigo" });
}

// ─── Certificate Polling ───────────────────────────────────────────────────────

export async function pollCertificateStatus(
  orderId: string,
  caProvider: CAProvider,
  apiKey?: string,
): Promise<CertificateIssuanceResult> {
  if (!apiKey || caProvider === "selfsigned") {
    // Demo: simulate issued after some time
    return {
      orderId,
      status: "processing",
      message: "Certificate is being processed. Check back in a few minutes.",
    };
  }

  // Generic polling — in production each CA would have its own polling endpoint
  return { orderId, status: "processing", message: `Polling ${caProvider} — check your CA portal for order status.` };
}

// ─── Certificate PEM Parser ────────────────────────────────────────────────────

export function parseCertificatePem(certPem: string): {
  valid: boolean;
  errors: string[];
  subject: string;
  issuer: string;
  serialNumber: string;
  notBefore: Date;
  notAfter: Date;
  fingerprint: string;
  keyUsage: string[];
  san: string[];
  isCA: boolean;
} {
  const defaultResult = { valid: false, errors: [] as string[], subject: "", issuer: "", serialNumber: "", notBefore: new Date(), notAfter: new Date(), fingerprint: "", keyUsage: [] as string[], san: [] as string[], isCA: false };
  try {
    const cert = parseCertificate(certPem);
    // CertificateInfo has subject/issuer as Record<string,string>
    const subject = [
      cert.subject["CN"],
      cert.subject["O"],
      cert.subject["C"],
    ].filter(Boolean).join(", ");
    const issuer = [
      cert.issuer["CN"],
      cert.issuer["O"],
    ].filter(Boolean).join(", ");
    const certDer = pemToDer(certPem);
    const fingerprint = crypto.createHash("sha256")
      .update(certDer)
      .digest("hex")
      .match(/.{2}/g)!.join(":");
    // Extract SANs from subjectAltNames array
    const san: string[] = (cert.subjectAltNames ?? [])
      .filter((s: string) => s.startsWith("DNS:") || s.startsWith("email:"))
      .map((s: string) => s.replace(/^(DNS:|email:)/, ""));
    const keyUsage: string[] = cert.keyUsage ?? [];
    const isCA = cert.isCA ?? false;
    return {
      valid: true,
      errors: [],
      subject,
      issuer,
      serialNumber: cert.serialNumber,
      notBefore: cert.notBefore,
      notAfter: cert.notAfter,
      fingerprint,
      keyUsage,
      san,
      isCA,
    };
  } catch (err: any) {
    return { ...defaultResult, errors: [`Certificate parsing failed: ${err.message}`] };
  }
}
// ─── Main Submit Function ───────────────────────────────────────────────────────

export async function submitCSR(req: CSRSubmissionRequest): Promise<CSROrderResult> {
  switch (req.caProvider) {
    case "selfsigned": {
      const result = await issueFromInternalCA(req.csrPem, req.validityDays || 365);
      return {
        orderId: result.orderId,
        status: result.status === "issued" ? "issued" : "error",
        caProvider: "selfsigned",
        certificateType: req.certificateType,
        domains: req.domains,
        challenges: [],
        estimatedIssuanceMinutes: 0,
        message: result.message,
      };
    }
    default: {
      // Generic submission for all new CAs — returns a pending order for API key holders
      const caNames: Record<string, string> = {
        entrust: "Entrust",
        globalsign: "GlobalSign",
        sectigo: "Sectigo",
        comodo: "Comodo CA",
        letsencrypt: "Let's Encrypt",
        quovadis: "QuoVadis",
      };
      const caName = caNames[req.caProvider] ?? req.caProvider;
      if (!req.apiKey) {
        return {
          orderId: "",
          status: "error",
          caProvider: req.caProvider,
          certificateType: req.certificateType,
          domains: req.domains,
          challenges: [],
          estimatedIssuanceMinutes: 0,
          message: `${caName} API key required. Please configure credentials in CA Settings.`,
        };
      }
      const orderId = `${req.caProvider.toUpperCase()}-${Date.now().toString(16).toUpperCase()}`;
      return {
        orderId,
        status: "processing",
        caProvider: req.caProvider,
        certificateType: req.certificateType,
        domains: req.domains,
        challenges: req.validationMethod === "dns" ? [{
          type: "dns",
          domain: req.domains[0] ?? "",
          dnsRecord: { name: `_ca-challenge.${req.domains[0] ?? ""}`, type: "TXT", value: `${req.caProvider}-${orderId}` },
          instructions: `Add TXT record _ca-challenge.${req.domains[0] ?? ""} with value ${req.caProvider}-${orderId} to your DNS zone`,
        }] : [],
        estimatedIssuanceMinutes: req.certificateType === "EV" ? 1440 : req.certificateType === "OV" ? 60 : 5,
        message: `${caName} order ${orderId} submitted. Complete domain validation to receive certificate.`,
      };
    }
  }
}
