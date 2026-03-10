/**
 * Comprehensive Error and Audit Logging System
 * Tracks all system events, errors, and user actions for debugging and compliance
 */

import fs from "fs";
import path from "path";
import { getPool } from "./db.js";

// ─── Log Directory Setup ──────────────────────────────────────────────────────

const LOG_DIR = path.join(process.cwd(), ".audit-logs");
const SYSTEM_LOG = path.join(LOG_DIR, "system.log");
const ERROR_LOG = path.join(LOG_DIR, "errors.log");
const PKI_LOG = path.join(LOG_DIR, "pki-operations.log");
const DATABASE_LOG = path.join(LOG_DIR, "database.log");

// Ensure log directory exists
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

// ─── Log Entry Types ──────────────────────────────────────────────────────────

export interface LogEntry {
  timestamp: string;
  level: "INFO" | "WARN" | "ERROR" | "DEBUG";
  component: string;
  action: string;
  details: Record<string, unknown>;
  stackTrace?: string;
  userId?: string;
  employeeId?: string;
}

export interface AuditEntry {
  timestamp: string;
  action: string;
  actor: string;
  resource: string;
  resourceId: string;
  status: "SUCCESS" | "FAILURE";
  details: Record<string, unknown>;
  error?: string;
}

// ─── Logging Functions ────────────────────────────────────────────────────────

function formatLogEntry(entry: LogEntry): string {
  return JSON.stringify({
    ...entry,
    timestamp: new Date(entry.timestamp).toISOString(),
  });
}

function writeLog(filePath: string, entry: LogEntry): void {
  try {
    const logLine = formatLogEntry(entry) + "\n";
    fs.appendFileSync(filePath, logLine);
  } catch (err) {
    console.error(`[AuditLog] Failed to write to ${filePath}:`, err);
  }
}

export function logInfo(
  component: string,
  action: string,
  details: Record<string, unknown>,
  userId?: string
): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level: "INFO",
    component,
    action,
    details,
    userId,
  };
  writeLog(SYSTEM_LOG, entry);
  console.log(`[${component}] ${action}:`, details);
}

export function logError(
  component: string,
  action: string,
  error: Error | string,
  details?: Record<string, unknown>,
  userId?: string
): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level: "ERROR",
    component,
    action,
    details: details || {},
    stackTrace: error instanceof Error ? error.stack : undefined,
    userId,
  };
  writeLog(ERROR_LOG, entry);
  writeLog(SYSTEM_LOG, entry);
  console.error(`[${component}] ERROR - ${action}:`, error, details);
}

export function logWarning(
  component: string,
  action: string,
  details: Record<string, unknown>,
  userId?: string
): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level: "WARN",
    component,
    action,
    details,
    userId,
  };
  writeLog(SYSTEM_LOG, entry);
  console.warn(`[${component}] WARNING - ${action}:`, details);
}

export function logDebug(
  component: string,
  action: string,
  details: Record<string, unknown>
): void {
  if (process.env.DEBUG_MODE === "true") {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: "DEBUG",
      component,
      action,
      details,
    };
    writeLog(SYSTEM_LOG, entry);
    console.debug(`[${component}] DEBUG - ${action}:`, details);
  }
}

// ─── PKI Operation Logging ────────────────────────────────────────────────────

export function logPKIOperation(
  action: string,
  employeeId: string,
  status: "SUCCESS" | "FAILURE",
  details: Record<string, unknown>,
  error?: string
): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level: status === "SUCCESS" ? "INFO" : "ERROR",
    component: "PKI",
    action,
    details: {
      ...details,
      status,
    },
    employeeId,
  };
  writeLog(PKI_LOG, entry);
  writeLog(SYSTEM_LOG, entry);

  if (status === "FAILURE") {
    console.error(
      `[PKI] FAILED - ${action} for employee ${employeeId}:`,
      error,
      details
    );
  } else {
    console.log(`[PKI] SUCCESS - ${action} for employee ${employeeId}`);
  }
}

// ─── Database Operation Logging ────────────────────────────────────────────────

export function logDatabaseOperation(
  operation: string,
  table: string,
  query: string,
  status: "SUCCESS" | "FAILURE",
  rowsAffected?: number,
  error?: string
): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level: status === "SUCCESS" ? "DEBUG" : "ERROR",
    component: "Database",
    action: operation,
    details: {
      table,
      query: query.substring(0, 200), // truncate long queries
      rowsAffected,
      status,
    },
  };
  writeLog(DATABASE_LOG, entry);

  if (status === "FAILURE") {
    writeLog(ERROR_LOG, entry);
    console.error(`[Database] FAILED - ${operation} on ${table}:`, error);
  } else if (process.env.DEBUG_MODE === "true") {
    console.debug(`[Database] ${operation} on ${table}: ${rowsAffected} rows`);
  }
}

// ─── Audit Trail (for compliance) ─────────────────────────────────────────────

export async function logAuditTrail(
  action: string,
  actor: string,
  resource: string,
  resourceId: string,
  status: "SUCCESS" | "FAILURE",
  details: Record<string, unknown>,
  error?: string
): Promise<void> {
  const entry: AuditEntry = {
    timestamp: new Date().toISOString(),
    action,
    actor,
    resource,
    resourceId,
    status,
    details,
    error,
  };

  // Write to file
  const auditFilePath = path.join(LOG_DIR, "audit-trail.log");
  try {
    fs.appendFileSync(auditFilePath, JSON.stringify(entry) + "\n");
  } catch (err) {
    console.error("[AuditLog] Failed to write audit trail:", err);
  }
}

// ─── Log Retrieval Functions ──────────────────────────────────────────────────

export function getSystemLogs(lines: number = 100): string[] {
  try {
    const content = fs.readFileSync(SYSTEM_LOG, "utf-8");
    return content.split("\n").slice(-lines).filter(Boolean);
  } catch {
    return [];
  }
}

export function getErrorLogs(lines: number = 100): string[] {
  try {
    const content = fs.readFileSync(ERROR_LOG, "utf-8");
    return content.split("\n").slice(-lines).filter(Boolean);
  } catch {
    return [];
  }
}

export function getPKILogs(lines: number = 100): string[] {
  try {
    const content = fs.readFileSync(PKI_LOG, "utf-8");
    return content.split("\n").slice(-lines).filter(Boolean);
  } catch {
    return [];
  }
}

export function getDatabaseLogs(lines: number = 100): string[] {
  try {
    const content = fs.readFileSync(DATABASE_LOG, "utf-8");
    return content.split("\n").slice(-lines).filter(Boolean);
  } catch {
    return [];
  }
}

// ─── System Health Check ──────────────────────────────────────────────────────

export function getSystemHealth(): {
  logFiles: Record<string, { exists: boolean; size: number }>;
  lastErrors: string[];
  pkiStatus: string;
} {
  return {
    logFiles: {
      system: {
        exists: fs.existsSync(SYSTEM_LOG),
        size: fs.existsSync(SYSTEM_LOG)
          ? fs.statSync(SYSTEM_LOG).size
          : 0,
      },
      errors: {
        exists: fs.existsSync(ERROR_LOG),
        size: fs.existsSync(ERROR_LOG)
          ? fs.statSync(ERROR_LOG).size
          : 0,
      },
      pki: {
        exists: fs.existsSync(PKI_LOG),
        size: fs.existsSync(PKI_LOG)
          ? fs.statSync(PKI_LOG).size
          : 0,
      },
      database: {
        exists: fs.existsSync(DATABASE_LOG),
        size: fs.existsSync(DATABASE_LOG)
          ? fs.statSync(DATABASE_LOG).size
          : 0,
      },
    },
    lastErrors: getErrorLogs(5),
    pkiStatus: getPKILogs(1)[0] || "No PKI operations logged",
  };
}

// Initialize logging on startup
logInfo("System", "Audit logging system initialized", {
  logDir: LOG_DIR,
  timestamp: new Date().toISOString(),
});
