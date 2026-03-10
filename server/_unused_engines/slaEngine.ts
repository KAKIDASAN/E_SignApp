/**
 * slaEngine.ts — WBS 5: SLA & Escalation Mechanism
 * Tables: sla_policy, sla_instance, sla_escalation_rule, sla_escalation_log
 * No constraints or indexes for prototyping
 */

import { getPool } from "./db.js";
import { logAudit } from "./logEngine.js";
import { fireAlert } from "./alertEngine.js";

// ─── Schema Init ─────────────────────────────────────────────────────────────

export async function initSlaSchema(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='sla_policy' AND xtype='U')
    CREATE TABLE sla_policy (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      name            NVARCHAR(256) NOT NULL,
      entityType      NVARCHAR(64) NOT NULL,
      targetMinutes   INT NOT NULL,
      warningMinutes  INT NOT NULL,
      priority        NVARCHAR(16) NOT NULL DEFAULT 'normal',
      enabled         BIT NOT NULL DEFAULT 1,
      universeId      NVARCHAR(64) NULL,
      companyId       NVARCHAR(64) NULL,
      createdAt       DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='sla_instance' AND xtype='U')
    CREATE TABLE sla_instance (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      policyId        INT NOT NULL,
      entityType      NVARCHAR(64) NOT NULL,
      entityId        NVARCHAR(128) NOT NULL,
      startedAt       DATETIME NOT NULL DEFAULT GETDATE(),
      dueAt           DATETIME NOT NULL,
      warningAt       DATETIME NOT NULL,
      status          NVARCHAR(16) NOT NULL DEFAULT 'active',
      breachedAt      DATETIME NULL,
      resolvedAt      DATETIME NULL,
      assigneeId      INT NULL,
      universeId      NVARCHAR(64) NULL,
      companyId       NVARCHAR(64) NULL
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='sla_escalation_rule' AND xtype='U')
    CREATE TABLE sla_escalation_rule (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      policyId        INT NOT NULL,
      level           INT NOT NULL,
      delayMinutes    INT NOT NULL,
      escalateTo      NVARCHAR(256) NOT NULL,
      escalateType    NVARCHAR(16) NOT NULL DEFAULT 'user',
      notifyChannels  NVARCHAR(128) NOT NULL DEFAULT 'email',
      enabled         BIT NOT NULL DEFAULT 1
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='sla_escalation_log' AND xtype='U')
    CREATE TABLE sla_escalation_log (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      slaInstanceId   INT NOT NULL,
      escalationLevel INT NOT NULL,
      escalatedTo     NVARCHAR(256) NOT NULL,
      channel         NVARCHAR(16) NOT NULL,
      status          NVARCHAR(16) NOT NULL DEFAULT 'sent',
      escalatedAt     DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  // Seed default policies
  const check = await pool.request().query(`SELECT COUNT(*) as cnt FROM sla_policy`);
  if (check.recordset[0].cnt === 0) {
    const policies = [
      { name: "Document Signing SLA", entity: "document_signing", target: 1440, warning: 1200 },
      { name: "Certificate Issuance SLA", entity: "certificate_issuance", target: 2880, warning: 2400 },
      { name: "Workflow Approval SLA", entity: "workflow_approval", target: 480, warning: 360 },
      { name: "CSR Processing SLA", entity: "csr_processing", target: 60, warning: 45 },
    ];
    for (const p of policies) {
      await pool.request()
        .input("name", p.name)
        .input("entityType", p.entity)
        .input("targetMinutes", p.target)
        .input("warningMinutes", p.warning)
        .query(`INSERT INTO sla_policy (name, entityType, targetMinutes, warningMinutes)
                VALUES (@name, @entityType, @targetMinutes, @warningMinutes)`);
    }
  }

  console.log("[SlaEngine] SLA tables ready");
}

// ─── SLA Instance Management ─────────────────────────────────────────────────

export async function startSlaInstance(data: {
  policyId: number; entityType: string; entityId: string;
  assigneeId?: number; universeId?: string; companyId?: string;
}) {
  const pool = await getPool();

  const policyResult = await pool.request()
    .input("policyId", data.policyId)
    .query(`SELECT * FROM sla_policy WHERE id = @policyId AND enabled = 1`);
  const policy = policyResult.recordset[0];
  if (!policy) throw new Error(`SLA policy ${data.policyId} not found`);

  const now = new Date();
  const dueAt = new Date(now.getTime() + policy.targetMinutes * 60000);
  const warningAt = new Date(now.getTime() + policy.warningMinutes * 60000);

  const result = await pool.request()
    .input("policyId", data.policyId)
    .input("entityType", data.entityType)
    .input("entityId", data.entityId)
    .input("dueAt", dueAt)
    .input("warningAt", warningAt)
    .input("assigneeId", data.assigneeId ?? null)
    .input("universeId", data.universeId ?? null)
    .input("companyId", data.companyId ?? null)
    .query(`
      INSERT INTO sla_instance (policyId, entityType, entityId, dueAt, warningAt, assigneeId, universeId, companyId)
      OUTPUT INSERTED.id
      VALUES (@policyId, @entityType, @entityId, @dueAt, @warningAt, @assigneeId, @universeId, @companyId)
    `);
  return result.recordset[0].id as number;
}

export async function resolveSlaInstance(entityId: string, entityType: string) {
  const pool = await getPool();
  await pool.request()
    .input("entityId", entityId)
    .input("entityType", entityType)
    .query(`
      UPDATE sla_instance SET status = 'resolved', resolvedAt = GETDATE()
      WHERE entityId = @entityId AND entityType = @entityType AND status = 'active'
    `);
}

// ─── Breach Detection (called by cron) ───────────────────────────────────────

export async function checkSlaBreaches(): Promise<number> {
  const pool = await getPool();
  const now = new Date();

  // Find newly breached instances
  const breached = await pool.request()
    .input("now", now)
    .query(`
      SELECT * FROM sla_instance
      WHERE status = 'active' AND dueAt <= @now
    `);

  let count = 0;
  for (const instance of breached.recordset) {
    await pool.request()
      .input("id", instance.id)
      .query(`UPDATE sla_instance SET status = 'breached', breachedAt = GETDATE() WHERE id = @id`);

    await fireAlert("sla_breached", {
      entityType: instance.entityType,
      entityId: instance.entityId,
      dueAt: new Date(instance.dueAt).toISOString(),
    });

    await logAudit({
      eventType: "sla_breach",
      entityType: instance.entityType,
      entityId: instance.entityId,
      description: `SLA breached for ${instance.entityType} ${instance.entityId}`,
    });

    // Trigger escalation level 1
    await escalate(instance.id, 1);
    count++;
  }

  // Find warning-level instances
  const warning = await pool.request()
    .input("now", now)
    .query(`
      SELECT * FROM sla_instance
      WHERE status = 'active' AND warningAt <= @now AND dueAt > @now
    `);

  for (const instance of warning.recordset) {
    await fireAlert("task_overdue", {
      entityType: instance.entityType,
      entityId: instance.entityId,
      dueAt: new Date(instance.dueAt).toISOString(),
    });
  }

  return count;
}

async function escalate(slaInstanceId: number, level: number) {
  const pool = await getPool();
  const instance = await pool.request()
    .input("id", slaInstanceId)
    .query(`SELECT * FROM sla_instance WHERE id = @id`);
  if (!instance.recordset[0]) return;

  const rules = await pool.request()
    .input("policyId", instance.recordset[0].policyId)
    .input("level", level)
    .query(`SELECT * FROM sla_escalation_rule WHERE policyId = @policyId AND level = @level AND enabled = 1`);

  for (const rule of rules.recordset) {
    await pool.request()
      .input("slaInstanceId", slaInstanceId)
      .input("escalationLevel", level)
      .input("escalatedTo", rule.escalateTo)
      .input("channel", rule.notifyChannels)
      .query(`INSERT INTO sla_escalation_log (slaInstanceId, escalationLevel, escalatedTo, channel)
              VALUES (@slaInstanceId, @escalationLevel, @escalatedTo, @channel)`);

    await logAudit({
      eventType: "task_escalate",
      entityType: "sla_instance",
      entityId: String(slaInstanceId),
      description: `Escalated to ${rule.escalateTo} (level ${level})`,
    });
  }
}

// ─── Query Helpers ────────────────────────────────────────────────────────────

export async function listSlaPolicies() {
  const pool = await getPool();
  const result = await pool.request().query(`SELECT * FROM sla_policy ORDER BY entityType`);
  return result.recordset;
}

export async function updateSlaPolicy(id: number, data: {
  name?: string; targetMinutes?: number; warningMinutes?: number; enabled?: boolean;
}) {
  const pool = await getPool();
  await pool.request()
    .input("id", id)
    .input("name", data.name ?? null)
    .input("targetMinutes", data.targetMinutes ?? null)
    .input("warningMinutes", data.warningMinutes ?? null)
    .input("enabled", data.enabled !== undefined ? (data.enabled ? 1 : 0) : null)
    .query(`
      UPDATE sla_policy SET
        name = COALESCE(@name, name),
        targetMinutes = COALESCE(@targetMinutes, targetMinutes),
        warningMinutes = COALESCE(@warningMinutes, warningMinutes),
        enabled = COALESCE(@enabled, enabled)
      WHERE id = @id
    `);
}

export async function getSlaStats() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN status = 'breached' THEN 1 ELSE 0 END) as breached,
      SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved
    FROM sla_instance
  `);
  return result.recordset[0];
}

export async function listSlaInstances(opts: { status?: string; entityType?: string; page?: number; pageSize?: number }) {
  const pool = await getPool();
  const { page = 1, pageSize = 50, status, entityType } = opts;
  const offset = (page - 1) * pageSize;
  let where = "WHERE 1=1";
  const req = pool.request().input("offset", offset).input("pageSize", pageSize);
  if (status) { where += " AND i.status = @status"; req.input("status", status); }
  if (entityType) { where += " AND i.entityType = @entityType"; req.input("entityType", entityType); }
  const result = await req.query(`
    SELECT i.*, p.name as policyName, p.targetMinutes
    FROM sla_instance i
    JOIN sla_policy p ON i.policyId = p.id
    ${where}
    ORDER BY i.startedAt DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);
  return result.recordset;
}

export async function listEscalationRules(policyId?: number) {
  const pool = await getPool();
  const req = pool.request();
  const where = policyId ? "WHERE policyId = @policyId" : "";
  if (policyId) req.input("policyId", policyId);
  const result = await req.query(`SELECT * FROM sla_escalation_rule ${where} ORDER BY policyId, level`);
  return result.recordset;
}

export async function upsertEscalationRule(data: {
  policyId: number; level: number; delayMinutes: number;
  escalateTo: string; escalateType?: string; notifyChannels?: string;
}) {
  const pool = await getPool();
  const existing = await pool.request()
    .input("policyId", data.policyId)
    .input("level", data.level)
    .query(`SELECT id FROM sla_escalation_rule WHERE policyId = @policyId AND level = @level`);

  if (existing.recordset[0]) {
    await pool.request()
      .input("policyId", data.policyId)
      .input("level", data.level)
      .input("delayMinutes", data.delayMinutes)
      .input("escalateTo", data.escalateTo)
      .input("escalateType", data.escalateType ?? "user")
      .input("notifyChannels", data.notifyChannels ?? "email")
      .query(`UPDATE sla_escalation_rule SET delayMinutes = @delayMinutes, escalateTo = @escalateTo,
              escalateType = @escalateType, notifyChannels = @notifyChannels
              WHERE policyId = @policyId AND level = @level`);
  } else {
    await pool.request()
      .input("policyId", data.policyId)
      .input("level", data.level)
      .input("delayMinutes", data.delayMinutes)
      .input("escalateTo", data.escalateTo)
      .input("escalateType", data.escalateType ?? "user")
      .input("notifyChannels", data.notifyChannels ?? "email")
      .query(`INSERT INTO sla_escalation_rule (policyId, level, delayMinutes, escalateTo, escalateType, notifyChannels)
              VALUES (@policyId, @level, @delayMinutes, @escalateTo, @escalateType, @notifyChannels)`);
  }
}
