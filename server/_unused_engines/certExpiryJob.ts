/**
 * Certificate Expiry Notification Job
 * =====================================
 * Runs daily at 08:00 server time.
 * Queries staff_certificates for certificates expiring within 30 days
 * and sends an alert to the platform owner via notifyOwner().
 *
 * Thresholds:
 *   - CRITICAL  : expires within  7 days
 *   - WARNING   : expires within 14 days
 *   - NOTICE    : expires within 30 days
 */
import { getPool } from "./db.js";
import sql from "mssql";
import { notifyOwner } from "./_core/notification.js";
import { logError, logInfo, logWarn } from "./errorLogEngine.js";

const NOTICE_DAYS   = 30;
const WARNING_DAYS  = 14;
const CRITICAL_DAYS = 7;

interface ExpiringCert {
  id: number;
  staffName: string;
  staffEmail: string;
  staffRole: string | null;
  department: string | null;
  signingLevel: number;
  notAfter: Date;
  daysLeft: number;
  certSource: string;
  externalProvider: string | null;
}

// ─── Core check function ──────────────────────────────────────────────────────
export async function checkCertExpiry(): Promise<void> {
  console.log("[CertExpiryJob] Running certificate expiry check...");
  try {
    const pool = await getPool();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + NOTICE_DAYS);

    const result = await pool.request()
      .input("cutoff", sql.DateTime2, cutoff)
      .query(`
        SELECT
          id, staffName, staffEmail, staffRole, department,
          signingLevel, notAfter, certSource, externalProvider,
          DATEDIFF(day, GETDATE(), notAfter) AS daysLeft
        FROM staff_certificates
        WHERE status = 'active'
          AND notAfter IS NOT NULL
          AND notAfter <= @cutoff
        ORDER BY notAfter ASC
      `);

    const expiring: ExpiringCert[] = result.recordset;

    if (expiring.length === 0) {
      await logInfo("certExpiryJob", "No certificates expiring within 30 days.");
      console.log("[CertExpiryJob] No certificates expiring within 30 days.");
      return;
    }

    // Group by severity
    const critical = expiring.filter(c => c.daysLeft <= CRITICAL_DAYS);
    const warning  = expiring.filter(c => c.daysLeft > CRITICAL_DAYS && c.daysLeft <= WARNING_DAYS);
    const notice   = expiring.filter(c => c.daysLeft > WARNING_DAYS);

    // Build notification content
    const lines: string[] = [
      `Certificate Expiry Alert — ${expiring.length} certificate(s) require attention`,
      "",
    ];

    if (critical.length > 0) {
      lines.push(`🔴 CRITICAL — Expires within ${CRITICAL_DAYS} days (${critical.length} cert${critical.length > 1 ? "s" : ""})`);
      for (const c of critical) {
        lines.push(
          `  • ${c.staffName} (${c.staffRole ?? "Staff"}, Level ${c.signingLevel}) — ` +
          `expires ${c.notAfter.toISOString().split("T")[0]} (${c.daysLeft} day${c.daysLeft !== 1 ? "s" : ""} left)` +
          (c.certSource === "external" ? ` [${c.externalProvider ?? "External CA"}]` : " [Internal CA]")
        );
      }
      lines.push("");
    }

    if (warning.length > 0) {
      lines.push(`🟠 WARNING — Expires within ${WARNING_DAYS} days (${warning.length} cert${warning.length > 1 ? "s" : ""})`);
      for (const c of warning) {
        lines.push(
          `  • ${c.staffName} (${c.staffRole ?? "Staff"}, Level ${c.signingLevel}) — ` +
          `expires ${c.notAfter.toISOString().split("T")[0]} (${c.daysLeft} days left)` +
          (c.certSource === "external" ? ` [${c.externalProvider ?? "External CA"}]` : " [Internal CA]")
        );
      }
      lines.push("");
    }

    if (notice.length > 0) {
      lines.push(`🟡 NOTICE — Expires within ${NOTICE_DAYS} days (${notice.length} cert${notice.length > 1 ? "s" : ""})`);
      for (const c of notice) {
        lines.push(
          `  • ${c.staffName} (${c.staffRole ?? "Staff"}, Level ${c.signingLevel}) — ` +
          `expires ${c.notAfter.toISOString().split("T")[0]} (${c.daysLeft} days left)` +
          (c.certSource === "external" ? ` [${c.externalProvider ?? "External CA"}]` : " [Internal CA]")
        );
      }
      lines.push("");
    }

    lines.push("Action required: Go to Staff Certificates to renew or replace expiring certificates.");

    const severity = critical.length > 0 ? "CRITICAL" : warning.length > 0 ? "WARNING" : "NOTICE";
    const title = `[${severity}] ${expiring.length} Staff Certificate${expiring.length > 1 ? "s" : ""} Expiring Soon`;

    await notifyOwner({ title, content: lines.join("\n") });
    const logSeverity = critical.length > 0 ? "critical" : warning.length > 0 ? "warn" : "info";
    await logError({ severity: logSeverity, source: "certExpiryJob", message: title, context: { critical: critical.length, warning: warning.length, notice: notice.length } });
    console.log(`[CertExpiryJob] Notified owner: ${title}`);
  } catch (err) {
    await logError({ severity: "critical", source: "certExpiryJob", message: "Error during certificate expiry check", error: err });
    console.error("[CertExpiryJob] Error during expiry check:", (err as Error).message);
  }
}

// ─── Scheduler ────────────────────────────────────────────────────────────────
let _jobTimer: ReturnType<typeof setTimeout> | null = null;

function msUntilNext8am(): number {
  const now = new Date();
  const next8am = new Date(now);
  next8am.setHours(8, 0, 0, 0);
  if (next8am <= now) {
    // Already past 08:00 today — schedule for tomorrow
    next8am.setDate(next8am.getDate() + 1);
  }
  return next8am.getTime() - now.getTime();
}

function scheduleNext(): void {
  const delay = msUntilNext8am();
  const nextRun = new Date(Date.now() + delay);
  console.log(`[CertExpiryJob] Next run scheduled at ${nextRun.toISOString()}`);
  _jobTimer = setTimeout(async () => {
    await checkCertExpiry();
    scheduleNext(); // reschedule for the following day
  }, delay);
}

export function startCertExpiryJob(): void {
  console.log("[CertExpiryJob] Certificate expiry notification job started (daily at 08:00)");
  scheduleNext();
}

export function stopCertExpiryJob(): void {
  if (_jobTimer) {
    clearTimeout(_jobTimer);
    _jobTimer = null;
    console.log("[CertExpiryJob] Job stopped");
  }
}
