/**
 * Error Log Engine
 * Persists application errors to the error_log SQL Server table.
 * Used by all background jobs and signing engines for centralised error tracking.
 */

import { getPool } from "./db.js";

export type ErrorSeverity = "info" | "warn" | "error" | "critical";

export interface ErrorLogEntry {
  id: number;
  severity: ErrorSeverity;
  source: string;
  message: string;
  stack: string | null;
  context: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface ErrorLogStats {
  total: number;
  critical: number;
  error: number;
  warn: number;
  info: number;
  unresolved: number;
  last24h: number;
}

// ─── Write ─────────────────────────────────────────────────────────────────────

export async function logError(opts: {
  severity?: ErrorSeverity;
  source: string;
  message: string;
  error?: unknown;
  context?: Record<string, unknown>;
}): Promise<void> {
  const { severity = "error", source, message, error, context } = opts;

  const stack =
    error instanceof Error
      ? (error.stack ?? error.message)
      : typeof error === "string"
      ? error
      : null;

  const contextStr = context ? JSON.stringify(context) : null;

  try {
    const pool = await getPool();
    await pool.request()
      .input("severity", severity)
      .input("source", source)
      .input("message", message.slice(0, 4000))
      .input("stack", stack ? stack.slice(0, 4000) : null)
      .input("context", contextStr ? contextStr.slice(0, 4000) : null)
      .query(`
        INSERT INTO error_log (severity, source, message, stack, context)
        VALUES (@severity, @source, @message, @stack, @context)
      `);
  } catch (dbErr) {
    // Fallback to console — never throw from the error logger itself
    console.error("[ErrorLog] Failed to persist error:", dbErr);
    console.error(`[${severity.toUpperCase()}] [${source}] ${message}`, stack ?? "");
  }
}

// Convenience wrappers
export const logInfo = (source: string, message: string, context?: Record<string, unknown>) =>
  logError({ severity: "info", source, message, context });

export const logWarn = (source: string, message: string, error?: unknown, context?: Record<string, unknown>) =>
  logError({ severity: "warn", source, message, error, context });

export const logCritical = (source: string, message: string, error?: unknown, context?: Record<string, unknown>) =>
  logError({ severity: "critical", source, message, error, context });

// ─── Read ──────────────────────────────────────────────────────────────────────

export async function getErrors(opts: {
  severity?: ErrorSeverity | "all";
  source?: string;
  resolved?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ entries: ErrorLogEntry[]; total: number }> {
  const { severity = "all", source, resolved, limit = 50, offset = 0 } = opts;

  const pool = await getPool();
  const req = pool.request()
    .input("limit", limit)
    .input("offset", offset);

  const conditions: string[] = [];
  if (severity !== "all") {
    req.input("severity", severity);
    conditions.push("severity = @severity");
  }
  if (source) {
    req.input("source", `%${source}%`);
    conditions.push("source LIKE @source");
  }
  if (resolved === true) conditions.push("resolvedAt IS NOT NULL");
  if (resolved === false) conditions.push("resolvedAt IS NULL");

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countResult = await pool.request().query(`SELECT COUNT(*) AS total FROM error_log ${where}`);
  const total = (countResult.recordset[0] as { total: number }).total;

  const result = await req.query(`
    SELECT id, severity, source, message, stack, context, resolvedAt, createdAt
    FROM error_log
    ${where}
    ORDER BY createdAt DESC
    OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
  `);

  return { entries: result.recordset as ErrorLogEntry[], total };
}

export async function getErrorStats(): Promise<ErrorLogStats> {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END) AS critical,
      SUM(CASE WHEN severity = 'error'    THEN 1 ELSE 0 END) AS [error],
      SUM(CASE WHEN severity = 'warn'     THEN 1 ELSE 0 END) AS warn,
      SUM(CASE WHEN severity = 'info'     THEN 1 ELSE 0 END) AS info,
      SUM(CASE WHEN resolvedAt IS NULL    THEN 1 ELSE 0 END) AS unresolved,
      SUM(CASE WHEN createdAt >= DATEADD(HOUR, -24, GETUTCDATE()) THEN 1 ELSE 0 END) AS last24h
    FROM error_log
  `);
  return result.recordset[0] as ErrorLogStats;
}

// ─── Manage ────────────────────────────────────────────────────────────────────

export async function resolveError(id: number): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", id)
    .query(`UPDATE error_log SET resolvedAt = GETUTCDATE() WHERE id = @id`);
}

export async function deleteError(id: number): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", id)
    .query(`DELETE FROM error_log WHERE id = @id`);
}

export async function clearErrors(opts: {
  severity?: ErrorSeverity;
  olderThanDays?: number;
  resolvedOnly?: boolean;
}): Promise<number> {
  const { severity, olderThanDays, resolvedOnly } = opts;
  const pool = await getPool();
  const req = pool.request();

  const conditions: string[] = [];
  if (severity) {
    req.input("severity", severity);
    conditions.push("severity = @severity");
  }
  if (olderThanDays) {
    req.input("cutoff", new Date(Date.now() - olderThanDays * 86400_000));
    conditions.push("createdAt < @cutoff");
  }
  if (resolvedOnly) conditions.push("resolvedAt IS NOT NULL");

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const result = await req.query(`DELETE FROM error_log ${where}`);
  return result.rowsAffected[0] ?? 0;
}
