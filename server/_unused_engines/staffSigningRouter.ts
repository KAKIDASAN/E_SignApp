/**
 * staffSigningRouter.ts
 * tRPC router for universal multi-format document signing.
 *
 * Procedures:
 *   staffSigning.sign          — sign a document using a staff certificate
 *   staffSigning.getHistory    — list signed documents for the current user
 *   staffSigning.getFormats    — return the full format registry for the UI
 *   staffSigning.evaluateRules — check if a signer is authorised for a given amount/type
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import sql from "mssql";
import { protectedProcedure, router } from "../_core/trpc";
import { getPool } from "../db.js";
import { storagePut } from "../storage.js";
import { universalSign, getFormatRegistry, detectFormat } from "../universalSigningEngine.js";
import { createDocument, updateDocumentHistory } from "../db.js";
import { getKeyWithSecret } from "../vaultEngine.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function getStaffCert(certId: number, userId: number) {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", sql.Int, certId)
    .query(`SELECT * FROM staff_certificates WHERE id = @id AND status = 'active'`);
  const cert = result.recordset[0];
  if (!cert) throw new TRPCError({ code: "NOT_FOUND", message: "Staff certificate not found or inactive" });
  if (!cert.certPem || !cert.privateKeyPem) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Certificate has no private key — external certificates without private key cannot be used for signing on this server. Please import the full PFX/P12 bundle." });
  }
  return cert;
}

async function evaluateSigningRules(amount: number, procurementType: string, signingLevel: number) {
  const pool = await getPool();
  const result = await pool.request()
    .input("amount", sql.Decimal(18, 2), amount)
    .input("procType", sql.NVarChar(100), procurementType)
    .input("level", sql.Int, signingLevel)
    .query(`
      SELECT TOP 1 *
      FROM signing_rules
      WHERE isActive = 1
        AND minAmount <= @amount
        AND (maxAmount IS NULL OR maxAmount >= @amount)
        AND (procurementType = @procType OR procurementType = 'All')
        AND requiredSigningLevel <= @level
      ORDER BY requiredSigningLevel DESC, minAmount DESC
    `);
  return result.recordset[0] ?? null;
}

// ─── Router ───────────────────────────────────────────────────────────────────

export const staffSigningRouter = router({

  // ── Get format registry ────────────────────────────────────────────────────
  getFormats: protectedProcedure.query(() => {
    return getFormatRegistry();
  }),

  // ── Detect format for a filename ──────────────────────────────────────────
  detectFormat: protectedProcedure
    .input(z.object({ fileName: z.string() }))
    .query(({ input }) => detectFormat(input.fileName)),

  // ── Evaluate signing rules ─────────────────────────────────────────────────
  evaluateRules: protectedProcedure
    .input(z.object({
      amount: z.number().min(0),
      procurementType: z.string(),
      certId: z.number().int(),
    }))
    .query(async ({ input }) => {
      const pool = await getPool();
      // Get the cert's signing level
      const certResult = await pool.request()
        .input("id", sql.Int, input.certId)
        .query("SELECT signingLevel, staffName FROM staff_certificates WHERE id = @id AND status = 'active'");
      const cert = certResult.recordset[0];
      if (!cert) return { authorised: false, reason: "Certificate not found or inactive" };

      const rule = await evaluateSigningRules(input.amount, input.procurementType, cert.signingLevel);
      if (!rule) {
        return {
          authorised: false,
          reason: `${cert.staffName} (Level ${cert.signingLevel}) is not authorised to sign ${input.procurementType} documents of amount ${input.amount}`,
          signingLevel: cert.signingLevel,
        };
      }
      return {
        authorised: true,
        reason: `Authorised: ${cert.staffName} (Level ${cert.signingLevel}) matches rule "${rule.ruleName}"`,
        ruleName: rule.ruleName,
        signingLevel: cert.signingLevel,
      };
    }),

  // ── Sign a document ────────────────────────────────────────────────────────
  sign: protectedProcedure
    .input(z.object({
      certId: z.number().int(),
      fileBase64: z.string(),
      fileName: z.string().min(1).max(500),
      // Signing options
      reason: z.string().optional(),
      location: z.string().optional(),
      contact: z.string().optional(),
      algorithm: z.enum(["SHA-256", "SHA-384", "SHA-512"]).default("SHA-256"),
      level: z.enum(["B", "B-T", "B-LT", "B-LTA"]).default("B"),
      // Email options
      emailFrom: z.string().optional(),
      emailTo: z.array(z.string()).optional(),
      emailSubject: z.string().optional(),
      emailBody: z.string().optional(),
      // Signing rules enforcement
      documentAmount: z.number().min(0).optional(),
      procurementType: z.string().optional(),
      enforceRules: z.boolean().default(false),
      // Visual PDF stamp options
      visualStamp: z.object({
        enabled: z.boolean().default(false),
        position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "center", "custom"]).default("bottom-right"),
        page: z.number().int().min(1).default(1),
        width: z.number().min(50).max(400).default(220),
        height: z.number().min(30).max(200).default(80),
        x: z.number().optional(),
        y: z.number().optional(),
        includeName: z.boolean().default(true),
        includeRole: z.boolean().default(true),
        includeOrg: z.boolean().default(true),
        includeDate: z.boolean().default(true),
        includeSerial: z.boolean().default(false),
        includeReason: z.boolean().default(true),
        orgName: z.string().optional(),
        roleName: z.string().optional(),
        text: z.string().optional(),
      }).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      // 1. Load the staff certificate
      const cert = await getStaffCert(input.certId, ctx.user.id);

      // 2. Enforce signing rules if requested
      if (input.enforceRules && input.documentAmount !== undefined && input.procurementType) {
        const rule = await evaluateSigningRules(input.documentAmount, input.procurementType, cert.signingLevel);
        if (!rule) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `${cert.staffName} (Signing Level ${cert.signingLevel}) is not authorised to sign ${input.procurementType} documents of amount ${input.documentAmount}. Check the Signing Rules configuration.`,
          });
        }
      }

      // 3. Decode the file
      const fileBuffer = Buffer.from(input.fileBase64, "base64");
      const formatInfo = detectFormat(input.fileName);

      // 4. Sign the document
      const signResult = await universalSign({
        fileBuffer,
        fileName: input.fileName,
        certPem: cert.certPem,
        privateKeyPem: cert.privateKeyPem,
        signerName: cert.staffName,
        signerEmail: cert.staffEmail,
        signingLevel: cert.signingLevel,
        reason: input.reason,
        location: input.location,
        contact: input.contact,
        algorithm: input.algorithm,
        level: input.level,
        emailFrom: input.emailFrom,
        emailTo: input.emailTo,
        emailSubject: input.emailSubject,
        emailBody: input.emailBody,
        visualStamp: input.visualStamp ? {
          ...input.visualStamp,
          roleName: input.visualStamp.roleName ?? cert.staffRole ?? undefined,
          orgName: input.visualStamp.orgName ?? cert.department ?? undefined,
        } : undefined,
      });

      // 5. Upload signed file to S3
      const randomSuffix = () => Math.random().toString(36).slice(2, 10);
      const fileKey = `signed-documents/${ctx.user.id}/${randomSuffix()}-${signResult.fileName}`;
      const { url: fileUrl } = await storagePut(fileKey, signResult.signedBuffer, signResult.mimeType);

      // 6. Upload sidecar .sig file if detached
      let sidecarUrl: string | null = null;
      let sidecarKey: string | null = null;
      if (signResult.isDetached && signResult.sidecarBuffer) {
        const sk = `signed-documents/${ctx.user.id}/${randomSuffix()}-${signResult.sidecarFileName}`;
        const { url } = await storagePut(sk, signResult.sidecarBuffer, "application/pkcs7-signature");
        sidecarUrl = url;
        sidecarKey = sk;
      }

      // 7. Upload manifest if present
      let manifestUrl: string | null = null;
      if (signResult.manifestBuffer) {
        const mk = `signed-documents/${ctx.user.id}/${randomSuffix()}-${signResult.manifestFileName}`;
        const { url } = await storagePut(mk, signResult.manifestBuffer, "application/json");
        manifestUrl = url;
      }

      // 8. Persist to documents table
      const docId = await createDocument({
        userId: ctx.user.id,
        filename: signResult.fileName,
        originalName: input.fileName,
        fileSize: signResult.signedBuffer.length,
        mimeType: signResult.mimeType,
        fileUrl,
        fileKey,
      });

      await updateDocumentHistory(docId, {
        direction: "signed_out",
        documentType: formatInfo.format,
        signingTime: signResult.signingTime,
        signerSubject: signResult.signerSubject,
        signerEmail: signResult.signerEmail,
        signerIssuer: cert.issuerDn ?? null,
        documentHash: signResult.documentHash,
        status: "signed",
        signatureFormat: signResult.standard as any,
      });

      // 9. Record in staff_certificates signing count
      const pool = await getPool();
      await pool.request()
        .input("id", sql.Int, input.certId)
        .query("UPDATE staff_certificates SET lastUsedAt = GETUTCDATE() WHERE id = @id");

      return {
        success: true,
        documentId: docId,
        signatureId: signResult.signatureId,
        fileName: signResult.fileName,
        fileUrl,
        sidecarUrl,
        manifestUrl,
        format: signResult.format,
        standard: signResult.standard,
        isDetached: signResult.isDetached,
        signerSubject: signResult.signerSubject,
        signerEmail: signResult.signerEmail,
        documentHash: signResult.documentHash,
        signatureHash: signResult.signatureHash,
        signingTime: signResult.signingTime,
        certificateExpiry: signResult.certificateExpiry,
        algorithm: signResult.algorithm,
        level: signResult.level,
        // Instructions for detached signatures
        verificationNote: signResult.isDetached
          ? `This is a CAdES detached signature. To verify: (1) Keep the original file "${input.fileName}" unchanged. (2) Use the .sig sidecar file to verify the signature. (3) The .manifest.json file contains the full signing metadata.`
          : `The signature is embedded directly in the signed file. Open it with a compatible viewer (e.g., Adobe Acrobat for PDF, Microsoft Word for DOCX) to verify.`,
      };
    }),

  // ── Get signing history ────────────────────────────────────────────────────
  getHistory: protectedProcedure
    .input(z.object({
      limit: z.number().int().min(1).max(200).default(50),
      offset: z.number().int().min(0).default(0),
      format: z.string().optional(),
    }).optional())
    .query(async ({ ctx, input }) => {
      const pool = await getPool();
      const isAdmin = ctx.user.role === "admin";
      const limit = input?.limit ?? 50;
      const offset = input?.offset ?? 0;

      let query = `
        SELECT d.*, u.name as signerName
        FROM documents d
        LEFT JOIN users u ON d.userId = u.id
        WHERE d.direction = 'signed_out'
      `;
      const req = pool.request();
      req.input("limit", sql.Int, limit);
      req.input("offset", sql.Int, offset);

      if (!isAdmin) {
        query += " AND d.userId = @userId";
        req.input("userId", sql.Int, ctx.user.id);
      }
      if (input?.format) {
        query += " AND d.documentType = @format";
        req.input("format", sql.NVarChar(50), input.format);
      }
      query += " ORDER BY d.createdAt DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY";

      const result = await req.query(query);
      return result.recordset;
    }),

  // ── Sign with a Vault key (instead of a staff certificate) ─────────────────
  signWithVaultKey: protectedProcedure
    .input(z.object({
      vaultKeyId: z.number().int(),
      fileBase64: z.string(),
      fileName: z.string().min(1).max(500),
      reason: z.string().optional(),
      location: z.string().optional(),
      contact: z.string().optional(),
      algorithm: z.enum(["SHA-256", "SHA-384", "SHA-512"]).default("SHA-256"),
      level: z.enum(["B", "B-T", "B-LT", "B-LTA"]).default("B"),
      visualStamp: z.object({
        enabled: z.boolean().default(false),
        position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right", "center", "custom"]).default("bottom-right"),
        page: z.number().int().min(1).default(1),
        width: z.number().min(50).max(400).default(220),
        height: z.number().min(30).max(200).default(80),
        x: z.number().optional(),
        y: z.number().optional(),
        includeName: z.boolean().default(true),
        includeRole: z.boolean().default(true),
        includeOrg: z.boolean().default(true),
        includeDate: z.boolean().default(true),
        includeSerial: z.boolean().default(false),
        includeReason: z.boolean().default(true),
        orgName: z.string().optional(),
        roleName: z.string().optional(),
        text: z.string().optional(),
      }).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      // 1. Load the vault key (decrypts private key)
      const vaultEntry = await getKeyWithSecret(input.vaultKeyId);
      if (!vaultEntry) throw new TRPCError({ code: "NOT_FOUND", message: "Vault key not found" });
      if (!vaultEntry.privateKeyPem) throw new TRPCError({ code: "BAD_REQUEST", message: "Vault entry has no private key" });

      // 2. Decode the file
      const fileBuffer = Buffer.from(input.fileBase64, "base64");
      const formatInfo = detectFormat(input.fileName);

      // 3. Sign the document
      const signResult = await universalSign({
        fileBuffer,
        fileName: input.fileName,
        certPem: vaultEntry.publicKeyPem ?? "",
        privateKeyPem: vaultEntry.privateKeyPem,
        signerName: vaultEntry.keyName,
        signerEmail: ctx.user.email ?? "",
        signingLevel: 1,
        reason: input.reason,
        location: input.location,
        contact: input.contact,
        algorithm: input.algorithm,
        level: input.level,
        visualStamp: input.visualStamp,
      });

      // 4. Upload signed file to S3
      const randomSuffix = () => Math.random().toString(36).slice(2, 10);
      const fileKey = `signed-documents/${ctx.user.id}/${randomSuffix()}-${signResult.fileName}`;
      const { url: fileUrl } = await storagePut(fileKey, signResult.signedBuffer, signResult.mimeType);

      // 5. Upload sidecar if detached
      let sidecarUrl: string | null = null;
      if (signResult.isDetached && signResult.sidecarBuffer) {
        const sk = `signed-documents/${ctx.user.id}/${randomSuffix()}-${signResult.sidecarFileName}`;
        const { url } = await storagePut(sk, signResult.sidecarBuffer, "application/pkcs7-signature");
        sidecarUrl = url;
      }

      // 6. Persist to documents table
      const docId = await createDocument({
        userId: ctx.user.id,
        filename: signResult.fileName,
        originalName: input.fileName,
        fileSize: signResult.signedBuffer.length,
        mimeType: signResult.mimeType,
        fileUrl,
        fileKey,
      });

      await updateDocumentHistory(docId, {
        direction: "signed_out",
        documentType: formatInfo.format,
        signingTime: signResult.signingTime,
        signerSubject: signResult.signerSubject,
        signerEmail: signResult.signerEmail,
        signerIssuer: null,
        documentHash: signResult.documentHash,
        status: "signed",
        signatureFormat: signResult.standard as any,
      });

      return {
        success: true,
        documentId: docId,
        signatureId: signResult.signatureId,
        fileName: signResult.fileName,
        fileUrl,
        sidecarUrl,
        format: signResult.format,
        standard: signResult.standard,
        isDetached: signResult.isDetached,
        signerSubject: signResult.signerSubject,
        signerEmail: signResult.signerEmail,
        documentHash: signResult.documentHash,
        signingTime: signResult.signingTime,
        keySource: "vault",
        vaultKeyId: input.vaultKeyId,
        vaultKeyName: vaultEntry.keyName,
      };
    }),

  // ── Get active staff certificates (for signer dropdown) ───────────────────
  getSigners: protectedProcedure.query(async () => {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT id, staffName, staffEmail, staffRole, department, certSource,
             externalProvider, signingLevel, notAfter, status,
             CASE WHEN privateKeyPem IS NOT NULL THEN 1 ELSE 0 END as hasPrivateKey
      FROM staff_certificates
      WHERE status = 'active'
      ORDER BY signingLevel DESC, staffName ASC
    `);
    return result.recordset;
  }),
});
