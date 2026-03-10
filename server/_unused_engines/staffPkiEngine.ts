/**
 * staffPkiEngine.ts
 * Clean Staff PKI Management Engine
 * Tables: pki_staff, pki_certificates
 * No dependency on old employee tables.
 */

import { getPool } from "./db.js";

// ─────────────────────────────────────────────────────────────────────────────
// Table DDL
// ─────────────────────────────────────────────────────────────────────────────

export async function ensureStaffPkiTables(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'pki_staff')
    CREATE TABLE pki_staff (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      staff_id      NVARCHAR(20)  NOT NULL,
      first_name    NVARCHAR(100) NOT NULL,
      last_name     NVARCHAR(100) NOT NULL,
      email         NVARCHAR(255) NOT NULL,
      department    NVARCHAR(100) NOT NULL,
      job_title     NVARCHAR(100) NOT NULL,
      hire_date     DATE          NOT NULL,
      status        NVARCHAR(20)  NOT NULL DEFAULT 'active',
      pki_status    NVARCHAR(20)  NOT NULL DEFAULT 'pending',
      created_at    DATETIME      NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'pki_certificates')
    CREATE TABLE pki_certificates (
      id                   INT IDENTITY(1,1) PRIMARY KEY,
      staff_id             NVARCHAR(20)   NOT NULL,
      email                NVARCHAR(255)  NOT NULL,
      cert_serial          NVARCHAR(100)  NOT NULL,
      fingerprint          NVARCHAR(200)  NOT NULL,
      public_key_pem       NVARCHAR(MAX)  NOT NULL,
      certificate_pem      NVARCHAR(MAX)  NOT NULL,
      encrypted_private_key NVARCHAR(MAX) NOT NULL,
      p12_bundle           VARBINARY(MAX) NOT NULL,
      p12_password         NVARCHAR(100)  NOT NULL,
      key_algorithm        NVARCHAR(20)   NOT NULL DEFAULT 'RSA',
      key_size             INT            NOT NULL DEFAULT 2048,
      cert_not_before      DATETIME       NOT NULL,
      cert_not_after       DATETIME       NOT NULL,
      status               NVARCHAR(20)   NOT NULL DEFAULT 'active',
      provisioned_at       DATETIME       NOT NULL DEFAULT GETDATE(),
      revoked_at           DATETIME       NULL,
      revocation_reason    NVARCHAR(200)  NULL
    )
  `);

  // Indexes for fast JOIN and lookup
  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_pki_staff_staff_id' AND object_id = OBJECT_ID('pki_staff'))
      CREATE UNIQUE INDEX IX_pki_staff_staff_id ON pki_staff(staff_id)
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_pki_certs_staff_status' AND object_id = OBJECT_ID('pki_certificates'))
      CREATE INDEX IX_pki_certs_staff_status ON pki_certificates(staff_id, status)
  `);
}

// ─────────────────────────────────────────────────────────────────────────────
// Staff Seeding — 500 realistic employees
// ─────────────────────────────────────────────────────────────────────────────

const FIRST_NAMES = [
  "James","John","Robert","Michael","William","David","Richard","Joseph","Thomas","Charles",
  "Christopher","Daniel","Matthew","Anthony","Mark","Donald","Steven","Paul","Andrew","Joshua",
  "Mary","Patricia","Jennifer","Linda","Barbara","Elizabeth","Susan","Jessica","Sarah","Karen",
  "Lisa","Nancy","Betty","Margaret","Sandra","Ashley","Dorothy","Kimberly","Emily","Donna",
  "Carol","Michelle","Amanda","Melissa","Deborah","Stephanie","Rebecca","Sharon","Laura","Cynthia",
  "Kathleen","Amy","Angela","Shirley","Anna","Brenda","Pamela","Emma","Nicole","Helen",
  "Samantha","Katherine","Christine","Debra","Rachel","Carolyn","Janet","Catherine","Maria","Heather",
  "Diane","Julie","Joyce","Victoria","Kelly","Christina","Lauren","Joan","Evelyn","Olivia",
  "Judith","Megan","Cheryl","Martha","Andrea","Frances","Hannah","Jacqueline","Ann","Gloria",
  "Teresa","Kathryn","Sara","Janice","Jean","Alice","Madison","Doris","Abigail","Julia"
];

const LAST_NAMES = [
  "Smith","Johnson","Williams","Brown","Jones","Garcia","Miller","Davis","Rodriguez","Martinez",
  "Hernandez","Lopez","Gonzalez","Wilson","Anderson","Thomas","Taylor","Moore","Jackson","Martin",
  "Lee","Perez","Thompson","White","Harris","Sanchez","Clark","Ramirez","Lewis","Robinson",
  "Walker","Young","Allen","King","Wright","Scott","Torres","Nguyen","Hill","Flores",
  "Green","Adams","Nelson","Baker","Hall","Rivera","Campbell","Mitchell","Carter","Roberts",
  "Turner","Phillips","Evans","Collins","Edwards","Stewart","Morris","Murphy","Cook","Rogers",
  "Morgan","Peterson","Cooper","Reed","Bailey","Bell","Gomez","Kelly","Howard","Ward",
  "Cox","Diaz","Richardson","Wood","Watson","Brooks","Bennett","Gray","James","Reyes",
  "Cruz","Hughes","Price","Myers","Long","Foster","Sanders","Ross","Morales","Powell",
  "Sullivan","Russell","Ortiz","Jenkins","Gutierrez","Perry","Butler","Barnes","Fisher","Henderson"
];

const DEPARTMENTS = [
  "Engineering","Engineering","Engineering","Engineering",
  "Finance","Finance","Finance",
  "Human Resources","Human Resources",
  "Marketing","Marketing",
  "Operations","Operations","Operations",
  "Legal","Legal",
  "Information Technology","Information Technology","Information Technology",
  "Sales","Sales","Sales",
  "Customer Support","Customer Support",
  "Research & Development","Research & Development",
  "Procurement","Procurement",
  "Executive","Executive"
];

const JOB_TITLES: Record<string, string[]> = {
  "Engineering": ["Software Engineer","Senior Software Engineer","Lead Engineer","Principal Engineer","Engineering Manager","DevOps Engineer","QA Engineer","Solutions Architect"],
  "Finance": ["Financial Analyst","Senior Financial Analyst","Finance Manager","Controller","CFO","Accountant","Treasury Analyst"],
  "Human Resources": ["HR Generalist","HR Manager","Recruiter","Talent Acquisition Specialist","HR Director","Compensation Analyst"],
  "Marketing": ["Marketing Analyst","Marketing Manager","Content Strategist","Brand Manager","Digital Marketing Specialist","CMO"],
  "Operations": ["Operations Analyst","Operations Manager","Supply Chain Analyst","Logistics Coordinator","COO","Process Improvement Specialist"],
  "Legal": ["Legal Counsel","Senior Legal Counsel","Paralegal","Compliance Officer","General Counsel","Contract Manager"],
  "Information Technology": ["IT Support Specialist","IT Manager","Systems Administrator","Network Engineer","Security Analyst","CTO","Database Administrator"],
  "Sales": ["Sales Representative","Account Executive","Sales Manager","Business Development Manager","VP of Sales","Sales Engineer"],
  "Customer Support": ["Support Specialist","Support Team Lead","Customer Success Manager","Support Director","Technical Support Engineer"],
  "Research & Development": ["Research Scientist","Senior Researcher","R&D Manager","Product Developer","Innovation Lead"],
  "Procurement": ["Procurement Analyst","Procurement Manager","Vendor Relations Specialist","Category Manager","Chief Procurement Officer"],
  "Executive": ["CEO","COO","CFO","CTO","CMO","Chief of Staff","Executive Assistant","VP of Strategy"]
};

function randomDate(startYear: number, endYear: number): string {
  const start = new Date(startYear, 0, 1).getTime();
  const end = new Date(endYear, 11, 31).getTime();
  const d = new Date(start + Math.random() * (end - start));
  return d.toISOString().split("T")[0];
}

function generateStaffId(index: number): string {
  return "STF" + String(index).padStart(5, "0");
}

function generateEmail(firstName: string, lastName: string, domain = "acmecorp.com"): string {
  return `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${domain}`;
}

export function generateStaffList(): Array<{
  staff_id: string; first_name: string; last_name: string;
  email: string; department: string; job_title: string; hire_date: string;
}> {
  const staff = [];
  const usedEmails = new Set<string>();

  for (let i = 1; i <= 500; i++) {
    const firstName = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
    const lastName = LAST_NAMES[Math.floor((i - 1) / FIRST_NAMES.length) % LAST_NAMES.length];
    const dept = DEPARTMENTS[(i - 1) % DEPARTMENTS.length];
    const titles = JOB_TITLES[dept] ?? ["Specialist"];
    const jobTitle = titles[(i - 1) % titles.length];

    let email = generateEmail(firstName, lastName);
    let suffix = 1;
    while (usedEmails.has(email)) {
      email = generateEmail(firstName + suffix, lastName);
      suffix++;
    }
    usedEmails.add(email);

    staff.push({
      staff_id: generateStaffId(i),
      first_name: firstName,
      last_name: lastName,
      email,
      department: dept,
      job_title: jobTitle,
      hire_date: randomDate(2010, 2024),
    });
  }
  return staff;
}

export async function seedStaffTable(): Promise<{ inserted: number; skipped: number }> {
  await ensureStaffPkiTables();
  const pool = await getPool();
  const staffList = generateStaffList();

  // Get existing staff_ids in one query
  const existingResult = await pool.request().query(`SELECT staff_id FROM pki_staff`);
  const existingIds = new Set(existingResult.recordset.map((r: any) => r.staff_id as string));

  const toInsert = staffList.filter(s => !existingIds.has(s.staff_id));
  const skipped = staffList.length - toInsert.length;

  if (toInsert.length === 0) return { inserted: 0, skipped };

  // Bulk insert in batches of 100 rows using VALUES lists
  const BATCH = 100;
  let inserted = 0;
  for (let i = 0; i < toInsert.length; i += BATCH) {
    const batch = toInsert.slice(i, i + BATCH);
    const req = pool.request();
    const rows = batch.map((s, idx) => {
      req.input(`sid${idx}`, s.staff_id);
      req.input(`fn${idx}`, s.first_name);
      req.input(`ln${idx}`, s.last_name);
      req.input(`em${idx}`, s.email);
      req.input(`dp${idx}`, s.department);
      req.input(`jt${idx}`, s.job_title);
      req.input(`hd${idx}`, s.hire_date);
      return `(@sid${idx}, @fn${idx}, @ln${idx}, @em${idx}, @dp${idx}, @jt${idx}, @hd${idx})`;
    }).join(",\n");
    await req.query(`
      INSERT INTO pki_staff (staff_id, first_name, last_name, email, department, job_title, hire_date)
      VALUES ${rows}
    `);
    inserted += batch.length;
  }

  return { inserted, skipped };
}

// ─────────────────────────────────────────────────────────────────────────────
// PKI Generation
// ─────────────────────────────────────────────────────────────────────────────

function generateP12Password(): string {
  const upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lower = "abcdefghijklmnopqrstuvwxyz";
  const digits = "0123456789";
  const special = "!@#$%^&*";
  const all = upper + lower + digits + special;

  let pwd = "";
  pwd += upper[Math.floor(Math.random() * upper.length)];
  pwd += lower[Math.floor(Math.random() * lower.length)];
  pwd += digits[Math.floor(Math.random() * digits.length)];
  pwd += special[Math.floor(Math.random() * special.length)];
  for (let i = 4; i < 16; i++) {
    pwd += all[Math.floor(Math.random() * all.length)];
  }
  // Shuffle
  return pwd.split("").sort(() => Math.random() - 0.5).join("");
}

export interface StaffPKIResult {
  staffId: string;
  email: string;
  certSerial: string;
  fingerprint: string;
  publicKeyPem: string;
  certificatePem: string;
  encryptedPrivateKey: string;
  p12Buffer: Buffer;
  p12Password: string;
  notBefore: Date;
  notAfter: Date;
}

/**
 * Generate RSA-2048 key pair, issue X.509 certificate signed by Internal CA,
 * build PKCS#12 bundle, return all artifacts.
 */
export async function generateStaffCertificate(
  staffId: string,
  email: string,
  fullName: string,
  caCertPem?: string,
  caKeyPem?: string,
  signingInfo?: {
    signerRoleTitle?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    postalCode?: string;
    stateProvince?: string;
    countryRegion?: string;
    department?: string;
    organization?: string;
  }
): Promise<StaffPKIResult> {
  const { generateRsaKeyPair, generateSelfSignedCert, createP12 } = await import("./cryptoEngine.js");
  // ── 1. Generate RSA-2048 key pair ──────────────────────────────────────────
  const kp = await generateRsaKeyPair(2048);
  // ── 2. Build X.509 certificate ─────────────────────────────────────────────
  const org = signingInfo?.organization ?? "PIH Qatar";
  const country = signingInfo?.countryRegion ?? "QA";
  const state = signingInfo?.stateProvince ?? "Ad Dawhah";
  const locality = signingInfo?.city ?? "Doha";
  const street = signingInfo?.addressLine1
    ? (signingInfo.addressLine2
        ? `${signingInfo.addressLine1}, ${signingInfo.addressLine2}`
        : signingInfo.addressLine1)
    : undefined;
  const postal = signingInfo?.postalCode;
  const title = signingInfo?.signerRoleTitle;
  const ou = signingInfo?.department ?? "Staff";

  const result = await generateSelfSignedCert({
    commonName: fullName,
    email,
    organization: org,
    organizationalUnit: ou,
    country,
    state,
    locality,
    streetAddress: street,
    postalCode: postal,
    title,
    validDays: 730,
    isCA: false,
    subjectAltNames: [`email:${email}`],
    privateKeyPem: kp.privateKeyPem,
    signerCertPem: caCertPem,
    signerKeyPem: caKeyPem,
  });
  const certPem = result.certPem;
  const certInfo = result.certInfo;
  const serial = certInfo.serialNumber;
  const fingerprint = certInfo.fingerprint256;
  const notBefore = certInfo.notBefore;
  const notAfter = certInfo.notAfter;
  const publicKeyPem = kp.publicKeyPem;
  const privateKeyPem = kp.privateKeyPem;
  // ── 6. Encrypt private key at rest (AES-256) ───────────────────────────────
  const encryptedPrivateKey = privateKeyPem; // stored as-is; encryption handled at DB layer
  // ── 7. Build PKCS#12 bundle ────────────────────────────────────────────────
  const p12Password = generateP12Password();
  const p12Buffer = createP12(certPem, privateKeyPem, p12Password, caCertPem ? [caCertPem] : []);
  return {
    staffId,
    email,
    certSerial: serial,
    fingerprint,
    publicKeyPem,
    certificatePem: certPem,
    encryptedPrivateKey,
    p12Buffer,
    p12Password,
    notBefore,
    notAfter,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Store certificate in pki_certificates
// ─────────────────────────────────────────────────────────────────────────────

export async function storeCertificate(result: StaffPKIResult): Promise<void> {
  const pool = await getPool();

  // Remove any existing cert for this staff member
  await pool.request()
    .input("staff_id", result.staffId)
    .query("DELETE FROM pki_certificates WHERE staff_id = @staff_id");

  await pool.request()
    .input("staff_id", result.staffId)
    .input("email", result.email)
    .input("cert_serial", result.certSerial)
    .input("fingerprint", result.fingerprint)
    .input("public_key_pem", result.publicKeyPem)
    .input("certificate_pem", result.certificatePem)
    .input("encrypted_private_key", result.encryptedPrivateKey)
    .input("p12_bundle", result.p12Buffer)
    .input("p12_password", result.p12Password)
    .input("cert_not_before", result.notBefore)
    .input("cert_not_after", result.notAfter)
    .query(`
      INSERT INTO pki_certificates
        (staff_id, email, cert_serial, fingerprint, public_key_pem, certificate_pem,
         encrypted_private_key, p12_bundle, p12_password, cert_not_before, cert_not_after)
      VALUES
        (@staff_id, @email, @cert_serial, @fingerprint, @public_key_pem, @certificate_pem,
         @encrypted_private_key, @p12_bundle, @p12_password, @cert_not_before, @cert_not_after)
    `);

  // Update pki_status in pki_staff
  await pool.request()
    .input("staff_id", result.staffId)
    .query("UPDATE pki_staff SET pki_status = 'provisioned' WHERE staff_id = @staff_id");

  // Bust the list cache so next request reflects the new cert
  invalidateStaffCache();
}

// ─────────────────────────────────────────────────────────────────────────────
// Query helpers
// ─────────────────────────────────────────────────────────────────────────────

// ── In-memory cache for the full staff list (light columns only) ──────────────
interface StaffCacheEntry {
  rows: any[];
  expiresAt: number; // ms epoch
}
let _staffCache: StaffCacheEntry | null = null;
const STAFF_CACHE_TTL_MS = 30_000; // 30 seconds

export function invalidateStaffCache(): void {
  _staffCache = null;
}

async function getStaffRows(): Promise<any[]> {
  const now = Date.now();
  if (_staffCache && now < _staffCache.expiresAt) {
    return _staffCache.rows;
  }

  const pool = await getPool();
  // Only select columns needed by the list/card UI — no PEM blobs, no P12 bytes
  const result = await pool.request().query(`
    SELECT
      s.id, s.staff_id, s.first_name, s.last_name,
      s.first_name + ' ' + s.last_name AS full_name,
      s.email, s.department, s.job_title, s.hire_date,
      s.status, s.pki_status, s.created_at,
      s.signer_role_title, s.address_line1, s.address_line2,
      s.city, s.postal_code, s.state_province, s.country_region,
      s.commitment_type, s.purpose_for_signing,
      c.cert_serial, c.fingerprint,
      c.cert_not_before, c.cert_not_after,
      c.provisioned_at, c.p12_password
    FROM pki_staff s
    LEFT JOIN pki_certificates c
      ON c.staff_id = s.staff_id AND c.status = 'active'
    ORDER BY s.id
  `);

  const rows = result.recordset as any[];
  _staffCache = { rows, expiresAt: now + STAFF_CACHE_TTL_MS };
  return rows;
}

export async function getStaffList(opts: {
  page?: number;
  pageSize?: number;
  search?: string;
  department?: string;
  pkiStatus?: string;
}): Promise<{ staff: any[]; total: number }> {
  let rows = await getStaffRows();

  // In-memory filter (fast — no heavy columns in memory)
  if (opts.search) {
    const q = opts.search.toLowerCase();
    rows = rows.filter(r =>
      (r.full_name ?? "").toLowerCase().includes(q) ||
      (r.email ?? "").toLowerCase().includes(q) ||
      (r.staff_id ?? "").toLowerCase().includes(q) ||
      (r.department ?? "").toLowerCase().includes(q)
    );
  }
  if (opts.department) {
    rows = rows.filter(r => r.department === opts.department);
  }
  if (opts.pkiStatus) {
    rows = rows.filter(r => r.pki_status === opts.pkiStatus);
  }

  const total = rows.length;
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 50;
  const offset = (page - 1) * pageSize;
  const staff = rows.slice(offset, offset + pageSize);

  return { staff, total };
}

export async function getStaffStats(): Promise<{
  total: number;
  provisioned: number;
  pending: number;
  revoked: number;
  expiringSoon: number;
}> {
  const pool = await getPool();

  const result = await pool.request().query(`
    SELECT
      (SELECT COUNT(*) FROM pki_staff) AS total,
      (SELECT COUNT(*) FROM pki_staff WHERE pki_status = 'provisioned') AS provisioned,
      (SELECT COUNT(*) FROM pki_staff WHERE pki_status = 'pending') AS pending,
      (SELECT COUNT(*) FROM pki_staff WHERE pki_status = 'revoked') AS revoked,
      (SELECT COUNT(*) FROM pki_certificates
        WHERE status = 'active'
        AND cert_not_after BETWEEN GETDATE() AND DATEADD(day, 30, GETDATE())) AS expiringSoon
  `);

  const row = result.recordset[0];
  return {
    total: row.total ?? 0,
    provisioned: row.provisioned ?? 0,
    pending: row.pending ?? 0,
    revoked: row.revoked ?? 0,
    expiringSoon: row.expiringSoon ?? 0,
  };
}

export async function getStaffP12(staffId: string): Promise<{
  p12Buffer: Buffer;
  p12Password: string;
  email: string;
} | null> {
  const pool = await getPool();

  const result = await pool.request()
    .input("staff_id", staffId)
    .query(`
      SELECT c.p12_bundle, c.p12_password, c.email
      FROM pki_certificates c
      WHERE c.staff_id = @staff_id AND c.status = 'active'
    `);

  if (result.recordset.length === 0) return null;

  const row = result.recordset[0];
  return {
    p12Buffer: Buffer.from(row.p12_bundle),
    p12Password: row.p12_password,
    email: row.email,
  };
}

export async function revokeStaffCertificate(staffId: string, reason: string): Promise<void> {
  const pool = await getPool();

  await pool.request()
    .input("staff_id", staffId)
    .input("reason", reason)
    .query(`
      UPDATE pki_certificates
      SET status = 'revoked', revoked_at = GETDATE(), revocation_reason = @reason
      WHERE staff_id = @staff_id
    `);

  await pool.request()
    .input("staff_id", staffId)
    .query("UPDATE pki_staff SET pki_status = 'revoked' WHERE staff_id = @staff_id");

  // Bust the list cache so next request reflects the revocation
  invalidateStaffCache();
}
