/**
 * Certificate Lifecycle Engine
 * Manages the full lifecycle of certificates:
 * Draft → Pending Validation → Issued → Expiring Soon → Expired / Revoked
 * Also handles: payment tracking, per-cert audit trail, secure transport, settings
 */

import sql from "mssql";
import { getPool } from "./db.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export type CertPhase =
  | "draft"
  | "pending_validation"
  | "issued"
  | "expiring_soon"
  | "expired"
  | "revoked"
  | "legacy";

export type PaymentStatus = "free" | "paid" | "pending" | "failed" | "refunded";

export interface DbCertLifecycle {
  id: number;
  vaultKeyId: number | null;
  caOrderId: number | null;
  commonName: string;
  caProvider: string;
  certType: string | null;
  phase: CertPhase;
  paymentStatus: PaymentStatus;
  paymentAmount: number | null;
  paymentCurrency: string | null;
  subscriptionPlan: string | null;
  renewalDate: Date | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  revocationReason: string | null;
  isLegacy: number; // BIT → 0/1
  notes: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbCertPayment {
  id: number;
  certLifecycleId: number;
  caProvider: string;
  subscriptionPlan: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  transactionId: string | null;
  invoiceUrl: string | null;
  paidAt: Date | null;
  renewsAt: Date | null;
  notes: string | null;
  createdAt: Date;
}

export interface DbCertAudit {
  id: number;
  certLifecycleId: number | null;
  vaultKeyId: number | null;
  action: string;
  actor: string;
  actorEmail: string | null;
  details: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface CertLifecycleStats {
  total: number;
  draft: number;
  pendingValidation: number;
  issued: number;
  expiringSoon: number;
  expired: number;
  revoked: number;
  legacy: number;
  // Subscription quotas (configurable)
  quota90Day: number;
  quota1Year: number;
  quotaSurfaceScan: number;
  quotaCoreScan: number;
  used90Day: number;
  used1Year: number;
}

// ─── Schema Init ──────────────────────────────────────────────────────────────

export async function initCertLifecycleSchema(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='cert_lifecycle' AND xtype='U')
    BEGIN
    CREATE TABLE cert_lifecycle (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      vaultKeyId      INT NULL,
      caOrderId       INT NULL,
      commonName      NVARCHAR(512) NOT NULL,
      caProvider      NVARCHAR(64)  NOT NULL DEFAULT 'internal',
      certType        NVARCHAR(16)  NULL,
      phase           NVARCHAR(32)  NOT NULL DEFAULT 'draft'
                        CHECK (phase IN ('draft','pending_validation','issued','expiring_soon','expired','revoked','legacy')),
      paymentStatus   NVARCHAR(16)  NOT NULL DEFAULT 'free'
                        CHECK (paymentStatus IN ('free','paid','pending','failed','refunded')),
      paymentAmount   DECIMAL(10,2) NULL,
      paymentCurrency NVARCHAR(8)   NULL,
      subscriptionPlan NVARCHAR(64) NULL,
      renewalDate     DATETIME      NULL,
      issuedAt        DATETIME      NULL,
      expiresAt       DATETIME      NULL,
      revokedAt       DATETIME      NULL,
      revocationReason NVARCHAR(512) NULL,
      isLegacy        BIT           NOT NULL DEFAULT 0,
      notes           NVARCHAR(MAX) NULL,
      createdBy       NVARCHAR(320) NULL,
      createdAt       DATETIME      NOT NULL DEFAULT GETDATE(),
      updatedAt       DATETIME      NOT NULL DEFAULT GETDATE()
    )
    END
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='cert_payments' AND xtype='U')
    BEGIN
    CREATE TABLE cert_payments (
      id                INT IDENTITY(1,1) PRIMARY KEY,
      certLifecycleId   INT           NOT NULL,
      caProvider        NVARCHAR(64)  NOT NULL,
      subscriptionPlan   NVARCHAR(64)  NULL,
      amount            DECIMAL(10,2) NOT NULL DEFAULT 0,
      currency          NVARCHAR(8)   NOT NULL DEFAULT 'QAR',
      status            NVARCHAR(16)  NOT NULL DEFAULT 'free'
                          CHECK (status IN ('free','paid','pending','failed','refunded')),
      transactionId     NVARCHAR(256) NULL,
      invoiceUrl        NVARCHAR(2000) NULL,
      paidAt            DATETIME      NULL,
      renewsAt          DATETIME      NULL,
      notes             NVARCHAR(MAX) NULL,
      createdAt         DATETIME      NOT NULL DEFAULT GETDATE()
    )
    END
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='cert_audit' AND xtype='U')
    BEGIN
    CREATE TABLE cert_audit (
      id                INT IDENTITY(1,1) PRIMARY KEY,
      certLifecycleId   INT           NULL,
      vaultKeyId        INT           NULL,
      action            NVARCHAR(64)  NOT NULL,
      actor             NVARCHAR(255) NOT NULL,
      actorEmail        NVARCHAR(320) NULL,
      details           NVARCHAR(MAX) NULL,
      ipAddress         NVARCHAR(64)  NULL,
      createdAt         DATETIME      NOT NULL DEFAULT GETDATE()
    )
    END
  `);

  // Add index for fast lookups
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name='IX_cert_lifecycle_phase' AND object_id = OBJECT_ID('cert_lifecycle'))
    BEGIN
      CREATE INDEX IX_cert_lifecycle_phase ON cert_lifecycle(phase, isLegacy, expiresAt)
    END
  `);
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name='IX_cert_audit_lifecycle' AND object_id = OBJECT_ID('cert_audit'))
    BEGIN
      CREATE INDEX IX_cert_audit_lifecycle ON cert_audit(certLifecycleId, createdAt)
    END
  `);
}

// ─── Lifecycle CRUD ───────────────────────────────────────────────────────────

export async function createCertLifecycle(data: {
  vaultKeyId?: number;
  caOrderId?: number;
  commonName: string;
  caProvider: string;
  certType?: string;
  phase?: CertPhase;
  paymentStatus?: PaymentStatus;
  paymentAmount?: number;
  paymentCurrency?: string;
  subscriptionPlan?: string;
  renewalDate?: Date;
  issuedAt?: Date;
  expiresAt?: Date;
  notes?: string;
  createdBy?: string;
}): Promise<DbCertLifecycle> {
  const pool = await getPool();
  const result = await pool.request()
    .input("vaultKeyId", sql.Int, data.vaultKeyId ?? null)
    .input("caOrderId", sql.Int, data.caOrderId ?? null)
    .input("commonName", sql.NVarChar(512), data.commonName)
    .input("caProvider", sql.NVarChar(64), data.caProvider)
    .input("certType", sql.NVarChar(16), data.certType ?? null)
    .input("phase", sql.NVarChar(32), data.phase ?? "draft")
    .input("paymentStatus", sql.NVarChar(16), data.paymentStatus ?? "free")
    .input("paymentAmount", sql.Decimal(10, 2), data.paymentAmount ?? null)
    .input("paymentCurrency", sql.NVarChar(8), data.paymentCurrency ?? null)
    .input("subscriptionPlan", sql.NVarChar(64), data.subscriptionPlan ?? null)
    .input("renewalDate", sql.DateTime, data.renewalDate ?? null)
    .input("issuedAt", sql.DateTime, data.issuedAt ?? null)
    .input("expiresAt", sql.DateTime, data.expiresAt ?? null)
    .input("notes", sql.NVarChar(sql.MAX), data.notes ?? null)
    .input("createdBy", sql.NVarChar(320), data.createdBy ?? null)
    .query(`
      INSERT INTO cert_lifecycle
        (vaultKeyId, caOrderId, commonName, caProvider, certType, phase, paymentStatus,
         paymentAmount, paymentCurrency, subscriptionPlan, renewalDate, issuedAt, expiresAt,
         notes, createdBy)
      OUTPUT INSERTED.*
      VALUES
        (@vaultKeyId, @caOrderId, @commonName, @caProvider, @certType, @phase, @paymentStatus,
         @paymentAmount, @paymentCurrency, @subscriptionPlan, @renewalDate, @issuedAt, @expiresAt,
         @notes, @createdBy)
    `);
  return result.recordset[0] as DbCertLifecycle;
}

export async function listCertLifecycle(opts: {
  phase?: CertPhase;
  includeLegacy?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ entries: DbCertLifecycle[]; total: number }> {
  const pool = await getPool();
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;

  const conditions: string[] = [];
  if (!opts.includeLegacy) conditions.push("isLegacy = 0");
  if (opts.phase) conditions.push("phase = @phase");
  if (opts.search) conditions.push("(commonName LIKE @search OR caProvider LIKE @search)");

  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  const req = pool.request()
    .input("limit", sql.Int, limit)
    .input("offset", sql.Int, offset);
  if (opts.phase) req.input("phase", sql.NVarChar(32), opts.phase);
  if (opts.search) req.input("search", sql.NVarChar(512), `%${opts.search}%`);

  const [dataResult, countResult] = await Promise.all([
    req.query(`SELECT * FROM cert_lifecycle ${where} ORDER BY createdAt DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`),
    pool.request()
      .input("phase2", sql.NVarChar(32), opts.phase ?? null)
      .input("search2", sql.NVarChar(512), opts.search ? `%${opts.search}%` : null)
      .query(`SELECT COUNT(*) as total FROM cert_lifecycle ${where.replace(/@phase/g, "@phase2").replace(/@search/g, "@search2")}`),
  ]);

  return {
    entries: dataResult.recordset as DbCertLifecycle[],
    total: countResult.recordset[0]?.total ?? 0,
  };
}

export async function getCertLifecycle(id: number): Promise<DbCertLifecycle | undefined> {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", sql.Int, id)
    .query("SELECT * FROM cert_lifecycle WHERE id = @id");
  return result.recordset[0] as DbCertLifecycle | undefined;
}

export async function updateCertLifecyclePhase(id: number, data: {
  phase?: CertPhase;
  isLegacy?: boolean;
  issuedAt?: Date;
  expiresAt?: Date;
  revokedAt?: Date;
  revocationReason?: string;
  paymentStatus?: PaymentStatus;
  notes?: string;
}): Promise<void> {
  const pool = await getPool();
  const sets: string[] = ["updatedAt = GETDATE()"];
  const req = pool.request().input("id", sql.Int, id);

  if (data.phase !== undefined) { sets.push("phase = @phase"); req.input("phase", sql.NVarChar(32), data.phase); }
  if (data.isLegacy !== undefined) { sets.push("isLegacy = @isLegacy"); req.input("isLegacy", sql.Bit, data.isLegacy ? 1 : 0); }
  if (data.issuedAt !== undefined) { sets.push("issuedAt = @issuedAt"); req.input("issuedAt", sql.DateTime, data.issuedAt); }
  if (data.expiresAt !== undefined) { sets.push("expiresAt = @expiresAt"); req.input("expiresAt", sql.DateTime, data.expiresAt); }
  if (data.revokedAt !== undefined) { sets.push("revokedAt = @revokedAt"); req.input("revokedAt", sql.DateTime, data.revokedAt); }
  if (data.revocationReason !== undefined) { sets.push("revocationReason = @revReason"); req.input("revReason", sql.NVarChar(512), data.revocationReason); }
  if (data.paymentStatus !== undefined) { sets.push("paymentStatus = @paymentStatus"); req.input("paymentStatus", sql.NVarChar(16), data.paymentStatus); }
  if (data.notes !== undefined) { sets.push("notes = @notes"); req.input("notes", sql.NVarChar(sql.MAX), data.notes); }

  await req.query(`UPDATE cert_lifecycle SET ${sets.join(", ")} WHERE id = @id`);
}

export async function markAllVaultCertsAsLegacy(): Promise<number> {
  const pool = await getPool();
  // Insert lifecycle records for any vault CERTIFICATE entries that don't have one yet
  const result = await pool.request().query(`
    UPDATE cert_lifecycle SET isLegacy = 1, phase = 'legacy', updatedAt = GETDATE()
    WHERE isLegacy = 0 AND phase NOT IN ('issued', 'pending_validation', 'draft')
  `);
  return result.rowsAffected[0] ?? 0;
}

export async function getCertLifecycleStats(): Promise<CertLifecycleStats> {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN phase = 'draft' AND isLegacy = 0 THEN 1 ELSE 0 END) as draft,
      SUM(CASE WHEN phase = 'pending_validation' AND isLegacy = 0 THEN 1 ELSE 0 END) as pendingValidation,
      SUM(CASE WHEN phase = 'issued' AND isLegacy = 0 THEN 1 ELSE 0 END) as issued,
      SUM(CASE WHEN phase = 'expiring_soon' AND isLegacy = 0 THEN 1 ELSE 0 END) as expiringSoon,
      SUM(CASE WHEN phase = 'expired' AND isLegacy = 0 THEN 1 ELSE 0 END) as expired,
      SUM(CASE WHEN phase = 'revoked' AND isLegacy = 0 THEN 1 ELSE 0 END) as revoked,
      SUM(CASE WHEN isLegacy = 1 THEN 1 ELSE 0 END) as legacy,
      SUM(CASE WHEN certType = 'DV' AND isLegacy = 0 THEN 1 ELSE 0 END) as used90Day,
      SUM(CASE WHEN certType IN ('OV','EV') AND isLegacy = 0 THEN 1 ELSE 0 END) as used1Year
    FROM cert_lifecycle
  `);
  const row = result.recordset[0] ?? {};
  return {
    total: row.total ?? 0,
    draft: row.draft ?? 0,
    pendingValidation: row.pendingValidation ?? 0,
    issued: row.issued ?? 0,
    expiringSoon: row.expiringSoon ?? 0,
    expired: row.expired ?? 0,
    revoked: row.revoked ?? 0,
    legacy: row.legacy ?? 0,
    quota90Day: 3,
    quota1Year: 1,
    quotaSurfaceScan: 1,
    quotaCoreScan: 0,
    used90Day: row.used90Day ?? 0,
    used1Year: row.used1Year ?? 0,
  };
}

// ─── Payments ─────────────────────────────────────────────────────────────────

export async function addCertPayment(data: {
  certLifecycleId: number;
  caProvider: string;
  subscriptionPlan?: string;
  amount: number;
  currency?: string;
  status: PaymentStatus;
  transactionId?: string;
  invoiceUrl?: string;
  paidAt?: Date;
  renewsAt?: Date;
  notes?: string;
}): Promise<DbCertPayment> {
  const pool = await getPool();
  const result = await pool.request()
    .input("certLifecycleId", sql.Int, data.certLifecycleId)
    .input("caProvider", sql.NVarChar(64), data.caProvider)
    .input("subscriptionPlan", sql.NVarChar(64), data.subscriptionPlan ?? null)
    .input("amount", sql.Decimal(10, 2), data.amount)
    .input("currency", sql.NVarChar(8), data.currency ?? "QAR")
    .input("status", sql.NVarChar(16), data.status)
    .input("transactionId", sql.NVarChar(256), data.transactionId ?? null)
    .input("invoiceUrl", sql.NVarChar(2000), data.invoiceUrl ?? null)
    .input("paidAt", sql.DateTime, data.paidAt ?? null)
    .input("renewsAt", sql.DateTime, data.renewsAt ?? null)
    .input("notes", sql.NVarChar(sql.MAX), data.notes ?? null)
    .query(`
      INSERT INTO cert_payments
        (certLifecycleId, caProvider, subscriptionPlan, amount, currency, status, transactionId, invoiceUrl, paidAt, renewsAt, notes)
      OUTPUT INSERTED.*
      VALUES
        (@certLifecycleId, @caProvider, @subscriptionPlan, @amount, @currency, @status, @transactionId, @invoiceUrl, @paidAt, @renewsAt, @notes)
    `);
  return result.recordset[0] as DbCertPayment;
}

export async function listCertPayments(certLifecycleId: number): Promise<DbCertPayment[]> {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", sql.Int, certLifecycleId)
    .query("SELECT * FROM cert_payments WHERE certLifecycleId = @id ORDER BY createdAt DESC");
  return result.recordset as DbCertPayment[];
}

export async function listAllPayments(limit = 50, offset = 0): Promise<DbCertPayment[]> {
  const pool = await getPool();
  const result = await pool.request()
    .input("limit", sql.Int, limit)
    .input("offset", sql.Int, offset)
    .query("SELECT * FROM cert_payments ORDER BY createdAt DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY");
  return result.recordset as DbCertPayment[];
}

// ─── Audit Trail ──────────────────────────────────────────────────────────────

export async function logCertAudit(data: {
  certLifecycleId?: number;
  vaultKeyId?: number;
  action: string;
  actor: string;
  actorEmail?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("certLifecycleId", sql.Int, data.certLifecycleId ?? null)
    .input("vaultKeyId", sql.Int, data.vaultKeyId ?? null)
    .input("action", sql.NVarChar(64), data.action)
    .input("actor", sql.NVarChar(255), data.actor)
    .input("actorEmail", sql.NVarChar(320), data.actorEmail ?? null)
    .input("details", sql.NVarChar(sql.MAX), data.details ? JSON.stringify(data.details) : null)
    .input("ipAddress", sql.NVarChar(64), data.ipAddress ?? null)
    .query(`
      INSERT INTO cert_audit (certLifecycleId, vaultKeyId, action, actor, actorEmail, details, ipAddress)
      VALUES (@certLifecycleId, @vaultKeyId, @action, @actor, @actorEmail, @details, @ipAddress)
    `);
}

export async function listCertAudit(opts: {
  certLifecycleId?: number;
  vaultKeyId?: number;
  limit?: number;
  offset?: number;
}): Promise<{ entries: DbCertAudit[]; total: number }> {
  const pool = await getPool();
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;

  const conditions: string[] = [];
  if (opts.certLifecycleId) conditions.push("certLifecycleId = @certLifecycleId");
  if (opts.vaultKeyId) conditions.push("vaultKeyId = @vaultKeyId");
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  const req = pool.request()
    .input("limit", sql.Int, limit)
    .input("offset", sql.Int, offset);
  if (opts.certLifecycleId) req.input("certLifecycleId", sql.Int, opts.certLifecycleId);
  if (opts.vaultKeyId) req.input("vaultKeyId", sql.Int, opts.vaultKeyId);

  const [dataResult, countResult] = await Promise.all([
    req.query(`SELECT * FROM cert_audit ${where} ORDER BY createdAt DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`),
    pool.request()
      .input("certLifecycleId2", sql.Int, opts.certLifecycleId ?? null)
      .input("vaultKeyId2", sql.Int, opts.vaultKeyId ?? null)
      .query(`SELECT COUNT(*) as total FROM cert_audit ${where.replace(/@certLifecycleId/g, "@certLifecycleId2").replace(/@vaultKeyId/g, "@vaultKeyId2")}`),
  ]);

  return {
    entries: dataResult.recordset as DbCertAudit[],
    total: countResult.recordset[0]?.total ?? 0,
  };
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export interface CertLifecycleSettings {
  expirySoonDays: number;       // days before expiry to mark as "expiring_soon"
  autoRenewEnabled: boolean;
  notifyOnExpiry: boolean;
  notifyDaysBefore: number[];   // e.g. [30, 14, 7]
  quota90Day: number;
  quota1Year: number;
  quotaSurfaceScan: number;
  quotaCoreScan: number;
}

const DEFAULT_SETTINGS: CertLifecycleSettings = {
  expirySoonDays: 30,
  autoRenewEnabled: false,
  notifyOnExpiry: true,
  notifyDaysBefore: [30, 14, 7],
  quota90Day: 3,
  quota1Year: 1,
  quotaSurfaceScan: 1,
  quotaCoreScan: 0,
};

// In-memory settings (persisted via config system in production)
let _settings: CertLifecycleSettings = { ...DEFAULT_SETTINGS };

export function getCertLifecycleSettings(): CertLifecycleSettings {
  return { ..._settings };
}

export function updateCertLifecycleSettings(patch: Partial<CertLifecycleSettings>): CertLifecycleSettings {
  _settings = { ..._settings, ...patch };
  return { ..._settings };
}

// ─── Phase Auto-Sync ──────────────────────────────────────────────────────────

/**
 * Sync lifecycle phases based on current date and expiry.
 * Called on list to keep phases accurate without a background job.
 */
export async function syncExpiredPhases(): Promise<void> {
  const pool = await getPool();
  const soonDays = _settings.expirySoonDays;
  const soonDate = new Date(Date.now() + soonDays * 86400000);

  // Mark expired
  await pool.request().query(`
    UPDATE cert_lifecycle
    SET phase = 'expired', updatedAt = GETDATE()
    WHERE phase = 'issued' AND expiresAt IS NOT NULL AND expiresAt < GETDATE() AND isLegacy = 0
  `);

  // Mark expiring soon
  await pool.request()
    .input("soonDate", sql.DateTime, soonDate)
    .query(`
      UPDATE cert_lifecycle
      SET phase = 'expiring_soon', updatedAt = GETDATE()
      WHERE phase = 'issued' AND expiresAt IS NOT NULL AND expiresAt >= GETDATE() AND expiresAt <= @soonDate AND isLegacy = 0
    `);
}
