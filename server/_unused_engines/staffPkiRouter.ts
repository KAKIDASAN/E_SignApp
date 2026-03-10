/**
 * staffPkiRouter.ts
 * tRPC router for Staff PKI Management module.
 * All procedures operate on pki_staff and pki_certificates tables only.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure } from "./_core/trpc.js";
import {
  ensureStaffPkiTables,
  seedStaffTable,
  getStaffList,
  getStaffStats,
  generateStaffCertificate,
  storeCertificate,
  getStaffP12,
  revokeStaffCertificate,
} from "./staffPkiEngine.js";
import { getPool } from "./db.js";
import { getCAVaultKey } from "./vaultEngine.js";

// ── One-time table init guard ────────────────────────────────────────────────
let _tablesReady = false;
async function ensureTablesOnce(): Promise<void> {
  if (_tablesReady) return;
  await ensureStaffPkiTables();
  _tablesReady = true;
}

// ── Background provisioning job state ────────────────────────────────────────
interface ProvisioningJob {
  running: boolean;
  total: number;
  provisioned: number;
  failed: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  error: string | null;
}

const provisioningJob: ProvisioningJob = {
  running: false,
  total: 0,
  provisioned: 0,
  failed: 0,
  startedAt: null,
  finishedAt: null,
  error: null,
};

// Abort flag — set to true to stop the loop after the current batch item
let _abortProvisioning = false;

async function runProvisioningJob(): Promise<void> {
  if (provisioningJob.running) return; // already running
  provisioningJob.running = true;
  provisioningJob.provisioned = 0;
  provisioningJob.failed = 0;
  provisioningJob.startedAt = new Date();
  provisioningJob.finishedAt = null;
  provisioningJob.error = null;

  try {
    const pool = await getPool();

    // Count total pending
    const countResult = await pool.request().query(
      `SELECT COUNT(*) AS cnt FROM pki_staff WHERE pki_status = 'pending'`
    );
    provisioningJob.total = countResult.recordset[0].cnt;

    // Get CA cert/key from vault (is_ca_key = 1)
    let caCertPem: string | undefined;
    let caKeyPem: string | undefined;
    try {
      const caEntry = await getCAVaultKey();
      if (caEntry) {
        caKeyPem = caEntry.privateKeyPem;
        caCertPem = caEntry.certPem;
      }
    } catch (e: any) {
      console.warn('[StaffPKI] Could not load CA key from vault:', e?.message);
      /* self-signed fallback — provisioning continues without CA signing */
    }

    // Process in batches of 50
    while (true) {
      const batchResult = await pool.request().query(`
        SELECT TOP 50 staff_id, first_name, last_name, email,
          department, job_title, signer_role_title,
          address_line1, address_line2, city, postal_code, state_province, country_region
        FROM pki_staff
        WHERE pki_status = 'pending'
        ORDER BY id
      `);
      if (batchResult.recordset.length === 0) break;

      for (const staff of batchResult.recordset) {
        try {
          const fullName = `${staff.first_name} ${staff.last_name}`;
          const pkiResult = await generateStaffCertificate(
            staff.staff_id, staff.email, fullName, caCertPem, caKeyPem,
            {
              signerRoleTitle: staff.signer_role_title || staff.job_title,
              addressLine1: staff.address_line1,
              addressLine2: staff.address_line2,
              city: staff.city,
              postalCode: staff.postal_code,
              stateProvince: staff.state_province,
              countryRegion: staff.country_region,
              department: staff.department,
              organization: "PIH Qatar",
            }
          );
          await storeCertificate(pkiResult);
          provisioningJob.provisioned++;
        } catch {
          provisioningJob.failed++;
        }
      }
    }
  } catch (err: any) {
    provisioningJob.error = err?.message || "Unknown error";
  } finally {
    provisioningJob.running = false;
    provisioningJob.finishedAt = new Date();
  }
}

export const staffPkiRouter = router({

  // ── Initialize tables ──────────────────────────────────────────────────────
  initTables: protectedProcedure.mutation(async () => {
    await ensureStaffPkiTables();
    return { success: true, message: "Tables pki_staff and pki_certificates are ready." };
  }),

  // ── Seed 500 staff ─────────────────────────────────────────────────────────
  seed: protectedProcedure.mutation(async () => {
    await ensureStaffPkiTables();
    const result = await seedStaffTable();
    return { success: true, ...result };
  }),

  // ── List staff with pagination, search, filter ─────────────────────────────
  list: publicProcedure
    .input(z.object({
      page:       z.number().min(1).default(1),
      pageSize:   z.number().min(1).max(1000).default(50),
      search:     z.string().optional(),
      department: z.string().optional(),
      pkiStatus:  z.string().optional(),
    }))
    .query(async ({ input }) => {
      await ensureTablesOnce();
      return getStaffList(input);
    }),

  // ── Stats ──────────────────────────────────────────────────────────────────
  stats: publicProcedure.query(async () => {
    await ensureTablesOnce();
    return getStaffStats();
  }),

  // ── Provision single staff member ──────────────────────────────────────────
  provision: protectedProcedure
    .input(z.object({ staffId: z.string() }))
    .mutation(async ({ input }) => {
      const pool = await getPool();

      const staffResult = await pool.request()
        .input("staff_id", input.staffId)
        .query("SELECT * FROM pki_staff WHERE staff_id = @staff_id");

      if (staffResult.recordset.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Staff member not found." });
      }

      const staff = staffResult.recordset[0];
      const fullName = `${staff.first_name} ${staff.last_name}`;

      // Get CA cert/key from vault (is_ca_key = 1)
      let caCertPem: string | undefined;
      let caKeyPem: string | undefined;
      try {
        const caEntry = await getCAVaultKey();
        if (caEntry) {
          caKeyPem = caEntry.privateKeyPem;
          caCertPem = caEntry.certPem;
        }
      } catch {
        // No CA key in vault — use self-signed
      }

      // Fetch full staff record for signing info
      const fullStaffResult = await pool.request()
        .input("sid", input.staffId)
        .query(`SELECT department, job_title, signer_role_title,
          address_line1, address_line2, city, postal_code, state_province, country_region
          FROM pki_staff WHERE staff_id = @sid`);
      const si = fullStaffResult.recordset[0] ?? {};

      const pkiResult = await generateStaffCertificate(
        input.staffId,
        staff.email,
        fullName,
        caCertPem,
        caKeyPem,
        {
          signerRoleTitle: si.signer_role_title || si.job_title,
          addressLine1: si.address_line1,
          addressLine2: si.address_line2,
          city: si.city,
          postalCode: si.postal_code,
          stateProvince: si.state_province,
          countryRegion: si.country_region,
          department: si.department,
          organization: "PIH Qatar",
        }
      );

      await storeCertificate(pkiResult);

      return {
        success: true,
        staffId: input.staffId,
        certSerial: pkiResult.certSerial,
        fingerprint: pkiResult.fingerprint,
        notBefore: pkiResult.notBefore,
        notAfter: pkiResult.notAfter,
      };
    }),

  // ── Start background provisioning job (returns immediately) ─────────────────
  startProvisioning: protectedProcedure.mutation(async () => {
    await ensureStaffPkiTables();
    if (provisioningJob.running) {
      return { success: true, message: "Provisioning already running.", alreadyRunning: true };
    }
    // Fire and forget — runs entirely on the server, no browser needed
    runProvisioningJob().catch(console.error);
    return { success: true, message: "Provisioning started in background.", alreadyRunning: false };
  }),

  // ── Poll provisioning job status ──────────────────────────────────────────
  provisioningStatus: publicProcedure.query(() => {
    return {
      running:     provisioningJob.running,
      total:       provisioningJob.total,
      provisioned: provisioningJob.provisioned,
      failed:      provisioningJob.failed,
      startedAt:   provisioningJob.startedAt,
      finishedAt:  provisioningJob.finishedAt,
      error:       provisioningJob.error,
    };
  }),

  // ── Download .p12 bundle (returns base64-encoded binary) ──────────────────
  downloadP12: protectedProcedure
    .input(z.object({ staffId: z.string() }))
    .mutation(async ({ input }) => {
      const result = await getStaffP12(input.staffId);

      if (!result) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No active .p12 certificate found for this staff member. Please provision first.",
        });
      }

      return {
        success: true,
        staffId: input.staffId,
        p12Base64: result.p12Buffer.toString("base64"),
        p12Password: result.p12Password,
        filename: `${input.staffId}-certificate.p12`,
      };
    }),

  // ── Revoke certificate ─────────────────────────────────────────────────────
  revoke: protectedProcedure
    .input(z.object({
      staffId: z.string(),
      reason:  z.string().default("Key compromise"),
    }))
    .mutation(async ({ input }) => {
      await revokeStaffCertificate(input.staffId, input.reason);
      return { success: true, staffId: input.staffId };
    }),

  // ── Get departments list ───────────────────────────────────────────────────
  departments: publicProcedure.query(async () => {
    await ensureStaffPkiTables();
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT DISTINCT department FROM pki_staff ORDER BY department
    `);
    return result.recordset.map((r: any) => r.department as string);
  }),

  // ── CA Key Access Log ──────────────────────────────────────────────────────
  caKeyAccessLog: protectedProcedure
    .input(z.object({
      page:       z.number().int().min(1).default(1),
      pageSize:   z.number().int().min(1).max(200).default(50),
      status:     z.enum(['all', 'success', 'failed']).default('all'),
      reason:     z.string().optional(),
      accessedBy: z.string().optional(),
      dateFrom:   z.string().optional(),
      dateTo:     z.string().optional(),
    }))
    .query(async ({ input }) => {
      const pool = await getPool();
      const offset = (input.page - 1) * input.pageSize;

      let where = `WHERE resource_type = 'pki_pk_certificate'`;
      if (input.status === 'success')  where += ` AND action = 'CA_KEY_DECRYPTED'`;
      if (input.status === 'failed')   where += ` AND action = 'CA_KEY_DECRYPT_FAILED'`;
      if (input.status === 'all')      where += ` AND action IN ('CA_KEY_DECRYPTED','CA_KEY_DECRYPT_FAILED')`;
      if (input.accessedBy) where += ` AND user_email LIKE '%${input.accessedBy.replace(/'/g, "''")}%'`;
      if (input.reason)     where += ` AND details LIKE '%${input.reason.replace(/'/g, "''")}%'`;
      if (input.dateFrom)   where += ` AND createdAt >= '${input.dateFrom}'`;
      if (input.dateTo)     where += ` AND createdAt <= '${input.dateTo} 23:59:59'`;

      const countResult = await pool.request().query(
        `SELECT COUNT(*) AS total FROM audit_logs ${where}`
      );
      const total = countResult.recordset[0].total as number;

      const rows = await pool.request().query(`
        SELECT id, user_email, user_name, action, resource_id, details, createdAt
        FROM audit_logs
        ${where}
        ORDER BY createdAt DESC
        OFFSET ${offset} ROWS FETCH NEXT ${input.pageSize} ROWS ONLY
      `);

      // Parse details JSON for each row
      const entries = rows.recordset.map((r: any) => {
        let parsed: any = {};
        try { parsed = JSON.parse(r.details || '{}'); } catch {}
        return {
          id:          r.id as number,
          accessedBy:  r.user_email as string,
          userName:    r.user_name as string,
          action:      r.action as string,
          success:     r.action === 'CA_KEY_DECRYPTED',
          keyId:       r.resource_id as string,
          reason:      parsed.reason ?? '',
          error:       parsed.error ?? null,
          accessedAt:  r.createdAt as Date,
        };
      });

      // Stats
      const statsResult = await pool.request().query(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN action = 'CA_KEY_DECRYPTED' THEN 1 ELSE 0 END) AS successes,
          SUM(CASE WHEN action = 'CA_KEY_DECRYPT_FAILED' THEN 1 ELSE 0 END) AS failures,
          MAX(createdAt) AS lastAccess
        FROM audit_logs
        WHERE resource_type = 'pki_pk_certificate'
          AND action IN ('CA_KEY_DECRYPTED','CA_KEY_DECRYPT_FAILED')
      `);
      const stats = statsResult.recordset[0];

      return {
        entries,
        total,
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(total / input.pageSize),
        stats: {
          total:     stats.total as number,
          successes: stats.successes as number,
          failures:  stats.failures as number,
          lastAccess: stats.lastAccess as Date | null,
        },
      };
    }),

  // ── Active CA Key Info ─────────────────────────────────────────────────────
  caKeyInfo: protectedProcedure.query(async () => {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT id, key_id, key_name, algorithm, version, status,
             subject_dn, fingerprint, access_count,
             last_accessed_at, last_accessed_by, last_access_reason,
             created_at, expires_at, description
      FROM pki_pk_certificate
      WHERE key_type = 'CA_PRIVATE' AND status = 'active'
      ORDER BY version DESC
    `);
    if (!result.recordset.length) return null;
    const r = result.recordset[0];
    return {
      id:              r.id as number,
      keyId:           r.key_id as string,
      keyName:         r.key_name as string,
      algorithm:       r.algorithm as string,
      version:         r.version as number,
      status:          r.status as string,
      subjectDn:       r.subject_dn as string,
      fingerprint:     r.fingerprint as string,
      accessCount:     r.access_count as number,
      lastAccessedAt:  r.last_accessed_at as Date | null,
      lastAccessedBy:  r.last_accessed_by as string | null,
      lastAccessReason: r.last_access_reason as string | null,
      createdAt:       r.created_at as Date,
      expiresAt:       r.expires_at as Date | null,
      description:     r.description as string | null,
    };
  }),

  // ── Export full bundle: staff PFX + CA .cer + PowerShell install script ──────
  exportBundle: protectedProcedure
    .input(z.object({ staffId: z.string() }))
    .mutation(async ({ input }) => {
      await ensureTablesOnce();

      // 1. Get the staff P12 bundle
      const p12Result = await getStaffP12(input.staffId);
      if (!p12Result) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No active .p12 certificate found for this staff member. Please provision first.",
        });
      }

      const pfxBase64 = p12Result.p12Buffer.toString("base64");
      const pfxPassword = p12Result.p12Password;
      const pfxFileName = `${input.staffId}-certificate.pfx`;

      // 2. Parse cert subject for PS1 script
      let certSubject = input.staffId;
      try {
        const forge = await import("node-forge");
        const p12Asn1 = forge.default.asn1.fromDer(p12Result.p12Buffer.toString("binary"));
        const p12 = forge.default.pkcs12.pkcs12FromAsn1(p12Asn1, pfxPassword);
        const certBags = p12.getBags({ bagType: forge.default.pki.oids.certBag });
        const bags = certBags[forge.default.pki.oids.certBag];
        if (bags && bags.length > 0 && bags[0].cert) {
          const cert = bags[0].cert!;
          certSubject = cert.subject.attributes.map((a: any) => `${a.shortName}=${a.value}`).join(", ");
        }
      } catch { /* use staffId as fallback */ }

      // 3. Get CA cert from vault (is_ca_key = 1)
      let caCerBase64: string | null = null;
      let caCerFileName: string | null = null;
      let caSubjectDn: string | null = null;
      try {
        const caEntry = await getCAVaultKey();
        if (caEntry?.certPem) {
          const forge = await import("node-forge");
          const caCert = forge.default.pki.certificateFromPem(caEntry.certPem);
          const derBytes = forge.default.asn1.toDer(forge.default.pki.certificateToAsn1(caCert)).getBytes();
          caCerBase64 = Buffer.from(derBytes, "binary").toString("base64");
          caCerFileName = "PIH-Qatar-CA.cer";
          caSubjectDn = caEntry.subjectDn ?? "PIH Qatar Internal CA";
        }
      } catch { /* CA cert is optional */ }

      // 4. Fetch Word Sign dialog fields from pki_staff
      const pool = await getPool();
      const staffRow = await pool.request()
        .input('staff_id', input.staffId)
        .query(`SELECT commitment_type, purpose_for_signing, signer_role_title, first_name, last_name
                FROM pki_staff WHERE staff_id = @staff_id`);
      const staffData = staffRow.recordset[0];
      const commitmentType = staffData?.commitment_type ?? 'Approved this document';
      const purposeForSigning = staffData?.purpose_for_signing ?? 'Official document authorization - PIH Qatar';
      const fullName = staffData ? `${staffData.first_name} ${staffData.last_name}` : undefined;

      // 5. Build BAT launcher (self-contained, embeds PFX+CA as base64)
      const { buildBatLauncher } = await import("./wordExportEngine.js");

      // Extract staff display name (CN= part) for the BAT file comment
      const staffDisplayName = certSubject.split(",")[0].replace("CN=", "").trim() || input.staffId;
      const batScript = buildBatLauncher({
        staffName: staffDisplayName,
        pfxBase64,
        pfxPassword,
        pfxFileName,
        caCerBase64: caCerBase64 ?? undefined,
        certSubject,
        caSubjectDn: caSubjectDn ?? undefined,
        commitmentType,
        purposeForSigning,
        signingAs: fullName ?? staffDisplayName,
      });

      return {
        pfxBase64,
        pfxFileName,
        pfxPassword,
        caCerBase64,
        caCerFileName,
        caSubjectDn,
        batScript,
        certSubject,
        commitmentType,
        purposeForSigning,
      };
    }),

  // ── Update signing info fields for a staff member ─────────────────────────
  updateSigningInfo: protectedProcedure
    .input(z.object({
      staffId:            z.string(),
      signerRoleTitle:    z.string().optional(),
      addressLine1:       z.string().optional(),
      addressLine2:       z.string().optional(),
      city:               z.string().optional(),
      postalCode:         z.string().optional(),
      stateProvince:      z.string().optional(),
      countryRegion:      z.string().optional(),
      commitmentType:     z.string().optional(),
      purposeForSigning:  z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const pool = await getPool();
      await pool.request()
        .input('staff_id',           input.staffId)
        .input('signer_role_title',  input.signerRoleTitle ?? null)
        .input('address_line1',      input.addressLine1 ?? null)
        .input('address_line2',      input.addressLine2 ?? null)
        .input('city',               input.city ?? null)
        .input('postal_code',        input.postalCode ?? null)
        .input('state_province',     input.stateProvince ?? null)
        .input('country_region',     input.countryRegion ?? null)
        .input('commitment_type',    input.commitmentType ?? null)
        .input('purpose_for_signing',input.purposeForSigning ?? null)
        .query(`
          UPDATE pki_staff SET
            signer_role_title  = @signer_role_title,
            address_line1      = @address_line1,
            address_line2      = @address_line2,
            city               = @city,
            postal_code        = @postal_code,
            state_province     = @state_province,
            country_region     = @country_region,
            commitment_type    = COALESCE(@commitment_type, commitment_type),
            purpose_for_signing= COALESCE(@purpose_for_signing, purpose_for_signing)
          WHERE staff_id = @staff_id
        `);
      // Invalidate cache
      const { invalidateStaffCache } = await import('./staffPkiEngine.js');
      invalidateStaffCache();
      return { success: true };
    }),
});
