import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  countAuditLogs,
  countDocuments,
  countDocumentsByStatus,
  countSignatures,
  countUsers,
  createAuditLog,
  createCertificate,
  createDocument,
  createSignature,
  deleteDocument,
  deleteSignature,
  deleteUser,
  getAllUsers,
  getCertificateByUserId,
  getDocumentById,
  getSignaturesByDocument,
  getUserById,
  listAuditLogs,
  listDocuments,
  updateDocumentHash,
  updateDocumentStatus,
  updateUserRole,
} from "./db";
import {
  decryptPrivateKey,
  generateCertificateData,
  generateFingerprint,
  generateKeyPair,
  generateSHA256,
  signDocumentHash,
  verifySignature,
  encryptPrivateKey,
} from "./cryptoService";
import { storagePut } from "./storage";

// ─── Admin guard ──────────────────────────────────────────────────────────────
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
  }
  return next({ ctx });
});

// Helper to log audit events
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
      const [totalDocs, totalSigs, totalUsers, totalLogs, docsByStatus] = await Promise.all([
        countDocuments(isAdmin ? undefined : ctx.user.id),
        countSignatures(),
        isAdmin ? countUsers() : Promise.resolve(0),
        isAdmin ? countAuditLogs() : Promise.resolve(0),
        countDocumentsByStatus(),
      ]);
      return { totalDocs, totalSigs, totalUsers, totalLogs, docsByStatus };
    }),
  }),

  // ── Documents ─────────────────────────────────────────────────────────────
  documents: router({
    list: protectedProcedure
      .input(
        z.object({
          status: z.string().optional(),
          search: z.string().optional(),
          limit: z.number().default(50),
          offset: z.number().default(0),
          allUsers: z.boolean().default(false),
        })
      )
      .query(async ({ ctx, input }) => {
        const userId = input.allUsers && ctx.user.role === "admin" ? undefined : ctx.user.id;
        return listDocuments(userId, input.status, input.search, input.limit, input.offset);
      }),

    get: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const doc = await getDocumentById(input.id);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND" });
        if (doc.uploadedBy !== ctx.user.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const sigs = await getSignaturesByDocument(input.id);
        return { ...doc, signatures: sigs };
      }),

    upload: protectedProcedure
      .input(
        z.object({
          title: z.string().min(1),
          description: z.string().optional(),
          fileBase64: z.string(),
          fileName: z.string(),
          mimeType: z.string(),
          fileSize: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const hashValue = generateSHA256(fileBuffer);
        const suffix = Date.now().toString(36);
        const fileKey = `documents/${ctx.user.id}-${suffix}-${input.fileName}`;
        const { url } = await storagePut(fileKey, fileBuffer, input.mimeType);

        const docId = await createDocument({
          title: input.title,
          description: input.description,
          originalName: input.fileName,
          fileUrl: url,
          fileKey,
          fileSize: input.fileSize,
          mimeType: input.mimeType,
          hashValue,
          status: "pending",
          uploadedBy: ctx.user.id,
        });

        await logAction(
          ctx.user.id,
          ctx.user.email ?? null,
          "DOCUMENT_UPLOAD",
          docId,
          `Uploaded document: ${input.title} (${input.fileName})`
        );

        return { id: docId, hashValue };
      }),

    verify: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          fileBase64: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const doc = await getDocumentById(input.id);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND" });

        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const currentHash = generateSHA256(fileBuffer);
        const isIntact = currentHash === doc.hashValue;

        await logAction(
          ctx.user.id,
          ctx.user.email ?? null,
          "DOCUMENT_VERIFY",
          doc.id,
          `Integrity check: ${isIntact ? "PASSED" : "FAILED"} | Expected: ${doc.hashValue} | Got: ${currentHash}`,
          isIntact ? "success" : "failure"
        );

        if (isIntact && doc.status === "pending") {
          await updateDocumentStatus(doc.id, "verified");
        }

        return { isIntact, storedHash: doc.hashValue ?? "", currentHash };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const doc = await getDocumentById(input.id);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND" });
        if (doc.uploadedBy !== ctx.user.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        await deleteDocument(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_DELETE", input.id, `Deleted document: ${doc.title}`);
        return { success: true };
      }),
  }),

  // ── Signatures ────────────────────────────────────────────────────────────
  signatures: router({
    sign: protectedProcedure
      .input(
        z.object({
          documentId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const doc = await getDocumentById(input.documentId);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found" });
        if (!doc.hashValue) throw new TRPCError({ code: "BAD_REQUEST", message: "Document has no hash. Please verify first." });

        let cert = await getCertificateByUserId(ctx.user.id);
        if (!cert) {
          // Auto-generate certificate if none exists
          const { publicKey, privateKey } = generateKeyPair();
          const passphrase = process.env.JWT_SECRET ?? "default-passphrase";
          const privateKeyEnc = encryptPrivateKey(privateKey, passphrase);
          const certData = generateCertificateData(ctx.user.id, ctx.user.name ?? "Unknown", publicKey);
          const fingerprint = generateFingerprint(publicKey);
          const certId = await createCertificate({
            userId: ctx.user.id,
            publicKey,
            privateKeyEnc,
            certificateData: certData,
            fingerprint,
            expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
          });
          cert = await getCertificateByUserId(ctx.user.id);
          await logAction(ctx.user.id, ctx.user.email ?? null, "CERTIFICATE_GENERATE", undefined, `Auto-generated certificate for signing`);
        }

        if (!cert) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to get certificate" });

        const passphrase = process.env.JWT_SECRET ?? "default-passphrase";
        const privateKey = decryptPrivateKey(cert.privateKeyEnc, passphrase);
        const signatureHash = signDocumentHash(doc.hashValue, privateKey);

        const sigId = await createSignature({
          documentId: input.documentId,
          signedBy: ctx.user.id,
          signatureHash,
          certificateData: cert.certificateData ?? undefined,
          signatureTime: new Date(),
        });

        await updateDocumentStatus(input.documentId, "signed");

        await logAction(
          ctx.user.id,
          ctx.user.email ?? null,
          "DOCUMENT_SIGN",
          input.documentId,
          `Document signed. Signature ID: ${sigId}`
        );

        return { signatureId: sigId, signatureHash };
      }),

    getByDocument: protectedProcedure
      .input(z.object({ documentId: z.number() }))
      .query(async ({ ctx, input }) => {
        const doc = await getDocumentById(input.documentId);
        if (!doc) throw new TRPCError({ code: "NOT_FOUND" });
        if (doc.uploadedBy !== ctx.user.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        return getSignaturesByDocument(input.documentId);
      }),

    verifySignature: protectedProcedure
      .input(z.object({ signatureId: z.number() }))
      .query(async ({ ctx, input }) => {
        const sig = await (async () => {
          const { getSignatureById } = await import("./db");
          return getSignatureById(input.signatureId);
        })();
        if (!sig) throw new TRPCError({ code: "NOT_FOUND" });

        const doc = await getDocumentById(sig.documentId);
        if (!doc || !doc.hashValue) return { valid: false, reason: "Document or hash not found" };

        const signer = await getUserById(sig.signedBy);
        const cert = await getCertificateByUserId(sig.signedBy);
        if (!cert) return { valid: false, reason: "Signer certificate not found" };

        const isValid = verifySignature(doc.hashValue, sig.signatureHash, cert.publicKey);

        await logAction(ctx.user.id, ctx.user.email ?? null, "SIGNATURE_VERIFY", doc.id, `Signature verification: ${isValid ? "VALID" : "INVALID"}`);

        return {
          valid: isValid,
          signer: signer ? { name: signer.name, email: signer.email } : null,
          signatureTime: sig.signatureTime,
          fingerprint: cert.fingerprint,
        };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
        await deleteSignature(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "SIGNATURE_DELETE", undefined, `Deleted signature ID: ${input.id}`);
        return { success: true };
      }),
  }),

  // ── Certificates ──────────────────────────────────────────────────────────
  certificates: router({
    getMine: protectedProcedure.query(async ({ ctx }) => {
      const cert = await getCertificateByUserId(ctx.user.id);
      return cert ?? null;
    }),

    generate: protectedProcedure.mutation(async ({ ctx }) => {
      const { publicKey, privateKey } = generateKeyPair();
      const passphrase = process.env.JWT_SECRET ?? "default-passphrase";
      const privateKeyEnc = encryptPrivateKey(privateKey, passphrase);
      const certData = generateCertificateData(ctx.user.id, ctx.user.name ?? "Unknown", publicKey);
      const fingerprint = generateFingerprint(publicKey);

      const certId = await createCertificate({
        userId: ctx.user.id,
        publicKey,
        privateKeyEnc,
        certificateData: certData,
        fingerprint,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      });

      await logAction(ctx.user.id, ctx.user.email ?? null, "CERTIFICATE_GENERATE", undefined, `Generated new certificate. ID: ${certId}`);
      return { id: certId, fingerprint };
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
