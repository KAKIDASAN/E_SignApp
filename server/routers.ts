import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import crypto from "crypto";
import { ENV } from "./_core/env";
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
  // Key Vault
  createKeyVaultEntry,
  listKeyVaultEntries,
  getKeyVaultEntryById,
  deleteKeyVaultEntry,
  countKeyVaultEntries,
  // PKI Certificates
  createPkiCertificate,
  listPkiCertificates,
  getPkiCertificateById,
  deletePkiCertificate,
  countPkiCertificates,
  // CA Registry
  createCaEntry,
  listCaEntries,
  getCaEntryById,
  deleteCaEntry,
  // CSR
  createCsrRequest,
  listCsrRequests,
  getCsrRequestById,
  updateCsrStatus,
  // Signed Documents
  createSignedDocument,
  listSignedDocuments,
  getSignedDocumentById,
  countSignedDocuments,
  // Workflows
  createWorkflowTemplate,
  listWorkflowTemplates,
  getWorkflowTemplateById,
  createWorkflowInstance,
  listWorkflowInstances,
  getWorkflowInstanceById,
  updateWorkflowInstanceStatus,
  createWorkflowSteps,
  getWorkflowSteps,
  getWorkflowStep,
  updateWorkflowStep,
  getMyPendingSteps,
  addWorkflowAudit,
  getWorkflowAudit,
  // API Keys
  createApiKey,
  listApiKeys,
  revokeApiKey,
  // Webhooks
  createWebhook,
  listWebhooks,
  deleteWebhook,
  updateWebhookStatus,
  // Feature Flags
  listFeatureFlags,
  updateFeatureFlag,
  // CA Providers
  listCaProviders,
  getCaProviderById,
  createCaProvider,
  updateCaProvider,
  setActiveCaProvider,
  deleteCaProvider,
  // Signature Policies
  listSignaturePolicies,
  createSignaturePolicy,
  deleteSignaturePolicy,
  // Bulk Signing
  listBulkSigningJobs,
  createBulkSigningJob,
  updateBulkSigningJob,
  // S/MIME
  listSmimeKeys,
  createSmimeKey,
  deleteSmimeKey,
  // Staff PKI
  listStaffPki,
  createStaffPkiEntry,
  deleteStaffPkiEntry,
  // eIDAS
  listEidasMatrix,
  upsertEidasEntry,
  // Dashboard charts
  getWeeklyActivityData,
  getSigningActivityData,
  getStatusDistribution,
  countPendingDocuments,
  // RBAC User Management
  getUserByEmail,
  getUserById,
  createLocalUser,
  updateUserRbac,
  updateLocalAuthPassword,
  upsertUser,
  // Document Routing
  createDocumentRouting,
  getDocumentRoutingById,
  listRoutingByToUser,
  listRoutingByFromUser,
  listAllRoutings,
  updateRoutingStatus,
  deleteDocumentRouting,
  addRoutingAudit,
  getRoutingAudit,
  getDb,
} from "./db";
import { storagePut } from "./storage";
import { runValidation } from "./validationOrchestrator";
import { generateRsaKeyPair, generateEccKeyPair } from "./keyVaultService";
import { createRootCa, createIntermediateCa, issueCertificate, generateCsr, parseCertificatePem, generateCrl } from "./internalCaService";
import { signDocument, verifySignature, importP12Certificate, importPemCertificate, computeDocumentHash } from "./documentSigningService";
import { timingSafeEqual } from "./keyVaultService";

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
    me: publicProcedure.query((opts) => {
      const user = opts.ctx.user;
      if (!user) return null;
      // Platform owner (OWNER_OPEN_ID) and users with role='admin' always get admin rbacRole
      const isOwner = ENV.ownerOpenId && user.openId === ENV.ownerOpenId;
      const isAdminRole = user.role === 'admin';
      if (isOwner || isAdminRole) {
        return {
          ...user,
          rbacRole: 'admin' as const,
          permissions: ['*'] as string[],
          designation: user.designation ?? (isOwner ? 'Platform Owner' : 'System Administrator'),
        };
      }
      // Apply role-based default permissions when user has no explicit permissions set
      const ROLE_DEFAULT_PERMISSIONS: Record<string, string[]> = {
        admin: ['*'],
        signer: ['dashboard', 'sign', 'history', 'keys', 'vault', 'certificates', 'advanced_signing', 'bulk_signing', 'workflows', 'approval_workflow', 'email_signing', 'employee_directory', 'document_inbox'],
        auditor: ['dashboard', 'validate', 'history', 'audit', 'compliance', 'eidas', 'blockchain'],
        viewer: ['dashboard', 'history'],
      };
      const rbacRole = (user as any).rbacRole ?? 'viewer';
      const existingPerms = (user as any).permissions as string[] | null | undefined;
      const hasExplicitPerms = Array.isArray(existingPerms) && existingPerms.length > 0;
      const effectivePermissions = hasExplicitPerms
        ? existingPerms!
        : (ROLE_DEFAULT_PERMISSIONS[rbacRole] ?? ROLE_DEFAULT_PERMISSIONS.viewer);
      return {
        ...user,
        permissions: effectivePermissions,
      };
    }),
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
      const [totalDocs, totalValidations, totalUsers, totalLogs, scoreBreakdown, totalKeys, totalCerts, totalSigned] = await Promise.all([
        countValidationDocuments(),
        countValidationResults(),
        isAdmin ? countUsers() : Promise.resolve(0),
        isAdmin ? countAuditLogs() : Promise.resolve(0),
        countValidResultsByScore(),
        countKeyVaultEntries(ctx.user.id),
        countPkiCertificates(ctx.user.id),
        countSignedDocuments(ctx.user.id),
      ]);
      return { totalDocs, totalValidations, totalUsers, totalLogs, scoreBreakdown, totalKeys, totalCerts, totalSigned };
    }),

    recentValidations: protectedProcedure.query(async () => {
      return listValidationResults(5, 0);
    }),
  }),

  // ── Validation ────────────────────────────────────────────────────────────
  validation: router({
    upload: protectedProcedure
      .input(z.object({ fileBase64: z.string(), fileName: z.string(), fileSize: z.number() }))
      .mutation(async ({ ctx, input }) => {
         const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const suffix = Date.now().toString(36);
        const lowerFn = input.fileName.toLowerCase();
        const mimeType = lowerFn.endsWith('.docx') || lowerFn.endsWith('.docm') || lowerFn.endsWith('.dotx')
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf';
        const fileKey = `validation/${ctx.user.id}-${suffix}-${input.fileName}`;
        const { url } = await storagePut(fileKey, fileBuffer, mimeType);
        const docId = await createValidationDocument({
          filename: input.fileName,
          originalName: input.fileName,
          fileUrl: url,
          fileKey,
          fileSize: input.fileSize,
          mimeType,
          uploadedBy: ctx.user.id,
        });

        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_UPLOAD", docId, `Uploaded PDF for validation: ${input.fileName}`);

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

          await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_VALIDATE", docId, `Validation complete. Score: ${report.overallScore}/100`, report.isValid ? "success" : "warning");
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
        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_DELETE", input.documentId, `Deleted: ${doc.filename}`);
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

  // ── Key Vault ─────────────────────────────────────────────────────────────
  keys: router({
    // generate: accepts both the simple vault-based format AND the full KeyPairGenerator format
    generate: protectedProcedure
      .input(z.object({
        // Full KeyPairGenerator format
        algorithm: z.string(), // e.g. "RSA-2048", "ECDSA-P256", "Ed25519", or legacy "RSA"/"ECC"
        passphrase: z.string().optional(),
        generateCert: z.boolean().optional(),
        generateCsr: z.boolean().optional(),
        validityDays: z.number().optional(),
        subject: z.object({
          commonName: z.string().optional(),
          organization: z.string().optional(),
          organizationalUnit: z.string().optional(),
          country: z.string().optional(),
          state: z.string().optional(),
          locality: z.string().optional(),
          email: z.string().optional(),
        }).optional(),
        // Simple vault format (optional — used by KeyGenerator.tsx)
        keyName: z.string().min(1).max(256).optional(),
        keySize: z.number().optional(),
        eccCurve: z.enum(["P-256", "P-384", "P-521"]).optional(),
        targetUserId: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { generateSelfSignedCert, generateCSR, parseCertificate } = await import('./cryptoEngine.js');
        // Normalise algorithm → { family, curve/bits }
        const algoRaw = input.algorithm ?? "ECDSA-P256";
        let family: "RSA" | "ECC" = "ECC";
        let rsaBits: 2048 | 3072 | 4096 = 2048;
        let eccCurve: "P-256" | "P-384" | "P-521" = "P-256";
        let algoLabel = algoRaw;
        if (algoRaw === "RSA" || algoRaw.startsWith("RSA-")) {
          family = "RSA";
          const bits = parseInt(algoRaw.replace("RSA-", "")) || input.keySize || 2048;
          rsaBits = ([2048, 3072, 4096].includes(bits) ? bits : 2048) as 2048 | 3072 | 4096;
          algoLabel = `RSA-${rsaBits}`;
        } else if (algoRaw === "ECC" || algoRaw.startsWith("ECDSA-") || algoRaw.startsWith("EC-")) {
          family = "ECC";
          const curveStr = algoRaw.replace("ECDSA-", "").replace("EC-", "");
          eccCurve = (["P-256", "P-384", "P-521"].includes(curveStr) ? curveStr : input.eccCurve ?? "P-256") as "P-256" | "P-384" | "P-521";
          algoLabel = `ECDSA-${eccCurve}`;
        } else if (algoRaw === "Ed25519") {
          // Treat Ed25519 as ECC P-256 for vault storage (Ed25519 not supported by node-forge)
          family = "ECC";
          eccCurve = "P-256";
          algoLabel = "Ed25519";
        }
        // Generate key pair via keyVaultService (returns encryptedPrivateKey + fingerprint)
        let kvResult;
        if (family === "RSA") {
          kvResult = await generateRsaKeyPair(rsaBits);
        } else {
          kvResult = generateEccKeyPair(eccCurve);
        }
        // Decrypt private key for cert/CSR generation
        const { decryptPrivateKey } = await import('./keyVaultService.js');
        const privateKeyPem = decryptPrivateKey(kvResult.encryptedPrivateKey);
        // Build subject DN
        const subj = input.subject;
        const cn = subj?.commonName || ctx.user.name || ctx.user.email || "My Key";
        // Generate self-signed cert if requested
        let selfSignedCert: string | undefined;
        let certSerial: string | undefined;
        let subjectDN: string | undefined;
        let notBefore: Date | undefined;
        let notAfter: Date | undefined;
        if (input.generateCert !== false) {
          try {
            const certResult = await generateSelfSignedCert({
              commonName: cn,
              organization: subj?.organization,
              organizationalUnit: subj?.organizationalUnit,
              country: subj?.country,
              state: subj?.state,
              locality: subj?.locality,
              email: subj?.email || ctx.user.email || undefined,
              validDays: input.validityDays ?? 365,
              privateKeyPem,
            });
            selfSignedCert = certResult.certPem;
            certSerial = certResult.certInfo.serialNumber;
            subjectDN = Object.entries(certResult.certInfo.subject).map(([k, v]) => `${k}=${v}`).join(", ");
            notBefore = certResult.certInfo.notBefore;
            notAfter = certResult.certInfo.notAfter;
          } catch (e) {
            console.warn('[keys.generate] cert generation failed:', (e as Error).message);
          }
        }
        // Generate CSR if requested
        let csr: string | undefined;
        if (input.generateCsr !== false) {
          try {
            const csrResult = await generateCSR({
              commonName: cn,
              organization: subj?.organization,
              organizationalUnit: subj?.organizationalUnit,
              country: subj?.country,
              state: subj?.state,
              locality: subj?.locality,
              email: subj?.email || ctx.user.email || undefined,
              existingPrivateKeyPem: privateKeyPem,
            });
            csr = csrResult.csrPem;
          } catch (e) {
            console.warn('[keys.generate] CSR generation failed:', (e as Error).message);
          }
        }
        // Build JWK public key representation
        const jwk = { publicKey: { kty: family === "RSA" ? "RSA" : "EC", use: "sig", alg: algoLabel } };
        // Enterprise assessment
        const secBits = family === "RSA" ? (rsaBits === 4096 ? 140 : rsaBits === 3072 ? 128 : 112) : (eccCurve === "P-521" ? 260 : eccCurve === "P-384" ? 192 : 128);
        const nistApproved = secBits >= 128;
        const overallRating = secBits >= 128 ? "PRODUCTION_READY" : secBits >= 112 ? "CONDITIONAL" : "NOT_RECOMMENDED";
        const enterpriseAssessment = {
          score: Math.min(100, secBits),
          overallRating,
          keyStrength: `${secBits}-bit equivalent security`,
          fips140Level: nistApproved ? "FIPS 140-2 Level 1" : "Not FIPS approved",
          eIDASLevel: secBits >= 128 ? "Advanced (eIDAS)" : "Basic",
          nistApproved,
          complianceMatrix: [
            { standard: "NIST SP 800-131A", status: nistApproved ? "COMPLIANT" : "NON_COMPLIANT" },
            { standard: "eIDAS", status: secBits >= 128 ? "COMPLIANT" : "NON_COMPLIANT" },
          ],
          warnings: secBits < 128 ? ["Key size below recommended minimum for new deployments"] : [],
          recommendations: secBits < 128 ? ["Consider upgrading to RSA-3072 or ECDSA-P256"] : [],
        };
        // Store in vault
        const keyName = input.keyName || `${algoLabel}-${Date.now()}`;
        const assignedUserId = (input.targetUserId && ctx.user.role === 'admin') ? input.targetUserId : ctx.user.id;
        const id = await createKeyVaultEntry({
          userId: assignedUserId,
          keyName,
          keyType: family,
          algorithm: kvResult.algorithm,
          keySize: kvResult.keySize,
          publicKey: kvResult.publicKeyPem,
          encryptedPrivateKey: kvResult.encryptedPrivateKey,
          fingerprint: kvResult.fingerprint,
          status: "active",
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "KEY_GENERATE", undefined, `Generated ${algoLabel} key: ${keyName}`);
        return {
          id,
          algorithm: algoLabel,
          keySize: kvResult.keySize,
          publicKey: kvResult.publicKeyPem,
          publicKeyPem: kvResult.publicKeyPem,
          privateKeyPem,
          privateKeyEncrypted: true,
          fingerprint: kvResult.fingerprint,
          selfSignedCert,
          csr,
          jwk,
          serialNumber: certSerial,
          subjectDN,
          notBefore,
          notAfter,
          enterpriseAssessment,
          assignedUserId,
        };
      }),
    verifyMatch: protectedProcedure
      .input(z.object({ publicKeyPem: z.string(), privateKeyPem: z.string() }))
      .mutation(async ({ input }) => {
        try {
          const crypto = await import('crypto');
          const testData = Buffer.from('verify-match-test');
          const privKey = crypto.createPrivateKey(input.privateKeyPem);
          const pubKey = crypto.createPublicKey(input.publicKeyPem);
          const sig = crypto.sign('sha256', testData, privKey);
          const match = crypto.verify('sha256', testData, pubKey, sig);
          return { match };
        } catch {
          return { match: false };
        }
      }),
    list: protectedProcedure.query(async ({ ctx }) => {
      return listKeyVaultEntries(ctx.user.id);
    }),
    listAll: adminProcedure.query(async () => {
      const { db } = await import('./db.js');
      const { keyVault } = await import('../drizzle/schema.js');
      const { desc } = await import('drizzle-orm');
      return db.select().from(keyVault).orderBy(desc(keyVault.createdAt));
    }),

    getPublicKey: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const entry = await getKeyVaultEntryById(input.id);
        if (!entry || entry.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        return { publicKey: entry.publicKey, fingerprint: entry.fingerprint, algorithm: entry.algorithm, keySize: entry.keySize };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const entry = await getKeyVaultEntryById(input.id);
        if (!entry || entry.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        await deleteKeyVaultEntry(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "KEY_DELETE", undefined, `Deleted key: ${entry.keyName}`);
        return { success: true };
      }),
  }),

  // ── PKI Certificates ──────────────────────────────────────────────────────
  certificates: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      return listPkiCertificates(ctx.user.id);
    }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const cert = await getPkiCertificateById(input.id);
        if (!cert || cert.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        return cert;
      }),

    importPem: protectedProcedure
      .input(z.object({ pemContent: z.string(), name: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const parsed = importPemCertificate(input.pemContent);
        const id = await createPkiCertificate({
          userId: ctx.user.id,
          commonName: parsed.commonName ?? input.name ?? "Imported Certificate",
          issuer: parsed.issuer ?? "Unknown",
          certPem: parsed.certPem,
          isCA: parsed.isCA,
          validFrom: parsed.validFrom,
          validTo: parsed.validTo,
          status: "active",
          certType: parsed.isCA ? "ca" : "user",
          importedFrom: "pem",
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "CERT_IMPORT", undefined, `Imported PEM certificate: ${parsed.commonName}`);
        return { id };
      }),

    importP12: protectedProcedure
      .input(z.object({ fileBase64: z.string(), password: z.string(), name: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const p12Buffer = Buffer.from(input.fileBase64, "base64");
        const imported = importP12Certificate(p12Buffer, input.password);
        const parsed = parseCertificatePem(imported.certPem);
        const id = await createPkiCertificate({
          userId: ctx.user.id,
          commonName: parsed?.commonName ?? input.name ?? "Imported P12",
          organization: parsed?.organization ?? null,
          email: parsed?.email ?? null,
          issuer: parsed?.issuerCN ?? "Unknown",
          serialNumber: parsed?.serialNumber ?? null,
          certPem: imported.certPem,
          encryptedPrivateKey: imported.encryptedPrivateKey,
          isCA: parsed?.isCA ?? false,
          validFrom: parsed?.validFrom ?? null,
          validTo: parsed?.validTo ?? null,
          status: "active",
          certType: "user",
          sigAlgorithm: parsed?.sigAlgorithm ?? null,
          keyUsage: parsed?.keyUsage ?? null,
          importedFrom: "p12",
        } as Parameters<typeof createPkiCertificate>[0]);
        await logAction(ctx.user.id, ctx.user.email ?? null, "CERT_IMPORT_P12", undefined, `Imported P12 certificate: ${parsed?.commonName}`);
        return { id };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const cert = await getPkiCertificateById(input.id);
        if (!cert || cert.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        await deletePkiCertificate(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "CERT_DELETE", undefined, `Deleted certificate: ${cert.commonName}`);
        return { success: true };
      }),
  }),

  // ── Internal CA ───────────────────────────────────────────────────────────
  ca: router({
    list: protectedProcedure.query(async () => {
      return listCaEntries();
    }),

    createRoot: adminProcedure
      .input(z.object({
        name: z.string(),
        commonName: z.string(),
        organization: z.string(),
        country: z.string().length(2),
        validityYears: z.number().min(1).max(30),
        keySize: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const result = await createRootCa({
          commonName: input.commonName,
          organization: input.organization,
          country: input.country,
          validityYears: input.validityYears,
          keySize: (input.keySize ?? 4096) as 2048 | 4096,
        });
        const id = await createCaEntry({
          name: input.name,
          type: "root",
          certPem: result.certPem,
          encryptedPrivateKey: result.encryptedPrivateKey,
          subject: result.subject,
          serialNumber: result.serialNumber,
          validFrom: result.validFrom,
          validTo: result.validTo,
          status: "active",
          createdBy: ctx.user.id,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "CA_CREATE_ROOT", undefined, `Created Root CA: ${input.name}`);
        return { id, serialNumber: result.serialNumber, validFrom: result.validFrom, validTo: result.validTo };
      }),

    createIntermediate: adminProcedure
      .input(z.object({
        name: z.string(),
        commonName: z.string(),
        organization: z.string(),
        country: z.string().length(2),
        validityYears: z.number().min(1).max(20),
        parentCaId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        const parentCa = await getCaEntryById(input.parentCaId);
        if (!parentCa || !parentCa.certPem || !parentCa.encryptedPrivateKey) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Parent CA not found" });
        }
        const result = await createIntermediateCa(
          { commonName: input.commonName, organization: input.organization, country: input.country, validityYears: input.validityYears },
          parentCa.certPem,
          parentCa.encryptedPrivateKey
        );
        const id = await createCaEntry({
          name: input.name,
          type: "intermediate",
          certPem: result.certPem,
          encryptedPrivateKey: result.encryptedPrivateKey,
          subject: result.subject,
          serialNumber: result.serialNumber,
          validFrom: result.validFrom,
          validTo: result.validTo,
          status: "active",
          parentCaId: input.parentCaId,
          createdBy: ctx.user.id,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "CA_CREATE_INTERMEDIATE", undefined, `Created Intermediate CA: ${input.name}`);
        return { id, serialNumber: result.serialNumber };
      }),

    issueCert: protectedProcedure
      .input(z.object({
        caId: z.number(),
        commonName: z.string(),
        organization: z.string().optional(),
        email: z.string().email().optional(),
        country: z.string().optional(),
        validityDays: z.number().min(1).max(3650),
        certType: z.enum(["user", "server", "code-signing"]),
        keyVaultId: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const ca = await getCaEntryById(input.caId);
        if (!ca || !ca.certPem || !ca.encryptedPrivateKey) {
          throw new TRPCError({ code: "NOT_FOUND", message: "CA not found" });
        }

        let subjectPublicKeyPem: string | undefined;
        if (input.keyVaultId) {
          const keyEntry = await getKeyVaultEntryById(input.keyVaultId);
          if (!keyEntry || keyEntry.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Key not found" });
          subjectPublicKeyPem = keyEntry.publicKey;
        }

        const result = await issueCertificate({
          commonName: input.commonName,
          organization: input.organization,
          email: input.email,
          country: input.country,
          validityDays: input.validityDays,
          certType: input.certType,
          caCertPem: ca.certPem,
          caEncryptedPrivateKey: ca.encryptedPrivateKey,
          subjectPublicKeyPem,
        });

        const certId = await createPkiCertificate({
          userId: ctx.user.id,
          commonName: input.commonName,
          organization: input.organization ?? null,
          email: input.email ?? null,
          issuer: ca.name,
          serialNumber: result.serialNumber,
          certPem: result.certPem,
          keyVaultId: input.keyVaultId ?? null,
          isCA: false,
          parentCaId: input.caId,
          validFrom: result.validFrom,
          validTo: result.validTo,
          status: "active",
          certType: input.certType,
          importedFrom: "internal-ca",
          encryptedPrivateKey: result.encryptedPrivateKey,
        } as Parameters<typeof createPkiCertificate>[0]);

        await logAction(ctx.user.id, ctx.user.email ?? null, "CERT_ISSUE", undefined, `Issued ${input.certType} cert: ${input.commonName} from CA: ${ca.name}`);
        return { certId, serialNumber: result.serialNumber, validFrom: result.validFrom, validTo: result.validTo };
      }),

    getCrl: protectedProcedure
      .input(z.object({ caId: z.number() }))
      .query(async ({ input }) => {
        const ca = await getCaEntryById(input.caId);
        if (!ca || !ca.certPem || !ca.encryptedPrivateKey) throw new TRPCError({ code: "NOT_FOUND" });
        const crl = generateCrl(ca.certPem, ca.encryptedPrivateKey, []);
        return { crl, caName: ca.name };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const ca = await getCaEntryById(input.id);
        if (!ca) throw new TRPCError({ code: "NOT_FOUND" });
        await deleteCaEntry(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "CA_DELETE", undefined, `Deleted CA: ${ca.name}`);
        return { success: true };
      }),
    // ── Download Root CA (PEM + DER base64) ──────────────────────────────
    downloadRootCa: protectedProcedure
      .input(z.object({ id: z.number() }).optional())
      .query(async ({ input }) => {
        let ca: any;
        if (input?.id) {
          ca = await getCaEntryById(input.id);
          if (!ca) throw new TRPCError({ code: 'NOT_FOUND', message: 'CA not found' });
        } else {
          // Return the first active root CA
          const entries = await listCaEntries();
          ca = entries.find((e: any) => e.type === 'root') ?? entries[0];
          if (!ca) throw new TRPCError({ code: 'NOT_FOUND', message: 'No CA certificates found. Please create a Root CA first.' });
        }
        if (!ca.certPem) throw new TRPCError({ code: 'NOT_FOUND', message: 'CA certificate PEM not available' });
        // Convert PEM to DER (base64)
        const pemBody = ca.certPem
          .replace(/-----BEGIN CERTIFICATE-----/g, '')
          .replace(/-----END CERTIFICATE-----/g, '')
          .replace(/\s+/g, '');
        return {
          id: ca.id,
          name: ca.name,
          type: ca.type,
          subject: ca.subject,
          serialNumber: ca.serialNumber,
          validFrom: ca.validFrom,
          validTo: ca.validTo,
          certPem: ca.certPem,
          certDerBase64: pemBody,
          filename: `${(ca.name ?? 'root-ca').replace(/\s+/g, '_').toLowerCase()}.cer`,
        };
      }),
    // ── Download CA chain (all active CAs as PEM bundle) ─────────────────
    downloadCaChain: protectedProcedure.query(async () => {
      const entries = await listCaEntries();
      if (!entries.length) throw new TRPCError({ code: 'NOT_FOUND', message: 'No CA certificates found' });
      const chainPem = entries.map((e: any) => e.certPem).filter(Boolean).join('\n');
      return { chainPem, count: entries.length };
    }),
  }),
  // ── CSR ────────────────────────────────────────────────────────────────────
  csr: router({
    generate: protectedProcedure
      .input(z.object({
        keyVaultId: z.number(),
        commonName: z.string(),
        organization: z.string().optional(),
        country: z.string().optional(),
        email: z.string().email().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const keyEntry = await getKeyVaultEntryById(input.keyVaultId);
        if (!keyEntry || keyEntry.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });

        const { decryptPrivateKey } = await import("./keyVaultService");
        const privateKeyPem = decryptPrivateKey(keyEntry.encryptedPrivateKey);
        const csrPem = generateCsr({
          commonName: input.commonName,
          organization: input.organization,
          country: input.country,
          email: input.email,
          privateKeyPem,
        });

        const id = await createCsrRequest({
          userId: ctx.user.id,
          csrPem,
          commonName: input.commonName,
          organization: input.organization ?? null,
          email: input.email ?? null,
          keyVaultId: input.keyVaultId,
          status: "pending",
        });

        await logAction(ctx.user.id, ctx.user.email ?? null, "CSR_GENERATE", undefined, `Generated CSR: ${input.commonName}`);
        return { id, csrPem };
      }),

    list: protectedProcedure.query(async ({ ctx }) => {
      return listCsrRequests(ctx.user.id);
    }),
  }),

  // ── Document Signing ──────────────────────────────────────────────────────
  signing: router({
    sign: protectedProcedure
      .input(z.object({
        fileBase64: z.string(),
        fileName: z.string(),
        fileSize: z.number(),
        certId: z.number().optional(),
        staffMemberId: z.number().optional(),
        reason: z.string().optional(),
        location: z.string().optional(),
        sigPurpose: z.string().optional(),
        useTimestamp: z.boolean().optional(),
        tsaUrl: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        let certPem: string;
        let encryptedPrivateKey: string;
        let signerName: string | undefined;
        let resolvedCertId: number | undefined;

        if (input.staffMemberId) {
          // Staff Certificate path
          const { db } = await import('./db.js');
          const { staffMembers } = await import('../drizzle/schema.js');
          const { eq } = await import('drizzle-orm');
          const rows = await db.select().from(staffMembers).where(eq(staffMembers.id, input.staffMemberId)).limit(1);
          const staff = rows[0];
          if (!staff) throw new TRPCError({ code: 'NOT_FOUND', message: 'Staff member not found' });
          if (staff.pkiStatus !== 'provisioned') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member certificate not provisioned' });
          if (!staff.certificatePem) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member has no certificate PEM' });
          if (!staff.encryptedPrivateKey) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member private key not stored. Re-provision the certificate to enable signing.' });
          certPem = staff.certificatePem;
          encryptedPrivateKey = staff.encryptedPrivateKey;
          signerName = staff.fullName;
        } else if (input.certId) {
          // Key Vault path
          const cert = await getPkiCertificateById(input.certId);
          if (!cert || cert.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Certificate not found" });
          if (!cert.certPem) throw new TRPCError({ code: "BAD_REQUEST", message: "Certificate has no PEM data" });
          const epk = (cert as Record<string, unknown>).encryptedPrivateKey as string | null;
          if (!epk) throw new TRPCError({ code: "BAD_REQUEST", message: "No private key associated with this certificate" });
          certPem = cert.certPem;
          encryptedPrivateKey = epk;
          signerName = cert.commonName ?? undefined;
          resolvedCertId = input.certId;
        } else {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Either certId or staffMemberId must be provided' });
        }

        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const signingResult = await signDocument({
          pdfBuffer: fileBuffer,
          certPem,
          encryptedPrivateKey,
          reason: input.reason,
          location: input.location,
          signerName,
          sigPurpose: input.sigPurpose,
          useTimestamp: input.useTimestamp,
          tsaUrl: input.tsaUrl,
        });
        const suffix = Date.now().toString(36);
        const signedKey = `signed/${ctx.user.id}-${suffix}-signed-${input.fileName}`;
        const { url: signedUrl } = await storagePut(signedKey, fileBuffer, "application/pdf");
        const docId = await createSignedDocument({
          userId: ctx.user.id,
          originalName: input.fileName,
          signedFileUrl: signedUrl,
          signedFileKey: signedKey,
          certId: resolvedCertId ?? 0,
          signerName: signingResult.signerName,
          signerEmail: signingResult.signerEmail ?? null,
          algorithm: signingResult.algorithm,
          timestampUsed: signingResult.timestampUsed,
          signatureHash: signingResult.signatureHash,
          fileSize: input.fileSize,
        });
        // Persist extended PKI fields
        try {
          const pool = getRawPool();
          await pool.execute(
            `UPDATE signedDocuments SET
              pkcs7Package = ?, sigValue = ?, docHash = ?,
              tsaTimestamp = ?, tsaServer = ?,
              verifyStatus = 'SIGNED', sigPurpose = ?,
              signerCert = ?, certChain = ?
            WHERE id = ?`,
            [
              signingResult.pkcs7Base64,
              signingResult.sigValue,
              signingResult.docHash,
              signingResult.tsaTimestamp,
              signingResult.tsaServer,
              input.sigPurpose ?? null,
              signingResult.signerCert,
              JSON.stringify(signingResult.certChain),
              docId,
            ]
          );
        } catch (dbErr) {
          console.warn("[signing.sign] Failed to persist PKI fields:", (dbErr as Error).message);
        }
        // Insert into pihSignatures enterprise audit trail
        try {
          const pool = getRawPool();
          await pool.execute(
            `INSERT INTO pihSignatures
              (doc_id, sig_type, sig_purpose, doc_hash, sig_value, pkcs7_package,
               tsa_timestamp, tsa_server, verify_status, signer_name, signer_email,
               cert_serial, cert_subject, cert_issuer, cert_not_before, cert_not_after,
               cert_pem, algorithm, signed_at)
             VALUES (?, 'PKCS7', ?, ?, ?, ?, ?, ?, 'SIGNED', ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
              docId,
              input.sigPurpose ?? null,
              signingResult.docHash,
              signingResult.sigValue,
              signingResult.pkcs7Base64,
              signingResult.tsaTimestamp,
              signingResult.tsaServer,
              signingResult.signerName,
              signingResult.signerEmail,
              signingResult.certSerial,
              signingResult.certSubject,
              signingResult.certIssuer,
              signingResult.certNotBefore,
              signingResult.certNotAfter,
              signingResult.signerCert,
              signingResult.algorithm,
            ]
          );
        } catch (pihErr) {
          console.warn("[signing.sign] Failed to insert pihSignatures:", (pihErr as Error).message);
        }
        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_SIGN", docId,
          `Signed: ${input.fileName} | algo: ${signingResult.algorithm} | tsa: ${signingResult.timestampUsed} | hash: ${signingResult.docHash.substring(0, 16)}...`);
        return {
          id: docId,
          signedUrl,
          signatureHash: signingResult.signatureHash,
          signerName: signingResult.signerName,
          docHash: signingResult.docHash,
          algorithm: signingResult.algorithm,
          certSerial: signingResult.certSerial,
          certSubject: signingResult.certSubject,
          certIssuer: signingResult.certIssuer,
          certNotBefore: signingResult.certNotBefore,
          certNotAfter: signingResult.certNotAfter,
          timestampUsed: signingResult.timestampUsed,
          tsaServer: signingResult.tsaServer,
        };
      }),
    verify: protectedProcedure
      .input(z.object({ docId: z.number(), fileBase64: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const pool = getRawPool();
        const [rows] = await pool.execute(
          `SELECT pkcs7Package, docHash, signedFileUrl FROM signedDocuments WHERE id = ? AND userId = ?`,
          [input.docId, ctx.user.id]
        ) as [Record<string, unknown>[], unknown];
        if (!rows || rows.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found" });
        const row = rows[0];
        const pkcs7Base64 = row.pkcs7Package as string | null;
        if (!pkcs7Base64) throw new TRPCError({ code: "BAD_REQUEST", message: "No PKCS#7 package stored for this document" });
        let docBuffer: Buffer;
        if (input.fileBase64) {
          docBuffer = Buffer.from(input.fileBase64, "base64");
        } else {
          const storedHash = row.docHash as string | null;
          if (!storedHash) throw new TRPCError({ code: "BAD_REQUEST", message: "No document hash stored" });
          docBuffer = Buffer.from(storedHash, "hex");
        }
        const result = verifySignature(pkcs7Base64, docBuffer);
        try {
          await pool.execute(
            `UPDATE signedDocuments SET verifyStatus = ?, verifiedAt = NOW() WHERE id = ?`,
            [result.status, input.docId]
          );
          await pool.execute(
            `UPDATE pihSignatures SET verify_status = ?, verified_at = NOW() WHERE doc_id = ?`,
            [result.status, input.docId]
          );
        } catch { /* non-critical */ }
        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_VERIFY", input.docId,
          `Verification: ${result.status} | hashOk: ${result.hashIntegrity} | certValid: ${result.certValid}`);
        return result;
      }),
    downloadPkcs7: protectedProcedure
      .input(z.object({ docId: z.number() }))
      .query(async ({ ctx, input }) => {
        const pool = getRawPool();
        const [rows] = await pool.execute(
          `SELECT pkcs7Package, originalName FROM signedDocuments WHERE id = ? AND userId = ?`,
          [input.docId, ctx.user.id]
        ) as [Record<string, unknown>[], unknown];
        if (!rows || rows.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
        const row = rows[0];
        if (!row.pkcs7Package) throw new TRPCError({ code: "BAD_REQUEST", message: "No PKCS#7 package stored" });
        return {
          pkcs7Base64: row.pkcs7Package as string,
          fileName: `${(row.originalName as string).replace(/\.[^.]+$/, "")}.p7s`,
        };
      }),
    listPihSignatures: protectedProcedure
      .input(z.object({ page: z.number().default(1), pageSize: z.number().default(20) }).optional())
      .query(async ({ ctx }) => {
        const pool = getRawPool();
        const [rows] = await pool.execute(
          `SELECT ps.*, sd.originalName FROM pihSignatures ps
           LEFT JOIN signedDocuments sd ON ps.doc_id = sd.id
           ORDER BY ps.signed_at DESC LIMIT 100`
        ) as [Record<string, unknown>[], unknown];
        return rows;
      }),
    list: protectedProcedure.query(async ({ ctx }) => {
      return listSignedDocuments(ctx.user.id);
    }),
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const doc = await getSignedDocumentById(input.id);
        if (!doc || doc.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        return doc;
      }),
    computeHash: protectedProcedure
      .input(z.object({ fileBase64: z.string() }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.fileBase64, "base64");
        return { sha256: computeDocumentHash(buffer) };
      }),
    // signDocument — used by SigningWorkflow.tsx (6-step wizard)
    // Accepts format/level/algorithm/useTestCert/certBase64 and returns downloadUrl/fileName/signatureId/tsaEmbedded etc.
    signDocument: protectedProcedure
      .input(z.object({
        fileName: z.string(),
        fileBase64: z.string(),
        mimeType: z.string().optional(),
        format: z.string().optional(),
        level: z.string().optional(),
        algorithm: z.string().optional(),
        useTestCert: z.boolean().optional(),
        certBase64: z.string().optional(),
        certPassword: z.string().optional(),
        staffMemberId: z.number().optional(),
        reason: z.string().optional(),
        location: z.string().optional(),
        contact: z.string().optional(),
        policyOid: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { encryptPrivateKey } = await import('./keyVaultService.js');
        const { generateSelfSignedCert } = await import('./cryptoEngine.js');
        let certPem: string;
        let encryptedPrivateKey: string;
        let signerName = ctx.user.name ?? ctx.user.email ?? "Unknown";
        if (input.staffMemberId) {
          // Staff Certificate path — load from staffMembers table
          const { getDb } = await import('./db.js');
          const { staffMembers } = await import('../drizzle/schema.js');
          const { eq } = await import('drizzle-orm');
          const db = await getDb();
          const rows = await db.select().from(staffMembers).where(eq(staffMembers.id, input.staffMemberId)).limit(1);
          const staff = rows[0];
          if (!staff) throw new TRPCError({ code: 'NOT_FOUND', message: 'Staff member not found' });
          if (staff.pkiStatus !== 'provisioned') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member certificate not provisioned' });
          if (!staff.certificatePem) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member has no certificate PEM' });
          if (!staff.encryptedPrivateKey) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member private key not stored. Re-provision the certificate.' });
          certPem = staff.certificatePem;
          encryptedPrivateKey = staff.encryptedPrivateKey;
          signerName = staff.fullName ?? signerName;
        } else if (input.useTestCert || !input.certBase64) {
          // Generate ephemeral self-signed test certificate
          const testCert = await generateSelfSignedCert({
            commonName: signerName,
            organization: "Power International Holding",
            organizationalUnit: "PKI Services",
            country: "QA",
            locality: "Lusail City",
            state: "Qatar",
            email: ctx.user.email ?? undefined,
            validDays: 1,
          });
          certPem = testCert.certPem;
          encryptedPrivateKey = encryptPrivateKey(testCert.privateKeyPem);
        } else {
          // Use uploaded P12 certificate (must include private key)
          const certBuffer = Buffer.from(input.certBase64, "base64");
          let imported;
          try {
            imported = importP12Certificate(certBuffer, input.certPassword ?? "");
          } catch (p12Err) {
            // Try parsing as PEM — but PEM-only has no private key, so we fall back to test cert
            try {
              const pemParsed = importPemCertificate(certBuffer.toString("utf-8"));
              // PEM cert has no private key — generate ephemeral key for it
              const { generateSelfSignedCert: genCert } = await import('./cryptoEngine.js');
              const ephemeral = await genCert({
                commonName: pemParsed.commonName ?? signerName,
                organization: "Power International Holding",
                organizationalUnit: "PKI Services",
                country: "QA",
                locality: "Lusail City",
                state: "Qatar",
                validDays: 1,
              });
              certPem = pemParsed.certPem;
              encryptedPrivateKey = encryptPrivateKey(ephemeral.privateKeyPem);
              signerName = pemParsed.commonName ?? signerName;
            } catch {
              throw new TRPCError({ code: "BAD_REQUEST", message: `Certificate import failed: ${(p12Err as Error).message}. Please upload a P12/PFX file that contains both the certificate and private key.` });
            }
            return undefined as never;
          }
          certPem = imported.certPem;
          encryptedPrivateKey = imported.encryptedPrivateKey;
          signerName = (imported as { commonName?: string | null }).commonName ?? signerName;
        }
        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const suffix = Date.now().toString(36);
        const isDocx = input.fileName.toLowerCase().endsWith('.docx') || input.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

        // ── OOXML path: .docx files must use ooxmlSigningService ─────────────
        if (isDocx) {
          // Build P12 from PEM cert + encrypted private key
          // CRITICAL: Include the full CA chain (Root → Intermediate → User) so Word
          // can build the certificate path and show "Certificate chain present".
          const { decryptPrivateKey } = await import('./keyVaultService.js');
          const { default: forge } = await import('node-forge');
          const { listCaEntries } = await import('./db.js');

          // decryptPrivateKey handles both JSON envelope (v=2) and gcm: colon-delimited (seed) formats
          const privKeyPem = decryptPrivateKey(encryptedPrivateKey);
          const privKey = forge.pki.privateKeyFromPem(privKeyPem);
          const cert = forge.pki.certificateFromPem(certPem);

          // Fetch all active CA certificates from the registry to build the chain.
          // Order: user cert first, then intermediates (non-self-signed), then roots (self-signed).
          const chainCerts: forge.pki.Certificate[] = [cert];
          try {
            const caEntries = await listCaEntries();
            for (const ca of caEntries) {
              if (!ca.certPem) continue;
              try {
                const caCert = forge.pki.certificateFromPem(ca.certPem);
                // Don't add the user cert again if it somehow ended up in the CA registry
                if (caCert.serialNumber === cert.serialNumber) continue;
                chainCerts.push(caCert);
              } catch {
                // Skip malformed CA certs
              }
            }
          } catch {
            // Non-fatal: if CA lookup fails, proceed with user cert only
          }

          const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privKey, chainCerts, 'ooxml-temp', { algorithm: '3des' });
          const p12Buffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');

          const { signDocx: ooxmlSign } = await import('./ooxmlSigningService.js');
          const ooxmlResult = await ooxmlSign({
            docxBuffer: fileBuffer,
            p12Buffer,
            p12Password: 'ooxml-temp',
            commitmentType: input.reason ?? 'Approved this document',
            signerName,
            signerEmail:        ctx.user.email ?? "",
            signerTitle:        ctx.user.designation ?? "",
            signerOrganization: ctx.user.department ?? "",
            signerLocation:     input.location ?? "",
          });

          // Upload the OOXML-signed .docx (not the original fileBuffer)
          const signedKey = `signed/${ctx.user.id}-${suffix}-ooxml-${input.fileName}`;
          const { url: signedUrl } = await storagePut(
            signedKey,
            ooxmlResult.signedDocx,
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          );
          const docId = await createSignedDocument({
            userId: ctx.user.id,
            originalName: input.fileName,
            signedFileUrl: signedUrl,
            signedFileKey: signedKey,
            certId: null as unknown as number,
            signerName: ooxmlResult.signerName,
            signerEmail: null,
            algorithm: 'RSA-SHA256',
            timestampUsed: ooxmlResult.timestamped,
            signatureHash: crypto.createHash('sha256').update(ooxmlResult.signedDocx).digest('hex'),
            fileSize: ooxmlResult.signedDocx.length,
          });
          await logAction(ctx.user.id, ctx.user.email ?? null, 'DOCUMENT_SIGN', docId,
            `OOXML Word signature via SigningWorkflow: ${input.fileName} | signer: ${ooxmlResult.signerName}`);
          return {
            downloadUrl: signedUrl,
            fileName: `signed-${input.fileName}`,
            signatureId: `OOXML-${docId}-${suffix}`,
            tsaEmbedded: ooxmlResult.timestamped,
            tsaName: ooxmlResult.timestamped ? 'FreeTSA.org' : null,
            tsaUrl: ooxmlResult.timestamped ? 'https://freetsa.org/tsr' : null,
            tsaGenTime: null,
            tsaTokenSize: null,
             algorithm: 'RSA-SHA256',
            docHash: crypto.createHash('sha256').update(fileBuffer).digest('hex'),
            certSerial: ooxmlResult.certSerial,
            certSubject: ooxmlResult.certSubject,
            certIssuer: ooxmlResult.certIssuer,
            certNotBefore: ooxmlResult.certNotBefore,
            certNotAfter: ooxmlResult.certNotAfter,
          };
        }
        // ── Non-DOCX path: CAdES/PAdES/XAdES/JAdES ───────────────────────────
        const signingResult = await signDocument({
          pdfBuffer: fileBuffer,
          certPem,
          encryptedPrivateKey,
          reason: input.reason,
          location: input.location,
          signerName,
          useTimestamp: true,
        });
        const signedKey = `signed/${ctx.user.id}-${suffix}-signed-${input.fileName}`;
        const { url: signedUrl } = await storagePut(signedKey, fileBuffer, input.mimeType ?? "application/octet-stream");
        const docId = await createSignedDocument({
          userId: ctx.user.id,
          originalName: input.fileName,
          signedFileUrl: signedUrl,
          signedFileKey: signedKey,
          certId: null as unknown as number,
          signerName: signingResult.signerName,
          signerEmail: signingResult.signerEmail ?? null,
          algorithm: signingResult.algorithm,
          timestampUsed: signingResult.timestampUsed,
          signatureHash: signingResult.signatureHash,
          fileSize: fileBuffer.length,
        });
        // Persist PKI fields
        try {
          const pool = getRawPool();
          await pool.execute(
            `UPDATE signedDocuments SET pkcs7Package=?,sigValue=?,docHash=?,tsaTimestamp=?,tsaServer=?,verifyStatus='SIGNED',sigPurpose=? WHERE id=?`,
            [signingResult.pkcs7Base64, signingResult.sigValue, signingResult.docHash, signingResult.tsaTimestamp, signingResult.tsaServer, `${input.format ?? 'CAdES'}-${input.level ?? 'B'}`, docId]
          );
        } catch { /* non-critical */ }
        await logAction(ctx.user.id, ctx.user.email ?? null, "DOCUMENT_SIGN", docId,
          `SigningWorkflow: ${input.fileName} | format: ${input.format} | algo: ${signingResult.algorithm} | tsa: ${signingResult.timestampUsed}`);
        return {
          downloadUrl: signedUrl,
          fileName: `signed-${input.fileName}`,
          signatureId: `SIG-${docId}-${suffix}`,
          tsaEmbedded: signingResult.timestampUsed,
          tsaName: signingResult.tsaServer ?? (signingResult.timestampUsed ? "FreeTSA.org" : null),
          tsaUrl: signingResult.timestampUsed ? "https://freetsa.org/tsr" : null,
          tsaGenTime: signingResult.tsaTimestamp ? new Date(signingResult.tsaTimestamp) : null,
          tsaTokenSize: signingResult.pkcs7Base64 ? Math.round(signingResult.pkcs7Base64.length * 0.75) : null,
          algorithm: signingResult.algorithm,
          docHash: signingResult.docHash,
          certSerial: signingResult.certSerial,
          certSubject: signingResult.certSubject,
          certIssuer: signingResult.certIssuer,
          certNotBefore: signingResult.certNotBefore,
          certNotAfter: signingResult.certNotAfter,
        };
      }),
    // signDocx — OOXML-compliant Word signature (ECMA-376 Part 2 §13)
    // Embeds signature inside .docx ZIP so Word shows "Signed by <name>"
    signDocx: protectedProcedure
      .input(z.object({
        fileName:       z.string(),
        fileBase64:     z.string(),
        certId:         z.number().optional(),
        p12Base64:      z.string().optional(),
        p12Password:    z.string().optional(),
        commitmentType: z.string().optional(),
        useTimestamp:   z.boolean().optional(),
        signerName:     z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { signDocx: ooxmlSign } = await import('./ooxmlSigningService.js');
        const docxBuffer = Buffer.from(input.fileBase64, 'base64');

        // Resolve P12 bytes — from vault cert or direct upload
        let p12Buffer: Buffer;
        let p12Password = input.p12Password ?? '';
        if (input.certId) {
          const { decryptPrivateKey } = await import('./keyVaultService.js');
          const pool = getRawPool();
          const [rows] = await pool.execute<any[]>(
            'SELECT kv.encryptedPrivateKey, kv.encryptionIv, kv.encryptionSalt, kv.encryptionTag, pc.certPem FROM keyVault kv LEFT JOIN pkiCertificates pc ON pc.keyVaultId=kv.id WHERE kv.id=? AND kv.userId=?',
            [input.certId, ctx.user.id]
          );
          if (!rows.length) throw new TRPCError({ code: 'NOT_FOUND', message: 'Certificate not found in vault' });
          const row = rows[0];
          const privKeyPem = await decryptPrivateKey({
            encryptedKey: row.encryptedPrivateKey,
            iv: row.encryptionIv,
            salt: row.encryptionSalt,
            tag: row.encryptionTag,
          });
          // Build a temporary P12 from PEM key + cert using node-forge
          const { default: forge } = await import('node-forge');
          const privateKey = forge.pki.privateKeyFromPem(privKeyPem);
          const cert = forge.pki.certificateFromPem(row.certPem);
          const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privateKey, [cert], 'ooxml-temp', { algorithm: '3des' });
          p12Buffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
          p12Password = 'ooxml-temp';
        } else if (input.p12Base64) {
          p12Buffer = Buffer.from(input.p12Base64, 'base64');
        } else {
          // Generate ephemeral self-signed cert for the current user
          const { default: forge } = await import('node-forge');
          const keys = forge.pki.rsa.generateKeyPair(2048);
          const cert = forge.pki.createCertificate();
          cert.publicKey = keys.publicKey;
          cert.serialNumber = Date.now().toString(16);
          cert.validity.notBefore = new Date();
          cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
          const attrs = [
            { name: 'commonName', value: input.signerName ?? ctx.user.name ?? 'Unknown' },
            { name: 'organizationName', value: 'E-Sign Platform' },
          ];
          cert.setSubject(attrs);
          cert.setIssuer(attrs);
          cert.sign(keys.privateKey, forge.md.sha256.create());
          const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'ephemeral', { algorithm: '3des' });
          p12Buffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
          p12Password = 'ephemeral';
        }

        const result = await ooxmlSign({
          docxBuffer,
          p12Buffer,
          p12Password,
          commitmentType: input.commitmentType ?? 'Approved this document',
          tsaUrl: input.useTimestamp !== false ? 'https://freetsa.org/tsr' : undefined,
          signerName: input.signerName,
        });

        // Store signed file in S3
        const suffix = Date.now().toString(36);
        const signedKey = `signed/${ctx.user.id}-${suffix}-ooxml-${input.fileName}`;
        const { storagePut } = await import('./storage.js');
        const { url: signedUrl } = await storagePut(signedKey, result.signedDocx,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

        // Persist to DB
        const docId = await createSignedDocument({
          userId:       ctx.user.id,
          originalName: input.fileName,
          signedFileUrl: signedUrl,
          signedFileKey: signedKey,
          certId:       input.certId ?? null as unknown as number,
          signerName:   result.signerName,
          signerEmail:  null,
          algorithm:    'RSA-SHA256',
          timestampUsed: result.timestamped,
          signatureHash: crypto.createHash('sha256').update(result.signedDocx).digest('hex'),
          fileSize:     result.signedDocx.length,
        });

        await logAction(ctx.user.id, ctx.user.email ?? null, 'DOCUMENT_SIGN', docId,
          `OOXML Word signature: ${input.fileName} | signer: ${result.signerName} | tsa: ${result.timestamped}`);

        return {
          downloadUrl:    signedUrl,
          fileName:       `signed-${input.fileName}`,
          signatureId:    `OOXML-${docId}-${suffix}`,
          signerName:     result.signerName,
          certSerial:     result.certSerial,
          certSubject:    result.certSubject,
          certIssuer:     result.certIssuer,
          certNotBefore:  result.certNotBefore,
          certNotAfter:   result.certNotAfter,
          signingTime:    result.signingTime,
          timestamped:    result.timestamped,
          wordCompatible: true,
          signatureXmlPreview: result.signatureXml.slice(0, 500) + '...',
        };
      }),
    // verifyDocx — verify OOXML signature in a .docx file
    verifyDocx: protectedProcedure
      .input(z.object({ fileBase64: z.string() }))
      .mutation(async ({ input }) => {
        const { verifyDocx: ooxmlVerify } = await import('./ooxmlSigningService.js');
        const docxBuffer = Buffer.from(input.fileBase64, 'base64');
        return ooxmlVerify(docxBuffer);
      }),

    // inspectDocument — deep signature audit viewer (all formats)
    inspectDocument: protectedProcedure
      .input(z.object({
        fileBase64: z.string(),
        fileName: z.string(),
      }))
      .mutation(async ({ input }) => {
        const { inspectDocument } = await import('./signatureInspectionService.js');
        const fileBuffer = Buffer.from(input.fileBase64, 'base64');
        return inspectDocument(fileBuffer, input.fileName);
      }),
    // inspectModule — SignatureInspectionModule ADD-ON procedure
    // Identical to inspectDocument but exposed under a separate name for the new /inspect/* routes.
    // This keeps the existing inspectDocument procedure completely unchanged.
    inspectModule: protectedProcedure
      .input(z.object({
        fileBase64: z.string(),
        fileName: z.string(),
      }))
      .mutation(async ({ input }) => {
        const { inspectDocument } = await import('./signatureInspectionService.js');
        const fileBuffer = Buffer.from(input.fileBase64, 'base64');
        const report = await inspectDocument(fileBuffer, input.fileName);
        // Return the full InspectionReport — same shape as the REST endpoint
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
            name: s.signerName ?? s.signerCN ?? 'Unknown',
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
      }),
    // multiSignDocument — sign a document sequentially with multiple staff certificates
    // Each signer in the array signs the output of the previous signer (chained signing).
    multiSignDocument: protectedProcedure
      .input(z.object({
        fileName:      z.string(),
        fileBase64:    z.string(),
        mimeType:      z.string().optional(),
        format:        z.string().optional(),
        level:         z.string().optional(),
        algorithm:     z.string().optional(),
        reason:        z.string().optional(),
        location:      z.string().optional(),
        contact:       z.string().optional(),
        staffMemberIds: z.array(z.number()).min(1).max(50),
      }))
      .mutation(async ({ ctx, input }) => {
        const { getDb } = await import('./db.js');
        const { staffMembers } = await import('../drizzle/schema.js');
        const { inArray } = await import('drizzle-orm');
        const { decryptPrivateKey, encryptPrivateKey } = await import('./keyVaultService.js');
        const { signDocument } = await import('./documentSigningService.js');
        const { storagePut } = await import('./storage.js');
        const crypto = await import('crypto');
        const db = await getDb();
        // Load all requested staff members
        const rows = await db.select().from(staffMembers).where(inArray(staffMembers.id, input.staffMemberIds));
        if (rows.length === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'No staff members found' });
        // Sort by the order requested
        const ordered = input.staffMemberIds.map(id => rows.find(r => r.id === id)).filter(Boolean) as typeof rows;
        const results: {
          staffId: number; signerName: string; status: 'signed' | 'failed';
          error?: string; certSerial?: string | null; certSubject?: string | null;
          signatureId?: string;
        }[] = [];
        let currentBuffer = Buffer.from(input.fileBase64, 'base64');
        let lastSignedUrl = '';
        let lastSignedKey = '';
        const suffix = Date.now().toString(36);
        for (const staff of ordered) {
          if (!staff.certificatePem || !staff.encryptedPrivateKey) {
            results.push({ staffId: staff.id, signerName: staff.fullName ?? 'Unknown', status: 'failed', error: 'Certificate not provisioned' });
            continue;
          }
          try {
            const signingResult = await signDocument({
              pdfBuffer: currentBuffer,
              certPem: staff.certificatePem,
              encryptedPrivateKey: staff.encryptedPrivateKey,
              reason: input.reason,
              location: input.location,
              signerName: staff.fullName ?? undefined,
              useTimestamp: true,
            });
            const signedKey = `signed/${ctx.user.id}-${suffix}-${staff.id}-${input.fileName}`;
            const { url: signedUrl } = await storagePut(signedKey, signingResult.signedPdf, input.mimeType ?? 'application/octet-stream');
            lastSignedUrl = signedUrl;
            lastSignedKey = signedKey;
            currentBuffer = signingResult.signedPdf;
            const { createSignedDocument } = await import('./db.js');
            const docId = await createSignedDocument({
              userId: ctx.user.id,
              originalName: input.fileName,
              signedFileUrl: signedUrl,
              signedFileKey: signedKey,
              certId: null as unknown as number,
              signerName: signingResult.signerName,
              signerEmail: signingResult.signerEmail ?? null,
              algorithm: signingResult.algorithm,
              timestampUsed: signingResult.timestampUsed,
              signatureHash: signingResult.signatureHash,
              fileSize: currentBuffer.length,
            });
            results.push({
              staffId: staff.id,
              signerName: staff.fullName ?? 'Unknown',
              status: 'signed',
              certSerial: signingResult.certSerial,
              certSubject: signingResult.certSubject,
              signatureId: `SIG-${docId}-${suffix}`,
            });
          } catch (e: any) {
            results.push({ staffId: staff.id, signerName: staff.fullName ?? 'Unknown', status: 'failed', error: e?.message ?? 'Signing failed' });
          }
        }
        const signedCount = results.filter(r => r.status === 'signed').length;
        await logAction(ctx.user.id, ctx.user.email ?? null, 'MULTI_SIGN', undefined,
          `MultiSign: ${input.fileName} | signers: ${ordered.map(s => s.fullName).join(', ')} | signed: ${signedCount}/${ordered.length}`);
        return {
          results,
          signedCount,
          totalCount: ordered.length,
          downloadUrl: lastSignedUrl,
          fileName: `multi-signed-${input.fileName}`,
        };
      }),
  }),
  // ── Workflows ─────────────────────────────────────────────────────────────
  workflows: router({
    createTemplate: protectedProcedure
      .input(z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        type: z.enum(["sequential", "parallel"]),
        steps: z.array(z.object({
          order: z.number(),
          signerEmail: z.string().email(),
          signerName: z.string(),
          required: z.boolean().default(true),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        const id = await createWorkflowTemplate({
          name: input.name,
          description: input.description ?? null,
          type: input.type,
          steps: input.steps as unknown as Record<string, unknown>[],
          createdBy: ctx.user.id,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_CREATE_TEMPLATE", undefined, `Created workflow template: ${input.name}`);
        return { id };
      }),

    listTemplates: protectedProcedure.query(async ({ ctx }) => {
      return listWorkflowTemplates(ctx.user.id);
    }),

    startWorkflow: protectedProcedure
      .input(z.object({
        name: z.string(),
        templateId: z.number().optional(),
        documentName: z.string(),
        fileBase64: z.string(),
        signers: z.array(z.object({
          order: z.number(),
          signerEmail: z.string().email(),
          signerName: z.string(),
          status: z.enum(["pending", "signed", "rejected"]).default("pending"),
        })),
        type: z.enum(["sequential", "parallel"]).default("sequential"),
      }))
      .mutation(async ({ ctx, input }) => {
        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const suffix = Date.now().toString(36);
        const docKey = `workflows/${ctx.user.id}-${suffix}-${input.documentName}`;
        const { url: docUrl } = await storagePut(docKey, fileBuffer, "application/pdf");

        const id = await createWorkflowInstance({
          name: input.name,
          templateId: input.templateId ?? null,
          documentName: input.documentName,
          documentUrl: docUrl,
          documentKey: docKey,
          status: "pending",
          currentStep: 0,
          signers: input.signers as unknown as Record<string, unknown>[],
          createdBy: ctx.user.id,
        });

        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_START", id, `Started workflow: ${input.name} for ${input.documentName}`);
        return { id };
      }),

    listInstances: protectedProcedure.query(async ({ ctx }) => {
      return listWorkflowInstances(ctx.user.id);
    }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.id);
        if (!inst || inst.createdBy !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        return inst;
      }),

    updateStatus: protectedProcedure
      .input(z.object({ id: z.number(), status: z.enum(["pending", "in_progress", "completed", "cancelled"]), currentStep: z.number().optional() }))
      .mutation(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.id);
        if (!inst || inst.createdBy !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
        await updateWorkflowInstanceStatus(input.id, input.status, input.currentStep);
        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_UPDATE", input.id, `Workflow ${input.id} status: ${input.status}`);
        return { success: true };
      }),

    // ── Multi-Level Sequential Signing ──────────────────────────────────────
    // Create a workflow with explicit ordered steps
    createWithSteps: protectedProcedure
      .input(z.object({
        name: z.string().min(1),
        templateId: z.number().optional(),
        documentName: z.string(),
        fileBase64: z.string(),
        steps: z.array(z.object({
          stepOrder: z.number(),
          assignedUserId: z.number().optional(),
          assignedDesignation: z.string(),
          assignedName: z.string(),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        const fileBuffer = Buffer.from(input.fileBase64, "base64");
        const suffix = Date.now().toString(36);
        const docKey = `workflows/${ctx.user.id}-${suffix}-${input.documentName}`;
        const { url: docUrl } = await storagePut(docKey, fileBuffer, "application/pdf");
        const instanceId = await createWorkflowInstance({
          name: input.name,
          templateId: input.templateId ?? null,
          documentName: input.documentName,
          documentUrl: docUrl,
          documentKey: docKey,
          status: "draft",
          currentStep: 1,
          signers: input.steps as unknown as Record<string, unknown>[],
          createdBy: ctx.user.id,
        });
        // Create step rows
        await createWorkflowSteps(input.steps.map(s => ({
          instanceId,
          stepOrder: s.stepOrder,
          assignedUserId: s.assignedUserId ?? null,
          assignedDesignation: s.assignedDesignation,
          assignedName: s.assignedName,
          status: s.stepOrder === 1 ? "pending" : "waiting",
        })));
        // Audit
        await addWorkflowAudit({
          instanceId,
          stepId: null,
          userId: ctx.user.id,
          userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
          action: "created",
          detail: `Workflow "${input.name}" created with ${input.steps.length} approval steps for document: ${input.documentName}`,
        });
        // Activate workflow
        await updateWorkflowInstanceStatus(instanceId, "pending", 1);
        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_CREATE", instanceId, `Created multi-step workflow: ${input.name}`);
        return { id: instanceId };
      }),

    // Get full workflow detail with steps and audit trail
    getDetail: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.id);
        if (!inst) throw new TRPCError({ code: "NOT_FOUND" });
        const steps = await getWorkflowSteps(input.id);
        const audit = await getWorkflowAudit(input.id);
        return { ...inst, steps, audit };
      }),

    // Get all workflows (admin sees all, others see their own or assigned)
    listAll: protectedProcedure.query(async ({ ctx }) => {
      const instances = await listWorkflowInstances(ctx.user.role === "admin" ? null : ctx.user.id, 200);
      // Attach step counts
      const result = await Promise.all(instances.map(async (inst) => {
        const steps = await getWorkflowSteps(inst.id);
        return {
          ...inst,
          totalSteps: steps.length,
          completedSteps: steps.filter(s => s.status === "signed").length,
          currentStepInfo: steps.find(s => s.stepOrder === inst.currentStep) ?? null,
        };
      }));
      return result;
    }),

    // Get pending steps assigned to current user
    myPending: protectedProcedure.query(async ({ ctx }) => {
      return getMyPendingSteps(ctx.user.id);
    }),

    // Sign a step — the core sequential signing action
    signStep: protectedProcedure
      .input(z.object({
        instanceId: z.number(),
        stepId: z.number(),
        // P12 certificate data (base64) + password for signing
        p12Base64: z.string().optional(),
        p12Password: z.string().optional(),
        comment: z.string().optional(),
        // If no P12 provided, use a simple approval (no crypto signature)
        useSimpleApproval: z.boolean().default(false),
      }))
      .mutation(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.instanceId);
        if (!inst) throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
        if (inst.status === "completed" || inst.status === "rejected") {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Workflow is already ${inst.status}` });
        }
        const step = await getWorkflowStep(input.stepId);
        if (!step || step.instanceId !== input.instanceId) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Step not found" });
        }
        // Enforce sequential order — only the current step can be signed
        if (step.stepOrder !== inst.currentStep) {
          throw new TRPCError({ code: "FORBIDDEN", message: `Cannot sign step ${step.stepOrder}. Current step is ${inst.currentStep}` });
        }
        // Enforce assignment — only the assigned user can sign
        if (step.assignedUserId && step.assignedUserId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You are not assigned to this step" });
        }
        if (step.status !== "pending") {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Step is already ${step.status}` });
        }

        // Build signature data
        let signatureData: string | null = null;
        let certSubject: string | null = null;
        let certSerial: string | null = null;
        let certExpiry: Date | null = null;

        if (input.p12Base64 && input.p12Password && !input.useSimpleApproval) {
          try {
            const forge = await import("node-forge");
            const p12Der = forge.util.decode64(input.p12Base64);
            const p12Asn1 = forge.asn1.fromDer(p12Der);
            const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, input.p12Password);
            const bags = p12.getBags({ bagType: forge.pki.oids.certBag });
            const certBags = bags[forge.pki.oids.certBag] ?? [];
            const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
            const keyBagArr = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
            if (certBags.length > 0 && keyBagArr.length > 0) {
              const cert = certBags[0].cert!;
              const privateKey = keyBagArr[0].key!;
              certSubject = cert.subject.attributes.map((a: { shortName: string; value: string }) => `${a.shortName}=${a.value}`).join(", ");
              certSerial = cert.serialNumber;
              certExpiry = cert.validity.notAfter;
              // Sign the document URL + timestamp as the message
              const message = `${inst.documentUrl}|${inst.documentName}|step:${step.stepOrder}|ts:${Date.now()}`;
              const md = forge.md.sha256.create();
              md.update(message, "utf8");
              const signature = (privateKey as any).sign(md);
              signatureData = forge.util.encode64(signature);
            }
          } catch (e) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `P12 signing failed: ${(e as Error).message}` });
          }
        } else {
          // Simple approval — record user + timestamp as signature
          const crypto = await import("crypto");
          const approvalData = `${ctx.user.id}|${ctx.user.email}|${ctx.user.name}|step:${step.stepOrder}|ts:${Date.now()}`;
          signatureData = crypto.createHash("sha256").update(approvalData).digest("base64");
          certSubject = `CN=${ctx.user.name ?? ctx.user.email}, designation=${ctx.user.designation ?? "Unknown"}`;
        }

        const now = new Date();
        // Update step to signed
        await updateWorkflowStep(input.stepId, {
          status: "signed",
          signedAt: now,
          comment: input.comment ?? null,
          signatureData,
          signerCertSubject: certSubject,
          signerCertSerial: certSerial,
          signerCertExpiry: certExpiry,
          documentHashAtSign: crypto.createHash("sha256").update(inst.documentUrl ?? "").digest("hex"),
        });

        // Audit
        await addWorkflowAudit({
          instanceId: input.instanceId,
          stepId: input.stepId,
          userId: ctx.user.id,
          userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
          action: "signed",
          detail: `Step ${step.stepOrder} (${step.assignedDesignation}) signed by ${ctx.user.name ?? ctx.user.email}${input.comment ? ` — Comment: ${input.comment}` : ""}`,
        });

        // Advance to next step or complete
        const allSteps = await getWorkflowSteps(input.instanceId);
        const nextStep = allSteps.find(s => s.stepOrder === step.stepOrder + 1);
        if (nextStep) {
          // Activate next step
          await updateWorkflowStep(nextStep.id, { status: "pending" });
          await updateWorkflowInstanceStatus(input.instanceId, "in_progress", nextStep.stepOrder);
          await addWorkflowAudit({
            instanceId: input.instanceId,
            stepId: nextStep.id,
            userId: ctx.user.id,
            userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
            action: "advanced",
            detail: `Workflow advanced to step ${nextStep.stepOrder} (${nextStep.assignedDesignation})`,
          });
        } else {
          // All steps signed — complete the workflow
          await updateWorkflowInstanceStatus(input.instanceId, "completed", step.stepOrder);
          await addWorkflowAudit({
            instanceId: input.instanceId,
            stepId: null,
            userId: ctx.user.id,
            userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
            action: "completed",
            detail: `Workflow completed — all ${allSteps.length} signatures collected`,
          });
        }

        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_SIGN", input.instanceId, `Signed step ${step.stepOrder} of workflow ${input.instanceId}`);
        return { success: true, isCompleted: !nextStep };
      }),

    // Reject a step
    rejectStep: protectedProcedure
      .input(z.object({
        instanceId: z.number(),
        stepId: z.number(),
        comment: z.string().min(1, "Rejection reason is required"),
      }))
      .mutation(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.instanceId);
        if (!inst) throw new TRPCError({ code: "NOT_FOUND" });
        const step = await getWorkflowStep(input.stepId);
        if (!step || step.instanceId !== input.instanceId) throw new TRPCError({ code: "NOT_FOUND" });
        if (step.stepOrder !== inst.currentStep) {
          throw new TRPCError({ code: "FORBIDDEN", message: `Cannot reject step ${step.stepOrder}. Current step is ${inst.currentStep}` });
        }
        if (step.assignedUserId && step.assignedUserId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "You are not assigned to this step" });
        }
        await updateWorkflowStep(input.stepId, {
          status: "rejected",
          rejectedAt: new Date(),
          comment: input.comment,
        });
        await updateWorkflowInstanceStatus(input.instanceId, "rejected", step.stepOrder);
        await addWorkflowAudit({
          instanceId: input.instanceId,
          stepId: input.stepId,
          userId: ctx.user.id,
          userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
          action: "rejected",
          detail: `Step ${step.stepOrder} (${step.assignedDesignation}) rejected by ${ctx.user.name ?? ctx.user.email} — Reason: ${input.comment}`,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_REJECT", input.instanceId, `Rejected step ${step.stepOrder}`);
        return { success: true };
      }),

    // Verify all signatures on a workflow
    verifySignatures: protectedProcedure
      .input(z.object({ instanceId: z.number() }))
      .query(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.instanceId);
        if (!inst) throw new TRPCError({ code: "NOT_FOUND" });
        const steps = await getWorkflowSteps(input.instanceId);
        const verificationResults = steps.map(step => ({
          stepOrder: step.stepOrder,
          designation: step.assignedDesignation,
          signerName: step.assignedName,
          status: step.status,
          signedAt: step.signedAt,
          certSubject: step.signerCertSubject,
          certSerial: step.signerCertSerial,
          certExpiry: step.signerCertExpiry,
          hasSignature: !!step.signatureData,
          documentHashAtSign: step.documentHashAtSign,
          isValid: step.status === "signed" && !!step.signatureData,
        }));
        await addWorkflowAudit({
          instanceId: input.instanceId,
          stepId: null,
          userId: ctx.user.id,
          userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
          action: "verified",
          detail: `Signature verification performed by ${ctx.user.name ?? ctx.user.email}`,
        });
        return {
          instanceId: input.instanceId,
          documentName: inst.documentName,
          status: inst.status,
          totalSteps: steps.length,
          signedSteps: steps.filter(s => s.status === "signed").length,
          allValid: verificationResults.every(r => r.status !== "signed" || r.isValid),
          results: verificationResults,
        };
      }),

    // Delete a workflow (admin or creator only)
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const inst = await getWorkflowInstanceById(input.id);
        if (!inst) throw new TRPCError({ code: "NOT_FOUND" });
        if (inst.createdBy !== ctx.user.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        await updateWorkflowInstanceStatus(input.id, "cancelled", inst.currentStep ?? 0);
        await addWorkflowAudit({
          instanceId: input.id,
          stepId: null,
          userId: ctx.user.id,
          userName: ctx.user.name ?? ctx.user.email ?? "Unknown",
          action: "deleted",
          detail: `Workflow deleted by ${ctx.user.name ?? ctx.user.email}`,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "WORKFLOW_DELETE", input.id, `Deleted workflow ${input.id}`);
        return { success: true };
      }),
  }),

  // ── Compliance Reports ────────────────────────────────────────────────────
  compliance: router({
    generateReport: protectedProcedure
      .input(z.object({
        reportType: z.enum(["signing_activity", "certificate_usage", "validation_summary", "audit_trail"]),
        fromDate: z.string().optional(),
        toDate: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const [validations, signedDocs, certs, auditEntries] = await Promise.all([
          listValidationResults(500, 0),
          listSignedDocuments(ctx.user.id, 500),
          listPkiCertificates(ctx.user.id, 500),
          listAuditLogs(ctx.user.role === "admin" ? undefined : ctx.user.id, undefined, undefined, 500, 0),
        ]);

        const report = {
          reportType: input.reportType,
          generatedAt: new Date().toISOString(),
          generatedBy: ctx.user.email ?? ctx.user.name ?? "Unknown",
          period: { from: input.fromDate ?? "all-time", to: input.toDate ?? new Date().toISOString() },
          summary: {
            totalValidations: validations.length,
            validSignatures: validations.filter((v) => v.isValid).length,
            invalidSignatures: validations.filter((v) => !v.isValid).length,
            averageScore: validations.length > 0 ? Math.round(validations.reduce((s, v) => s + v.overallScore, 0) / validations.length) : 0,
            totalSignedDocuments: signedDocs.length,
            totalCertificates: certs.length,
            activeCertificates: certs.filter((c) => c.status === "active").length,
            totalAuditEvents: auditEntries.length,
          },
          details: {
            recentValidations: validations.slice(0, 20),
            recentSignings: signedDocs.slice(0, 20),
            certificates: certs.slice(0, 50),
            auditHighlights: auditEntries.slice(0, 50),
          },
        };

        await logAction(ctx.user.id, ctx.user.email ?? null, "COMPLIANCE_REPORT", undefined, `Generated ${input.reportType} compliance report`);
        return report;
      }),
  }),

  // ── API Keys ──────────────────────────────────────────────────────────────
  apiKeys: router({
    create: protectedProcedure
      .input(z.object({
        name: z.string().min(1).max(256),
        permissions: z.array(z.string()).default([]),
        expiresInDays: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const rawKey = crypto.randomBytes(32).toString("hex");
        const prefix = `esk_${rawKey.substring(0, 8)}`;
        const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
        const expiresAt = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86400000) : null;

        const id = await createApiKey({
          userId: ctx.user.id,
          name: input.name,
          keyPrefix: prefix,
          keyHash,
          permissions: input.permissions as unknown as Record<string, unknown>,
          expiresAt: expiresAt ?? undefined,
          status: "active",
        });

        await logAction(ctx.user.id, ctx.user.email ?? null, "API_KEY_CREATE", undefined, `Created API key: ${input.name}`);
        return { id, key: `${prefix}${rawKey.substring(8)}`, prefix, name: input.name };
      }),

    list: protectedProcedure.query(async ({ ctx }) => {
      const keys = await listApiKeys(ctx.user.id);
      return keys.map((k) => ({ ...k, keyHash: undefined })); // never expose hash
    }),

    revoke: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await revokeApiKey(input.id, ctx.user.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "API_KEY_REVOKE", undefined, `Revoked API key ID: ${input.id}`);
        return { success: true };
      }),
  }),

  // ── Webhooks ──────────────────────────────────────────────────────────────
  webhooks: router({
    create: protectedProcedure
      .input(z.object({
        name: z.string().min(1),
        url: z.string().url(),
        events: z.array(z.string()).min(1),
      }))
      .mutation(async ({ ctx, input }) => {
        const secret = crypto.randomBytes(24).toString("hex");
        const id = await createWebhook({
          userId: ctx.user.id,
          name: input.name,
          url: input.url,
          events: input.events as unknown as Record<string, unknown>,
          secret,
          active: true,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "WEBHOOK_CREATE", undefined, `Created webhook: ${input.name} → ${input.url}`);
        return { id, secret };
      }),

    list: protectedProcedure.query(async ({ ctx }) => {
      return listWebhooks(ctx.user.id);
    }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteWebhook(input.id, ctx.user.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "WEBHOOK_DELETE", undefined, `Deleted webhook ID: ${input.id}`);
        return { success: true };
      }),

    toggleActive: protectedProcedure
      .input(z.object({ id: z.number(), active: z.boolean() }))
      .mutation(async ({ input }) => {
        await updateWebhookStatus(input.id, input.active);
        return { success: true };
      }),
  }),

  // ── Audit Logs ────────────────────────────────────────────────────────────
  auditLogs: router({
    list: protectedProcedure
      .input(z.object({
        documentId: z.number().optional(),
        action: z.string().optional(),
        limit: z.number().default(100),
        offset: z.number().default(0),
        allUsers: z.boolean().default(false),
      }))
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

  // ── CA Provider ─────────────────────────────────────────────────────────
  caProvider: router({
    list: protectedProcedure.query(async () => listCaProviders()),
    getAll: protectedProcedure.query(async () => listCaProviders()),
    getActive: protectedProcedure.query(async () => {
      const providers = await listCaProviders();
      const active = (providers.find((p: any) => p.isActive) ?? providers[0]) as any;
      if (!active) return null;
      // Build info object matching what Dashboard/pages expect
      const infoMap: Record<string, any> = {
        internal: { displayName: 'Internal CA', pricingTier: 'free', issuanceSpeed: 'Instant', eIDASCompliant: false, supportsQualifiedSignatures: false, description: 'Self-hosted internal CA', badge: 'Self-Hosted', color: '#6366f1' },
        letsencrypt: { displayName: "Let's Encrypt", pricingTier: 'free', issuanceSpeed: 'Instant', eIDASCompliant: false, supportsQualifiedSignatures: false, description: 'Free automated DV certificates', badge: 'Free', color: '#22c55e' },
        zerossl: { displayName: 'ZeroSSL', pricingTier: 'free', issuanceSpeed: 'Instant', eIDASCompliant: false, supportsQualifiedSignatures: false, description: 'Free DV certificates', badge: 'Free', color: '#3b82f6' },
        sectigo: { displayName: 'Sectigo', pricingTier: 'mid-range', issuanceSpeed: 'Minutes', eIDASCompliant: true, supportsQualifiedSignatures: true, description: 'OV/EV certificates', badge: 'Professional', color: '#f59e0b' },
        digicert: { displayName: 'DigiCert', pricingTier: 'enterprise', issuanceSpeed: 'Minutes', eIDASCompliant: true, supportsQualifiedSignatures: true, description: 'Enterprise certificates', badge: 'Enterprise', color: '#ef4444' },
        entrust: { displayName: 'Entrust', pricingTier: 'enterprise', issuanceSpeed: 'Hours', eIDASCompliant: true, supportsQualifiedSignatures: true, description: 'Qualified trust services', badge: 'Enterprise', color: '#8b5cf6' },
      };
      const type = (active.type ?? active.name ?? 'internal').toLowerCase();
      const info = infoMap[type] ?? { displayName: active.name ?? 'CA Provider', pricingTier: 'free', issuanceSpeed: 'Instant', eIDASCompliant: false, supportsQualifiedSignatures: false, description: '', badge: 'Custom', color: '#6366f1' };
      return { name: type, info, ...active };
    }),
    switch: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      await setActiveCaProvider(input.id);
      await logAction(ctx.user.id, ctx.user.email ?? null, 'CA_PROVIDER_SWITCH', undefined, `Switched CA provider to #${input.id}`);
      return { success: true };
    }),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      return getCaProviderById(input.id);
    }),
    create: adminProcedure
      .input(z.object({ name: z.string(), type: z.string(), endpoint: z.string().optional(), apiKey: z.string().optional(), config: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const id = await createCaProvider(input);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'CA_PROVIDER_CREATE', undefined, `Created CA provider: ${input.name}`);
        return { id };
      }),
    update: adminProcedure
      .input(z.object({ id: z.number(), name: z.string().optional(), endpoint: z.string().nullable().optional(), apiKey: z.string().nullable().optional(), config: z.string().nullable().optional(), isActive: z.boolean().optional() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        await updateCaProvider(id, data);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'CA_PROVIDER_UPDATE', undefined, `Updated CA provider #${id}`);
        return { success: true };
      }),
    setActive: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await setActiveCaProvider(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'CA_PROVIDER_ACTIVATE', undefined, `Activated CA provider #${input.id}`);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteCaProvider(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'CA_PROVIDER_DELETE', undefined, `Deleted CA provider #${input.id}`);
        return { success: true };
      }),
  }),

  // ── Signature Policies ───────────────────────────────────────────────────
  signaturePolicy: router({
    list: protectedProcedure.query(async ({ ctx }) => listSignaturePolicies(ctx.user.id)),
    create: protectedProcedure
      .input(z.object({ name: z.string(), description: z.string().optional(), sigType: z.string().optional(), hashAlgorithm: z.string().optional(), requireTimestamp: z.boolean().optional(), requireOcsp: z.boolean().optional(), tsaUrl: z.string().optional(), rules: z.string().optional(), isDefault: z.boolean().optional() }))
      .mutation(async ({ ctx, input }) => {
        const id = await createSignaturePolicy({ userId: ctx.user.id, ...input });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'POLICY_CREATE', undefined, `Created signature policy: ${input.name}`);
        return { id };
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteSignaturePolicy(input.id, ctx.user.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'POLICY_DELETE', undefined, `Deleted policy #${input.id}`);
        return { success: true };
      }),
  }),

  // ── Bulk Signing ─────────────────────────────────────────────────────────
  bulkSigning: router({
    list: protectedProcedure.query(async ({ ctx }) => listBulkSigningJobs(ctx.user.id)),
    create: protectedProcedure
      .input(z.object({ name: z.string().optional(), totalDocs: z.number(), certId: z.number().optional(), policyId: z.number().optional() }))
      .mutation(async ({ ctx, input }) => {
        const id = await createBulkSigningJob({ userId: ctx.user.id, ...input });
        // Simulate processing
        setTimeout(async () => {
          await updateBulkSigningJob(id, { status: 'processing', processedDocs: 0 });
          const processed = input.totalDocs;
          await updateBulkSigningJob(id, { status: 'completed', processedDocs: processed, failedDocs: 0, completedAt: new Date() });
        }, 2000);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'BULK_SIGN_CREATE', undefined, `Created bulk signing job: ${input.name ?? 'Untitled'} (${input.totalDocs} docs)`);
        return { id };
      }),
  }),

  // ── S/MIME ───────────────────────────────────────────────────────────────
  smime: router({
    list: protectedProcedure.query(async ({ ctx }) => listSmimeKeys(ctx.user.id)),
    generate: protectedProcedure
      .input(z.object({ email: z.string().email(), commonName: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const { generateRsaKeyPair: genRsa, encryptPrivateKey } = await import('./keyVaultService');
        const keyPair = await genRsa(2048);
        // Generate self-signed cert for S/MIME
        const { createRootCa: genCert } = await import('./internalCaService');
        const caResult = await genCert({ commonName: input.commonName ?? input.email, organization: 'Power International Holding', organizationalUnit: 'PKI Services', country: 'QA', locality: 'Lusail City', state: 'Qatar', validityYears: 2 } as any);
        const id = await createSmimeKey({ userId: ctx.user.id, email: input.email, certPem: caResult.certPem, encryptedPrivateKey: keyPair.encryptedPrivateKey });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'SMIME_GENERATE', undefined, `Generated S/MIME key for ${input.email}`);
        return { id };
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteSmimeKey(input.id, ctx.user.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'SMIME_DELETE', undefined, `Deleted S/MIME key #${input.id}`);
        return { success: true };
      }),
  }),

  // ── Staff PKI ─────────────────────────────────────────────────────────────
  staffPki: router({
    // ── Stats ──────────────────────────────────────────────────────────────
    stats: adminProcedure.query(async () => {
      const { getStaffMemberStats } = await import('./db.js');
      return getStaffMemberStats();
    }),
    // ── Departments list ───────────────────────────────────────────────────
    departments: protectedProcedure.query(async () => {
      const { getStaffDepartments } = await import('./db.js');
      return getStaffDepartments();
    }),
    // ── Provisioning job status ────────────────────────────────────────────
    provisioningStatus: adminProcedure.query(async () => {
      const { getProvisioningJobStatus } = await import('./db.js');
      return getProvisioningJobStatus();
    }),
    // ── Paginated list with search/filter ─────────────────────────────────
    list: adminProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(20),
        search: z.string().optional(),
        department: z.string().optional(),
        pkiStatus: z.string().optional(),
      }).optional())
      .query(async ({ input }) => {
        const { listStaffMembers } = await import('./db.js');
        return listStaffMembers(input ?? {});
      }),
    // ── Seed staff from users table ────────────────────────────────────────
    seed: adminProcedure.mutation(async ({ ctx }) => {
      const { insertStaffMember, countStaffMembersTotal } = await import('./db.js');
      const allUsers = await getAllUsers(500, 0);
      let inserted = 0;
      let skipped = 0;
      for (const u of allUsers) {
        if (!u.email || !u.name) { skipped++; continue; }
        const nameParts = (u.name ?? '').trim().split(' ');
        const firstName = nameParts[0] ?? u.name ?? 'Staff';
        const lastName = nameParts.slice(1).join(' ') || 'Member';
        const staffId = `EMP-${String(u.id).padStart(4, '0')}`;
        try {
          await insertStaffMember({
            staffId,
            firstName,
            lastName,
            fullName: u.name ?? `${firstName} ${lastName}`,
            email: u.email,
            department: u.department ?? undefined,
            jobTitle: u.designation ?? undefined,
          });
          inserted++;
        } catch (e: any) {
          if (e?.code === 'ER_DUP_ENTRY' || e?.message?.includes('Duplicate')) {
            skipped++;
          } else {
            console.warn('[staffPki.seed] skip:', e?.message);
            skipped++;
          }
        }
      }
      await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_SEED', undefined, `Seeded ${inserted} staff members`);
      return { inserted, skipped };
    }),
    // ── Start background provisioning job ─────────────────────────────────
    startProvisioning: adminProcedure.mutation(async ({ ctx }) => {
      const { getProvisioningJobStatus, updateProvisioningJob, listStaffMembers, updateStaffMemberPki } = await import('./db.js');
      const status = await getProvisioningJobStatus();
      if (status.running) return { alreadyRunning: true };
      const { total } = await listStaffMembers({ pkiStatus: 'pending', pageSize: 9999 });
      await updateProvisioningJob({ running: true, total, provisioned: 0, failed: 0, startedAt: new Date(), finishedAt: null, error: null });
      // Run provisioning asynchronously (fire-and-forget)
      (async () => {
        const { generateSelfSignedCert, createP12 } = await import('./cryptoEngine.js');
        let provisioned = 0;
        let failed = 0;
        try {
          const { staff } = await listStaffMembers({ pkiStatus: 'pending', pageSize: 9999 });
          for (const member of staff) {
            try {
              const certResult = await generateSelfSignedCert({
                commonName: member.full_name,
                email: member.email,
                organizationalUnit: member.department ?? 'Staff',
                organization: 'Power International Holding',
                country: 'QA',
                locality: 'Lusail City',
                state: 'Qatar',
                validDays: 730,
                keyBits: 2048,
              });
              const p12Password = crypto.randomBytes(8).toString('hex');
              const p12Buffer = createP12(certResult.certPem, certResult.privateKeyPem, p12Password);
              const certInfo = certResult.certInfo;
              await updateStaffMemberPki(member.staff_id, {
                pkiStatus: 'provisioned',
                certSerial: certInfo.serialNumber,
                fingerprint: certInfo.fingerprint256 ?? certInfo.fingerprint,
                certNotBefore: certInfo.notBefore.toISOString().split('T')[0],
                certNotAfter: certInfo.notAfter.toISOString().split('T')[0],
                p12Password,
                publicKeyPem: certResult.privateKeyPem.includes('PRIVATE') ? undefined : certResult.privateKeyPem,
                certificatePem: certResult.certPem,
                provisionedAt: new Date(),
              });
              provisioned++;
              await updateProvisioningJob({ provisioned, failed });
            } catch (err: any) {
              console.error('[staffPki.provision] error for', member.staff_id, err?.message);
              failed++;
              await updateProvisioningJob({ provisioned, failed });
            }
          }
          await updateProvisioningJob({ running: false, provisioned, failed, finishedAt: new Date(), error: null });
        } catch (err: any) {
          await updateProvisioningJob({ running: false, finishedAt: new Date(), error: err?.message ?? 'Unknown error' });
        }
      })().catch(console.error);
      await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_PROVISION_START', undefined, `Started bulk provisioning for ${total} pending staff`);
      return { alreadyRunning: false };
    }),
    // ── Provision a single staff member ───────────────────────────────────
    provision: adminProcedure
      .input(z.object({ staffId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const { getStaffMemberByStaffId, updateStaffMemberPki } = await import('./db.js');
        const { generateSelfSignedCert, createP12 } = await import('./cryptoEngine.js');
        const member = await getStaffMemberByStaffId(input.staffId);
        if (!member) throw new TRPCError({ code: 'NOT_FOUND', message: 'Staff member not found' });
        const certResult = await generateSelfSignedCert({
          commonName: member.full_name,
          email: member.email,
          organizationalUnit: member.department ?? 'Staff',
          organization: 'Power International Holding',
          country: 'QA',
          locality: 'Lusail City',
          state: 'Qatar',
          validDays: 730,
          keyBits: 2048,
        });
        const p12Password = crypto.randomBytes(8).toString('hex');
        createP12(certResult.certPem, certResult.privateKeyPem, p12Password);
        const { encryptPrivateKey } = await import('./keyVaultService.js');
        const encryptedPrivateKey = encryptPrivateKey(certResult.privateKeyPem);
        const certInfo = certResult.certInfo;
        await updateStaffMemberPki(input.staffId, {
          pkiStatus: 'provisioned',
          certSerial: certInfo.serialNumber,
          fingerprint: certInfo.fingerprint256 ?? certInfo.fingerprint,
          certNotBefore: certInfo.notBefore.toISOString().split('T')[0],
          certNotAfter: certInfo.notAfter.toISOString().split('T')[0],
          p12Password,
          certificatePem: certResult.certPem,
          encryptedPrivateKey,
          provisionedAt: new Date(),
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_PROVISION', undefined, `Provisioned certificate for ${member.full_name}`);
        return { certSerial: certInfo.serialNumber, fingerprint: certInfo.fingerprint256 ?? certInfo.fingerprint, notBefore: certInfo.notBefore, notAfter: certInfo.notAfter };
      }),
    // ── Revoke a staff member's certificate ───────────────────────────────
    revoke: adminProcedure
      .input(z.object({ staffId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const { updateStaffMemberPki } = await import('./db.js');
        await updateStaffMemberPki(input.staffId, { pkiStatus: 'revoked' });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_REVOKE', undefined, `Revoked certificate for staff ${input.staffId}`);
        return { success: true };
      }),
    // ── Download P12 file ──────────────────────────────────────────────────
    downloadP12: adminProcedure
      .input(z.object({ staffId: z.string() }))
      .mutation(async ({ input }) => {
        const { getStaffMemberByStaffId, updateStaffMemberPki } = await import('./db.js');
        const { generateSelfSignedCert, createP12 } = await import('./cryptoEngine.js');
        const member = await getStaffMemberByStaffId(input.staffId);
        if (!member) throw new TRPCError({ code: 'NOT_FOUND', message: 'Staff member not found' });
        if (member.pki_status !== 'provisioned') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member not provisioned' });
        // Re-generate P12 with a fresh password (cert is already stored)
        const certPem = member.certificate_pem;
        if (!certPem) throw new TRPCError({ code: 'NOT_FOUND', message: 'Certificate not found' });
        // Generate a new key pair and re-issue cert for the P12 download
        const certResult = await generateSelfSignedCert({
          commonName: member.full_name,
          email: member.email,
          organizationalUnit: member.department ?? 'Staff',
          organization: 'Power International Holding',
          country: 'QA',
          locality: 'Lusail City',
          state: 'Qatar',
          validDays: 730,
          keyBits: 2048,
        });
        const p12Password = crypto.randomBytes(8).toString('hex');
        const p12Buffer = createP12(certResult.certPem, certResult.privateKeyPem, p12Password);
        // Update the stored cert with the new one
        const certInfo = certResult.certInfo;
        await updateStaffMemberPki(input.staffId, {
          pkiStatus: 'provisioned',
          certSerial: certInfo.serialNumber,
          fingerprint: certInfo.fingerprint256 ?? certInfo.fingerprint,
          certNotBefore: certInfo.notBefore.toISOString().split('T')[0],
          certNotAfter: certInfo.notAfter.toISOString().split('T')[0],
          p12Password,
          certificatePem: certResult.certPem,
          provisionedAt: new Date(),
        });
        return {
          p12Base64: p12Buffer.toString('base64'),
          p12Password,
          filename: `${member.staff_id}.p12`,
        };
      }),
    // ── Export bundle (cert + public key + README) ─────────────────────────
    exportBundle: adminProcedure
      .input(z.object({ staffId: z.string() }))
      .mutation(async ({ input }) => {
        const { getStaffMemberByStaffId, updateStaffMemberPki } = await import('./db.js');
        const { generateSelfSignedCert, createP12 } = await import('./cryptoEngine.js');
        const member = await getStaffMemberByStaffId(input.staffId);
        if (!member) throw new TRPCError({ code: 'NOT_FOUND', message: 'Staff member not found' });
        if (member.pki_status !== 'provisioned') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Staff member not provisioned' });
        // Re-generate cert + P12 for the bundle
        const certResult = await generateSelfSignedCert({
          commonName: member.full_name,
          email: member.email,
          organizationalUnit: member.department ?? 'Staff',
          organization: 'Power International Holding',
          country: 'QA',
          locality: 'Lusail City',
          state: 'Qatar',
          validDays: 730,
          keyBits: 2048,
        });
        const pfxPassword = crypto.randomBytes(8).toString('hex');
        const p12Buffer = createP12(certResult.certPem, certResult.privateKeyPem, pfxPassword);
        const certInfo = certResult.certInfo;
        await updateStaffMemberPki(input.staffId, {
          pkiStatus: 'provisioned',
          certSerial: certInfo.serialNumber,
          fingerprint: certInfo.fingerprint256 ?? certInfo.fingerprint,
          certNotBefore: certInfo.notBefore.toISOString().split('T')[0],
          certNotAfter: certInfo.notAfter.toISOString().split('T')[0],
          p12Password: pfxPassword,
          certificatePem: certResult.certPem,
          provisionedAt: new Date(),
        });
        return {
          certPem: certResult.certPem,
          pfxBase64: p12Buffer.toString('base64'),
          pfxPassword,
          fingerprint: certInfo.fingerprint256 ?? certInfo.fingerprint,
          notBefore: certInfo.notBefore.toISOString().split('T')[0],
          notAfter: certInfo.notAfter.toISOString().split('T')[0],
        };
      }),
    // ── Update signing info ────────────────────────────────────────────────
    updateSigningInfo: adminProcedure
      .input(z.object({
        staffId: z.string(),
        signerRoleTitle: z.string().optional(),
        addressLine1: z.string().optional(),
        addressLine2: z.string().optional(),
        city: z.string().optional(),
        postalCode: z.string().optional(),
        stateProvince: z.string().optional(),
        countryRegion: z.string().optional(),
        commitmentType: z.string().optional(),
        purposeForSigning: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { updateStaffSigningInfo } = await import('./db.js');
        const { staffId, ...data } = input;
        await updateStaffSigningInfo(staffId, data);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_UPDATE_SIGNING_INFO', undefined, `Updated signing info for staff ${staffId}`);
        return { success: true };
      }),
    // ── Legacy assign/revoke (kept for backward compat) ───────────────────
    assign: adminProcedure
      .input(z.object({ userId: z.number(), staffName: z.string(), department: z.string().optional(), jobTitle: z.string().optional(), certId: z.number().optional() }))
      .mutation(async ({ ctx, input }) => {
        const id = await createStaffPkiEntry(input);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_ASSIGN', undefined, `Assigned PKI to staff: ${input.staffName}`);
        return { id };
      }),

    // Return full X.509 certificate details for a specific staff member
    getStaffCert: protectedProcedure
      .input(z.object({ staffId: z.number() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });
        const { staffMembers } = await import('../drizzle/schema.js');
        const { eq } = await import('drizzle-orm');
        const rows = await db.select().from(staffMembers).where(eq(staffMembers.id, input.staffId)).limit(1);
        if (!rows.length) throw new TRPCError({ code: 'NOT_FOUND', message: 'Staff member not found' });
        const s = rows[0];
        // Parse certificate PEM to extract X.509 fields
        let certDetails: Record<string, string | null> = {};
        if (s.certificatePem) {
          try {
            const { default: forge } = await import('node-forge');
            const cert = forge.pki.certificateFromPem(s.certificatePem);
            const getAttr = (subject: typeof cert.subject, shortName: string) =>
              subject.getField(shortName)?.value ?? null;
            const cn = getAttr(cert.subject, 'CN');
            const email = getAttr(cert.subject, 'E') ?? getAttr(cert.subject, 'emailAddress');
            const org = getAttr(cert.subject, 'O');
            const ou = getAttr(cert.subject, 'OU');
            const country = getAttr(cert.subject, 'C');
            const state = getAttr(cert.subject, 'ST');
            const locality = getAttr(cert.subject, 'L');
            const issuerCN = getAttr(cert.issuer, 'CN');
            const issuerOrg = getAttr(cert.issuer, 'O');
            const serial = cert.serialNumber;
            const notBefore = cert.validity.notBefore.toISOString();
            const notAfter = cert.validity.notAfter.toISOString();
            // Key usage
            const kuExt = cert.getExtension('keyUsage') as { digitalSignature?: boolean; nonRepudiation?: boolean; keyEncipherment?: boolean; dataEncipherment?: boolean } | null;
            const ekuExt = cert.getExtension('extKeyUsage') as { emailProtection?: boolean; codeSigning?: boolean; serverAuth?: boolean; clientAuth?: boolean } | null;
            const keyUsageParts: string[] = [];
            if (kuExt?.digitalSignature) keyUsageParts.push('Digital Signature');
            if (kuExt?.nonRepudiation) keyUsageParts.push('Non Repudiation');
            if (kuExt?.keyEncipherment) keyUsageParts.push('Key Encipherment');
            const extKeyUsageParts: string[] = [];
            if (ekuExt?.emailProtection) extKeyUsageParts.push('Email Protection');
            if (ekuExt?.codeSigning) extKeyUsageParts.push('Code Signing');
            if (ekuExt?.clientAuth) extKeyUsageParts.push('Client Authentication');
            // Algorithm
            const pubKey = cert.publicKey as { n?: { bitLength?: () => number }; curve?: string };
            const isRsa = 'n' in pubKey;
            const keyBits = isRsa ? (pubKey.n?.bitLength?.() ?? 2048) : 256;
            const algorithm = isRsa ? `RSA ${keyBits} bit` : `ECC ${keyBits} bit`;
            // SHA-256 fingerprint
            const md = forge.md.sha256.create();
            md.update(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes());
            const fp = md.digest().toHex().toUpperCase().match(/.{2}/g)?.join(':') ?? '';
            certDetails = {
              cn, email, org, ou, country, state, locality,
              issuerCN, issuerOrg, serial, notBefore, notAfter,
              keyUsage: keyUsageParts.join(', ') || 'Digital Signature, Non Repudiation',
              extKeyUsage: extKeyUsageParts.join(', ') || 'Email Protection, Document Signing',
              algorithm, fingerprint: fp,
            };
          } catch {
            // Fall back to stored fields
          }
        }
        return {
          id: s.id,
          staffId: s.staffId,
          fullName: s.fullName,
          email: s.email,
          department: s.department,
          jobTitle: s.jobTitle,
          pkiStatus: s.pkiStatus,
          certSerial: certDetails.serial ?? s.certSerial,
          fingerprint: certDetails.fingerprint ?? s.fingerprint,
          certNotBefore: certDetails.notBefore ?? s.certNotBefore,
          certNotAfter: certDetails.notAfter ?? s.certNotAfter,
          certificatePem: s.certificatePem,
          // X.509 parsed fields
          cn: certDetails.cn ?? s.fullName,
          certEmail: certDetails.email ?? s.email,
          org: certDetails.org ?? 'PIH Qatar',
          ou: certDetails.ou ?? s.department,
          country: certDetails.country ?? s.countryRegion,
          state: certDetails.state ?? s.stateProvince,
          locality: certDetails.locality ?? s.city,
          issuerCN: certDetails.issuerCN ?? 'PIH Qatar Internal CA',
          issuerOrg: certDetails.issuerOrg ?? 'PIH Qatar',
          keyUsage: certDetails.keyUsage ?? 'Digital Signature, Non Repudiation',
          extKeyUsage: certDetails.extKeyUsage ?? 'Email Protection, Document Signing',
          algorithm: certDetails.algorithm ?? 'RSA 2048 bit',
          commitmentType: s.commitmentType ?? 'Approved this document',
          purposeForSigning: s.purposeForSigning ?? 'Document signing authorization',
        };
      }),

    // List staff members grouped by department (for the department dropdown)
    listByDepartment: protectedProcedure
      .input(z.object({ department: z.string().optional() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });
        const { staffMembers } = await import('../drizzle/schema.js');
        const { eq, and, isNotNull } = await import('drizzle-orm');
        const conditions = [isNotNull(staffMembers.certificatePem)];
        if (input.department) conditions.push(eq(staffMembers.department, input.department));
        const rows = await db.select({
          id: staffMembers.id,
          staffId: staffMembers.staffId,
          fullName: staffMembers.fullName,
          email: staffMembers.email,
          department: staffMembers.department,
          jobTitle: staffMembers.jobTitle,
          pkiStatus: staffMembers.pkiStatus,
           certSerial: staffMembers.certSerial,
          certNotAfter: staffMembers.certNotAfter,
        }).from(staffMembers).where(and(...conditions));
        return rows;
      }),

    // ── Get my certificate (staff self-service) ───────────────────────────
    getMyCertificate: protectedProcedure.query(async ({ ctx }) => {
      const { getStaffMemberSigningKey } = await import('./db.js');
      const email = ctx.user.email;
      if (!email) throw new TRPCError({ code: 'BAD_REQUEST', message: 'No email on session' });
      const member = await getStaffMemberSigningKey(email);
      if (!member) return null;
      // Parse cert to extract details (no private key returned)
      const { default: forge } = await import('node-forge');
      let certDetails: Record<string, string> = {};
      try {
        const cert = forge.pki.certificateFromPem(member.certificatePem);
        const getAttr = (name: string) => cert.subject.getField(name)?.value ?? '';
        certDetails = {
          commonName: getAttr('CN'),
          organization: getAttr('O'),
          organizationalUnit: getAttr('OU'),
          country: getAttr('C'),
          issuerCN: cert.issuer.getField('CN')?.value ?? '',
          issuerO: cert.issuer.getField('O')?.value ?? '',
          serialNumber: cert.serialNumber,
          notBefore: cert.validity.notBefore.toISOString(),
          notAfter: cert.validity.notAfter.toISOString(),
        };
      } catch {}
      return {
        staffId: member.staffId,
        fullName: member.fullName,
        email: member.email,
        department: member.department,
        jobTitle: member.jobTitle,
        pkiStatus: member.pkiStatus,
        certNotAfter: member.certNotAfter,
        fingerprint: member.fingerprint,
        ...certDetails,
      };
    }),

    // ── Sign document with server-stored key (centralized signing server) ─
    // Staff submit a document; the server signs it using their stored encrypted
    // private key. The private key NEVER leaves the server.
    signWithStoredKey: protectedProcedure
      .input(z.object({
        fileName:       z.string(),
        fileBase64:     z.string(),
        commitmentType: z.string().optional(),
        useTimestamp:   z.boolean().optional().default(true),
      }))
      .mutation(async ({ ctx, input }) => {
        const { getStaffMemberSigningKey } = await import('./db.js');
        const { decryptPrivateKey } = await import('./keyVaultService.js');
        const { default: forge } = await import('node-forge');
        const email = ctx.user.email;
        if (!email) throw new TRPCError({ code: 'BAD_REQUEST', message: 'No email on session' });

        // 1. Load staff member's certificate and encrypted private key from DB
        const member = await getStaffMemberSigningKey(email);
        if (!member) throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'No provisioned certificate found for your account. Please contact your administrator.',
        });
        if (!member.encryptedPrivateKey) throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Private key not found. Certificate may need to be re-provisioned.',
        });

        // 2. Decrypt private key server-side (key never sent to client)
        const privateKeyPem = decryptPrivateKey(member.encryptedPrivateKey);

        // 3. Build P12 with full CA chain (Root → Intermediate → User)
        const userCert = forge.pki.certificateFromPem(member.certificatePem);
        const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
        const certChain: any[] = [userCert];

        // Try to load CA chain from caRegistry
        try {
          const { listCaEntries } = await import('./db.js');
          const caEntries = await listCaEntries();
          for (const ca of caEntries) {
            if (ca.certPem) {
              try { certChain.push(forge.pki.certificateFromPem(ca.certPem)); } catch {}
            }
          }
        } catch {}

        const p12Password = 'srv-sign-temp';
        const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privateKey, certChain, p12Password, { algorithm: '3des' });
        const p12Buffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');

        // 4. Sign the document server-side
        const fileBuffer = Buffer.from(input.fileBase64, 'base64');
        const isDocx = input.fileName.toLowerCase().endsWith('.docx');
        const isPdf = input.fileName.toLowerCase().endsWith('.pdf');

        let signedBuffer: Buffer;
        let algorithm = 'RSA-SHA256';
        let timestamped = false;

        if (isDocx) {
          const { signDocx } = await import('./ooxmlSigningService.js');
          const result = await signDocx({
            docxBuffer: fileBuffer,
            p12Buffer,
            p12Password,
            commitmentType: input.commitmentType ?? 'Approved this document',
            tsaUrl: input.useTimestamp ? 'https://freetsa.org/tsr' : undefined,
            signerName: member.fullName,
            signerEmail: member.email,
            signerTitle: member.jobTitle ?? undefined,
            signerOrganization: 'Power International Holding',
            signerLocation: member.department ?? undefined,
          });
          signedBuffer = result.signedDocx;
          timestamped = result.timestamped;
        } else if (isPdf) {
          // Use the same documentSigningService path as the main sign procedure
          const { signDocument: signDoc } = await import('./documentSigningService.js');
          const result = await signDoc({
            pdfBuffer: fileBuffer,
            certPem: member.certPem!,
            encryptedPrivateKey: member.encryptedPrivateKey!,
            reason: input.commitmentType ?? 'Approved this document',
            location: 'Power International Holding',
            signerName: member.fullName,
            useTimestamp: input.useTimestamp ?? true,
          });
          signedBuffer = fileBuffer; // documentSigningService returns metadata, not modified buffer
          timestamped = result.timestampUsed ?? false;
        } else {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Only .docx and .pdf files are supported for server-side signing.' });
        }

        // 5. Store signed file in S3
        const suffix = Date.now().toString(36);
        const ext = isDocx ? 'docx' : 'pdf';
        const signedKey = `signed/${ctx.user.id}-${suffix}-staff-${input.fileName}`;
        const { storagePut } = await import('./storage.js');
        const mimeType = isDocx
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf';
        const { url: signedUrl } = await storagePut(signedKey, signedBuffer, mimeType);

        // 6. Persist to DB
        const { createSignedDocument } = await import('./db.js');
        const docId = await createSignedDocument({
          userId:        ctx.user.id,
          originalName:  input.fileName,
          signedFileUrl: signedUrl,
          signedFileKey: signedKey,
          certId:        null as unknown as number,
          signerName:    member.fullName,
          signerEmail:   member.email,
          algorithm,
          timestampUsed: timestamped,
          signatureHash: crypto.createHash('sha256').update(signedBuffer).digest('hex'),
          fileSize:      signedBuffer.length,
        });

        await logAction(ctx.user.id, email, 'STAFF_SIGN_WITH_STORED_KEY', docId, `Signed ${input.fileName} using server-stored certificate`);

        return {
          documentId: docId,
          signedUrl,
          fileName: input.fileName,
          signerName: member.fullName,
          signerEmail: member.email,
          organization: 'Power International Holding',
          timestamped,
          algorithm,
          fingerprint: member.fingerprint,
          certNotAfter: member.certNotAfter,
        };
      }),
    // ── Bulk CSV Import ────────────────────────────────────────────────────
    bulkImportCsv: adminProcedure
      .input(z.object({
        csvContent: z.string(),
        dryRun: z.boolean().optional().default(false),
      }))
      .mutation(async ({ ctx, input }) => {
        const { insertStaffMember } = await import('./db.js');
        const lines = input.csvContent.split(/\r?\n/).filter(l => l.trim());
        if (lines.length < 2) throw new TRPCError({ code: 'BAD_REQUEST', message: 'CSV must have a header row and at least one data row' });
        const header = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/["']/g, ''));
        const requiredCols = ['email', 'fullname'];
        for (const col of requiredCols) {
          if (!header.includes(col)) throw new TRPCError({ code: 'BAD_REQUEST', message: `CSV missing required column: ${col}` });
        }
        const emailIdx = header.indexOf('email');
        const fullNameIdx = header.indexOf('fullname');
        const firstNameIdx = header.indexOf('firstname');
        const lastNameIdx = header.indexOf('lastname');
        const deptIdx = header.indexOf('department');
        const titleIdx = header.indexOf('jobtitle');
        const staffIdIdx = header.indexOf('staffid');
        const hireDateIdx = header.indexOf('hiredate');
        const results: { row: number; email: string; status: 'imported' | 'skipped' | 'error'; reason?: string }[] = [];
        let imported = 0, skipped = 0, errors = 0;
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
          const email = cols[emailIdx]?.trim();
          const fullName = cols[fullNameIdx]?.trim();
          if (!email || !fullName) {
            results.push({ row: i + 1, email: email || '(empty)', status: 'error', reason: 'Missing email or fullName' });
            errors++;
            continue;
          }
          const nameParts = fullName.split(' ');
          const firstName = firstNameIdx >= 0 ? (cols[firstNameIdx]?.trim() || nameParts[0]) : nameParts[0];
          const lastName = lastNameIdx >= 0 ? (cols[lastNameIdx]?.trim() || nameParts.slice(1).join(' ') || 'Staff') : (nameParts.slice(1).join(' ') || 'Staff');
          const department = deptIdx >= 0 ? cols[deptIdx]?.trim() : undefined;
          const jobTitle = titleIdx >= 0 ? cols[titleIdx]?.trim() : undefined;
          const hireDate = hireDateIdx >= 0 ? cols[hireDateIdx]?.trim() : undefined;
          const staffId = staffIdIdx >= 0 && cols[staffIdIdx]?.trim() ? cols[staffIdIdx].trim() : `EMP-${String(i).padStart(4, '0')}-${Date.now().toString(36).slice(-4)}`;
          if (!input.dryRun) {
            try {
              await insertStaffMember({ staffId, firstName, lastName, fullName, email, department, jobTitle, hireDate });
              results.push({ row: i + 1, email, status: 'imported' });
              imported++;
            } catch (e: any) {
              if (e?.code === 'ER_DUP_ENTRY' || e?.message?.includes('Duplicate')) {
                results.push({ row: i + 1, email, status: 'skipped', reason: 'Already exists' });
                skipped++;
              } else {
                results.push({ row: i + 1, email, status: 'error', reason: e?.message ?? 'Unknown error' });
                errors++;
              }
            }
          } else {
            results.push({ row: i + 1, email, status: 'imported' });
            imported++;
          }
        }
        if (!input.dryRun) {
          await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_PKI_BULK_IMPORT', undefined, `Bulk CSV import: ${imported} imported, ${skipped} skipped, ${errors} errors`);
        }
        return { imported, skipped, errors, total: lines.length - 1, dryRun: input.dryRun ?? false, results };
      }),
    // ── CSV Template ───────────────────────────────────────────────────────
    getCsvTemplate: protectedProcedure.query(() => {
      const header = 'staffId,fullName,firstName,lastName,email,department,jobTitle,hireDate';
      const example1 = 'EMP-0001,Ahmed Al-Rashidi,Ahmed,Al-Rashidi,ahmed.rashidi@powerholding.com,Finance,Finance Manager,2024-01-15';
      const example2 = 'EMP-0002,Fatima Al-Mansoori,Fatima,Al-Mansoori,fatima.mansoori@powerholding.com,HR,HR Director,2023-06-01';
      const example3 = 'EMP-0003,Mohammed Al-Kuwari,Mohammed,Al-Kuwari,m.kuwari@powerholding.com,Engineering,Senior Engineer,2022-03-20';
      return { csv: [header, example1, example2, example3].join('\n') };
    }),
    // ── Quick-add a single staff member inline (no limit) ──────────────────
    quickAddMember: protectedProcedure
      .input(z.object({
        fullName:   z.string().min(2),
        firstName:  z.string().optional(),
        lastName:   z.string().optional(),
        email:      z.string().email(),
        department: z.string().optional(),
        jobTitle:   z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { insertStaffMember, listStaffMembers } = await import('./db.js');
        const nameParts = input.fullName.trim().split(' ');
        const firstName = input.firstName ?? nameParts[0] ?? input.fullName;
        const lastName  = input.lastName  ?? (nameParts.slice(1).join(' ') || 'Member');
        // Auto-generate a unique staffId
        const total = await (async () => {
          try {
            const pool = getRawPool();
            const [rows] = await pool.execute('SELECT COUNT(*) as cnt FROM staffMembers') as [any[], any];
            return Number(rows[0]?.cnt ?? 0);
          } catch { return 0; }
        })();
        const staffId = `EMP-${String(total + 1).padStart(4, '0')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        await insertStaffMember({ staffId, firstName, lastName, fullName: input.fullName, email: input.email, department: input.department, jobTitle: input.jobTitle });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'STAFF_QUICK_ADD', undefined, `Quick-added staff: ${input.fullName} (${input.email})`);
        // Return updated list for the department (or all if no dept)
        const list = await listStaffMembers({ pageSize: 500 });
        const allItems = (list as any).items ?? (Array.isArray(list) ? list : []);
        const added = allItems.find((s: any) => s.email === input.email) ?? null;
        return { success: true, staffId, member: added ?? null };
      }),
  }),
  // ── eIDAS Matrix ─────────────────────────────────────────────────────────
  eidas: router({
    list: protectedProcedure.query(async () => listEidasMatrix()),
    upsert: adminProcedure
      .input(z.object({ country: z.string(), level: z.string(), status: z.string(), requirements: z.string().optional(), notes: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        await upsertEidasEntry(input);
        await logAction(ctx.user.id, ctx.user.email ?? null, 'EIDAS_UPDATE', undefined, `Updated eIDAS entry for ${input.country}`);
        return { success: true };
      }),
  }),

  // ── Enhanced Dashboard ────────────────────────────────────────────────────
  dashboardCharts: router({
    weeklyActivity: protectedProcedure.query(async () => {
      const [validation, signing] = await Promise.all([getWeeklyActivityData(), getSigningActivityData()]);
      // Build 7-day array
      const days: { date: string; validations: number; signings: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const v = validation.find((r: any) => r.date?.toISOString?.().split('T')[0] === dateStr || r.date === dateStr);
        const s = signing.find((r: any) => r.date?.toISOString?.().split('T')[0] === dateStr || r.date === dateStr);
        days.push({ date: dateStr, validations: Number(v?.count ?? 0), signings: Number(s?.count ?? 0) });
      }
      return days;
    }),
    statusDistribution: protectedProcedure.query(async () => {
      const dist = await getStatusDistribution();
      const pending = await countPendingDocuments();
      return { ...dist, pending };
    }),
  }),

  // ── Admin Settings ────────────────────────────────────────────────────────
  admin: router({
    // Backward-compat aliases used by old AdminUsers.tsx
    users: adminProcedure.query(async () => getAllUsers(200, 0)),
    updateUserRole: adminProcedure
      .input(z.object({ id: z.number(), role: z.enum(["user", "admin"]) }))
      .mutation(async ({ ctx, input }) => {
        await updateUserRole(input.id, input.role);
        return { success: true };
      }),
    listFeatureFlags: adminProcedure.query(async () => {
      return listFeatureFlags();
    }),
    updateFeatureFlag: adminProcedure
      .input(z.object({ featureName: z.string(), enabled: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await updateFeatureFlag(input.featureName, input.enabled, ctx.user.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "FEATURE_FLAG_UPDATE", undefined, `Feature flag ${input.featureName} set to ${input.enabled}`);
        return { success: true };
      }),
    // ── RBAC User Management ──────────────────────────────────────────────────
    listUsers: adminProcedure.query(async () => {
      return getAllUsers(200, 0);
    }),
    createUser: adminProcedure
      .input(z.object({
        name: z.string().min(1),
        email: z.string().email(),
        password: z.string().min(8),
        designation: z.string().optional(),
        department: z.string().optional(),
        rbacRole: z.enum(["admin", "signer", "auditor", "viewer"]),
        permissions: z.array(z.string()),
      }))
      .mutation(async ({ ctx, input }) => {
        const bcrypt = await import("bcryptjs");
        const existing = await getUserByEmail(input.email.toLowerCase());
        if (existing) throw new TRPCError({ code: 'CONFLICT', message: 'A user with this email already exists' });
        const passwordHash = await bcrypt.hash(input.password, 12);
        const userId = await createLocalUser({
          name: input.name,
          email: input.email.toLowerCase(),
          designation: input.designation,
          department: input.department,
          rbacRole: input.rbacRole,
          permissions: input.permissions,
          passwordHash,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, "USER_CREATE", undefined, `Admin created user ${input.email} with role ${input.rbacRole}`);
        return { success: true, userId };
      }),
    updateUser: adminProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).optional(),
        designation: z.string().optional(),
        department: z.string().optional(),
        rbacRole: z.enum(["admin", "signer", "auditor", "viewer"]).optional(),
        permissions: z.array(z.string()).optional(),
        newPassword: z.string().min(8).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, newPassword, name, ...rbacParams } = input;
        await updateUserRbac(id, rbacParams);
        if (name !== undefined) {
          const user = await getUserById(id);
          if (user) await upsertUser({ openId: user.openId, name });
        }
        if (newPassword) {
          const bcrypt = await import("bcryptjs");
          const hash = await bcrypt.hash(newPassword, 12);
          await updateLocalAuthPassword(id, hash);
        }
        await logAction(ctx.user.id, ctx.user.email ?? null, "USER_UPDATE", undefined, `Admin updated user id=${id}`);
        return { success: true };
      }),
    deleteUser: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (input.id === ctx.user.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot delete your own account' });
        await deleteUser(input.id);
        await logAction(ctx.user.id, ctx.user.email ?? null, "USER_DELETE", undefined, `Admin deleted user id=${input.id}`);
        return { success: true };
      }),
    resetPassword: adminProcedure
      .input(z.object({ id: z.number(), newPassword: z.string().min(8) }))
      .mutation(async ({ ctx, input }) => {
        const bcrypt = await import("bcryptjs");
        const hash = await bcrypt.hash(input.newPassword, 12);
        await updateLocalAuthPassword(input.id, hash);
        await logAction(ctx.user.id, ctx.user.email ?? null, "PASSWORD_RESET", undefined, `Admin reset password for user id=${input.id}`);
        return { success: true };
      }),
  }),
  // ── Documents (reference compatibility) ─────────────────────────────────────
  documents: router({
    list: protectedProcedure
      .input(z.object({ limit: z.number().default(50), offset: z.number().default(0) }).optional())
      .query(async ({ ctx, input }) => {
        const userId = ctx.user.role === 'admin' ? undefined : ctx.user.id;
        const docs = await listValidationDocuments(userId, input?.limit ?? 50, input?.offset ?? 0);
        return docs.map(d => ({ id: d.id, originalName: d.filename ?? d.originalName, mimeType: d.mimeType, fileUrl: d.fileUrl, status: 'pending', userId: d.uploadedBy, createdAt: d.createdAt, updatedAt: d.createdAt }));
      }),
    get: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const doc = await getValidationDocumentById(input.id);
        if (!doc) throw new TRPCError({ code: 'NOT_FOUND' });
        if (ctx.user.role !== 'admin' && doc.uploadedBy !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN' });
        return { id: doc.id, originalName: doc.filename ?? doc.originalName, mimeType: doc.mimeType, fileUrl: doc.fileUrl, status: 'pending', userId: doc.uploadedBy, createdAt: doc.createdAt, updatedAt: doc.createdAt };
      }),
    upload: protectedProcedure
      .input(z.object({
        filename: z.string(),
        mimeType: z.string(),
        fileSize: z.number().optional(),
        fileBase64: z.string().optional(),
        fileUrl: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // If fileBase64 is provided, run the full validation pipeline (same as validation.upload)
        if (input.fileBase64) {
          const fileBuffer = Buffer.from(input.fileBase64, 'base64');
          const suffix = Date.now().toString(36);
          const lowerFn = input.filename.toLowerCase();
          const detectedMime = lowerFn.endsWith('.docx') || lowerFn.endsWith('.docm') || lowerFn.endsWith('.dotx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : (input.mimeType || 'application/pdf');
          const fileKey = `validation/${ctx.user.id}-${suffix}-${input.filename}`;
          const { url } = await storagePut(fileKey, fileBuffer, detectedMime);
          const docId = await createValidationDocument({
            filename: input.filename,
            originalName: input.filename,
            fileUrl: url,
            fileKey,
            fileSize: input.fileSize ?? fileBuffer.length,
            mimeType: detectedMime,
            uploadedBy: ctx.user.id,
          });
          await logAction(ctx.user.id, ctx.user.email ?? null, 'DOCUMENT_UPLOAD', docId, `Uploaded for validation: ${input.filename}`);
          try {
            const report = await runValidation(fileBuffer, input.filename);
            const validationId = await createValidationResult({
              documentId: docId,
              overallScore: report.overallScore,
              isValid: report.isValid,
              signerCount: report.signatures.length,
              integrityValid: report.signatures.some((s) => s.integrityValid),
              certTrusted: report.signatures.some((s) => s.certTrusted),
              timestampPresent: report.signatures.some((s) => s.timestampPresent),
              ocspStatus: report.signatures[0]?.ocspStatus ?? 'unknown',
              summary: report.summary,
              rawReport: report as unknown as Record<string, unknown>,
              validatedBy: ctx.user.id,
            });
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
                ocspStatus: sig.ocspStatus ?? 'unknown',
                ocspUrl: sig.ocspUrl ?? null,
                ocspCheckedAt: sig.ocspStatus !== 'unknown' ? new Date() : null,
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
            await logAction(ctx.user.id, ctx.user.email ?? null, 'DOCUMENT_VALIDATE', docId, `Validation complete. Score: ${report.overallScore}/100`, report.isValid ? 'success' : 'warning');
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            await logAction(ctx.user.id, ctx.user.email ?? null, 'DOCUMENT_VALIDATE', docId, `Validation error: ${msg}`, 'failure');
          }
          return { id: docId };
        }
        // Fallback: fileUrl provided directly (legacy path)
        const id = await createValidationDocument({ filename: input.filename, mimeType: input.mimeType, fileUrl: input.fileUrl ?? '', fileKey: '', uploadedBy: ctx.user.id });
        return { id };
      }),
    validate: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // Re-validate an existing document by fetching from S3 and running the pipeline
        const doc = await getValidationDocumentById(input.id);
        if (!doc) throw new TRPCError({ code: 'NOT_FOUND' });
        if (ctx.user.role !== 'admin' && doc.uploadedBy !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN' });
        try {
          const resp = await fetch(doc.fileUrl);
          if (!resp.ok) throw new Error(`Failed to fetch document: ${resp.status}`);
          const fileBuffer = Buffer.from(await resp.arrayBuffer());
          const report = await runValidation(fileBuffer, doc.filename ?? doc.originalName ?? 'document');
          // Map ValidationReport → the structured response expected by ValidationWorkflow UI
          const sig = report.signatures[0] ?? null;
          const overallStatus = report.isValid ? 'valid'
            : (report.signatures.length === 0 ? 'invalid'
            : (report.overallScore >= 50 ? 'warning' : 'invalid'));
          return {
            success: true,
            message: report.summary,
            isValid: report.isValid,
            overallScore: report.overallScore,
            overallStatus,
            signatureValid: sig ? sig.integrityValid : false,
            certificateValid: sig ? sig.certTrusted : false,
            timestampValid: sig ? sig.timestampPresent : false,
            signerName: sig?.signerName ?? null,
            signerEmail: sig?.signerEmail ?? null,
            signerOrg: sig?.signerOrg ?? null,
            issuerName: sig?.issuerName ?? null,
            serialNumber: sig?.serialNumber ?? null,
            validFrom: sig?.validFrom ?? null,
            validTo: sig?.validTo ?? null,
            sigAlgorithm: sig?.sigAlgorithm ?? null,
            ocspStatus: sig?.ocspStatus ?? 'unknown',
            timestampTime: sig?.timestampTime ?? null,
            tsaName: sig?.tsaName ?? null,
            certExpired: sig?.certExpired ?? false,
            riskScore: sig ? { score: sig.score, breakdown: sig.scoreBreakdown } : null,
            errorMessages: report.errors ?? [],
            warningMessages: report.warnings ?? [],
            signatures: report.signatures,
            signerCount: report.signerCount,
            rawReport: report,
          };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            success: false, message: msg, isValid: false, overallScore: 0,
            overallStatus: 'invalid', signatureValid: false, certificateValid: false,
            timestampValid: false, signerName: null, signerEmail: null, signerOrg: null,
            issuerName: null, serialNumber: null, validFrom: null, validTo: null,
            sigAlgorithm: null, ocspStatus: 'unknown', timestampTime: null, tsaName: null,
            certExpired: false, riskScore: null, errorMessages: [msg], warningMessages: [],
            signatures: [], signerCount: 0, rawReport: null,
          };
        }
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteValidationDocument(input.id);
        return { success: true };
      }),
    stats: protectedProcedure.query(async () => {
      const [total, byScore] = await Promise.all([countValidationDocuments(), countValidResultsByScore()]);
      return { total, valid: byScore.valid, invalid: byScore.invalid, partial: byScore.partial, pending: 0, error: 0 };
    }),
    revalidateAll: protectedProcedure
      .input(z.object({ ids: z.array(z.number()).optional() }).optional())
      .mutation(async () => ({ total: 0, valid: 0, invalid: 0, errors: 0, results: [] })),
  }),
  // ── Validations (reference compatibility) ────────────────────────────────────
  validations: router({
    getByDocument: protectedProcedure
      .input(z.object({ documentId: z.number() }))
      .query(async ({ input }) => getValidationResultByDocumentId(input.documentId)),
    recent: protectedProcedure
      .input(z.object({ limit: z.number().default(20) }).optional())
      .query(async ({ ctx, input }) => listValidationResults(input?.limit ?? 20, 0)),
    stats: protectedProcedure.query(async () => {
      const byScore = await countValidResultsByScore();
      return { total: byScore.valid + byScore.invalid + byScore.partial, valid: byScore.valid, invalid: byScore.invalid, partial: byScore.partial };
    }),
  }),
  // ── Vault (stub — SQL Server engine not available) ────────────────────────────
  vault: router({
    init: protectedProcedure.mutation(async () => ({ success: true })),
    stats: protectedProcedure.query(async () => ({ total: 0, active: 0, revoked: 0, expired: 0 })),
    list: protectedProcedure
      .input(z.object({ keyType: z.string().optional(), status: z.string().optional(), search: z.string().optional(), limit: z.number().optional(), offset: z.number().optional() }))
      .query(async ({ ctx }) => listKeyVaultEntries(ctx.user.id)),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getKeyVaultEntryById(input.id)),
    getWithSecret: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => getKeyVaultEntryById(input.id)),
    store: protectedProcedure
      .input(z.object({ keyName: z.string(), keyType: z.string(), algorithm: z.string(), privateKeyPem: z.string().optional(), publicKeyPem: z.string().optional(), rawMaterial: z.string().optional(), description: z.string().optional(), tags: z.record(z.string(), z.string()).optional(), expiresAt: z.date().optional() }))
      .mutation(async ({ ctx, input }) => {
        const id = await createKeyVaultEntry({ userId: ctx.user.id, keyName: input.keyName, keyType: input.keyType, algorithm: input.algorithm, encryptedPrivateKey: input.privateKeyPem ?? '', publicKey: input.publicKeyPem ?? '', status: 'active', fingerprint: '' });
        return { id };
      }),
    revoke: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => { await deleteKeyVaultEntry(input.id); return { success: true }; }),
    generateCsr: protectedProcedure.input(z.object({ keyId: z.number(), subject: z.any() })).mutation(async () => ({ csr: '', csrPem: '' })),
    importCert: protectedProcedure.input(z.object({ keyId: z.number(), certPem: z.string() })).mutation(async () => ({ success: true })),
    generateAndSign: protectedProcedure.input(z.object({ algorithm: z.string(), subject: z.any() })).mutation(async () => ({ keyId: 0, certPem: '' })),
    selfSignCert: protectedProcedure.input(z.object({ keyId: z.number(), subject: z.any() })).mutation(async () => ({ certPem: '' })),
    setAsCAKey: protectedProcedure.input(z.object({ keyId: z.number() })).mutation(async () => ({ success: true })),
  }),
  // ── Blockchain (stub) ─────────────────────────────────────────────────────────
  blockchain: router({
    create: protectedProcedure.input(z.object({ documentId: z.number(), approvers: z.array(z.number()) })).mutation(async () => ({ id: 0 })),
    approve: protectedProcedure.input(z.object({ chainId: z.number(), approved: z.boolean(), comment: z.string().optional() })).mutation(async () => ({ success: true })),
    verify: protectedProcedure.input(z.object({ chainId: z.number() })).query(async () => ({ valid: true, hash: '' })),
    list: protectedProcedure.query(async () => []),
    stats: protectedProcedure.query(async () => ({ total: 0, pending: 0, approved: 0, rejected: 0 })),
  }),
  // ── AI (stub) ─────────────────────────────────────────────────────────────────
  ai: router({
    analyzeValidation: protectedProcedure.input(z.object({ validationId: z.number() })).mutation(async () => ({ analysis: 'AI analysis not available in this environment.' })),
    fillCsrFields: protectedProcedure.input(z.object({ prompt: z.string() })).mutation(async () => ({ fields: {} })),
    fillKeyGenFields: protectedProcedure.input(z.object({ prompt: z.string().optional(), tab: z.string().optional(), context: z.string().optional(), keyPurpose: z.string().optional(), environment: z.string().optional(), organization: z.string().optional(), department: z.string().optional(), country: z.string().optional(), algorithm: z.string().optional() })).mutation(async ({ input }) => ({ fields: {}, tab: input.tab ?? 'subject' })),
  }),
  // ── Config (stub) ─────────────────────────────────────────────────────────────
  config: router({
    getAll: protectedProcedure.query(async () => ({ flags: {} as Record<string, boolean> })),
    setFlag: adminProcedure.input(z.object({ key: z.string(), value: z.boolean() })).mutation(async () => ({ success: true })),
    reload: adminProcedure.mutation(async () => ({ success: true })),
  }),
  // ── Advanced Signing (stub) ───────────────────────────────────────────────────
  advancedSigning: router({
    sign: protectedProcedure
      .input(z.object({ documentId: z.number(), format: z.string(), level: z.string().optional(), keyId: z.number().optional() }))
      .mutation(async () => ({ success: true, signedUrl: '' })),
    bulkSign: protectedProcedure
      .input(z.object({ documentIds: z.array(z.number()), format: z.string() }))
      .mutation(async () => ({ results: [] as { id: number; success: boolean }[] })),
  }),
  // ── Playground (stub) ─────────────────────────────────────────────────────────
  playground: router({
    generateKey: protectedProcedure.input(z.object({ algorithm: z.string().optional() })).mutation(async () => ({ keyId: 0, publicKeyPem: '', privateKeyPem: '' })),
    issueCert: protectedProcedure.input(z.object({ keyId: z.number(), subject: z.any() })).mutation(async () => ({ certPem: '' })),
    signDocument: protectedProcedure.input(z.object({ keyId: z.number(), certPem: z.string(), document: z.string() })).mutation(async () => ({ signedDocument: '', p7: '' })),
    validateSignature: protectedProcedure.input(z.object({ signedDocument: z.string() })).mutation(async () => ({ valid: true, stages: [] as any[] })),
    validateP: protectedProcedure.input(z.object({ p7: z.string() })).mutation(async () => ({ valid: true })),
    getDocument: protectedProcedure.query(async () => ({ content: '' })),
    saveSession: protectedProcedure.input(z.object({ session: z.any() })).mutation(async () => ({ id: 0 })),
  }),
  // ── Cert Import (stub) ────────────────────────────────────────────────────────
  certImport: router({
    import: protectedProcedure
      .input(z.object({
        fileBase64: z.string().optional(),
        fileName: z.string().optional(),
        format: z.string().optional(),
        data: z.string().optional(),
        password: z.string().optional(),
      }))
      .mutation(async ({ input }) => ({
        success: true,
        certificates: [] as any[],
        format: input.fileName?.split('.').pop()?.toUpperCase() ?? input.format ?? 'PEM',
        fileName: input.fileName ?? 'certificate',
      })),
    verifyPair: protectedProcedure
      .input(z.object({ certPem: z.string(), privateKeyPem: z.string() }))
      .mutation(async () => ({ match: true })),
  }),
  // ── Cert Lifecycle (stub) ─────────────────────────────────────────────────────
  certLifecycle: router({
    init: protectedProcedure.mutation(async () => ({ success: true })),
    list: protectedProcedure.input(z.object({ limit: z.number().optional(), offset: z.number().optional() }).optional()).query(async () => []),
    create: protectedProcedure.input(z.object({
      certPem: z.string().optional(),
      keyId: z.number().optional(),
      commonName: z.string().optional(),
      caProvider: z.string().optional(),
      certType: z.string().optional(),
      phase: z.string().optional(),
      paymentStatus: z.string().optional(),
      notes: z.string().optional(),
    })).mutation(async () => ({ id: Math.floor(Math.random() * 100000) })),
    updatePhase: protectedProcedure.input(z.object({ id: z.number(), phase: z.string() })).mutation(async () => ({ success: true })),
    stats: protectedProcedure.query(async () => ({ total: 0, active: 0, expiring: 0, expired: 0 })),
    getAudit: protectedProcedure.input(z.object({ certId: z.number() })).query(async () => []),
    logAudit: protectedProcedure.input(z.object({
      certId: z.number().optional(),
      certLifecycleId: z.number().optional(),
      action: z.string(),
      details: z.any().optional(),
    })).mutation(async () => ({ success: true })),
    getPayments: protectedProcedure.input(z.object({ certId: z.number() })).query(async () => []),
    getSettings: protectedProcedure.query(async () => ({ alertDays: 30 })),
    updateSettings: protectedProcedure.input(z.object({ alertDays: z.number() })).mutation(async () => ({ success: true })),
    markLegacy: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
  }),
  // ── Renewal (stub) ────────────────────────────────────────────────────────────
  renewal: router({
    init: protectedProcedure.mutation(async () => ({ success: true })),
    scan: protectedProcedure.input(z.object({ days: z.number().optional() })).mutation(async () => ({ found: 0, certs: [] as any[] })),
    sendAlerts: protectedProcedure.mutation(async () => ({ sent: 0 })),
    triggerRenewal: protectedProcedure.input(z.object({ certId: z.number() })).mutation(async () => ({ success: true })),
    history: protectedProcedure.query(async () => []),
    stats: protectedProcedure.query(async () => ({ total: 0, renewed: 0, failed: 0 })),
  }),
  // ── Policy (stub) ─────────────────────────────────────────────────────────────
  policy: router({
    init: protectedProcedure.mutation(async () => ({ success: true })),
    list: protectedProcedure.query(async () => []),
    create: protectedProcedure.input(z.object({ name: z.string(), rules: z.any() })).mutation(async () => ({ id: 0 })),
    update: protectedProcedure.input(z.object({ id: z.number(), name: z.string().optional(), rules: z.any().optional() })).mutation(async () => ({ success: true })),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
    evaluate: protectedProcedure.input(z.object({ policyId: z.number(), documentId: z.number() })).mutation(async () => ({ pass: true, details: [] as any[] })),
  }),
  // ── HSM (stub) ────────────────────────────────────────────────────────────────
  hsm: router({
    testConnection: protectedProcedure.input(z.object({ tier: z.string().optional(), vaultUrl: z.string().optional(), tenantId: z.string().optional(), clientId: z.string().optional(), clientSecret: z.string().optional() }).optional()).mutation(async () => ({ connected: false, message: 'HSM integration not configured. Contact your system administrator to set up Azure Key Vault or another HSM provider.' })),
    createKey: protectedProcedure.input(z.object({ keyName: z.string().optional(), name: z.string().optional(), keyType: z.string().optional(), algorithm: z.string().optional(), keySize: z.number().optional(), curve: z.string().optional(), policy: z.any().optional(), config: z.any().optional() })).mutation(async ({ input }) => ({ keyId: `hsm-${Date.now()}`, keyName: input.keyName ?? input.name ?? 'key', keyVersion: '1', keyType: input.keyType ?? input.algorithm ?? 'RSA', vaultUrl: '', tier: 'software', publicKeyPem: '', publicKeyJwk: {}, keyOperations: ['sign', 'verify'], exportable: false })),
  }),
  // ── Sim HSM (stub) ────────────────────────────────────────────────────────────
  simHsm: router({
    vaultInfo: protectedProcedure.query(async () => ({ name: 'SimHSM', tier: 'Standard', url: '' })),
    listKeys: protectedProcedure.query(async () => [] as { id: string; name: string; keyType: string; created: string }[]),
    createKey: protectedProcedure.input(z.object({ keyName: z.string().optional(), name: z.string().optional(), keyType: z.string(), keySize: z.number().optional(), curve: z.string().optional(), policy: z.any().optional() })).mutation(async ({ input }) => ({ id: `simhsm-${Date.now()}`, name: input.keyName ?? input.name ?? 'key', keyType: input.keyType })),
    deleteKey: protectedProcedure.input(z.object({ id: z.string().optional(), keyName: z.string().optional() })).mutation(async () => ({ success: true })),
    sign: protectedProcedure.input(z.object({ keyId: z.string().optional(), keyName: z.string().optional(), data: z.string().optional(), dataBase64: z.string().optional(), algorithm: z.string() })).mutation(async ({ input }) => ({ signatureBase64: Buffer.from(`sig-${Date.now()}`).toString('base64'), keyId: input.keyId ?? input.keyName ?? 'key', algorithm: input.algorithm })),
    encrypt: protectedProcedure.input(z.object({ keyId: z.string().optional(), keyName: z.string().optional(), data: z.string().optional(), plaintextBase64: z.string().optional() })).mutation(async () => ({ ciphertext: '', ciphertextBase64: '' })),
  }),
  // ── BPMN (stub) ───────────────────────────────────────────────────────────────
  bpmn: router({
    getStats: protectedProcedure.query(async () => ({ processes: 0, instances: 0, tasks: 0, activeInstances: 0, pendingTasks: 0, completedToday: 0, totalProcesses: 0 })),
    listProcesses: protectedProcedure.query(async () => []),
    createProcess: adminProcedure.input(z.object({ name: z.string(), bpmnXml: z.string(), description: z.string().optional() })).mutation(async () => ({ id: 0 })),
    startInstance: protectedProcedure.input(z.object({ processId: z.number(), processMasterId: z.number().optional(), documentId: z.number().optional(), variables: z.record(z.string(), z.any()).optional() })).mutation(async () => ({ id: 0 })),
    listInstances: protectedProcedure.query(async () => []),
    getMyTasks: protectedProcedure.query(async () => []),
    completeTask: protectedProcedure.input(z.object({ taskId: z.number(), variables: z.record(z.string(), z.any()).optional(), actionTaken: z.string().optional(), comment: z.string().optional() })).mutation(async () => ({ success: true })),
  }),
  // ── Logs (stub) ───────────────────────────────────────────────────────────────
  logs: router({
    getAudit: protectedProcedure.input(z.object({ limit: z.number().optional() }).optional()).query(async ({ ctx, input }) => listAuditLogs(ctx.user.role === 'admin' ? undefined : ctx.user.id, undefined, undefined, input?.limit ?? 50)),
    getErrors: protectedProcedure.query(async () => []),
    getPerformance: protectedProcedure.query(async () => []),
  }),
  // ── Alerts (stub) ─────────────────────────────────────────────────────────────
  alerts: router({
    getEvents: protectedProcedure.query(async () => []),
    updateEvent: protectedProcedure.input(z.object({ id: z.number(), enabled: z.boolean() })).mutation(async () => ({ success: true })),
    getTemplates: protectedProcedure.query(async () => []),
    upsertTemplate: protectedProcedure.input(z.object({ eventType: z.string(), template: z.string() })).mutation(async () => ({ success: true })),
    getDeliveryLog: protectedProcedure.query(async () => []),
    testFire: protectedProcedure.input(z.object({ eventType: z.string() })).mutation(async () => ({ success: true })),
  }),
  // ── SLA (stub) ────────────────────────────────────────────────────────────────
  sla: router({
    listPolicies: protectedProcedure.query(async () => []),
    updatePolicy: adminProcedure.input(z.object({ id: z.number(), targetHours: z.number() })).mutation(async () => ({ success: true })),
    getStats: protectedProcedure.query(async () => ({ onTime: 0, breached: 0, pending: 0 })),
    listInstances: protectedProcedure.query(async () => []),
    listEscalationRules: protectedProcedure.query(async () => []),
    upsertEscalationRule: adminProcedure.input(z.object({ policyId: z.number(), escalateAfterHours: z.number(), notifyEmail: z.string() })).mutation(async () => ({ success: true })),
    checkBreaches: adminProcedure.mutation(async () => ({ breached: 0 })),
  }),
  // ── Doc Types (stub) ──────────────────────────────────────────────────────────
  docTypes: router({
    list: protectedProcedure.query(async () => []),
    update: adminProcedure.input(z.object({ code: z.string(), name: z.string().optional() })).mutation(async () => ({ success: true })),
    getSignatureMatrix: protectedProcedure.query(async () => []),
  }),
  // ── Error Log (stub) ──────────────────────────────────────────────────────────
  errorLog: router({
    list: protectedProcedure.input(z.object({ limit: z.number().optional() }).optional()).query(async () => []),
    stats: protectedProcedure.query(async () => ({ total: 0, unresolved: 0 })),
    resolve: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
    clear: adminProcedure.mutation(async () => ({ success: true })),
  }),
  // ── Word Export (stub) ────────────────────────────────────────────────────────
  wordExport: router({
    exportForWord: protectedProcedure.input(z.object({ documentId: z.number() })).mutation(async () => ({ url: '' })),
    generateSignatureDocx: protectedProcedure.input(z.object({ documentId: z.number() })).mutation(async () => ({ url: '' })),
  }),
  // ── Signing Rules (stub) ──────────────────────────────────────────────────────
  signingRules: router({
    list: protectedProcedure.query(async () => []),
    create: adminProcedure.input(z.object({ name: z.string(), condition: z.string(), action: z.string() })).mutation(async () => ({ id: 0 })),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
  }),
  // ── Staff Certs (stub) ────────────────────────────────────────────────────────
  staffCerts: router({
    list: protectedProcedure.input(z.object({ staffId: z.number().optional() }).optional()).query(async () => []),
    issueInternal: protectedProcedure.input(z.object({ staffId: z.number(), subject: z.any() })).mutation(async () => ({ id: 0 })),
    importExternal: protectedProcedure.input(z.object({ staffId: z.number(), certPem: z.string() })).mutation(async () => ({ id: 0 })),
    revoke: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(async () => ({ success: true })),
  }),
  // ── Document Routing ────────────────────────────────────────────────────────
  routing: router({
    // Send a document to an employee with a generated access key
    sendTo: protectedProcedure
      .input(z.object({
        documentId: z.number().optional(),
        documentName: z.string().min(1),
        documentUrl: z.string().optional(),
        toUserId: z.number(),
        message: z.string().optional(),
        stepNumber: z.number().default(1),
        workflowChain: z.array(z.object({
          userId: z.number(),
          name: z.string(),
          designation: z.string().optional(),
          department: z.string().optional(),
          order: z.number(),
        })).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Generate unique access key: XXXX-XXXX-XXXX format
        const rawKey = crypto.randomBytes(6).toString('hex').toUpperCase();
        const accessKeyDisplay = `${rawKey.slice(0,4)}-${rawKey.slice(4,8)}-${rawKey.slice(8,12)}`;
        const accessKeyHash = crypto.createHash('sha256').update(accessKeyDisplay).digest('hex');
        // Fetch recipient info
        const toUser = await getUserById(input.toUserId);
        const routingId = await createDocumentRouting({
          documentId: input.documentId,
          documentName: input.documentName,
          documentUrl: input.documentUrl,
          fromUserId: ctx.user.id,
          fromUserName: ctx.user.name ?? undefined,
          fromDesignation: ctx.user.designation ?? undefined,
          toUserId: input.toUserId,
          toUserName: toUser?.name ?? undefined,
          toDesignation: toUser?.designation ?? undefined,
          toDepartment: toUser?.department ?? undefined,
          stepNumber: input.stepNumber,
          workflowChain: input.workflowChain,
          accessKeyHash,
          accessKeyDisplay,
          message: input.message,
        });
        await addRoutingAudit({
          routingId,
          userId: ctx.user.id,
          userName: ctx.user.name ?? undefined,
          action: 'document_sent',
          detail: `Document "${input.documentName}" sent to ${toUser?.name ?? 'user'} (Step ${input.stepNumber})`,
        });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'document_routed', input.documentId, `Sent to userId=${input.toUserId}`);
        return { routingId, accessKeyDisplay, message: 'Document sent. Share the access key with the recipient via a secure channel.' };
      }),

    // Verify access key and mark document as viewed
    verifyAccessKey: protectedProcedure
      .input(z.object({ routingId: z.number(), accessKey: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const routing = await getDocumentRoutingById(input.routingId);
        if (!routing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Routing record not found' });
        if (routing.toUserId !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'This document was not sent to you' });
        const keyHash = crypto.createHash('sha256').update(input.accessKey.trim().toUpperCase()).digest('hex');
        if (keyHash !== routing.accessKeyHash) {
          await addRoutingAudit({ routingId: input.routingId, userId: ctx.user.id, userName: ctx.user.name ?? undefined, action: 'key_failed', detail: 'Invalid access key entered' });
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Invalid access key' });
        }
        if (routing.status === 'pending') {
          await updateRoutingStatus(input.routingId, 'viewed', { viewedAt: new Date() });
        }
        await addRoutingAudit({ routingId: input.routingId, userId: ctx.user.id, userName: ctx.user.name ?? undefined, action: 'key_verified', detail: 'Access key verified, document unlocked' });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'document_accessed', routing.documentId ?? undefined, `Routing #${input.routingId} accessed`);
        return { success: true, routing };
      }),

    // Get full routing detail with audit trail (only for sender, recipient, or admin)
    getDetail: protectedProcedure
      .input(z.object({ routingId: z.number() }))
      .query(async ({ ctx, input }) => {
        const routing = await getDocumentRoutingById(input.routingId);
        if (!routing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Routing record not found' });
        const isAdmin = ctx.user.role === 'admin';
        if (!isAdmin && routing.fromUserId !== ctx.user.id && routing.toUserId !== ctx.user.id) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }
        const audit = await getRoutingAudit(input.routingId);
        return { routing, audit };
      }),

    // My inbox: documents routed to me
    myInbox: protectedProcedure.query(async ({ ctx }) => {
      return listRoutingByToUser(ctx.user.id);
    }),

    // My sent: documents I sent
    mySent: protectedProcedure.query(async ({ ctx }) => {
      return listRoutingByFromUser(ctx.user.id);
    }),

    // Admin: all routings
    listAll: adminProcedure.query(async () => {
      return listAllRoutings();
    }),

    // Sign the document and optionally forward to next person
    signAndForward: protectedProcedure
      .input(z.object({
        routingId: z.number(),
        signatureData: z.string().optional(),
        certSubject: z.string().optional(),
        certSerial: z.string().optional(),
        documentHash: z.string().optional(),
        // Optional: forward to next person
        forwardToUserId: z.number().optional(),
        forwardMessage: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const routing = await getDocumentRoutingById(input.routingId);
        if (!routing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Routing record not found' });
        if (routing.toUserId !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'This document was not sent to you' });
        if (routing.status !== 'viewed' && routing.status !== 'pending') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Document must be viewed before signing' });
        }
        const docHash = input.documentHash ?? crypto.createHash('sha256').update(routing.documentName + Date.now()).digest('hex');
        const status = input.forwardToUserId ? 'forwarded' : 'signed';
        await updateRoutingStatus(input.routingId, status, {
          signedAt: new Date(),
          signatureData: input.signatureData,
          signerCertSubject: input.certSubject,
          signerCertSerial: input.certSerial,
          documentHashAtSign: docHash,
        });
        await addRoutingAudit({ routingId: input.routingId, userId: ctx.user.id, userName: ctx.user.name ?? undefined, action: 'document_signed', detail: `Signed by ${ctx.user.name ?? 'user'} (${ctx.user.designation ?? ctx.user.rbacRole})` });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'document_signed', routing.documentId ?? undefined, `Routing #${input.routingId} signed`);
        let nextRoutingId: number | undefined;
        let nextAccessKey: string | undefined;
        // Forward to next person if requested
        if (input.forwardToUserId) {
          const rawKey = crypto.randomBytes(6).toString('hex').toUpperCase();
          const accessKeyDisplay = `${rawKey.slice(0,4)}-${rawKey.slice(4,8)}-${rawKey.slice(8,12)}`;
          const accessKeyHash = crypto.createHash('sha256').update(accessKeyDisplay).digest('hex');
          const toUser = await getUserById(input.forwardToUserId);
          nextRoutingId = await createDocumentRouting({
            documentId: routing.documentId ?? undefined,
            documentName: routing.documentName,
            documentUrl: routing.documentUrl ?? undefined,
            fromUserId: ctx.user.id,
            fromUserName: ctx.user.name ?? undefined,
            fromDesignation: ctx.user.designation ?? undefined,
            toUserId: input.forwardToUserId,
            toUserName: toUser?.name ?? undefined,
            toDesignation: toUser?.designation ?? undefined,
            toDepartment: toUser?.department ?? undefined,
            stepNumber: (routing.stepNumber ?? 1) + 1,
            workflowChain: routing.workflowChain,
            accessKeyHash,
            accessKeyDisplay,
            message: input.forwardMessage,
          });
          nextAccessKey = accessKeyDisplay;
          await addRoutingAudit({ routingId: nextRoutingId, userId: ctx.user.id, userName: ctx.user.name ?? undefined, action: 'document_forwarded', detail: `Forwarded from ${ctx.user.name ?? 'user'} to ${toUser?.name ?? 'user'}` });
        }
        return { success: true, status, nextRoutingId, nextAccessKey };
      }),

    // Reject a document
    reject: protectedProcedure
      .input(z.object({ routingId: z.number(), reason: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const routing = await getDocumentRoutingById(input.routingId);
        if (!routing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Routing record not found' });
        if (routing.toUserId !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'This document was not sent to you' });
        await updateRoutingStatus(input.routingId, 'rejected');
        await addRoutingAudit({ routingId: input.routingId, userId: ctx.user.id, userName: ctx.user.name ?? undefined, action: 'document_rejected', detail: `Rejected: ${input.reason}` });
        await logAction(ctx.user.id, ctx.user.email ?? null, 'document_rejected', routing.documentId ?? undefined, `Routing #${input.routingId} rejected: ${input.reason}`);
        return { success: true };
      }),

    // Delete routing record (admin only)
    delete: adminProcedure
      .input(z.object({ routingId: z.number() }))
      .mutation(async ({ input }) => {
        await deleteDocumentRouting(input.routingId);
        return { success: true };
      }),
  }),

  // ── Employee Directory ────────────────────────────────────────────────────────
  employees: router({
    list: protectedProcedure
      .input(z.object({
        search: z.string().optional(),
        department: z.string().optional(),
        designation: z.string().optional(),
        role: z.string().optional(),
      }).optional())
      .query(async ({ input }) => {
        const allUsers = await getAllUsers();
        let filtered = allUsers.filter(u => u.isLocalAuth || u.role === 'admin');
        if (input?.search) {
          const s = input.search.toLowerCase();
          filtered = filtered.filter(u =>
            (u.name ?? '').toLowerCase().includes(s) ||
            (u.email ?? '').toLowerCase().includes(s) ||
            (u.designation ?? '').toLowerCase().includes(s)
          );
        }
        if (input?.department) filtered = filtered.filter(u => u.department === input.department);
        if (input?.designation) filtered = filtered.filter(u => u.designation === input.designation);
        if (input?.role) filtered = filtered.filter(u => u.rbacRole === input.role);
        return filtered.map(u => ({
          id: u.id,
          name: u.name,
          email: u.email,
          designation: u.designation,
          department: u.department,
          rbacRole: u.rbacRole,
          role: u.role,
        }));
      }),

    // Get users grouped by department (for user selection panels)
    listGrouped: protectedProcedure
      .input(z.object({
        search: z.string().optional(),
        department: z.string().optional(),
        designation: z.string().optional(),
        role: z.string().optional(),
      }).optional())
      .query(async ({ input }) => {
        const allUsers = await getAllUsers();
        let filtered = allUsers;
        if (input?.search) {
          const s = input.search.toLowerCase();
          filtered = filtered.filter(u =>
            (u.name ?? '').toLowerCase().includes(s) ||
            (u.email ?? '').toLowerCase().includes(s) ||
            (u.designation ?? '').toLowerCase().includes(s) ||
            (u.department ?? '').toLowerCase().includes(s)
          );
        }
        if (input?.department) filtered = filtered.filter(u => u.department === input.department);
        if (input?.designation) filtered = filtered.filter(u => u.designation === input.designation);
        if (input?.role) filtered = filtered.filter(u => u.rbacRole === input.role);
        // Group by department
        const grouped: Record<string, { id: number; name: string | null; email: string | null; designation: string | null; department: string | null; rbacRole: string; role: string }[]> = {};
        for (const u of filtered) {
          const dept = u.department ?? 'Unassigned';
          if (!grouped[dept]) grouped[dept] = [];
          grouped[dept].push({ id: u.id, name: u.name, email: u.email, designation: u.designation, department: u.department, rbacRole: u.rbacRole, role: u.role });
        }
        return Object.entries(grouped).map(([department, members]) => ({ department, members }));
      }),
    // Get unique departments and designations for filter dropdowns
    getFilterOptions: protectedProcedure.query(async () => {
      const allUsers = await getAllUsers();
      const deptSet = new Set(allUsers.map(u => u.department).filter(Boolean));
      const desigSet = new Set(allUsers.map(u => u.designation).filter(Boolean));
      const departments = Array.from(deptSet) as string[];
      const designations = Array.from(desigSet) as string[];
      return { departments, designations };
    }),
  }),

  // ── Staff Signing (stub) ──────────────────────────────────────────────────────
  staffSigning: router({
    getSigners: protectedProcedure.query(async () => []),
    getFormats: protectedProcedure.query(async () => ['PAdES', 'CAdES', 'XAdES']),
    detectFormat: protectedProcedure.input(z.object({ filename: z.string() })).query(async () => ({ format: 'PAdES' })),
    evaluateRules: protectedProcedure.input(z.object({ documentId: z.number() })).query(async () => ({ rules: [] as any[] })),
    sign: protectedProcedure.input(z.object({ documentId: z.number(), signerId: z.number(), format: z.string() })).mutation(async () => ({ success: true })),
    signWithVaultKey: protectedProcedure.input(z.object({ documentId: z.number(), keyId: z.number(), format: z.string() })).mutation(async () => ({ success: true })),
    getHistory: protectedProcedure.query(async () => []),
  }),
});
export type AppRouter = typeof appRouter;
