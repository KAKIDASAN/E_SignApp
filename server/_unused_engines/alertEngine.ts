/**
 * alertEngine.ts — WBS 4: Alert Engine (SMS + Email)
 * Tables: alert_event_master, alert_template, alert_subscription, alert_delivery_log
 * No constraints or indexes for prototyping
 */

import { getPool } from "./db.js";
import nodemailer from "nodemailer";

// ─── Schema Init ─────────────────────────────────────────────────────────────

export async function initAlertSchema(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='alert_event_master' AND xtype='U')
    CREATE TABLE alert_event_master (
      id               INT IDENTITY(1,1) PRIMARY KEY,
      eventCode        NVARCHAR(64) NOT NULL,
      category         NVARCHAR(16) NOT NULL,
      label            NVARCHAR(256) NOT NULL,
      defaultChannels  NVARCHAR(256) NULL,
      severity         NVARCHAR(16) NOT NULL DEFAULT 'info',
      enabled          BIT NOT NULL DEFAULT 1,
      createdAt        DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='alert_template' AND xtype='U')
    CREATE TABLE alert_template (
      id           INT IDENTITY(1,1) PRIMARY KEY,
      eventCode    NVARCHAR(64) NOT NULL,
      channel      NVARCHAR(16) NOT NULL,
      subject      NVARCHAR(512) NULL,
      bodyTemplate NVARCHAR(MAX) NOT NULL,
      language     NVARCHAR(8) NOT NULL DEFAULT 'en',
      createdAt    DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='alert_subscription' AND xtype='U')
    CREATE TABLE alert_subscription (
      id          INT IDENTITY(1,1) PRIMARY KEY,
      userId      INT NOT NULL,
      eventCode   NVARCHAR(64) NOT NULL,
      channel     NVARCHAR(16) NOT NULL,
      enabled     BIT NOT NULL DEFAULT 1,
      universeId  NVARCHAR(64) NULL,
      companyId   NVARCHAR(64) NULL,
      createdAt   DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='alert_delivery_log' AND xtype='U')
    CREATE TABLE alert_delivery_log (
      id                INT IDENTITY(1,1) PRIMARY KEY,
      eventCode         NVARCHAR(64) NOT NULL,
      recipient         NVARCHAR(320) NOT NULL,
      channel           NVARCHAR(16) NOT NULL,
      status            NVARCHAR(16) NOT NULL DEFAULT 'sent',
      providerMessageId NVARCHAR(256) NULL,
      errorMessage      NVARCHAR(1024) NULL,
      retryCount        INT NOT NULL DEFAULT 0,
      sentAt            DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  // Seed default events if not already seeded
  const check = await pool.request().query(`SELECT COUNT(*) as cnt FROM alert_event_master`);
  if (check.recordset[0].cnt === 0) {
    const events = [
      // Positive
      { code: "document_signed", cat: "positive", label: "Document Signed", severity: "info" },
      { code: "certificate_issued", cat: "positive", label: "Certificate Issued", severity: "info" },
      { code: "workflow_completed", cat: "positive", label: "Workflow Completed", severity: "info" },
      { code: "task_approved", cat: "positive", label: "Task Approved", severity: "info" },
      { code: "user_registered", cat: "positive", label: "User Registered", severity: "info" },
      { code: "sla_met", cat: "positive", label: "SLA Met", severity: "info" },
      // Negative
      { code: "signature_invalid", cat: "negative", label: "Signature Invalid", severity: "warning" },
      { code: "certificate_expired", cat: "negative", label: "Certificate Expired", severity: "critical" },
      { code: "certificate_revoked", cat: "negative", label: "Certificate Revoked", severity: "critical" },
      { code: "workflow_rejected", cat: "negative", label: "Workflow Rejected", severity: "warning" },
      { code: "task_overdue", cat: "negative", label: "Task Overdue", severity: "warning" },
      { code: "sla_breached", cat: "negative", label: "SLA Breached", severity: "critical" },
      { code: "login_failed", cat: "negative", label: "Login Failed", severity: "warning" },
      { code: "vault_access_denied", cat: "negative", label: "Vault Access Denied", severity: "critical" },
      { code: "error_critical", cat: "negative", label: "Critical System Error", severity: "critical" },
      // Neutral
      { code: "task_assigned", cat: "neutral", label: "Task Assigned", severity: "info" },
      { code: "certificate_expiring_soon", cat: "neutral", label: "Certificate Expiring Soon", severity: "warning" },
      { code: "workflow_escalated", cat: "neutral", label: "Workflow Escalated", severity: "warning" },
    ];
    for (const e of events) {
      await pool.request()
        .input("eventCode", e.code)
        .input("category", e.cat)
        .input("label", e.label)
        .input("severity", e.severity)
        .query(`INSERT INTO alert_event_master (eventCode, category, label, defaultChannels, severity)
                VALUES (@eventCode, @category, @label, 'email', @severity)`);
    }
  }

  console.log("[AlertEngine] Alert tables ready");
}

// ─── Render Template ─────────────────────────────────────────────────────────

function renderTemplate(template: string, context: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => context[key] ?? `{{${key}}}`);
}

// ─── Fire Alert ──────────────────────────────────────────────────────────────

export async function fireAlert(
  eventCode: string,
  context: Record<string, string>,
  recipients?: { email?: string; phone?: string }[]
): Promise<void> {
  try {
    const pool = await getPool();

    // Check event is enabled
    const evResult = await pool.request()
      .input("eventCode", eventCode)
      .query(`SELECT * FROM alert_event_master WHERE eventCode = @eventCode AND enabled = 1`);
    if (!evResult.recordset[0]) return;

    // Get templates
    const tmplResult = await pool.request()
      .input("eventCode", eventCode)
      .query(`SELECT * FROM alert_template WHERE eventCode = @eventCode`);

    const emailTmpl = tmplResult.recordset.find((t: { channel: string }) => t.channel === "email");
    const smsTmpl = tmplResult.recordset.find((t: { channel: string }) => t.channel === "sms");

    const recipientList = recipients ?? [];

    for (const recipient of recipientList) {
      // Email delivery
      if (recipient.email && emailTmpl) {
        await deliverEmail({
          to: recipient.email,
          subject: renderTemplate(emailTmpl.subject ?? `Alert: ${eventCode}`, context),
          body: renderTemplate(emailTmpl.bodyTemplate, context),
          eventCode,
        });
      }

      // SMS delivery
      if (recipient.phone && smsTmpl) {
        await deliverSms({
          to: recipient.phone,
          body: renderTemplate(smsTmpl.bodyTemplate, context),
          eventCode,
        });
      }
    }
  } catch {
    // Alert engine never throws
  }
}

// ─── Email Delivery ──────────────────────────────────────────────────────────

async function deliverEmail(opts: {
  to: string; subject: string; body: string; eventCode: string;
}): Promise<void> {
  const pool = await getPool();
  let status = "sent";
  let errorMessage: string | null = null;
  let messageId: string | null = null;

  try {
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = parseInt(process.env.SMTP_PORT ?? "587");
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpFrom = process.env.SMTP_FROM ?? "noreply@signvalidator.local";

    if (!smtpHost || !smtpUser) {
      // Log as simulated if no SMTP configured
      console.log(`[AlertEngine] [EMAIL SIMULATED] To: ${opts.to} | Subject: ${opts.subject}`);
      messageId = `simulated-${Date.now()}`;
    } else {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      const info = await transporter.sendMail({
        from: smtpFrom,
        to: opts.to,
        subject: opts.subject,
        html: opts.body,
      });
      messageId = info.messageId;
    }
  } catch (err) {
    status = "failed";
    errorMessage = (err as Error).message;
  }

  await pool.request()
    .input("eventCode", opts.eventCode)
    .input("recipient", opts.to)
    .input("channel", "email")
    .input("status", status)
    .input("providerMessageId", messageId)
    .input("errorMessage", errorMessage)
    .query(`INSERT INTO alert_delivery_log (eventCode, recipient, channel, status, providerMessageId, errorMessage)
            VALUES (@eventCode, @recipient, @channel, @status, @providerMessageId, @errorMessage)`);
}

// ─── SMS Delivery ────────────────────────────────────────────────────────────

async function deliverSms(opts: {
  to: string; body: string; eventCode: string;
}): Promise<void> {
  const pool = await getPool();
  let status = "sent";
  let errorMessage: string | null = null;
  let messageId: string | null = null;

  try {
    const twilioSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioFrom = process.env.TWILIO_FROM_NUMBER;

    if (!twilioSid || !twilioToken || !twilioFrom) {
      console.log(`[AlertEngine] [SMS SIMULATED] To: ${opts.to} | Body: ${opts.body}`);
      messageId = `simulated-sms-${Date.now()}`;
    } else {
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: opts.to, From: twilioFrom, Body: opts.body }),
        }
      );
      const data = await response.json() as { sid?: string; message?: string };
      messageId = data.sid ?? null;
      if (!response.ok) throw new Error(data.message ?? "Twilio error");
    }
  } catch (err) {
    status = "failed";
    errorMessage = (err as Error).message;
  }

  await pool.request()
    .input("eventCode", opts.eventCode)
    .input("recipient", opts.to)
    .input("channel", "sms")
    .input("status", status)
    .input("providerMessageId", messageId)
    .input("errorMessage", errorMessage)
    .query(`INSERT INTO alert_delivery_log (eventCode, recipient, channel, status, providerMessageId, errorMessage)
            VALUES (@eventCode, @recipient, @channel, @status, @providerMessageId, @errorMessage)`);
}

// ─── Query Helpers ───────────────────────────────────────────────────────────

export async function getAlertEvents() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT * FROM alert_event_master ORDER BY category, eventCode
  `);
  return result.recordset;
}

export async function updateAlertEvent(eventCode: string, enabled: boolean) {
  const pool = await getPool();
  await pool.request()
    .input("eventCode", eventCode)
    .input("enabled", enabled ? 1 : 0)
    .query(`UPDATE alert_event_master SET enabled = @enabled WHERE eventCode = @eventCode`);
}

export async function getAlertTemplates(eventCode?: string) {
  const pool = await getPool();
  const req = pool.request();
  const where = eventCode ? "WHERE eventCode = @eventCode" : "";
  if (eventCode) req.input("eventCode", eventCode);
  const result = await req.query(`SELECT * FROM alert_template ${where} ORDER BY eventCode, channel`);
  return result.recordset;
}

export async function upsertAlertTemplate(data: {
  eventCode: string; channel: string; subject?: string; bodyTemplate: string; language?: string;
}) {
  const pool = await getPool();
  const existing = await pool.request()
    .input("eventCode", data.eventCode)
    .input("channel", data.channel)
    .query(`SELECT id FROM alert_template WHERE eventCode = @eventCode AND channel = @channel`);

  if (existing.recordset[0]) {
    await pool.request()
      .input("eventCode", data.eventCode)
      .input("channel", data.channel)
      .input("subject", data.subject ?? null)
      .input("bodyTemplate", data.bodyTemplate)
      .query(`UPDATE alert_template SET subject = @subject, bodyTemplate = @bodyTemplate
              WHERE eventCode = @eventCode AND channel = @channel`);
  } else {
    await pool.request()
      .input("eventCode", data.eventCode)
      .input("channel", data.channel)
      .input("subject", data.subject ?? null)
      .input("bodyTemplate", data.bodyTemplate)
      .input("language", data.language ?? "en")
      .query(`INSERT INTO alert_template (eventCode, channel, subject, bodyTemplate, language)
              VALUES (@eventCode, @channel, @subject, @bodyTemplate, @language)`);
  }
}

export async function getDeliveryLog(opts: { page?: number; pageSize?: number; eventCode?: string; channel?: string }) {
  const pool = await getPool();
  const { page = 1, pageSize = 50, eventCode, channel } = opts;
  const offset = (page - 1) * pageSize;
  let where = "WHERE 1=1";
  const req = pool.request().input("offset", offset).input("pageSize", pageSize);
  if (eventCode) { where += " AND eventCode = @eventCode"; req.input("eventCode", eventCode); }
  if (channel) { where += " AND channel = @channel"; req.input("channel", channel); }
  const result = await req.query(`
    SELECT * FROM alert_delivery_log ${where}
    ORDER BY sentAt DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);
  return result.recordset;
}
