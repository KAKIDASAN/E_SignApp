/**
 * Signature Inspection Service
 * Deep-inspection layer on top of the validation orchestrator.
 * Returns a rich InspectionReport with per-signer details, rejection reasons,
 * RFC 3161 timestamp info, signing messages, and document integrity comparison.
 *
 * Supports: OOXML (Word .docx), CAdES/PAdES (PDF), XMLDSig/XAdES
 */

import crypto from "crypto";
import { runValidation, SignatureValidationResult } from "./validationOrchestrator.js";

// ── Public types ──────────────────────────────────────────────────────────────

export type SignerStatus = "valid" | "invalid" | "warning";
export type SignatureType = "OOXML" | "CAdES" | "PAdES" | "XMLDSig" | "XAdES" | "Unknown";
export type RejectionReason =
  | "document_modified"
  | "certificate_expired"
  | "certificate_revoked"
  | "unknown_signer"
  | "invalid_timestamp"
  | "untrusted_chain"
  | "other";

export interface InspectionCertificate {
  subject: string;
  subjectCN: string | null;
  subjectO: string | null;
  subjectOU: string | null;
  subjectC: string | null;
  subjectST: string | null;
  subjectL: string | null;
  issuer: string;
  issuerCN: string | null;
  issuerO: string | null;
  serialNumber: string | null;
  thumbprint: string | null;       // SHA-256 hex
  validFrom: string | null;
  validTo: string | null;
  chainStatus: "trusted" | "untrusted" | "self-signed" | "expired" | "unknown";
  keyUsage: string[];
  extKeyUsage: string[];
  sigAlgorithm: string | null;
  keySize: number | null;
  email: string | null;
}

export interface InspectionTimestamp {
  present: boolean;
  tsa: string | null;
  time: string | null;
  valid: boolean;
  hashAlgorithm: string | null;
}

export interface InspectionSigner {
  index: number;                    // 1-based signing order
  signerName: string | null;
  signerCN: string | null;
  organization: string | null;
  email: string | null;
  signingTime: string | null;
  status: SignerStatus;
  signatureType: SignatureType;
  // Section 3: certificate details
  certificate: InspectionCertificate;
  // Section 4: message / comment
  signingReason: string | null;
  signingLocation: string | null;
  signingContact: string | null;
  customMessage: string | null;
  // Section 5: rejection details
  rejectionReasons: RejectionReason[];
  rejectionMessage: string | null;
  // Section 6: timestamp
  timestamp: InspectionTimestamp;
  // Section 7: integrity
  integrityValid: boolean;
  integrityError: string | null;
  // Raw score
  score: number;
}

export interface InspectionReport {
  // Section 1: document summary
  filename: string;
  documentHash: string;             // SHA-256 of the uploaded file
  currentHash: string;              // same as documentHash (computed now)
  totalSignatures: number;
  overallStatus: SignerStatus;
  overallScore: number;
  summary: string;
  validatedAt: string;
  // Section 2+: per-signer details
  signers: InspectionSigner[];
  warnings: string[];
  errors: string[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function sha256hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/** Determine the signature type from file extension and validation result */
function detectSignatureType(filename: string, _sig: SignatureValidationResult): SignatureType {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".docx") || lower.endsWith(".docm") || lower.endsWith(".dotx")) return "OOXML";
  if (lower.endsWith(".pdf")) {
    // CAdES embedded in PDF = PAdES
    return "PAdES";
  }
  if (lower.endsWith(".xml")) return "XMLDSig";
  if (lower.endsWith(".p7s") || lower.endsWith(".p7m")) return "CAdES";
  return "Unknown";
}

/** Map validation result fields to a structured InspectionCertificate */
function buildCertificate(sig: SignatureValidationResult): InspectionCertificate {
  // Parse subject/issuer strings like "CN=John Doe, O=Acme, C=US"
  function parseRDN(dn: string | null): Record<string, string> {
    if (!dn) return {};
    const result: Record<string, string> = {};
    // Split on ", " but not on commas inside values
    const parts = dn.split(/,\s*(?=[A-Z]+=)/);
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq > 0) {
        result[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim();
      }
    }
    return result;
  }

  const subjRdn = parseRDN(sig.signerName ?? null);
  const issuerRdn = parseRDN(sig.issuerName ?? null);

  // Determine chain status
  let chainStatus: InspectionCertificate["chainStatus"] = "unknown";
  if (sig.certExpired) chainStatus = "expired";
  else if (sig.certTrusted) chainStatus = "trusted";
  else if (!sig.certTrusted && sig.signerName === sig.issuerName) chainStatus = "self-signed";
  else chainStatus = "untrusted";

  return {
    subject: sig.signerName ?? "",
    subjectCN: subjRdn["CN"] ?? sig.signerName ?? null,
    subjectO: subjRdn["O"] ?? sig.signerOrg ?? null,
    subjectOU: subjRdn["OU"] ?? null,
    subjectC: subjRdn["C"] ?? null,
    subjectST: subjRdn["ST"] ?? null,
    subjectL: subjRdn["L"] ?? null,
    issuer: sig.issuerName ?? "",
    issuerCN: issuerRdn["CN"] ?? sig.issuerName ?? null,
    issuerO: issuerRdn["O"] ?? sig.issuerOrg ?? null,
    serialNumber: sig.serialNumber ?? null,
    thumbprint: sig.fingerprint ?? null,
    validFrom: sig.validFrom ?? null,
    validTo: sig.validTo ?? null,
    chainStatus,
    keyUsage: [],
    extKeyUsage: [],
    sigAlgorithm: sig.sigAlgorithm ?? null,
    keySize: sig.keySize ?? null,
    email: sig.signerEmail ?? null,
  };
}

/** Determine signer status from validation result */
function computeSignerStatus(sig: SignatureValidationResult): SignerStatus {
  if (!sig.integrityValid || sig.certExpired) return "invalid";
  if (!sig.certTrusted || !sig.timestampPresent || sig.ocspStatus === "revoked") return "warning";
  return "valid";
}

/** Map validation issues to structured rejection reasons */
function buildRejectionReasons(sig: SignatureValidationResult): {
  reasons: RejectionReason[];
  message: string | null;
} {
  const reasons: RejectionReason[] = [];
  const messages: string[] = [];

  if (!sig.integrityValid) {
    reasons.push("document_modified");
    messages.push(sig.integrityError ?? "Document has been modified after signing");
  }
  if (sig.certExpired) {
    reasons.push("certificate_expired");
    messages.push(`Certificate expired on ${sig.validTo ?? "unknown date"}`);
  }
  if (sig.ocspStatus === "revoked") {
    reasons.push("certificate_revoked");
    messages.push("Certificate has been revoked by the issuing CA");
  }
  if (!sig.signerName && !sig.serialNumber) {
    reasons.push("unknown_signer");
    messages.push("Signer identity could not be determined from the certificate");
  }
  if (sig.timestampPresent && !sig.timestampValid) {
    reasons.push("invalid_timestamp");
    messages.push("RFC 3161 timestamp is present but failed validation");
  }
  if (!sig.certTrusted && reasons.length === 0) {
    reasons.push("untrusted_chain");
    messages.push("Certificate chain is not trusted (self-signed or unknown CA)");
  }

  return {
    reasons,
    message: messages.length > 0 ? messages.join("; ") : null,
  };
}

/** Build the full InspectionSigner from a SignatureValidationResult */
function buildInspectionSigner(
  sig: SignatureValidationResult,
  index: number,
  filename: string
): InspectionSigner {
  const status = computeSignerStatus(sig);
  const cert = buildCertificate(sig);
  const { reasons, message: rejectionMessage } = buildRejectionReasons(sig);
  const signatureType = detectSignatureType(filename, sig);

  return {
    index,
    signerName: sig.signerName ?? null,
    signerCN: cert.subjectCN,
    organization: sig.signerOrg ?? cert.subjectO ?? null,
    email: sig.signerEmail ?? cert.email ?? null,
    signingTime: sig.timestampTime ?? null,
    status,
    signatureType,
    certificate: cert,
    // Section 4: message/comment — not stored in ValidationReport, set to null
    // (could be extended by parsing SignatureProperties in the future)
    signingReason: null,
    signingLocation: null,
    signingContact: null,
    customMessage: null,
    // Section 5: rejection
    rejectionReasons: reasons,
    rejectionMessage,
    // Section 6: timestamp
    timestamp: {
      present: sig.timestampPresent,
      tsa: sig.tsaName ?? null,
      time: sig.timestampTime ?? null,
      valid: sig.timestampValid,
      hashAlgorithm: null,
    },
    // Section 7: integrity
    integrityValid: sig.integrityValid,
    integrityError: sig.integrityError ?? null,
    score: sig.score,
  };
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Inspect all signatures in a document and return a rich InspectionReport.
 * Accepts PDF, DOCX, or any format supported by the validation orchestrator.
 */
export async function inspectDocument(
  fileBuffer: Buffer,
  filename: string
): Promise<InspectionReport> {
  const documentHash = sha256hex(fileBuffer);
  const validatedAt = new Date().toISOString();

  // Run the full validation pipeline
  const report = await runValidation(fileBuffer, filename);

  // Map each SignatureValidationResult to an InspectionSigner
  const signers: InspectionSigner[] = report.signatures.map((sig, i) =>
    buildInspectionSigner(sig, i + 1, filename)
  );

  // Compute overall status
  let overallStatus: SignerStatus = "valid";
  if (signers.some((s) => s.status === "invalid")) overallStatus = "invalid";
  else if (signers.some((s) => s.status === "warning")) overallStatus = "warning";
  else if (signers.length === 0) overallStatus = "invalid";

  return {
    filename,
    documentHash,
    currentHash: documentHash,
    totalSignatures: signers.length,
    overallStatus,
    overallScore: report.overallScore,
    summary: report.summary,
    validatedAt,
    signers,
    warnings: report.warnings,
    errors: report.errors,
  };
}
