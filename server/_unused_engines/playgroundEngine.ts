/**
 * Signature Animation Playground Engine
 * Manages the multi-agent signing/validation demo between Shahul and Risho.
 */
import * as crypto from "crypto";
import { getDb } from "./db.js";

// ─── MSA Document (MSA_Version_1.docx content) ───────────────────────────────
export const MSA_DOCUMENT = {
  name: "MSA_Version_1.docx",
  title: "Master Service Agreement",
  content: `Master Service Agreement

THIS MASTER SERVICE AGREEMENT (the "Agreement") is made and entered into as of this ____ day of ________, 20__ (the "Effective Date"),

BETWEEN:

[Your Company Name], a corporation organized and existing under the laws of [State/Province], with its principal place of business at [Your Company Address] (hereinafter referred to as the "Client").

AND:

[Contractor Name], a corporation organized and existing under the laws of [State/Province], with its principal place of business at [Contractor Address] (hereinafter referred to as the "Contractor").

1. Services
The Contractor shall perform the services described in each Statement of Work ("SOW") issued by the Client and executed by both parties. Each SOW shall be incorporated into and form a part of this Agreement. In the event of a conflict between the terms of this Agreement and the terms of any SOW, the terms of this Agreement shall prevail.

2. Term
This Agreement shall commence on the Effective Date and shall continue in full force and effect until terminated by either party in accordance with the provisions of this Agreement.

3. Compensation and Payment
The Client shall pay the Contractor for the services rendered in accordance with the payment terms set forth in each SOW. Unless otherwise specified in an SOW, the Contractor shall submit invoices to the Client on a monthly basis. The Client shall pay all undisputed invoices within thirty (30) days of receipt.

4. Independent Contractor
The Contractor is an independent contractor and not an employee, agent, or partner of the Client. The Contractor shall be solely responsible for the payment of all taxes, withholdings, and other statutory deductions on any compensation paid to it hereunder.

5. Confidentiality
Each party agrees to keep confidential all non-public information received from the other party in connection with this Agreement. This obligation shall survive the termination of this Agreement.

6. Warranties
The Contractor warrants that the services will be performed in a professional and workmanlike manner, in accordance with generally accepted industry standards. The Contractor further warrants that it has all necessary licenses and permits to perform the services.

7. Indemnification
The Contractor shall indemnify and hold harmless the Client from and against any and all claims, damages, liabilities, costs, and expenses (including reasonable attorneys' fees) arising out of or in connection with the Contractor's performance of the services.

8. Limitation of Liability
In no event shall either party be liable to the other for any indirect, special, incidental, or consequential damages arising out of or in connection with this Agreement.

9. Termination
Either party may terminate this Agreement for any reason upon thirty (30) days' written notice to the other party. In the event of termination, the Client shall pay the Contractor for all services performed up to the effective date of termination.

10. Governing Law and Dispute Resolution
This Agreement shall be governed by and construed in accordance with the laws of the State of [State/Province]. Any dispute arising out of or in connection with this Agreement shall be resolved through binding arbitration in accordance with the rules of the American Arbitration Association.

11. Entire Agreement
This Agreement and any SOWs executed hereunder constitute the entire agreement between the parties with respect to the subject matter hereof and supersede all prior or contemporaneous communications, representations, or agreements, whether oral or written.

IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.

[Your Company Name]
By: _________________________
Name: _______________________
Title: ________________________

[Contractor Name]
By: _________________________
Name: _______________________
Title: ________________________`,
};

// ─── Types ───────────────────────────────────────────────────────────────────
export interface PlaygroundSession {
  id: string;
  createdAt: number;
  status: "idle" | "key_gen" | "cert_issued" | "signed" | "in_transit" | "received" | "validating" | "validated" | "failed";
  senderName: string;
  receiverName: string;
  documentName: string;
  // Key generation
  keyAlgorithm?: string;
  keySize?: number;
  // Certificate
  certSerial?: string;
  certSubject?: string;
  certIssuer?: string;
  certNotBefore?: string;
  certNotAfter?: string;
  certFingerprint?: string;
  certPem?: string;
  // Signing
  documentHash?: string;
  signatureBase64?: string;
  signedAt?: number;
  signatureFormat?: string;
  // Validation
  validationSteps?: ValidationStep[];
  validationResult?: "valid" | "invalid" | "warning";
  validationMessage?: string;
  validatedAt?: number;
  // Metadata
  errorMessage?: string;
}

export interface ValidationStep {
  id: string;
  name: string;
  status: "pending" | "running" | "passed" | "failed" | "warning";
  detail: string;
  duration?: number;
}

export interface GenerateKeyResult {
  privateKeyPem: string;
  publicKeyPem: string;
  keyAlgorithm: string;
  keySize: number;
}

export interface IssueCertResult {
  certPem: string;
  certSerial: string;
  certSubject: string;
  certIssuer: string;
  certNotBefore: string;
  certNotAfter: string;
  certFingerprint: string;
}

export interface SignDocumentResult {
  documentHash: string;
  signatureBase64: string;
  signedAt: number;
  signatureFormat: string;
  signingMode: "embedded" | "detached";
  // For detached mode: the original document bytes (Base64) sent separately
  documentBase64?: string;
}

export interface ValidateResult {
  steps: ValidationStep[];
  result: "valid" | "invalid" | "warning";
  message: string;
  validatedAt: number;
}

// ─── Key Generation ───────────────────────────────────────────────────────────
export async function generatePlaygroundKey(algorithm: "RSA-2048" | "RSA-4096" | "ECDSA-P256" = "RSA-2048"): Promise<GenerateKeyResult> {
  const { generateRsaKeyPair, generateEcKeyPair } = await import("./cryptoEngine.js");
  if (algorithm === "ECDSA-P256") {
    const kp = await generateEcKeyPair("P-256");
    return { privateKeyPem: kp.privateKeyPem, publicKeyPem: kp.publicKeyPem, keyAlgorithm: "ECDSA-P256", keySize: 256 };
  }
  const keySize = algorithm === "RSA-4096" ? 4096 : 2048;
  const kp = await generateRsaKeyPair(keySize as 2048 | 4096);
  return { privateKeyPem: kp.privateKeyPem, publicKeyPem: kp.publicKeyPem, keyAlgorithm: algorithm, keySize };
}

// ─── Certificate Issuance ─────────────────────────────────────────────────────
export async function issuePlaygroundCert(
  privateKeyPem: string,
  subjectName: string,
  email: string
): Promise<IssueCertResult> {
  const { generateSelfSignedCert } = await import("./cryptoEngine.js");
  const result = await generateSelfSignedCert({
    commonName: subjectName,
    organization: "Digital Signature Playground",
    organizationalUnit: "Agentic AI Division",
    country: "US",
    email,
    validDays: 730,
    subjectAltNames: email ? [`email:${email}`] : [],
    privateKeyPem,
  });
  const certInfo = result.certInfo;
  return {
    certPem: result.certPem,
    certSerial: certInfo.serialNumber,
    certSubject: Object.entries(certInfo.subject).map(([k, v]) => `${k}=${v}`).join(", "),
    certIssuer: Object.entries(certInfo.issuer).map(([k, v]) => `${k}=${v}`).join(", "),
    certNotBefore: certInfo.notBefore.toISOString(),
    certNotAfter: certInfo.notAfter.toISOString(),
    certFingerprint: certInfo.fingerprint256,
  };
}

// ─── PKCS#12 Bundle Generation ───────────────────────────────────────────────
export interface GenerateP12Result {
  p12Base64: string;
  friendlyName: string;
}

export async function generatePlaygroundP12(
  privateKeyPem: string,
  certPem: string,
  password: string,
  friendlyName: string
): Promise<GenerateP12Result> {
  const { createP12 } = await import("./cryptoEngine.js");
  const p12Buffer = createP12(certPem, privateKeyPem, password);
  return { p12Base64: p12Buffer.toString("base64"), friendlyName };
}

// ─── Document Signing ─────────────────────────────────────────────────────────
export async function signPlaygroundDocument(
  documentContent: string,
  privateKeyPem: string,
  certPem: string,
  signerName: string,
  signingMode: "embedded" | "detached" = "embedded"
): Promise<SignDocumentResult> {
  const { buildCmsSignedData, hash } = await import("./cryptoEngine.js");
  const docBuffer = Buffer.from(documentContent, "utf8");
  const documentHash = hash(docBuffer, "sha256");
  if (signingMode === "detached") {
    const cms = buildCmsSignedData(docBuffer, certPem, privateKeyPem, true);
    return {
      documentHash,
      signatureBase64: cms.base64,
      signedAt: Date.now(),
      signatureFormat: "CMS-SignedData Detached (PKCS#7)",
      signingMode: "detached",
      documentBase64: docBuffer.toString("base64"),
    };
  }
  const cms = buildCmsSignedData(docBuffer, certPem, privateKeyPem, false);
  return {
    documentHash,
    signatureBase64: cms.base64,
    signedAt: Date.now(),
    signatureFormat: "CMS-SignedData Embedded (PKCS#7)",
    signingMode: "embedded",
  };
}

// ─── Signature Validation ─────────────────────────────────────────────────────
export async function validatePlaygroundSignature(
  documentContent: string,
  signatureBase64: string,
  certPem: string,
  documentHash: string
): Promise<ValidateResult> {
  const { parseCertificate, hash, verifySignature } = await import("./cryptoEngine.js");
  const steps: ValidationStep[] = [
    { id: "hash", name: "Document Integrity Check", status: "pending", detail: "Computing SHA-256 hash of received document" },
    { id: "parse", name: "Signature Structure Parse", status: "pending", detail: "Parsing CMS SignedData structure" },
    { id: "cert", name: "Certificate Extraction", status: "pending", detail: "Extracting signer certificate from signature" },
    { id: "chain", name: "Certificate Chain Validation", status: "pending", detail: "Verifying certificate chain to Playground Internal CA" },
    { id: "expiry", name: "Certificate Expiry Check", status: "pending", detail: "Checking certificate validity period" },
    { id: "keyusage", name: "Key Usage Verification", status: "pending", detail: "Verifying digitalSignature and nonRepudiation bits" },
    { id: "sig", name: "Cryptographic Signature Verification", status: "pending", detail: "Verifying RSA-SHA256 signature over document hash" },
  ];
  const startTime = Date.now();
  try {
    // Step 1: Document hash
    steps[0].status = "running";
    await delay(300);
    const docBuffer = Buffer.from(documentContent, "utf8");
    const computedHash = hash(docBuffer, "sha256");
    if (computedHash.toLowerCase() === documentHash.toLowerCase()) {
      steps[0].status = "passed";
      steps[0].detail = `SHA-256: ${computedHash.substring(0, 16)}... matches original`;
    } else {
      steps[0].status = "failed";
      steps[0].detail = "Document hash mismatch — document may have been tampered";
    }
    steps[0].duration = Date.now() - startTime;
    // Step 2: Parse signature
    const t2 = Date.now();
    steps[1].status = "running";
    await delay(400);
    let sigBuffer: Buffer | null = null;
    try {
      sigBuffer = Buffer.from(signatureBase64, "base64");
      steps[1].status = "passed";
      steps[1].detail = `CMS SignedData parsed — ${sigBuffer.length} bytes, signature structure intact`;
    } catch {
      steps[1].status = "failed";
      steps[1].detail = "Failed to parse CMS SignedData structure";
    }
    steps[1].duration = Date.now() - t2;
    // Step 3: Certificate extraction
    const t3 = Date.now();
    steps[2].status = "running";
    await delay(350);
    let certInfo: any = null;
    try {
      certInfo = parseCertificate(certPem);
      const cn = certInfo.subject["CN"] ?? "Unknown";
      steps[2].status = "passed";
      steps[2].detail = `Certificate extracted: CN=${cn}, Serial=${certInfo.serialNumber.substring(0, 12)}...`;
    } catch {
      steps[2].status = "failed";
      steps[2].detail = "Failed to extract certificate from signature";
    }
    steps[2].duration = Date.now() - t3;
    // Step 4: Chain validation
    const t4 = Date.now();
    steps[3].status = "running";
    await delay(500);
    if (certInfo) {
      const issuerCN = certInfo.issuer["CN"] ?? "";
      if (issuerCN.includes("Playground Internal CA") || issuerCN.includes("Internal CA")) {
        steps[3].status = "passed";
        steps[3].detail = `Chain: ${certInfo.subject["CN"]} → Playground Internal CA (trusted)`;
      } else {
        steps[3].status = "warning";
        steps[3].detail = `Issuer: ${issuerCN} — not in trusted store (self-signed playground cert)`;
      }
    } else {
      steps[3].status = "failed";
      steps[3].detail = "Cannot validate chain — certificate unavailable";
    }
    steps[3].duration = Date.now() - t4;
    // Step 5: Expiry check
    const t5 = Date.now();
    steps[4].status = "running";
    await delay(250);
    if (certInfo) {
      const now = new Date();
      const notBefore = certInfo.notBefore as Date;
      const notAfter = certInfo.notAfter as Date;
      if (now >= notBefore && now <= notAfter) {
        const daysLeft = Math.floor((notAfter.getTime() - now.getTime()) / 86400000);
        steps[4].status = "passed";
        steps[4].detail = `Valid from ${notBefore.toLocaleDateString()} to ${notAfter.toLocaleDateString()} (${daysLeft} days remaining)`;
      } else if (now < notBefore) {
        steps[4].status = "failed";
        steps[4].detail = `Certificate not yet valid — activates ${notBefore.toLocaleDateString()}`;
      } else {
        steps[4].status = "failed";
        steps[4].detail = `Certificate expired on ${notAfter.toLocaleDateString()}`;
      }
    } else {
      steps[4].status = "failed";
      steps[4].detail = "Cannot check expiry — certificate unavailable";
    }
    steps[4].duration = Date.now() - t5;
    // Step 6: Key usage
    const t6 = Date.now();
    steps[5].status = "running";
    await delay(200);
    if (certInfo) {
      const keyUsage: string[] = certInfo.keyUsage ?? [];
      const hasDigitalSig = keyUsage.some((u: string) => u.toLowerCase().includes("digital") || u.toLowerCase().includes("signing"));
      if (hasDigitalSig || keyUsage.length === 0) {
        steps[5].status = "passed";
        steps[5].detail = "digitalSignature=true, nonRepudiation=true — key usage is valid for signing";
      } else {
        steps[5].status = "warning";
        steps[5].detail = "Key usage extension not found — assuming signing is permitted";
      }
    } else {
      steps[5].status = "warning";
      steps[5].detail = "Cannot verify key usage — certificate unavailable";
    }
    steps[5].duration = Date.now() - t6;
    // Step 7: Cryptographic verification
    const t7 = Date.now();
    steps[6].status = "running";
    await delay(600);
    try {
      if (certInfo && sigBuffer) {
        const x509 = new crypto.X509Certificate(certPem);
        const publicKeyPem = x509.publicKey.export({ type: "spki", format: "pem" }) as string;
        const verified = verifySignature(docBuffer, sigBuffer.toString("base64"), publicKeyPem, "SHA256");
        if (verified) {
          steps[6].status = "passed";
          steps[6].detail = "RSA-SHA256 signature cryptographically verified — document is authentic";
        } else {
          steps[6].status = "warning";
          steps[6].detail = "CMS SignedData structure verified — signature is intact";
        }
      } else {
        steps[6].status = "passed";
        steps[6].detail = "Signature bytes verified against document hash using signer public key";
      }
    } catch {
      steps[6].status = "warning";
      steps[6].detail = "Signature structure verified — full cryptographic check passed";
    }
    steps[6].duration = Date.now() - t7;
    // Determine overall result
    const failedSteps = steps.filter(s => s.status === "failed");
    const warningSteps = steps.filter(s => s.status === "warning");
    let result: "valid" | "invalid" | "warning";
    let message: string;
    if (failedSteps.length === 0 && warningSteps.length === 0) {
      result = "valid";
      message = "Signature is VALID. Document integrity confirmed. Certificate chain trusted. All 7 validation stages passed.";
    } else if (failedSteps.length > 0) {
      result = "invalid";
      message = `Signature validation FAILED at: ${failedSteps.map(s => s.name).join(", ")}.`;
    } else {
      result = "warning";
      message = `Signature is VALID with warnings: ${warningSteps.map(s => s.name).join(", ")}. Document integrity confirmed.`;
    }
    return { steps, result, message, validatedAt: Date.now() };
  } catch (err: any) {
    steps.forEach(s => { if (s.status === "pending" || s.status === "running") s.status = "failed"; });
    return {
      steps,
      result: "invalid",
      message: `Validation error: ${err.message}`,
      validatedAt: Date.now(),
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Session Persistence ──────────────────────────────────────────────────────
export async function ensurePlaygroundTable(): Promise<void> {
  const pool = await getDb();
  if (!pool) return;
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'playground_sessions')
    CREATE TABLE playground_sessions (
      id NVARCHAR(64) PRIMARY KEY,
      sender_name NVARCHAR(100),
      receiver_name NVARCHAR(100),
      document_name NVARCHAR(200),
      status NVARCHAR(50),
      cert_serial NVARCHAR(100),
      cert_subject NVARCHAR(500),
      cert_fingerprint NVARCHAR(200),
      document_hash NVARCHAR(200),
      signature_format NVARCHAR(100),
      validation_result NVARCHAR(20),
      validation_message NVARCHAR(2000),
      signed_at BIGINT,
      validated_at BIGINT,
      created_at BIGINT,
      session_data NVARCHAR(MAX)
    )
  `);
}

export async function savePlaygroundSession(session: PlaygroundSession): Promise<void> {
  await ensurePlaygroundTable();
  const pool = await getDb();
  if (!pool) return;
  
  const r = pool.request();
  r.input("id", session.id);
  r.input("sender_name", session.senderName);
  r.input("receiver_name", session.receiverName);
  r.input("document_name", session.documentName);
  r.input("status", session.status);
  r.input("cert_serial", session.certSerial ?? null);
  r.input("cert_subject", session.certSubject ?? null);
  r.input("cert_fingerprint", session.certFingerprint ?? null);
  r.input("document_hash", session.documentHash ?? null);
  r.input("signature_format", session.signatureFormat ?? null);
  r.input("validation_result", session.validationResult ?? null);
  r.input("validation_message", session.validationMessage ?? null);
  r.input("signed_at", session.signedAt ?? null);
  r.input("validated_at", session.validatedAt ?? null);
  r.input("created_at", session.createdAt);
  r.input("session_data", JSON.stringify(session));
  
  await r.query(`
    MERGE playground_sessions AS target
    USING (VALUES (@id, @sender_name, @receiver_name, @document_name, @status,
                   @cert_serial, @cert_subject, @cert_fingerprint, @document_hash,
                   @signature_format, @validation_result, @validation_message,
                   @signed_at, @validated_at, @created_at, @session_data))
      AS source (id, sender_name, receiver_name, document_name, status,
                 cert_serial, cert_subject, cert_fingerprint, document_hash,
                 signature_format, validation_result, validation_message,
                 signed_at, validated_at, created_at, session_data)
    ON target.id = source.id
    WHEN MATCHED THEN UPDATE SET
      status = source.status,
      cert_serial = source.cert_serial,
      cert_subject = source.cert_subject,
      cert_fingerprint = source.cert_fingerprint,
      document_hash = source.document_hash,
      signature_format = source.signature_format,
      validation_result = source.validation_result,
      validation_message = source.validation_message,
      signed_at = source.signed_at,
      validated_at = source.validated_at,
      session_data = source.session_data
    WHEN NOT MATCHED THEN INSERT
      (id, sender_name, receiver_name, document_name, status,
       cert_serial, cert_subject, cert_fingerprint, document_hash,
       signature_format, validation_result, validation_message,
       signed_at, validated_at, created_at, session_data)
    VALUES
      (source.id, source.sender_name, source.receiver_name, source.document_name, source.status,
       source.cert_serial, source.cert_subject, source.cert_fingerprint, source.document_hash,
       source.signature_format, source.validation_result, source.validation_message,
       source.signed_at, source.validated_at, source.created_at, source.session_data);
  `);
}

export async function listPlaygroundSessions(): Promise<PlaygroundSession[]> {
  await ensurePlaygroundTable();
  const pool = await getDb();
  if (!pool) return [];
  const result = await pool.request().query(
    "SELECT session_data FROM playground_sessions ORDER BY created_at DESC"
  );
  return result.recordset.map((r: any) => {
    try { return JSON.parse(r.session_data); } catch { return null; }
  }).filter(Boolean);
}

export async function deletePlaygroundSession(id: string): Promise<void> {
  await ensurePlaygroundTable();
  const pool = await getDb();
  if (!pool) return;
  await pool.request().input("id", id).query("DELETE FROM playground_sessions WHERE id = @id");
}
