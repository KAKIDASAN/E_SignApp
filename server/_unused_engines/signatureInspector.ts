/**
 * Signature Inspector
 * ─────────────────────────────────────────────────────────────────────────────
 * Delegates ALL document and signature analysis to the Azure OpenAI engine.
 * No node-forge dependency. Uses Node.js built-in crypto for hashing only.
 *
 * Supports: PDF, DOCX, XLSX, PPTX, XML, EML, P7S, P12, PFX, DWG, DGN, images
 */

import crypto from "crypto";
import {
  aiInspectSignedDocument,
  aiValidateSignature,
  aiAnalyzeP12,
  aiAnalyzeSMIME,
  aiAssessCompliance,
  aiDetectAnomalies,
  getAICallLog,
  type AIDocumentInspection,
  type AIValidationResult,
  type AIP12Analysis,
  type AISMIMEAnalysis,
  type AIComplianceAssessment,
  type AIAnomalyReport,
} from "./azureAIEngine.js";

// ─── Public Types (re-exported for consumers) ─────────────────────────────────

export type {
  AIDocumentInspection as SignatureInspectionResult,
  AIValidationResult as SignatureValidationResult,
  AIP12Analysis as P12InspectionResult,
  AISMIMEAnalysis as SMIMEInspectionResult,
  AIComplianceAssessment as ComplianceAssessmentResult,
  AIAnomalyReport as AnomalyDetectionResult,
};

// ─── MIME Type Detection ──────────────────────────────────────────────────────

export function detectMimeType(fileName: string, data?: Buffer): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const mimeMap: Record<string, string> = {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    doc: "application/msword",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xls: "application/vnd.ms-excel",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ppt: "application/vnd.ms-powerpoint",
    xml: "application/xml",
    eml: "message/rfc822",
    p7s: "application/pkcs7-signature",
    p7m: "application/pkcs7-mime",
    p12: "application/x-pkcs12",
    pfx: "application/x-pkcs12",
    pem: "application/x-pem-file",
    cer: "application/x-x509-ca-cert",
    crt: "application/x-x509-ca-cert",
    der: "application/x-x509-ca-cert",
    csr: "application/pkcs10",
    dwg: "image/vnd.dwg",
    dgn: "application/octet-stream",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    tiff: "image/tiff",
    zip: "application/zip",
    json: "application/json",
  };

  // Magic byte detection for common formats
  if (data && data.length >= 4) {
    const magic = data.slice(0, 4).toString("hex");
    if (magic === "25504446") return "application/pdf"; // %PDF
    if (magic.startsWith("504b0304")) {
      // ZIP-based: DOCX, XLSX, PPTX
      if (ext === "docx") return mimeMap.docx;
      if (ext === "xlsx") return mimeMap.xlsx;
      if (ext === "pptx") return mimeMap.pptx;
      return "application/zip";
    }
    if (magic.startsWith("d0cf11e0")) return "application/msword"; // OLE compound
  }

  return mimeMap[ext] ?? "application/octet-stream";
}

// ─── Main Inspection Entry Point ──────────────────────────────────────────────

export async function inspectSignedDocument(
  data: Buffer,
  fileName: string,
  options?: {
    runAnomalyDetection?: boolean;
    runComplianceAssessment?: boolean;
    expectedSigner?: string;
    expectedCA?: string;
  }
): Promise<AIDocumentInspection & {
  anomalyReport?: AIAnomalyReport;
  complianceAssessment?: AIComplianceAssessment;
}> {
  const mimeType = detectMimeType(fileName, data);

  // Core inspection via Azure OpenAI
  const inspection = await aiInspectSignedDocument(data, fileName, mimeType);

  let anomalyReport: AIAnomalyReport | undefined;
  let complianceAssessment: AIComplianceAssessment | undefined;

  // Optional: anomaly detection
  if (options?.runAnomalyDetection) {
    anomalyReport = await aiDetectAnomalies(data, fileName);
  }

  // Optional: compliance assessment
  if (options?.runComplianceAssessment) {
    complianceAssessment = await aiAssessCompliance(inspection);
  }

  return { ...inspection, anomalyReport, complianceAssessment };
}

// ─── Validate Signature ───────────────────────────────────────────────────────

export async function validateDocumentSignature(
  data: Buffer,
  fileName: string,
  context?: {
    expectedSigner?: string;
    expectedCA?: string;
    policyOid?: string;
    requireTimestamp?: boolean;
    requireOCSP?: boolean;
  }
): Promise<AIValidationResult> {
  return aiValidateSignature(data, fileName, context);
}

// ─── P12 / PFX Inspection ─────────────────────────────────────────────────────

export async function inspectP12(
  data: Buffer,
  password?: string
): Promise<AIP12Analysis> {
  return aiAnalyzeP12(data, password);
}

// ─── S/MIME / EML Inspection ──────────────────────────────────────────────────

export async function inspectSMIME(data: Buffer): Promise<AISMIMEAnalysis> {
  return aiAnalyzeSMIME(data);
}

// ─── Compliance Assessment ────────────────────────────────────────────────────

export async function assessSignatureCompliance(
  inspection: AIDocumentInspection
): Promise<AIComplianceAssessment> {
  return aiAssessCompliance(inspection);
}

// ─── Anomaly Detection ────────────────────────────────────────────────────────

export async function detectSignatureAnomalies(
  data: Buffer,
  fileName: string,
  historicalContext?: string
): Promise<AIAnomalyReport> {
  return aiDetectAnomalies(data, fileName, historicalContext);
}

// ─── File Hash Utilities (Node.js crypto — no forge) ─────────────────────────

export interface FileHashes {
  sha256: string;
  sha384: string;
  sha512: string;
  sha1: string;
  md5: string;
  size: number;
}

export function computeFileHashes(data: Buffer): FileHashes {
  return {
    sha256: crypto.createHash("sha256").update(data).digest("hex").toUpperCase(),
    sha384: crypto.createHash("sha384").update(data).digest("hex").toUpperCase(),
    sha512: crypto.createHash("sha512").update(data).digest("hex").toUpperCase(),
    sha1: crypto.createHash("sha1").update(data).digest("hex").toUpperCase(),
    md5: crypto.createHash("md5").update(data).digest("hex").toUpperCase(),
    size: data.length,
  };
}

// ─── AI Call Log Accessor ─────────────────────────────────────────────────────

export { getAICallLog };

// ─── Batch Inspection ─────────────────────────────────────────────────────────

export interface BatchInspectionResult {
  fileName: string;
  success: boolean;
  inspection?: AIDocumentInspection;
  error?: string;
  durationMs: number;
}

export async function batchInspectDocuments(
  documents: Array<{ data: Buffer; fileName: string }>
): Promise<BatchInspectionResult[]> {
  const results: BatchInspectionResult[] = [];

  for (const doc of documents) {
    const start = Date.now();
    try {
      const inspection = await inspectSignedDocument(doc.data, doc.fileName);
      results.push({
        fileName: doc.fileName,
        success: true,
        inspection,
        durationMs: Date.now() - start,
      });
    } catch (e: any) {
      results.push({
        fileName: doc.fileName,
        success: false,
        error: e.message,
        durationMs: Date.now() - start,
      });
    }
  }

  return results;
}

// ─── Summary Statistics ───────────────────────────────────────────────────────

export interface InspectionSummary {
  totalSignatures: number;
  validSignatures: number;
  invalidSignatures: number;
  etsiLevels: Record<string, number>;
  algorithms: Record<string, number>;
  cas: string[];
  overallRisk: string;
  aiConfidence: number;
}

export function summarizeInspection(
  inspection: AIDocumentInspection
): InspectionSummary {
  const etsiLevels: Record<string, number> = {};
  const algorithms: Record<string, number> = {};
  const cas: Set<string> = new Set();
  let validCount = 0;

  for (const sig of inspection.signatures) {
    const level = sig.etsiLevel ?? "unknown";
    etsiLevels[level] = (etsiLevels[level] ?? 0) + 1;

    const algo = sig.signatureAlgorithm ?? "unknown";
    algorithms[algo] = (algorithms[algo] ?? 0) + 1;

    if (sig.documentIntegrity === "intact") validCount++;

    for (const cert of sig.certificates ?? []) {
      if (cert.issuer) cas.add(cert.issuer.split(",")[0] ?? cert.issuer);
    }
  }

  const risk =
    inspection.riskScore >= 75
      ? "critical"
      : inspection.riskScore >= 50
      ? "high"
      : inspection.riskScore >= 25
      ? "medium"
      : "low";

  return {
    totalSignatures: inspection.signatureCount,
    validSignatures: validCount,
    invalidSignatures: inspection.signatureCount - validCount,
    etsiLevels,
    algorithms,
    cas: Array.from(cas),
    overallRisk: risk,
    aiConfidence: inspection.aiConfidence,
  };
}
