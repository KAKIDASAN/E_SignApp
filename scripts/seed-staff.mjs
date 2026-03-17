/**
 * Seed script: Department-wise staff members with PKI certificate provisioning
 * Run: node scripts/seed-staff.mjs
 */
import { createConnection } from "mysql2/promise";
import { createHash, createCipheriv, pbkdf2Sync, randomBytes } from "crypto";
import forge from "node-forge";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env manually
try {
  const envFile = readFileSync(join(__dirname, "../.env"), "utf8");
  for (const line of envFile.split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

// ─── Staff data by department ──────────────────────────────────────────────────
const DEPARTMENTS = [
  {
    name: "Executive",
    staff: [
      { firstName: "Ahmed", lastName: "Al-Rashidi", jobTitle: "Chief Executive Officer", email: "ahmed.alrashidi@pihqatar.com" },
      { firstName: "Fatima", lastName: "Al-Mansoori", jobTitle: "Chief Operating Officer", email: "fatima.almansoori@pihqatar.com" },
      { firstName: "Khalid", lastName: "Al-Thani", jobTitle: "Chief Financial Officer", email: "khalid.althani@pihqatar.com" },
      { firstName: "Maryam", lastName: "Hassan", jobTitle: "Chief Technology Officer", email: "maryam.hassan@pihqatar.com" },
      { firstName: "Omar", lastName: "Al-Kuwari", jobTitle: "Chief Legal Officer", email: "omar.alkuwari@pihqatar.com" },
    ],
  },
  {
    name: "Information Technology",
    staff: [
      { firstName: "Ravi", lastName: "Shankar", jobTitle: "IT Director", email: "ravi.shankar@pihqatar.com" },
      { firstName: "Priya", lastName: "Nair", jobTitle: "Senior Software Engineer", email: "priya.nair@pihqatar.com" },
      { firstName: "Mohammed", lastName: "Al-Dosari", jobTitle: "Systems Administrator", email: "mohammed.aldosari@pihqatar.com" },
      { firstName: "Ananya", lastName: "Krishnan", jobTitle: "DevOps Engineer", email: "ananya.krishnan@pihqatar.com" },
      { firstName: "Tariq", lastName: "Al-Emadi", jobTitle: "Cybersecurity Analyst", email: "tariq.alemadi@pihqatar.com" },
      { firstName: "Sunita", lastName: "Patel", jobTitle: "Database Administrator", email: "sunita.patel@pihqatar.com" },
    ],
  },
  {
    name: "Finance",
    staff: [
      { firstName: "Nadia", lastName: "Al-Sulaiti", jobTitle: "Finance Director", email: "nadia.alsulaiti@pihqatar.com" },
      { firstName: "Rajesh", lastName: "Menon", jobTitle: "Senior Accountant", email: "rajesh.menon@pihqatar.com" },
      { firstName: "Aisha", lastName: "Al-Marri", jobTitle: "Financial Analyst", email: "aisha.almarri@pihqatar.com" },
      { firstName: "Vikram", lastName: "Gupta", jobTitle: "Treasury Manager", email: "vikram.gupta@pihqatar.com" },
      { firstName: "Hessa", lastName: "Al-Naimi", jobTitle: "Accounts Payable Specialist", email: "hessa.alnaimi@pihqatar.com" },
    ],
  },
  {
    name: "Human Resources",
    staff: [
      { firstName: "Sara", lastName: "Al-Hajri", jobTitle: "HR Director", email: "sara.alhajri@pihqatar.com" },
      { firstName: "Deepa", lastName: "Varghese", jobTitle: "HR Business Partner", email: "deepa.varghese@pihqatar.com" },
      { firstName: "Jassim", lastName: "Al-Mohannadi", jobTitle: "Talent Acquisition Manager", email: "jassim.almohannadi@pihqatar.com" },
      { firstName: "Lakshmi", lastName: "Iyer", jobTitle: "Learning & Development Specialist", email: "lakshmi.iyer@pihqatar.com" },
      { firstName: "Noora", lastName: "Al-Ansari", jobTitle: "Compensation & Benefits Analyst", email: "noora.alansari@pihqatar.com" },
    ],
  },
  {
    name: "Legal",
    staff: [
      { firstName: "Hassan", lastName: "Al-Baker", jobTitle: "General Counsel", email: "hassan.albaker@pihqatar.com" },
      { firstName: "Amira", lastName: "Al-Fardan", jobTitle: "Senior Legal Counsel", email: "amira.alfardan@pihqatar.com" },
      { firstName: "Suresh", lastName: "Babu", jobTitle: "Contracts Manager", email: "suresh.babu@pihqatar.com" },
      { firstName: "Layla", lastName: "Al-Khulaifi", jobTitle: "Compliance Officer", email: "layla.alkhulaifi@pihqatar.com" },
      { firstName: "Arjun", lastName: "Sharma", jobTitle: "Legal Analyst", email: "arjun.sharma@pihqatar.com" },
    ],
  },
  {
    name: "Operations",
    staff: [
      { firstName: "Waleed", lastName: "Al-Buainain", jobTitle: "Operations Director", email: "waleed.albuainain@pihqatar.com" },
      { firstName: "Meera", lastName: "Pillai", jobTitle: "Operations Manager", email: "meera.pillai@pihqatar.com" },
      { firstName: "Abdulrahman", lastName: "Al-Jaber", jobTitle: "Supply Chain Manager", email: "abdulrahman.aljaber@pihqatar.com" },
      { firstName: "Kavitha", lastName: "Subramaniam", jobTitle: "Process Improvement Analyst", email: "kavitha.subramaniam@pihqatar.com" },
      { firstName: "Hamad", lastName: "Al-Attiyah", jobTitle: "Facilities Manager", email: "hamad.alattiyah@pihqatar.com" },
      { firstName: "Bindu", lastName: "Nambiar", jobTitle: "Quality Assurance Specialist", email: "bindu.nambiar@pihqatar.com" },
    ],
  },
  {
    name: "Engineering",
    staff: [
      { firstName: "Saad", lastName: "Al-Rumaihi", jobTitle: "Engineering Director", email: "saad.alrumaihi@pihqatar.com" },
      { firstName: "Venkatesh", lastName: "Rao", jobTitle: "Principal Engineer", email: "venkatesh.rao@pihqatar.com" },
      { firstName: "Mariam", lastName: "Al-Shafi", jobTitle: "Mechanical Engineer", email: "mariam.alshafi@pihqatar.com" },
      { firstName: "Kiran", lastName: "Reddy", jobTitle: "Electrical Engineer", email: "kiran.reddy@pihqatar.com" },
      { firstName: "Yousef", lastName: "Al-Obaidly", jobTitle: "Civil Engineer", email: "yousef.alobaidly@pihqatar.com" },
      { firstName: "Smitha", lastName: "George", jobTitle: "Project Engineer", email: "smitha.george@pihqatar.com" },
    ],
  },
  {
    name: "Sales",
    staff: [
      { firstName: "Badr", lastName: "Al-Malki", jobTitle: "Sales Director", email: "badr.almalki@pihqatar.com" },
      { firstName: "Rohit", lastName: "Kapoor", jobTitle: "Senior Account Manager", email: "rohit.kapoor@pihqatar.com" },
      { firstName: "Shaikha", lastName: "Al-Misnad", jobTitle: "Business Development Manager", email: "shaikha.almisnad@pihqatar.com" },
      { firstName: "Arun", lastName: "Kumar", jobTitle: "Sales Executive", email: "arun.kumar@pihqatar.com" },
      { firstName: "Reem", lastName: "Al-Saad", jobTitle: "Key Account Specialist", email: "reem.alsaad@pihqatar.com" },
    ],
  },
  {
    name: "Marketing",
    staff: [
      { firstName: "Dalal", lastName: "Al-Mohannadi", jobTitle: "Marketing Director", email: "dalal.almohannadi@pihqatar.com" },
      { firstName: "Pooja", lastName: "Mehta", jobTitle: "Digital Marketing Manager", email: "pooja.mehta@pihqatar.com" },
      { firstName: "Faisal", lastName: "Al-Qahtani", jobTitle: "Brand Manager", email: "faisal.alqahtani@pihqatar.com" },
      { firstName: "Sneha", lastName: "Joshi", jobTitle: "Content Strategist", email: "sneha.joshi@pihqatar.com" },
      { firstName: "Hind", lastName: "Al-Kuwari", jobTitle: "Marketing Analyst", email: "hind.alkuwari@pihqatar.com" },
    ],
  },
  {
    name: "Security",
    staff: [
      { firstName: "Mansoor", lastName: "Al-Hajri", jobTitle: "Chief Security Officer", email: "mansoor.alhajri@pihqatar.com" },
      { firstName: "Sunil", lastName: "Mathew", jobTitle: "Information Security Manager", email: "sunil.mathew@pihqatar.com" },
      { firstName: "Moza", lastName: "Al-Naimi", jobTitle: "Security Operations Lead", email: "moza.alnaimi@pihqatar.com" },
      { firstName: "Rajiv", lastName: "Pillai", jobTitle: "Penetration Tester", email: "rajiv.pillai@pihqatar.com" },
      { firstName: "Shamma", lastName: "Al-Kuwari", jobTitle: "GRC Analyst", email: "shamma.alkuwari@pihqatar.com" },
    ],
  },
];

// ─── Encrypt private key with AES-256-GCM ─────────────────────────────────────
function encryptPrivateKey(privKeyPem, masterKey) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const derivedKey = pbkdf2Sync(masterKey, salt, 100000, 32, "sha256");
  const cipher = createCipheriv("aes-256-gcm", derivedKey, iv);
  let encrypted = cipher.update(privKeyPem, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag().toString("hex");
  return `gcm:${salt.toString("hex")}:${iv.toString("hex")}:${authTag}:${encrypted}`;
}

// ─── Generate self-signed X.509 certificate ────────────────────────────────────
function generateStaffCert(fullName, email, department, encKey) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = randomBytes(8).toString("hex").toUpperCase();
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 2);

  const attrs = [
    { name: "commonName", value: fullName },
    { name: "emailAddress", value: email },
    { name: "organizationName", value: "PIH Qatar" },
    { name: "organizationalUnitName", value: department },
    { name: "countryName", value: "QA" },
    { name: "stateOrProvinceName", value: "Ad Dawhah" },
    { name: "localityName", value: "Doha" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer([
    { name: "commonName", value: "PIH Qatar Internal CA" },
    { name: "organizationName", value: "PIH Qatar" },
    { name: "countryName", value: "QA" },
  ]);
  cert.setExtensions([
    { name: "basicConstraints", cA: false },
    { name: "keyUsage", digitalSignature: true, nonRepudiation: true, keyEncipherment: true },
    {
      name: "extKeyUsage",
      emailProtection: true,
      codeSigning: false,
      serverAuth: false,
      clientAuth: true,
    },
    { name: "subjectAltName", altNames: [{ type: 1, value: email }] },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);
  const privKeyPem = forge.pki.privateKeyToPem(keys.privateKey);
  const publicKeyPem = forge.pki.publicKeyToPem(keys.publicKey);

  const encryptedPrivateKey = encryptPrivateKey(privKeyPem, encKey);

  // Compute SHA-256 fingerprint
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const fingerprint = createHash("sha256")
    .update(Buffer.from(der, "binary"))
    .digest("hex")
    .match(/.{2}/g)
    .join(":")
    .toUpperCase();

  return {
    certPem,
    publicKeyPem,
    encryptedPrivateKey,
    certSerial: cert.serialNumber,
    fingerprint,
    certNotBefore: cert.validity.notBefore.toISOString(),
    certNotAfter: cert.validity.notAfter.toISOString(),
  };
}

// ─── Main seed function ────────────────────────────────────────────────────────
async function seed() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("❌ DATABASE_URL not set");
    process.exit(1);
  }

  const conn = await createConnection(dbUrl);
  const encKey = process.env.JWT_SECRET || "default-seed-key-change-in-prod";

  console.log("🌱 Seeding department-wise staff members...\n");
  console.log(`   Encryption key: ${encKey.substring(0, 8)}...`);
  console.log(`   Total departments: ${DEPARTMENTS.length}`);
  const totalStaff = DEPARTMENTS.reduce((s, d) => s + d.staff.length, 0);
  console.log(`   Total staff to seed: ${totalStaff}\n`);

  let empCounter = 1;
  let totalInserted = 0;
  let totalSkipped = 0;
  let totalProvisioned = 0;

  for (const dept of DEPARTMENTS) {
    console.log(`📁 ${dept.name} (${dept.staff.length} members)`);

    for (const s of dept.staff) {
      const staffId = `EMP-${String(empCounter).padStart(4, "0")}`;
      const fullName = `${s.firstName} ${s.lastName}`;
      empCounter++;

      // Check if already exists by email
      const [existing] = await conn.execute(
        "SELECT id FROM staffMembers WHERE email = ?",
        [s.email]
      );
      if (existing.length > 0) {
        console.log(`  ⏭  ${fullName} — already exists`);
        totalSkipped++;
        continue;
      }

      // Generate X.509 certificate
      let certData = null;
      try {
        certData = generateStaffCert(fullName, s.email, dept.name, encKey);
      } catch (e) {
        console.log(`  ⚠️  ${fullName} — cert generation failed: ${e.message}`);
      }

      // Insert staff member
      await conn.execute(
        `INSERT INTO staffMembers
          (staffId, firstName, lastName, fullName, email, department, jobTitle, status, pkiStatus,
           certSerial, fingerprint, certNotBefore, certNotAfter, publicKeyPem, certificatePem,
           encryptedPrivateKey, provisionedAt, signerRoleTitle, countryRegion, stateProvince,
           city, commitmentType, purposeForSigning, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active',
           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
          staffId,
          s.firstName,
          s.lastName,
          fullName,
          s.email,
          dept.name,
          s.jobTitle,
          certData ? "provisioned" : "pending",
          certData?.certSerial ?? null,
          certData?.fingerprint ?? null,
          certData?.certNotBefore ?? null,
          certData?.certNotAfter ?? null,
          certData?.publicKeyPem ?? null,
          certData?.certPem ?? null,
          certData?.encryptedPrivateKey ?? null,
          certData ? new Date() : null,
          s.jobTitle,
          "QA",
          "Ad Dawhah",
          "Doha",
          "Document signing authorization",
          `Digital signature authorization for ${dept.name} department`,
        ]
      );

      totalInserted++;
      if (certData) totalProvisioned++;
      const status = certData ? "✓ Provisioned" : "⏳ Pending";
      console.log(`  ✅ ${fullName} (${staffId}) — ${s.jobTitle} [${status}]`);
    }
    console.log();
  }

  await conn.end();

  console.log("═══════════════════════════════════════════");
  console.log("🎉 Seeding complete!");
  console.log(`   Inserted:    ${totalInserted}`);
  console.log(`   Skipped:     ${totalSkipped} (already existed)`);
  console.log(`   Provisioned: ${totalProvisioned} with X.509 certificates`);
  console.log(`   Departments: ${DEPARTMENTS.length}`);
  console.log("═══════════════════════════════════════════");
}

seed().catch((err) => {
  console.error("❌ Seed failed:", err.message);
  console.error(err.stack);
  process.exit(1);
});
