/**
 * logEngine.ts — WBS 1: Error & Audit Log Engine
 * Tables: MLC_ErrorMaster, MLC_ErrorLog, MLC_AuditLog, MLC_PerformanceLog
 * No constraints or indexes for prototyping (per user preference)
 */

import { getPool } from "./db.js";

// ─── Types ─────────────────────────────────────────────────────────────────

export type ErrorSeverity = "info" | "warning" | "error" | "critical";
export type AuditEventType =
  | "create" | "update" | "delete" | "sign" | "validate"
  | "approve" | "reject" | "login" | "logout" | "upload"
  | "download" | "export" | "config_change" | "cert_lifecycle"
  | "workflow_start" | "workflow_complete" | "workflow_reject"
  | "task_complete" | "task_escalate" | "sla_breach" | "alert_sent";

export interface LogErrorInput {
  module: string;
  procedureName?: string;
  errorCode?: string;
  errorMessage: string;
  stackTrace?: string;
  httpStatus?: number;
  durationMs?: number;
  inputSnapshot?: Record<string, unknown>;
  userId?: number;
  sessionId?: string;
  universeId?: string;
  companyId?: string;
}

export interface LogAuditInput {
  eventType: AuditEventType;
  entityType: string;
  entityId?: string;
  actorId?: number;
  actorName?: string;
  actorRole?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  durationMs?: number;
  description?: string;
  universeId?: string;
  companyId?: string;
}

export interface LogPerformanceInput {
  endpoint: string;
  method?: string;
  durationMs: number;
  statusCode?: number;
  userId?: number;
}

// ─── Schema Init ────────────────────────────────────────────────────────────

export async function initLogSchema(): Promise<void> {
  const pool = await getPool();

  // MLC_ErrorMaster — error code catalogue
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='MLC_ErrorMaster' AND xtype='U')
    CREATE TABLE MLC_ErrorMaster (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      errorCode     NVARCHAR(64) NOT NULL,
      category      NVARCHAR(64) NOT NULL,
      severity      NVARCHAR(16) NOT NULL,
      description   NVARCHAR(512) NOT NULL,
      resolutionHint NVARCHAR(1024) NULL,
      createdAt     DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  // MLC_ErrorLog — runtime error capture
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='MLC_ErrorLog' AND xtype='U')
    CREATE TABLE MLC_ErrorLog (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      errorCode     NVARCHAR(64) NULL,
      severity      NVARCHAR(16) NOT NULL DEFAULT 'error',
      module        NVARCHAR(128) NOT NULL,
      procedureName NVARCHAR(256) NULL,
      errorMessage  NVARCHAR(MAX) NOT NULL,
      stackTrace    NVARCHAR(MAX) NULL,
      httpStatus    INT NULL,
      durationMs    INT NULL,
      inputSnapshot NVARCHAR(MAX) NULL,
      userId        INT NULL,
      sessionId     NVARCHAR(128) NULL,
      universeId    NVARCHAR(64) NULL,
      companyId     NVARCHAR(64) NULL,
      createdAt     DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  // MLC_AuditLog — full audit trail
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='MLC_AuditLog' AND xtype='U')
    CREATE TABLE MLC_AuditLog (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      eventType     NVARCHAR(64) NOT NULL,
      entityType    NVARCHAR(64) NOT NULL,
      entityId      NVARCHAR(128) NULL,
      actorId       INT NULL,
      actorName     NVARCHAR(256) NULL,
      actorRole     NVARCHAR(64) NULL,
      beforeState   NVARCHAR(MAX) NULL,
      afterState    NVARCHAR(MAX) NULL,
      ipAddress     NVARCHAR(64) NULL,
      userAgent     NVARCHAR(512) NULL,
      durationMs    INT NULL,
      description   NVARCHAR(1024) NULL,
      universeId    NVARCHAR(64) NULL,
      companyId     NVARCHAR(64) NULL,
      createdAt     DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  // MLC_PerformanceLog — endpoint timing
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='MLC_PerformanceLog' AND xtype='U')
    CREATE TABLE MLC_PerformanceLog (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      endpoint      NVARCHAR(256) NOT NULL,
      method        NVARCHAR(16) NULL,
      durationMs    INT NOT NULL,
      statusCode    INT NULL,
      userId        INT NULL,
      createdAt     DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  console.log("[LogEngine] MLC tables ready");
}

// ─── logError ───────────────────────────────────────────────────────────────

export async function logError(input: LogErrorInput): Promise<void> {
  try {
    const pool = await getPool();
    await pool.request()
      .input("errorCode", input.errorCode ?? null)
      .input("severity", "error")
      .input("module", input.module)
      .input("procedureName", input.procedureName ?? null)
      .input("errorMessage", input.errorMessage.slice(0, 4000))
      .input("stackTrace", input.stackTrace?.slice(0, 8000) ?? null)
      .input("httpStatus", input.httpStatus ?? null)
      .input("durationMs", input.durationMs ?? null)
      .input("inputSnapshot", input.inputSnapshot ? JSON.stringify(input.inputSnapshot).slice(0, 4000) : null)
      .input("userId", input.userId ?? null)
      .input("sessionId", input.sessionId ?? null)
      .input("universeId", input.universeId ?? null)
      .input("companyId", input.companyId ?? null)
      .query(`
        INSERT INTO MLC_ErrorLog
          (errorCode, severity, module, procedureName, errorMessage, stackTrace,
           httpStatus, durationMs, inputSnapshot, userId, sessionId, universeId, companyId)
        VALUES
          (@errorCode, @severity, @module, @procedureName, @errorMessage, @stackTrace,
           @httpStatus, @durationMs, @inputSnapshot, @userId, @sessionId, @universeId, @companyId)
      `);
  } catch {
    // Never throw from logger — fail silently
  }
}

// ─── logAudit ───────────────────────────────────────────────────────────────

export async function logAudit(input: LogAuditInput): Promise<void> {
  try {
    const pool = await getPool();
    await pool.request()
      .input("eventType", input.eventType)
      .input("entityType", input.entityType)
      .input("entityId", input.entityId ?? null)
      .input("actorId", input.actorId ?? null)
      .input("actorName", input.actorName ?? null)
      .input("actorRole", input.actorRole ?? null)
      .input("beforeState", input.beforeState ? JSON.stringify(input.beforeState).slice(0, 8000) : null)
      .input("afterState", input.afterState ? JSON.stringify(input.afterState).slice(0, 8000) : null)
      .input("ipAddress", input.ipAddress ?? null)
      .input("userAgent", input.userAgent?.slice(0, 512) ?? null)
      .input("durationMs", input.durationMs ?? null)
      .input("description", input.description?.slice(0, 1024) ?? null)
      .input("universeId", input.universeId ?? null)
      .input("companyId", input.companyId ?? null)
      .query(`
        INSERT INTO MLC_AuditLog
          (eventType, entityType, entityId, actorId, actorName, actorRole,
           beforeState, afterState, ipAddress, userAgent, durationMs, description,
           universeId, companyId)
        VALUES
          (@eventType, @entityType, @entityId, @actorId, @actorName, @actorRole,
           @beforeState, @afterState, @ipAddress, @userAgent, @durationMs, @description,
           @universeId, @companyId)
      `);
  } catch {
    // Never throw from logger — fail silently
  }
}

// ─── logPerformance ─────────────────────────────────────────────────────────

export async function logPerformance(input: LogPerformanceInput): Promise<void> {
  try {
    const pool = await getPool();
    await pool.request()
      .input("endpoint", input.endpoint)
      .input("method", input.method ?? null)
      .input("durationMs", input.durationMs)
      .input("statusCode", input.statusCode ?? null)
      .input("userId", input.userId ?? null)
      .query(`
        INSERT INTO MLC_PerformanceLog (endpoint, method, durationMs, statusCode, userId)
        VALUES (@endpoint, @method, @durationMs, @statusCode, @userId)
      `);
  } catch {
    // Never throw from logger — fail silently
  }
}

// ─── Query Helpers ──────────────────────────────────────────────────────────

export async function getErrorLogs(opts: {
  page?: number; pageSize?: number; severity?: string;
  module?: string; from?: Date; to?: Date;
}) {
  const pool = await getPool();
  const { page = 1, pageSize = 50, severity, module, from, to } = opts;
  const offset = (page - 1) * pageSize;

  let where = "WHERE 1=1";
  const req = pool.request()
    .input("offset", offset)
    .input("pageSize", pageSize);

  if (severity) { where += " AND severity = @severity"; req.input("severity", severity); }
  if (module) { where += " AND module LIKE @module"; req.input("module", `%${module}%`); }
  if (from) { where += " AND createdAt >= @from"; req.input("from", from); }
  if (to) { where += " AND createdAt <= @to"; req.input("to", to); }

  const result = await req.query(`
    SELECT id, errorCode, severity, module, procedureName, errorMessage,
           stackTrace, httpStatus, durationMs, userId, createdAt
    FROM MLC_ErrorLog ${where}
    ORDER BY createdAt DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);

  const countResult = await pool.request().query(`SELECT COUNT(*) as total FROM MLC_ErrorLog ${where.replace(/@\w+/g, (m) => {
    const map: Record<string, string> = { "@severity": `'${severity}'`, "@module": `'%${module}%'`, "@from": `'${from?.toISOString()}'`, "@to": `'${to?.toISOString()}'` };
    return map[m] ?? m;
  })}`);

  return { rows: result.recordset, total: countResult.recordset[0].total };
}

export async function getAuditLogs(opts: {
  page?: number; pageSize?: number; eventType?: string;
  entityType?: string; actorId?: number; from?: Date; to?: Date;
}) {
  const pool = await getPool();
  const { page = 1, pageSize = 50, eventType, entityType, actorId, from, to } = opts;
  const offset = (page - 1) * pageSize;

  let where = "WHERE 1=1";
  const req = pool.request()
    .input("offset", offset)
    .input("pageSize", pageSize);

  if (eventType) { where += " AND eventType = @eventType"; req.input("eventType", eventType); }
  if (entityType) { where += " AND entityType = @entityType"; req.input("entityType", entityType); }
  if (actorId) { where += " AND actorId = @actorId"; req.input("actorId", actorId); }
  if (from) { where += " AND createdAt >= @from"; req.input("from", from); }
  if (to) { where += " AND createdAt <= @to"; req.input("to", to); }

  const result = await req.query(`
    SELECT id, eventType, entityType, entityId, actorId, actorName, actorRole,
           beforeState, afterState, ipAddress, durationMs, description, createdAt
    FROM MLC_AuditLog ${where}
    ORDER BY createdAt DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);

  return { rows: result.recordset, total: result.recordset.length };
}

export async function getPerformanceLogs(opts: { page?: number; pageSize?: number; endpoint?: string }) {
  const pool = await getPool();
  const { page = 1, pageSize = 50, endpoint } = opts;
  const offset = (page - 1) * pageSize;

  let where = "WHERE 1=1";
  const req = pool.request().input("offset", offset).input("pageSize", pageSize);
  if (endpoint) { where += " AND endpoint LIKE @endpoint"; req.input("endpoint", `%${endpoint}%`); }

  const result = await req.query(`
    SELECT id, endpoint, method, durationMs, statusCode, userId, createdAt
    FROM MLC_PerformanceLog ${where}
    ORDER BY createdAt DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);

  // Aggregated stats per endpoint
  const stats = await pool.request().query(`
    SELECT endpoint,
           COUNT(*) as callCount,
           AVG(durationMs) as avgMs,
           MAX(durationMs) as maxMs,
           MIN(durationMs) as minMs
    FROM MLC_PerformanceLog
    GROUP BY endpoint
    ORDER BY avgMs DESC
  `);

  return { rows: result.recordset, stats: stats.recordset };
}
