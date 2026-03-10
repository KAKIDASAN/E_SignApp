/**
 * Staff Seed Engine
 * =================
 * Runs once at server startup (idempotent).
 * 1. Issues Internal CA certificates for Shahul, Nasrin, and Rish if they
 *    do not already exist in staff_certificates.
 * 2. Seeds the four default signing rules if signing_rules is empty.
 */
import crypto from "crypto";
import { getPool } from "./db.js";
import sql from "mssql";
import { generateSelfSignedCert, parseCertificate } from "./cryptoEngine.js";
import { storagePut } from "./storage.js";
import { logError, logInfo } from "./errorLogEngine.js";

// ─── Staff to provision ───────────────────────────────────────────────────────
const STAFF_LIST = [
  {
    staffName: "Shahul",
    staffEmail: "shahul@organisation.com",
    staffRole: "Director",
    department: "Executive",
    signingLevel: 3,
    validDays: 730,
    notes: "Auto-provisioned at startup — Level 3 (Director)",
  },
  {
    staffName: "Nasrin",
    staffEmail: "nasrin@organisation.com",
    staffRole: "Manager",
    department: "Procurement",
    signingLevel: 2,
    validDays: 730,
    notes: "Auto-provisioned at startup — Level 2 (Manager)",
  },
  {
    staffName: "Rish",
    staffEmail: "rish@organisation.com",
    staffRole: "Junior Officer",
    department: "Procurement",
    signingLevel: 1,
    validDays: 730,
    notes: "Auto-provisioned at startup — Level 1 (Junior Officer)",
  },
];

// ─── Default signing rules ────────────────────────────────────────────────────
const DEFAULT_RULES = [
  {
    ruleName: "Petty Cash & Direct Purchase",
    description: "Small purchases up to QAR 10,000 — authorised by Junior Officer (Level 1)",
    procurementType: "Petty Cash,Direct Purchase",
    amountMin: 0,
    amountMax: 10000,
    currency: "QAR",
    requiredLevel: 1,
    requireCoSign: 0,
    coSignLevels: null as string | null,
    signingOrder: "single",
    sortOrder: 10,
  },
  {
    ruleName: "Quotation & Local Purchase Order",
    description: "Mid-range procurement QAR 10,001–100,000 — authorised by Manager (Level 2)",
    procurementType: "Quotation,LPO,Local Purchase Order",
    amountMin: 10001,
    amountMax: 100000,
    currency: "QAR",
    requiredLevel: 2,
    requireCoSign: 0,
    coSignLevels: null as string | null,
    signingOrder: "single",
    sortOrder: 20,
  },
  {
    ruleName: "Tender & Contract",
    description: "High-value procurement above QAR 100,000 — authorised by Director (Level 3)",
    procurementType: "Tender,Contract,Framework Agreement",
    amountMin: 100001,
    amountMax: 999999999,
    currency: "QAR",
    requiredLevel: 3,
    requireCoSign: 0,
    coSignLevels: null as string | null,
    signingOrder: "single",
    sortOrder: 30,
  },
  {
    ruleName: "High-Value Co-Sign (Manager + Director)",
    description: "Procurement above QAR 500,000 requires both Manager (Level 2) and Director (Level 3)",
    procurementType: "Tender,Contract,Framework Agreement",
    amountMin: 500001,
    amountMax: 999999999,
    currency: "QAR",
    requiredLevel: 2,
    requireCoSign: 1,
    coSignLevels: "2,3",
    signingOrder: "sequential",
    sortOrder: 40,
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function randomSuffix() {
  return crypto.randomBytes(4).toString("hex");
}

function extractCertMeta(certPem: string) {
  try {
    const info = parseCertificate(certPem);
    return {
      serialNumber: info.serialNumber ?? null,
      subjectDN: info.subject ? Object.entries(info.subject).map(([k, v]) => `${k}=${v}`).join(", ") : null,
      issuerDN: info.issuer ? Object.entries(info.issuer).map(([k, v]) => `${k}=${v}`).join(", ") : null,
      fingerprint: info.fingerprint ?? null,
      notBefore: info.notBefore ? new Date(info.notBefore) : null,
      notAfter: info.notAfter ? new Date(info.notAfter) : null,
      keyAlgorithm: (info.extKeyUsage?.length ? info.extKeyUsage[0] : null) ?? "RSA-2048",
    };
  } catch {
    return {
      serialNumber: null, subjectDN: null, issuerDN: null,
      fingerprint: null, notBefore: null, notAfter: null, keyAlgorithm: null,
    };
  }
}

// ─── Main seed function ───────────────────────────────────────────────────────
export async function seedStaffCertificates(): Promise<void> {
  const pool = await getPool();

  // ── 1. Issue certificates for each staff member if not already present ──
  for (const staff of STAFF_LIST) {
    try {
      // Check if cert already exists for this email
      const existing = await pool.request()
        .input("email", sql.NVarChar(320), staff.staffEmail)
        .query("SELECT id FROM staff_certificates WHERE staffEmail = @email AND status = 'active'");

      if (existing.recordset.length > 0) {
        await logInfo("staffSeedEngine", `Certificate already exists for ${staff.staffName} — skipping`);
        continue;
      }

      // Generate a self-signed certificate
      const result = await generateSelfSignedCert({
        commonName: staff.staffName,
        organization: staff.department,
        organizationalUnit: staff.staffRole,
        email: staff.staffEmail,
        country: "MY",
        validDays: staff.validDays,
        keyBits: 2048,
      });

      const certPem = result.certPem;
      const keyPem = result.privateKeyPem;
      const meta = extractCertMeta(certPem);
      const suffix = randomSuffix();

      // Upload to S3
      const { url: privateKeyUrl } = await storagePut(
        `staff-certs/${staff.staffEmail}-${suffix}-key.pem`,
        Buffer.from(keyPem, "utf8"),
        "application/x-pem-file"
      );
      const { url: certDerUrl } = await storagePut(
        `staff-certs/${staff.staffEmail}-${suffix}-cert.pem`,
        Buffer.from(certPem, "utf8"),
        "application/x-pem-file"
      );

      // Insert into database (createdBy = 0 = system)
      await pool.request()
        .input("staffName",        sql.NVarChar(256), staff.staffName)
        .input("staffEmail",       sql.NVarChar(320), staff.staffEmail)
        .input("staffRole",        sql.NVarChar(128), staff.staffRole)
        .input("department",       sql.NVarChar(256), staff.department)
        .input("certSource",       sql.NVarChar(16),  "internal")
        .input("externalProvider", sql.NVarChar(128), null)
        .input("certPem",          sql.NVarChar(sql.MAX), certPem)
        .input("certDerUrl",       sql.NVarChar(sql.MAX), certDerUrl)
        .input("privateKeyUrl",    sql.NVarChar(sql.MAX), privateKeyUrl)
        .input("serialNumber",     sql.NVarChar(256), meta.serialNumber)
        .input("subjectDN",        sql.NVarChar(sql.MAX), meta.subjectDN)
        .input("issuerDN",         sql.NVarChar(sql.MAX), meta.issuerDN)
        .input("fingerprint",      sql.NVarChar(128), meta.fingerprint)
        .input("notBefore",        sql.DateTime2, meta.notBefore)
        .input("notAfter",         sql.DateTime2, meta.notAfter)
        .input("keyAlgorithm",     sql.NVarChar(64), meta.keyAlgorithm)
        .input("signingLevel",     sql.Int, staff.signingLevel)
        .input("status",           sql.NVarChar(16), "active")
        .input("notes",            sql.NVarChar(sql.MAX), staff.notes)
        .input("createdBy",        sql.Int, 0)
        .query(`
          INSERT INTO staff_certificates
            (staffName, staffEmail, staffRole, department, certSource, externalProvider,
             certPem, certDerUrl, privateKeyUrl, serialNumber, subjectDN, issuerDN,
             fingerprint, notBefore, notAfter, keyAlgorithm, signingLevel, status, notes, createdBy)
          VALUES
            (@staffName, @staffEmail, @staffRole, @department, @certSource, @externalProvider,
             @certPem, @certDerUrl, @privateKeyUrl, @serialNumber, @subjectDN, @issuerDN,
             @fingerprint, @notBefore, @notAfter, @keyAlgorithm, @signingLevel, @status, @notes, @createdBy)
        `);

      await logInfo("staffSeedEngine", `Issued certificate for ${staff.staffName} (Level ${staff.signingLevel})`);
      console.log(`[StaffSeed] Issued certificate for ${staff.staffName} (Level ${staff.signingLevel})`);
    } catch (err) {
      await logError({ severity: "error", source: "staffSeedEngine", message: `Failed to issue certificate for ${staff.staffName}`, error: err, context: { staffEmail: staff.staffEmail, signingLevel: staff.signingLevel } });
      console.error(`[StaffSeed] Failed to issue certificate for ${staff.staffName}:`, err);
    }
  }

  // ── 2. Seed default signing rules if table is empty ──
  try {
    const count = await pool.request()
      .query("SELECT COUNT(*) AS cnt FROM signing_rules");
    const existing = count.recordset[0]?.cnt ?? 0;

    if (existing > 0) {
      await logInfo("staffSeedEngine", `Signing rules already seeded (${existing} rules) — skipping`);
      return;
    }

    for (const rule of DEFAULT_RULES) {
      await pool.request()
        .input("ruleName",       sql.NVarChar(256), rule.ruleName)
        .input("description",    sql.NVarChar(sql.MAX), rule.description)
        .input("procurementType",sql.NVarChar(sql.MAX), rule.procurementType)
        .input("amountMin",      sql.Decimal(18, 2), rule.amountMin)
        .input("amountMax",      sql.Decimal(18, 2), rule.amountMax)
        .input("currency",       sql.NVarChar(8), rule.currency)
        .input("requiredLevel",  sql.Int, rule.requiredLevel)
        .input("requireCoSign",  sql.Bit, rule.requireCoSign)
        .input("coSignLevels",   sql.NVarChar(64), rule.coSignLevels)
        .input("signingOrder",   sql.NVarChar(32), rule.signingOrder)
        .input("isActive",       sql.Bit, 1)
        .input("sortOrder",      sql.Int, rule.sortOrder)
        .input("createdBy",      sql.Int, 0)
        .query(`
          INSERT INTO signing_rules
            (ruleName, description, procurementType, amountMin, amountMax, currency,
             requiredLevel, requireCoSign, coSignLevels, signingOrder, isActive, sortOrder, createdBy)
          VALUES
            (@ruleName, @description, @procurementType, @amountMin, @amountMax, @currency,
             @requiredLevel, @requireCoSign, @coSignLevels, @signingOrder, @isActive, @sortOrder, @createdBy)
        `);
    }
    await logInfo("staffSeedEngine", `Seeded ${DEFAULT_RULES.length} default signing rules (QAR thresholds)`);
    console.log(`[StaffSeed] Seeded ${DEFAULT_RULES.length} default signing rules`);
  } catch (err) {
    await logError({ severity: "critical", source: "staffSeedEngine", message: "Failed to seed signing rules", error: err });
    console.error("[StaffSeed] Failed to seed signing rules:", err);
  }
}
