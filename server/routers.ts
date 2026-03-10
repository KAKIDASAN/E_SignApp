import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  countAuditLogs,
  countUsers,
  countValidationDocuments,
  countValidationResults,
  countValidResultsByScore,
  createAuditLog,
  createSignatureRecord,
  createValidationDocument,
  createValidationResult,
  deleteSignatureRecordsByValidationId,
  deleteValidationDocument,
  deleteValidationResult,
  getAllUsers,
  getSignatureRecordById,
  getSignatureRecordsByValidationId,
  getValidationDocumentById,
  getValidationResultByDocumentId,
  getValidationResultById,
  listAuditLogs,
  listValidationDocuments,
  listValidationResults,
  updateUserRole,
  deleteUser,
} from "./db";
import { storagePut } from "./storage";
import { runValidation } from "./validationOrchestrator";

// ─── Admin guard ──────────────────────────────────────────────────────────────
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
  }
  return next({ ctx });
});

// ─── Audit helper ─────────────────────────────────────────────────────────────
async function logAction(
  userId: number | null,
  userEmail: string | null,
  action: string,
  documentId?: number,
  details?: string,
  status: "success" | "failure" | "warning" = "success"
) {
  await createAuditLog({
    userId: userId ?? undefined,
    userEmail: userEmail ?? undefined,
    action,
    documentId,
    details,
    status,
  });
}

// ─── App Router ───────────────────────────────────────────────────────────────
export const appRouter = router({
  system: systemRouter,

  // ── Auth ──────────────────────────────────────────────────────────────────
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // ── Dashboard Stats ────────────────────────────────────────────────────────
  dashboard: router({
    stats: protectedProcedure.query(async ({ ctx }) => {
      const isAdmin = ctx.user.role === "admin";
      const [totalDocs, totalValidations, totalUsers, totalLogs, scoreBreakdown] = await Promise.all([
        countValidationDocuments(),
        countValidationResults(),
        isAdmin ? countUsers() : Promise.resolve(0),
        isAdmin ? countAuditLogs() : Promise.resolve(0),
        countValidResultsByScore(),
      ]);
      return { totalDocs, totalValidations, totalUsers, totalLogs, scoreBreakdown };
    }),

    recentValidations: protectedProcedure.query(async () => {
      return listValidationResults(5, 0);
    }),
  }),

  // ── Validation ────────────────────────────────────────────────────────────
  validation: router({
    upload: protectedProcedure
      .input(
        z.object({
          fileBase64: z.string(),
          fileName: z.string(),
          fileSize: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const suffix = Date.now().toString(36);
        const fileKey = `validation/${ctx.user.id}-${suffix}-${input.fileName}`;
        const { url } = await storagePut(fileKey, fileBuffer, "application/pdf");

        const docId = await createValidationDocument({
          filename: input.fileName,
          originalName: input.fileName,
          fileUrl: url,
          fileKey,
          fileSize: input.fileSize,
          mimeType: "application/pdf",
          uploadedBy: ctx.user.id,
        });

        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_UPLOAD", docId, `Uploaded PDF for validation: ${input.fileName}`);

        // Run validation immediately
        let validationId: number | null = null;
        try {
          const report = await runValidation(fileBuffer, input.fileName);

          validationId = await createValidationResult({
            documentId: docId,
            overallScore: report.overallScore,
            isValid: report.isValid,
            signerCount: report.signatures.length,
            integrityValid: report.signatures.some((s) => s.integrityValid),
            certTrusted: report.signatures.some((s) => s.certTrusted),
            timestampPresent: report.signatures.some((s) => s.timestampPresent),
            ocspStatus: report.signatures[0]?.ocspStatus ?? "unknown",
            summary: report.summary,
            rawReport: report as unknown as Record<string, unknown>,
            validatedBy: ctx.user.id,
          });

          // Store per-signature records
          for (let i = 0; i < report.signatures.length; i++) {
            const sig = report.signatures[i];
            await createSignatureRecord({
              validationId,
              signerName: sig.signerName ?? null,
              signerEmail: sig.signerEmail ?? null,
              signerOrg: sig.signerOrg ?? null,
              issuerName: sig.issuerName ?? null,
              issuerOrg: sig.issuerOrg ?? null,
              serialNumber: sig.serialNumber ?? null,
              validFrom: sig.validFrom ? new Date(sig.validFrom) : null,
              validTo: sig.validTo ? new Date(sig.validTo) : null,
              sigAlgorithm: sig.sigAlgorithm ?? null,
              keySize: sig.keySize ?? null,
              ocspStatus: sig.ocspStatus ?? "unknown",
              ocspUrl: sig.ocspUrl ?? null,
              ocspCheckedAt: sig.ocspStatus !== "unknown" ? new Date() : null,
              timestampPresent: sig.timestampPresent ?? false,
              timestampTime: sig.timestampTime ? new Date(sig.timestampTime) : null,
              tsaName: sig.tsaName ?? null,
              timestampValid: sig.timestampValid ?? false,
              integrityValid: sig.integrityValid ?? false,
              certTrusted: sig.certTrusted ?? false,
              certChain: sig.certChain as unknown as Record<string, unknown>[],
              fingerprint: sig.fingerprint ?? null,
              signatureIndex: i,
            });
          }

          await logAction(
            ctx.user.id,
            ctx.user.email ?? null,
            "DOCUMENT_VALIDATE",
            docId,
            `Validation complete. Score: ${report.overallScore}/100. Signatures: ${report.signatures.length}`,
            report.isValid ? "success" : "warning"
          );
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_VALIDATE", docId, `Validation error: ${msg}`, "failure");
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Validation failed: ${msg}` });
        }

        return { documentId: docId, validationId };
      }),

    getReport: protectedProcedure
      .input(z.object({ documentId: z.number() }))
      .query(async ({ input }) => {
        const doc = await getValidationDocumentById(input.documentId);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND" });
        const result = await getValidationResultByDocumentId(input.documentId);
        if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "No validation result found" });
        const signatures = await getSignatureRecordsByValidationId(result.id);
        return { document: doc, result, signatures };
      }),

    getReportById: protectedProcedure
      .input(z.object({ validationId: z.number() }))
      .query(async ({ input }) => {
        const result = await getValidationResultById(input.validationId);
        if (!result) throw new TRPCError({ code: "NOT_FOUND" });
        const doc = await getValidationDocumentById(result.documentId);
        const signatures = await getSignatureRecordsByValidationId(result.id);
        return { document: doc, result, signatures };
      }),

    list: protectedProcedure
      .input(z.object({ limit: z.number().default(50), offset: z.number().default(0), search: z.string().optional() }))
      .query(async ({ input }) => {
        const docs = await listValidationDocuments(undefined, input.limit, input.offset);
        const results = await listValidationResults(input.limit, input.offset);
        const resultMap = new Map(results.map((r) => [r.documentId, r]));
        const merged = docs.map((doc) => {
          const result = resultMap.get(doc.id) ?? null;
          return {
            id: doc.id,
            documentId: doc.id,
            filename: doc.filename,
            fileSize: doc.fileSize,
            uploadedAt: doc.createdAt,
            overallScore: result?.overallScore ?? 0,
            isValid: result?.isValid ?? false,
            signerCount: result?.signerCount ?? 0,
            validatedAt: result?.validatedAt ?? doc.createdAt,
            hasResult: result !== null,
          };
        });
        if (input.search) {
          const q = input.search.toLowerCase();
          return merged.filter((m) => m.filename?.toLowerCase().includes(q));
        }
        return merged;
      }),

    delete: protectedProcedure
      .input(z.object({ documentId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const doc = await getValidationDocumentById(input.documentId);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND" });
        const result = await getValidationResultByDocumentId(input.documentId);
        if (result) {
          await deleteSignatureRecordsByValidationId(result.id);
          await deleteValidationResult(result.id);
        }
        await deleteValidationDocument(input.documentId);
        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_DELETE", input.documentId, `Deleted validation document: ${doc.filename}`);
        return { success: true };
      }),
  }),

  // ── Signature Details ──────────────────────────────────────────────────────
  signatures: router({
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const sig = await getSignatureRecordById(input.id);
        if (!sig) throw new TRPCError({ code: "NOT_FOUND" });
        return sig;
      }),

    getByValidation: protectedProcedure
      .input(z.object({ validationId: z.number() }))
      .query(async ({ input }) => {
        return getSignatureRecordsByValidationId(input.validationId);
      }),
  }),

  // ── Audit Logs ────────────────────────────────────────────────────────────
  auditLogs: router({
    list: protectedProcedure
      .input(
        z.object({
          documentId: z.number().optional(),
          action: z.string().optional(),
          limit: z.number().default(100),
          offset: z.number().default(0),
          allUsers: z.boolean().default(false),
        })
      )
      .query(async ({ ctx, input }) => {
        const userId = input.allUsers && ctx.user.role === "admin" ? undefined : ctx.user.id;
        return listAuditLogs(userId, input.documentId, input.action, input.limit, input.offset);
      }),
  }),

  // ── User Management (admin) ───────────────────────────────────────────────
  users: router({
    list: adminProcedure
      .input(z.object({ limit: z.number().default(100), offset: z.number().default(0) }))
      .query(async ({ input }) => {
        return getAllUsers(input.limit, input.offset);
      }),

    updateRole: adminProcedure
      .input(z.object({ id: z.number(), role: z.enum(["user", "admin"]) }))
      .mutation(async ({ ctx, input }) => {
        await updateUserRole(input.id, input.role);
        await logAction(ctx.user.id, ctx.user.email ?? null, "USER_ROLE_UPDATE", undefined, `Updated user ${input.id} role to ${input.role}`);
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (input.id === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot delete yourself" });
        await deleteUser(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "USER_DELETE", undefined, `Deleted user ID: ${input.id}`);
        return { success: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
