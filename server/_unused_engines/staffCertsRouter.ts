/**
 * staffCertsRouter.ts
 * tRPC router for:
 *   - Staff certificate management (internal CA issuance + external import)
 *   - Signing rules CRUD (amount/procurement rules table)
 *   - Signing workflow management (multi-signer approval chains)
 *
 * Uses raw MSSQL queries — no Drizzle, no ORM.
 */
import { z } from "zod";
import crypto from "crypto";
import { TRPCError } from "@trpc/server";
import sql from "mssql";
import { protectedProcedure, router } from "../_core/trpc";
import { getPool } from "../db.js";
import { storagePut } from "../storage.js";
import { generateSelfSignedCert, parseCertificate } from "../cryptoEngine.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DbStaffCert {
  id: number;
  staffName: string;
  staffEmail: string;
  staffRole: string | null;
  department: string | null;
  certSource: "internal" | "external";
  externalProvider: string | null;
  certPem: string | null;
  certDerUrl: string | null;
  privateKeyUrl: string | null;
  pfxUrl: string | null;
  serialNumber: string | null;
  subjectDN: string | null;
  issuerDN: string | null;
  fingerprint: string | null;
  notBefore: Date | null;
  notAfter: Date | null;
  keyAlgorithm: string | null;
  signingLevel: number;
  status: "active" | "expired" | "revoked" | "pending";
  isDefault: number;
  notes: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbSigningRule {
  id: number;
  ruleName: string;
  description: string | null;
  procurementType: string;
  amountMin: number;
  amountMax: number | null;
  currency: string;
  requiredLevel: number;
  requireCoSign: number;
  coSignLevels: string | null;
  signingOrder: string | null;
  isActive: number;
  sortOrder: number;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbSigningWorkflow {
  id: number;
  documentId: number;
  ruleId: number;
  procurementType: string | null;
  amount: number | null;
  currency: string | null;
  status: string;
  currentStep: number;
  totalSteps: number;
  signers: string; // JSON string
  completedAt: Date | null;
  rejectedBy: string | null;
  rejectionReason: string | null;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function randomSuffix() {
  return crypto.randomBytes(6).toString("hex");
}

function extractCertMeta(certPem: string): Partial<DbStaffCert> {
  try {
    const info = parseCertificate(certPem);
    return {
      serialNumber: info.serialNumber ?? null,
      subjectDN: JSON.stringify(info.subject),
      issuerDN: JSON.stringify(info.issuer),
      fingerprint: info.fingerprint ?? null,
      notBefore: info.notBefore ? new Date(info.notBefore) : null,
      notAfter: info.notAfter ? new Date(info.notAfter) : null,
    };
  } catch {
    return {};
  }
}

// ─── Staff Certificates Router ────────────────────────────────────────────────

export const staffCertsRouter = router({

  list: protectedProcedure
    .input(z.object({
      staffName: z.string().optional(),
      status: z.enum(["active", "expired", "revoked", "pending"]).optional(),
    }).optional())
    .query(async ({ input }) => {
      const pool = await getPool();
      let q = "SELECT * FROM staff_certificates WHERE 1=1";
      const req = pool.request();
      if (input?.staffName) {
        q += " AND staffName LIKE @staffName";
        req.input("staffName", sql.NVarChar(256), `%${input.staffName}%`);
      }
      if (input?.status) {
        q += " AND status = @status";
        req.input("status", sql.NVarChar(16), input.status);
      }
      q += " ORDER BY staffName ASC, createdAt DESC";
      const result = await req.query(q);
      return result.recordset as DbStaffCert[];
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const pool = await getPool();
      const result = await pool.request()
        .input("id", sql.Int, input.id)
        .query("SELECT * FROM staff_certificates WHERE id = @id");
      const row = result.recordset[0] as DbStaffCert | undefined;
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Certificate not found" });
      return row;
    }),

  issueInternal: protectedProcedure
    .input(z.object({
      staffName: z.string().min(1),
      staffEmail: z.string().email(),
      staffRole: z.string().optional(),
      department: z.string().optional(),
      signingLevel: z.number().int().min(1).max(3).default(1),
      validityDays: z.number().int().min(30).max(1095).default(730),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const result = await generateSelfSignedCert({
        commonName: input.staffName,
        organization: input.department ?? "Organisation",
        organizationalUnit: input.staffRole ?? "Staff",
        email: input.staffEmail,
        country: "US",
        validDays: input.validityDays,
        keyBits: 2048,
      });

      const certPem = result.certPem;
      const keyPem = result.privateKeyPem;
      const meta = extractCertMeta(certPem);
      const suffix = randomSuffix();

      const { url: privateKeyUrl } = await storagePut(
        `staff-certs/${input.staffEmail}-${suffix}-key.pem`,
        Buffer.from(keyPem, "utf8"),
        "application/x-pem-file"
      );
      const { url: certDerUrl } = await storagePut(
        `staff-certs/${input.staffEmail}-${suffix}-cert.pem`,
        Buffer.from(certPem, "utf8"),
        "application/x-pem-file"
      );

      const pool = await getPool();
      const ins = await pool.request()
        .input("staffName",       sql.NVarChar(256), input.staffName)
        .input("staffEmail",      sql.NVarChar(320), input.staffEmail)
        .input("staffRole",       sql.NVarChar(128), input.staffRole ?? null)
        .input("department",      sql.NVarChar(256), input.department ?? null)
        .input("certSource",      sql.NVarChar(16),  "internal")
        .input("externalProvider",sql.NVarChar(128), null)
        .input("certPem",         sql.NVarChar(sql.MAX), certPem)
        .input("certDerUrl",      sql.NVarChar(sql.MAX), certDerUrl)
        .input("privateKeyUrl",   sql.NVarChar(sql.MAX), privateKeyUrl)
        .input("serialNumber",    sql.NVarChar(256), meta.serialNumber ?? null)
        .input("subjectDN",       sql.NVarChar(sql.MAX), meta.subjectDN ?? null)
        .input("issuerDN",        sql.NVarChar(sql.MAX), meta.issuerDN ?? null)
        .input("fingerprint",     sql.NVarChar(128), meta.fingerprint ?? null)
        .input("notBefore",       sql.DateTime2,     meta.notBefore ?? null)
        .input("notAfter",        sql.DateTime2,     meta.notAfter ?? null)
        .input("keyAlgorithm",    sql.NVarChar(64),  meta.keyAlgorithm ?? null)
        .input("signingLevel",    sql.Int,           input.signingLevel)
        .input("status",          sql.NVarChar(16),  "active")
        .input("notes",           sql.NVarChar(sql.MAX), input.notes ?? null)
        .input("createdBy",       sql.Int,           ctx.user.id)
        .query(`
          INSERT INTO staff_certificates
            (staffName, staffEmail, staffRole, department, certSource, externalProvider,
             certPem, certDerUrl, privateKeyUrl, serialNumber, subjectDN, issuerDN,
             fingerprint, notBefore, notAfter, keyAlgorithm, signingLevel, status, notes, createdBy)
          OUTPUT INSERTED.id
          VALUES
            (@staffName, @staffEmail, @staffRole, @department, @certSource, @externalProvider,
             @certPem, @certDerUrl, @privateKeyUrl, @serialNumber, @subjectDN, @issuerDN,
             @fingerprint, @notBefore, @notAfter, @keyAlgorithm, @signingLevel, @status, @notes, @createdBy)
        `);

      const newId = ins.recordset[0]?.id as number;
      return { success: true, id: newId, certPem };
    }),

  importExternal: protectedProcedure
    .input(z.object({
      staffName: z.string().min(1),
      staffEmail: z.string().email(),
      staffRole: z.string().optional(),
      department: z.string().optional(),
      signingLevel: z.number().int().min(1).max(3).default(1),
      externalProvider: z.string().min(1),
      certPem: z.string().optional(),
      pfxBase64: z.string().optional(),
      pfxPassword: z.string().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (!input.certPem && !input.pfxBase64) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Provide either certPem (PEM certificate) or pfxBase64 (PFX/P12 bundle)",
        });
      }

      const suffix = randomSuffix();
      let certPem = input.certPem ?? null;
      let pfxUrl: string | null = null;
      let privateKeyUrl: string | null = null;

      if (input.pfxBase64) {
        const { spawnSync } = await import("child_process");
        const fs = await import("fs");
        const os = await import("os");
        const path = await import("path");

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pfx-import-"));
        const pfxPath = path.join(tmpDir, "bundle.p12");
        const certOutPath = path.join(tmpDir, "cert.pem");
        const keyOutPath = path.join(tmpDir, "key.pem");

        try {
          fs.writeFileSync(pfxPath, Buffer.from(input.pfxBase64, "base64"));

          spawnSync("openssl", [
            "pkcs12", "-in", pfxPath, "-nokeys", "-clcerts",
            "-out", certOutPath, "-passin", `pass:${input.pfxPassword ?? ""}`,
          ]);
          spawnSync("openssl", [
            "pkcs12", "-in", pfxPath, "-nocerts", "-nodes",
            "-out", keyOutPath, "-passin", `pass:${input.pfxPassword ?? ""}`,
          ]);

          if (fs.existsSync(certOutPath)) {
            certPem = fs.readFileSync(certOutPath, "utf8");
          }
          const pfxBuf = fs.readFileSync(pfxPath);
          const { url } = await storagePut(
            `staff-certs/external/${input.staffEmail}-${suffix}.p12`,
            pfxBuf, "application/x-pkcs12"
          );
          pfxUrl = url;

          if (fs.existsSync(keyOutPath)) {
            const { url: kUrl } = await storagePut(
              `staff-certs/external/${input.staffEmail}-${suffix}-key.pem`,
              fs.readFileSync(keyOutPath), "application/x-pem-file"
            );
            privateKeyUrl = kUrl;
          }
        } finally {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        }
      }

      if (!certPem) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Could not extract certificate" });
      }

      const { url: certDerUrl } = await storagePut(
        `staff-certs/external/${input.staffEmail}-${suffix}-cert.pem`,
        Buffer.from(certPem, "utf8"), "application/x-pem-file"
      );

      const meta = extractCertMeta(certPem);
      const pool = await getPool();
      const ins = await pool.request()
        .input("staffName",       sql.NVarChar(256), input.staffName)
        .input("staffEmail",      sql.NVarChar(320), input.staffEmail)
        .input("staffRole",       sql.NVarChar(128), input.staffRole ?? null)
        .input("department",      sql.NVarChar(256), input.department ?? null)
        .input("certSource",      sql.NVarChar(16),  "external")
        .input("externalProvider",sql.NVarChar(128), input.externalProvider)
        .input("certPem",         sql.NVarChar(sql.MAX), certPem)
        .input("certDerUrl",      sql.NVarChar(sql.MAX), certDerUrl)
        .input("privateKeyUrl",   sql.NVarChar(sql.MAX), privateKeyUrl)
        .input("pfxUrl",          sql.NVarChar(sql.MAX), pfxUrl)
        .input("serialNumber",    sql.NVarChar(256), meta.serialNumber ?? null)
        .input("subjectDN",       sql.NVarChar(sql.MAX), meta.subjectDN ?? null)
        .input("issuerDN",        sql.NVarChar(sql.MAX), meta.issuerDN ?? null)
        .input("fingerprint",     sql.NVarChar(128), meta.fingerprint ?? null)
        .input("notBefore",       sql.DateTime2,     meta.notBefore ?? null)
        .input("notAfter",        sql.DateTime2,     meta.notAfter ?? null)
        .input("keyAlgorithm",    sql.NVarChar(64),  meta.keyAlgorithm ?? null)
        .input("signingLevel",    sql.Int,           input.signingLevel)
        .input("status",          sql.NVarChar(16),  "active")
        .input("notes",           sql.NVarChar(sql.MAX), input.notes ?? null)
        .input("createdBy",       sql.Int,           ctx.user.id)
        .query(`
          INSERT INTO staff_certificates
            (staffName, staffEmail, staffRole, department, certSource, externalProvider,
             certPem, certDerUrl, privateKeyUrl, pfxUrl, serialNumber, subjectDN, issuerDN,
             fingerprint, notBefore, notAfter, keyAlgorithm, signingLevel, status, notes, createdBy)
          OUTPUT INSERTED.id
          VALUES
            (@staffName, @staffEmail, @staffRole, @department, @certSource, @externalProvider,
             @certPem, @certDerUrl, @privateKeyUrl, @pfxUrl, @serialNumber, @subjectDN, @issuerDN,
             @fingerprint, @notBefore, @notAfter, @keyAlgorithm, @signingLevel, @status, @notes, @createdBy)
        `);

      const newId = ins.recordset[0]?.id as number;
      return { success: true, id: newId, certPem };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      staffRole: z.string().optional(),
      department: z.string().optional(),
      signingLevel: z.number().int().min(1).max(3).optional(),
      status: z.enum(["active", "expired", "revoked", "pending"]).optional(),
      isDefault: z.number().int().min(0).max(1).optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      const sets: string[] = ["updatedAt = GETUTCDATE()"];
      const req = pool.request().input("id", sql.Int, input.id);
      if (input.staffRole !== undefined)  { sets.push("staffRole = @staffRole");   req.input("staffRole",   sql.NVarChar(128), input.staffRole); }
      if (input.department !== undefined) { sets.push("department = @department"); req.input("department",  sql.NVarChar(256), input.department); }
      if (input.signingLevel !== undefined){ sets.push("signingLevel = @signingLevel"); req.input("signingLevel", sql.Int, input.signingLevel); }
      if (input.status !== undefined)     { sets.push("status = @status");         req.input("status",      sql.NVarChar(16),  input.status); }
      if (input.isDefault !== undefined)  { sets.push("isDefault = @isDefault");   req.input("isDefault",   sql.Int,           input.isDefault); }
      if (input.notes !== undefined)      { sets.push("notes = @notes");           req.input("notes",       sql.NVarChar(sql.MAX), input.notes); }
      await req.query(`UPDATE staff_certificates SET ${sets.join(", ")} WHERE id = @id`);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      await pool.request()
        .input("id", sql.Int, input.id)
        .query("DELETE FROM staff_certificates WHERE id = @id");
      return { success: true };
    }),

  revoke: protectedProcedure
    .input(z.object({ id: z.number(), reason: z.string().optional() }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      await pool.request()
        .input("id",     sql.Int,           input.id)
        .input("reason", sql.NVarChar(sql.MAX), input.reason ?? "Revoked by admin")
        .query("UPDATE staff_certificates SET status = 'revoked', notes = @reason, updatedAt = GETUTCDATE() WHERE id = @id");
      return { success: true };
    }),
});

// ─── Signing Rules Router ─────────────────────────────────────────────────────

export const signingRulesRouter = router({

  list: protectedProcedure.query(async () => {
    const pool = await getPool();
    const result = await pool.request()
      .query("SELECT * FROM signing_rules ORDER BY sortOrder ASC, amountMin ASC");
    return result.recordset as DbSigningRule[];
  }),

  create: protectedProcedure
    .input(z.object({
      ruleName: z.string().min(1),
      description: z.string().optional(),
      procurementType: z.string().default("ALL"),
      amountMin: z.number().min(0).default(0),
      amountMax: z.number().optional().nullable(),
      currency: z.string().default("QAR"),
      requiredLevel: z.number().int().min(1).max(3),
      requireCoSign: z.number().int().min(0).max(1).default(0),
      coSignLevels: z.string().optional(),
      signingOrder: z.array(z.number()).optional(),
      sortOrder: z.number().int().default(0),
    }))
    .mutation(async ({ input, ctx }) => {
      const pool = await getPool();
      const result = await pool.request()
        .input("ruleName",       sql.NVarChar(256), input.ruleName)
        .input("description",    sql.NVarChar(sql.MAX), input.description ?? null)
        .input("procurementType",sql.NVarChar(512), input.procurementType)
        .input("amountMin",      sql.BigInt,        input.amountMin)
        .input("amountMax",      sql.BigInt,        input.amountMax ?? null)
        .input("currency",       sql.NVarChar(8),   input.currency)
        .input("requiredLevel",  sql.Int,           input.requiredLevel)
        .input("requireCoSign",  sql.Int,           input.requireCoSign)
        .input("coSignLevels",   sql.NVarChar(64),  input.coSignLevels ?? null)
        .input("signingOrder",   sql.NVarChar(sql.MAX), input.signingOrder ? JSON.stringify(input.signingOrder) : null)
        .input("sortOrder",      sql.Int,           input.sortOrder)
        .input("createdBy",      sql.Int,           ctx.user.id)
        .query(`
          INSERT INTO signing_rules
            (ruleName, description, procurementType, amountMin, amountMax, currency,
             requiredLevel, requireCoSign, coSignLevels, signingOrder, isActive, sortOrder, createdBy)
          OUTPUT INSERTED.id
          VALUES
            (@ruleName, @description, @procurementType, @amountMin, @amountMax, @currency,
             @requiredLevel, @requireCoSign, @coSignLevels, @signingOrder, 1, @sortOrder, @createdBy)
        `);
      return { success: true, id: result.recordset[0]?.id as number };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      ruleName: z.string().optional(),
      description: z.string().optional(),
      procurementType: z.string().optional(),
      amountMin: z.number().optional(),
      amountMax: z.number().optional().nullable(),
      currency: z.string().optional(),
      requiredLevel: z.number().int().min(1).max(3).optional(),
      requireCoSign: z.number().int().min(0).max(1).optional(),
      coSignLevels: z.string().optional(),
      signingOrder: z.array(z.number()).optional(),
      isActive: z.number().int().min(0).max(1).optional(),
      sortOrder: z.number().int().optional(),
    }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      const sets: string[] = ["updatedAt = GETUTCDATE()"];
      const req = pool.request().input("id", sql.Int, input.id);
      if (input.ruleName !== undefined)       { sets.push("ruleName = @ruleName");             req.input("ruleName",       sql.NVarChar(256), input.ruleName); }
      if (input.description !== undefined)    { sets.push("description = @description");       req.input("description",    sql.NVarChar(sql.MAX), input.description); }
      if (input.procurementType !== undefined){ sets.push("procurementType = @procurementType"); req.input("procurementType", sql.NVarChar(512), input.procurementType); }
      if (input.amountMin !== undefined)      { sets.push("amountMin = @amountMin");           req.input("amountMin",      sql.BigInt, input.amountMin); }
      if ("amountMax" in input)               { sets.push("amountMax = @amountMax");           req.input("amountMax",      sql.BigInt, input.amountMax ?? null); }
      if (input.currency !== undefined)       { sets.push("currency = @currency");             req.input("currency",       sql.NVarChar(8), input.currency); }
      if (input.requiredLevel !== undefined)  { sets.push("requiredLevel = @requiredLevel");   req.input("requiredLevel",  sql.Int, input.requiredLevel); }
      if (input.requireCoSign !== undefined)  { sets.push("requireCoSign = @requireCoSign");   req.input("requireCoSign",  sql.Int, input.requireCoSign); }
      if (input.coSignLevels !== undefined)   { sets.push("coSignLevels = @coSignLevels");     req.input("coSignLevels",   sql.NVarChar(64), input.coSignLevels); }
      if (input.signingOrder !== undefined)   { sets.push("signingOrder = @signingOrder");     req.input("signingOrder",   sql.NVarChar(sql.MAX), JSON.stringify(input.signingOrder)); }
      if (input.isActive !== undefined)       { sets.push("isActive = @isActive");             req.input("isActive",       sql.Int, input.isActive); }
      if (input.sortOrder !== undefined)      { sets.push("sortOrder = @sortOrder");           req.input("sortOrder",      sql.Int, input.sortOrder); }
      await req.query(`UPDATE signing_rules SET ${sets.join(", ")} WHERE id = @id`);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      await pool.request()
        .input("id", sql.Int, input.id)
        .query("DELETE FROM signing_rules WHERE id = @id");
      return { success: true };
    }),

  evaluate: protectedProcedure
    .input(z.object({
      amount: z.number(),
      currency: z.string().default("QAR"),
      procurementType: z.string().default("ALL"),
    }))
    .query(async ({ input }) => {
      const pool = await getPool();
      const rulesResult = await pool.request()
        .query("SELECT * FROM signing_rules WHERE isActive = 1 ORDER BY sortOrder ASC, amountMin ASC");
      const rules = rulesResult.recordset as DbSigningRule[];

      const match = rules.find((r: DbSigningRule) => {
        const typeMatch =
          r.procurementType === "ALL" ||
          r.procurementType.split(",").map((s: string) => s.trim().toLowerCase())
            .includes(input.procurementType.toLowerCase());
        const amountMatch =
          input.amount >= r.amountMin &&
          (r.amountMax === null || r.amountMax === undefined || input.amount <= r.amountMax);
        return typeMatch && amountMatch;
      });

      if (!match) return { matched: false, rule: null, requiredSigners: [] };

      const levels = match.requireCoSign && match.coSignLevels
        ? match.coSignLevels.split(",").map(Number)
        : [match.requiredLevel];

      const certsResult = await pool.request()
        .query("SELECT * FROM staff_certificates WHERE status = 'active'");
      const allCerts = certsResult.recordset as DbStaffCert[];
      const requiredSigners = allCerts.filter((s: DbStaffCert) => levels.includes(s.signingLevel));

      return {
        matched: true,
        rule: match,
        requiredSigners: requiredSigners.map((s: DbStaffCert) => ({
          id: s.id,
          staffName: s.staffName,
          staffEmail: s.staffEmail,
          staffRole: s.staffRole,
          signingLevel: s.signingLevel,
          certSource: s.certSource,
          externalProvider: s.externalProvider,
          status: s.status,
          notAfter: s.notAfter,
        })),
      };
    }),

  seedDefaults: protectedProcedure.mutation(async ({ ctx }) => {
    const pool = await getPool();
    const defaults = [
      { ruleName: "Petty Cash & Direct Purchase",        description: "Small purchases up to 10,000 — signed by Level 1 Officer",                    procurementType: "Petty Cash,Direct Purchase,Office Supplies",                    amountMin: 0,      amountMax: 10000,  currency: "QAR", requiredLevel: 1, requireCoSign: 0, coSignLevels: null, signingOrder: "[1]",    sortOrder: 10 },
      { ruleName: "Quotation & Local Purchase Order",    description: "Mid-range procurement 10,001–100,000 — signed by Level 2 Manager",             procurementType: "Quotation,LPO,Local Purchase Order,Service Agreement",          amountMin: 10001,  amountMax: 100000, currency: "QAR", requiredLevel: 2, requireCoSign: 0, coSignLevels: null, signingOrder: "[2]",    sortOrder: 20 },
      { ruleName: "Tender & Contract",                   description: "High-value procurement above 100,000 — signed by Level 3 Director",            procurementType: "Tender,Contract,Framework Agreement,Capital Expenditure",       amountMin: 100001, amountMax: null,   currency: "QAR", requiredLevel: 3, requireCoSign: 0, coSignLevels: null, signingOrder: "[3]",    sortOrder: 30 },
      { ruleName: "High-Value Co-Sign (Manager+Director)",description: "Procurement above 50,000 requires both Manager AND Director signatures",      procurementType: "Tender,Contract,Capital Expenditure",                           amountMin: 50001,  amountMax: null,   currency: "QAR", requiredLevel: 2, requireCoSign: 1, coSignLevels: "2,3", signingOrder: "[2,3]", sortOrder: 25 },
    ];
    for (const rule of defaults) {
      await pool.request()
        .input("ruleName",       sql.NVarChar(256), rule.ruleName)
        .input("description",    sql.NVarChar(sql.MAX), rule.description)
        .input("procurementType",sql.NVarChar(512), rule.procurementType)
        .input("amountMin",      sql.BigInt,        rule.amountMin)
        .input("amountMax",      sql.BigInt,        rule.amountMax ?? null)
        .input("currency",       sql.NVarChar(8),   rule.currency)
        .input("requiredLevel",  sql.Int,           rule.requiredLevel)
        .input("requireCoSign",  sql.Int,           rule.requireCoSign)
        .input("coSignLevels",   sql.NVarChar(64),  rule.coSignLevels ?? null)
        .input("signingOrder",   sql.NVarChar(sql.MAX), rule.signingOrder)
        .input("sortOrder",      sql.Int,           rule.sortOrder)
        .input("createdBy",      sql.Int,           ctx.user.id)
        .query(`
          IF NOT EXISTS (SELECT 1 FROM signing_rules WHERE ruleName = @ruleName)
          INSERT INTO signing_rules (ruleName, description, procurementType, amountMin, amountMax, currency, requiredLevel, requireCoSign, coSignLevels, signingOrder, isActive, sortOrder, createdBy)
          VALUES (@ruleName, @description, @procurementType, @amountMin, @amountMax, @currency, @requiredLevel, @requireCoSign, @coSignLevels, @signingOrder, 1, @sortOrder, @createdBy)
        `);
    }
    return { success: true, seeded: defaults.length };
  }),
});

// ─── Signing Workflows Router ─────────────────────────────────────────────────

export const signingWorkflowsRouter = router({

  list: protectedProcedure
    .input(z.object({ documentId: z.number().optional() }).optional())
    .query(async ({ input }) => {
      const pool = await getPool();
      let q = "SELECT * FROM signing_workflows WHERE 1=1";
      const req = pool.request();
      if (input?.documentId) {
        q += " AND documentId = @documentId";
        req.input("documentId", sql.Int, input.documentId);
      }
      q += " ORDER BY createdAt DESC";
      const result = await req.query(q);
      return (result.recordset as DbSigningWorkflow[]).map((r: DbSigningWorkflow) => ({
        ...r,
        signers: typeof r.signers === "string" ? JSON.parse(r.signers) : r.signers,
      }));
    }),

  create: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      ruleId: z.number(),
      procurementType: z.string().optional(),
      amount: z.number().optional(),
      currency: z.string().default("QAR"),
      signers: z.array(z.object({
        staffCertId: z.number(),
        staffName: z.string(),
        level: z.number(),
        status: z.enum(["pending", "signed", "rejected"]).default("pending"),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      const pool = await getPool();
      const result = await pool.request()
        .input("documentId",      sql.Int,           input.documentId)
        .input("ruleId",          sql.Int,           input.ruleId)
        .input("procurementType", sql.NVarChar(256), input.procurementType ?? null)
        .input("amount",          sql.BigInt,        input.amount ?? null)
        .input("currency",        sql.NVarChar(8),   input.currency)
        .input("totalSteps",      sql.Int,           input.signers.length)
        .input("signers",         sql.NVarChar(sql.MAX), JSON.stringify(input.signers))
        .input("createdBy",       sql.Int,           ctx.user.id)
        .query(`
          INSERT INTO signing_workflows (documentId, ruleId, procurementType, amount, currency, status, currentStep, totalSteps, signers, createdBy)
          OUTPUT INSERTED.id
          VALUES (@documentId, @ruleId, @procurementType, @amount, @currency, 'pending', 1, @totalSteps, @signers, @createdBy)
        `);
      return { success: true, id: result.recordset[0]?.id as number };
    }),

  updateStep: protectedProcedure
    .input(z.object({
      id: z.number(),
      stepIndex: z.number(),
      status: z.enum(["signed", "rejected"]),
      signatureId: z.string().optional(),
      rejectionReason: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      const wfResult = await pool.request()
        .input("id", sql.Int, input.id)
        .query("SELECT * FROM signing_workflows WHERE id = @id");
      const wf = wfResult.recordset[0] as DbSigningWorkflow | undefined;
      if (!wf) throw new TRPCError({ code: "NOT_FOUND" });

      const signers: Array<Record<string, unknown>> = typeof wf.signers === "string"
        ? JSON.parse(wf.signers)
        : (wf.signers as Array<Record<string, unknown>>);

      const updated = signers.map((s: Record<string, unknown>, i: number) =>
        i === input.stepIndex
          ? { ...s, status: input.status, signedAt: new Date().toISOString(), signatureId: input.signatureId }
          : s
      );

      const allSigned = updated.every((s: Record<string, unknown>) => s.status === "signed");
      const anyRejected = updated.some((s: Record<string, unknown>) => s.status === "rejected");
      const newStatus = anyRejected ? "rejected" : allSigned ? "completed" : "in_progress";
      const nextStep = updated.findIndex((s: Record<string, unknown>) => s.status === "pending") + 1;

      await pool.request()
        .input("id",              sql.Int,           input.id)
        .input("signers",         sql.NVarChar(sql.MAX), JSON.stringify(updated))
        .input("status",          sql.NVarChar(16),  newStatus)
        .input("currentStep",     sql.Int,           nextStep || wf.totalSteps)
        .input("completedAt",     sql.DateTime2,     allSigned ? new Date() : null)
        .input("rejectedBy",      sql.NVarChar(256), anyRejected ? (updated[input.stepIndex] as Record<string, unknown>)?.staffName as string ?? null : null)
        .input("rejectionReason", sql.NVarChar(sql.MAX), input.rejectionReason ?? null)
        .query(`
          UPDATE signing_workflows
          SET signers = @signers, status = @status, currentStep = @currentStep,
              completedAt = @completedAt, rejectedBy = @rejectedBy,
              rejectionReason = @rejectionReason, updatedAt = GETUTCDATE()
          WHERE id = @id
        `);

      return { success: true, newStatus };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      await pool.request()
        .input("id", sql.Int, input.id)
        .query("DELETE FROM signing_workflows WHERE id = @id");
      return { success: true };
    }),
});
