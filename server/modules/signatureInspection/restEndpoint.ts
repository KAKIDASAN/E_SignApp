/**
 * SignatureInspectionModule — REST Endpoint
 * POST /api/signature/inspect
 *
 * ADD-ON MODULE: Does NOT modify any existing code.
 * Wraps the existing signatureInspectionService and exposes it as a
 * standard multipart/form-data or base64 JSON REST endpoint.
 *
 * Supports: OOXML (Word), XMLDSig/XAdES, CAdES/PAdES (PDF)
 * Security: Read-only inspection. No private keys exposed. No document modification.
 */
import { Router, Request, Response } from "express";
import multer from "multer";
import { inspectDocument, InspectionReport } from "../../signatureInspectionService.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
});

/**
 * Normalise the InspectionReport into the exact JSON shape specified in the integration spec:
 * { documentHash, overallStatus, signatures: [ { name, organization, signingTime, status,
 *   message, rejectionReason, certificate: {...}, timestamp: {...} } ] }
 */
function toApiResponse(report: InspectionReport) {
  return {
    documentHash: report.documentHash,
    overallStatus: report.overallStatus,
    totalSignatures: report.totalSignatures,
    overallScore: report.overallScore,
    summary: report.summary,
    validatedAt: report.validatedAt,
    filename: report.filename,
    warnings: report.warnings,
    errors: report.errors,
    signatures: report.signers.map((s) => ({
      index: s.index,
      name: s.signerName ?? s.signerCN ?? "Unknown",
      organization: s.organization,
      email: s.email,
      signingTime: s.signingTime,
      status: s.status,
      signatureType: s.signatureType,
      message: s.customMessage ?? s.signingReason ?? null,
      signingReason: s.signingReason,
      signingLocation: s.signingLocation,
      signingContact: s.signingContact,
      rejectionReason: s.rejectionReasons.length > 0 ? s.rejectionReasons[0] : null,
      rejectionReasons: s.rejectionReasons,
      rejectionMessage: s.rejectionMessage,
      integrityValid: s.integrityValid,
      integrityError: s.integrityError,
      score: s.score,
      certificate: {
        subject: s.certificate.subject,
        subjectCN: s.certificate.subjectCN,
        subjectO: s.certificate.subjectO,
        subjectOU: s.certificate.subjectOU,
        subjectC: s.certificate.subjectC,
        subjectST: s.certificate.subjectST,
        subjectL: s.certificate.subjectL,
        issuer: s.certificate.issuer,
        issuerCN: s.certificate.issuerCN,
        issuerO: s.certificate.issuerO,
        serial: s.certificate.serialNumber,
        validFrom: s.certificate.validFrom,
        validTo: s.certificate.validTo,
        thumbprint: s.certificate.thumbprint,
        chainStatus: s.certificate.chainStatus,
        keyUsage: s.certificate.keyUsage,
        extKeyUsage: s.certificate.extKeyUsage,
        sigAlgorithm: s.certificate.sigAlgorithm,
        keySize: s.certificate.keySize,
        email: s.certificate.email,
      },
      timestamp: {
        present: s.timestamp.present,
        tsa: s.timestamp.tsa,
        time: s.timestamp.time,
        valid: s.timestamp.valid,
        hashAlgorithm: s.timestamp.hashAlgorithm,
      },
    })),
  };
}

/**
 * Register the /api/signature/inspect REST endpoint on the given Express router.
 * Call this from server/_core/index.ts: registerSignatureInspectionRoutes(app)
 *
 * Accepts two modes:
 *   1. multipart/form-data with field "file" (binary upload)
 *   2. application/json with { fileName: string, fileBase64: string }
 */
export function registerSignatureInspectionRoutes(app: import("express").Express): void {
  const router = Router();

  // Mode 1: multipart file upload
  router.post(
    "/",
    upload.single("file"),
    async (req: Request, res: Response): Promise<void> => {
      try {
        let fileBuffer: Buffer;
        let fileName: string;

        if (req.file) {
          // multipart/form-data upload
          fileBuffer = req.file.buffer;
          fileName = req.file.originalname;
        } else if (req.body?.fileBase64 && req.body?.fileName) {
          // JSON base64 upload
          fileBuffer = Buffer.from(req.body.fileBase64, "base64");
          fileName = req.body.fileName;
        } else {
          res.status(400).json({
            error: "No file provided. Send multipart/form-data with field 'file', or JSON with {fileName, fileBase64}.",
          });
          return;
        }

        if (fileBuffer.length === 0) {
          res.status(400).json({ error: "File is empty." });
          return;
        }

        const report = await inspectDocument(fileBuffer, fileName);
        res.json(toApiResponse(report));
      } catch (err: any) {
        console.error("[SignatureInspectionModule] REST error:", err?.message ?? err);
        res.status(500).json({
          error: "Inspection failed",
          detail: err?.message ?? "Unknown error",
        });
      }
    }
  );

  // Mount at /api/signature/inspect
  app.use("/api/signature/inspect", router);

  console.log("[SignatureInspectionModule] REST endpoint registered: POST /api/signature/inspect");
}
