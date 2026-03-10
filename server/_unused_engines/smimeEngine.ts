/**
 * Internal S/MIME Certificate Authority Engine
 *
 * Generates a self-signed Root CA, issues real S/MIME X.509 certificates
 * with emailProtection EKU, and exports them as PKCS#12 (.p12) files.
 * All operations use node-forge — no external CA required.
 *
 * The generated .p12 files are REAL certificates that can be:
 * - Uploaded to Zoho Mail for email signing
 * - Imported into Outlook, Thunderbird, Apple Mail
 * - Used with openssl for command-line signing
 *
 * Limitation: Since this is a self-signed CA (not a public CA like Actalis),
 * recipients outside your organisation will see "Untrusted CA" unless they
 * manually import the Root CA certificate into their trust store.
 */

import sql from "mssql";
import { getPool } from "./db.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CAConfig {
  commonName: string;
  organization: string;
  organizationalUnit: string;
  country: string;
  state: string;
  locality: string;
  validityYears: number;
}

export interface CARecord {
  id: number;
  commonName: string;
  organization: string;
  country: string;
  serialNumber: string;
  notBefore: string;
  notAfter: string;
  fingerprint: string;
  certPem: string;
  privateKeyPem: string;
  createdAt: number;
}

export interface SMIMECertRequest {
  caId: number;
  subjectName: string;
  email: string;
  organization: string;
  department: string;
  country: string;
  validityDays: number;
  p12Password: string;
}

export interface SMIMECertRecord {
  id: number;
  caId: number;
  subjectName: string;
  email: string;
  organization: string;
  department: string;
  serialNumber: string;
  notBefore: string;
  notAfter: string;
  fingerprint: string;
  certPem: string;
  p12Base64: string;
  p12Password: string;
  status: "active" | "revoked" | "expired";
  revokedAt?: number;
  revokedReason?: string;
  createdAt: number;
}

// ─── Database Schema Init ─────────────────────────────────────────────────────

export async function initSMIMESchema(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='smime_ca' AND xtype='U')
    CREATE TABLE smime_ca (
      id INT IDENTITY(1,1) PRIMARY KEY,
      common_name NVARCHAR(200) NOT NULL,
      organization NVARCHAR(200) NOT NULL,
      country NVARCHAR(10) NOT NULL,
      serial_number NVARCHAR(100) NOT NULL,
      not_before NVARCHAR(50) NOT NULL,
      not_after NVARCHAR(50) NOT NULL,
      fingerprint NVARCHAR(200) NOT NULL,
      cert_pem NVARCHAR(MAX) NOT NULL,
      private_key_pem NVARCHAR(MAX) NOT NULL,
      created_at BIGINT NOT NULL
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='smime_certs' AND xtype='U')
    CREATE TABLE smime_certs (
      id INT IDENTITY(1,1) PRIMARY KEY,
      ca_id INT NOT NULL,
      subject_name NVARCHAR(200) NOT NULL,
      email NVARCHAR(200) NOT NULL,
      organization NVARCHAR(200) NOT NULL,
      department NVARCHAR(200) NOT NULL,
      serial_number NVARCHAR(100) NOT NULL,
      not_before NVARCHAR(50) NOT NULL,
      not_after NVARCHAR(50) NOT NULL,
      fingerprint NVARCHAR(200) NOT NULL,
      cert_pem NVARCHAR(MAX) NOT NULL,
      p12_base64 NVARCHAR(MAX) NOT NULL,
      p12_password NVARCHAR(200) NOT NULL,
      status NVARCHAR(20) NOT NULL DEFAULT 'active',
      revoked_at BIGINT NULL,
      revoked_reason NVARCHAR(500) NULL,
      created_at BIGINT NOT NULL
    )
  `);
}

// ─── CA Generation ────────────────────────────────────────────────────────────

export async function generateInternalCA(config: CAConfig): Promise<CARecord> {
  const { generateRsaKeyPair, generateSelfSignedCert } = await import("./cryptoEngine.js");
  const kp = await generateRsaKeyPair(4096);
  const result = await generateSelfSignedCert({
    commonName: config.commonName,
    organization: config.organization,
    organizationalUnit: config.organizationalUnit,
    country: config.country,
    state: config.state,
    locality: config.locality,
    validDays: config.validityYears * 365,
    isCA: true,
    privateKeyPem: kp.privateKeyPem,
  });
  const certPem = result.certPem;
  const privateKeyPem = kp.privateKeyPem;
  const certInfo = result.certInfo;
  const fingerprint = certInfo.fingerprint256;
  const serialNumber = certInfo.serialNumber;
  const notBefore = certInfo.notBefore.toISOString();
  const notAfter = certInfo.notAfter.toISOString();
  const pool = await getPool();
  const req = pool.request();
  req.input("commonName", sql.NVarChar, config.commonName);
  req.input("org", sql.NVarChar, config.organization);
  req.input("country", sql.NVarChar, config.country);
  req.input("serial", sql.NVarChar, serialNumber);
  req.input("notBefore", sql.NVarChar, notBefore);
  req.input("notAfter", sql.NVarChar, notAfter);
  req.input("fingerprint", sql.NVarChar, fingerprint);
  req.input("certPem", sql.NVarChar(sql.MAX), certPem);
  req.input("privateKeyPem", sql.NVarChar(sql.MAX), privateKeyPem);
  req.input("createdAt", sql.BigInt, Date.now());
  const dbResult = await req.query(
    `INSERT INTO smime_ca (common_name, organization, country, serial_number, not_before, not_after, fingerprint, cert_pem, private_key_pem, created_at)
     OUTPUT INSERTED.id
     VALUES (@commonName, @org, @country, @serial, @notBefore, @notAfter, @fingerprint, @certPem, @privateKeyPem, @createdAt)`
  );
  return {
    id: dbResult.recordset[0].id,
    commonName: config.commonName,
    organization: config.organization,
    country: config.country,
    serialNumber,
    notBefore,
    notAfter,
    fingerprint,
    certPem,
    privateKeyPem,
    createdAt: Date.now(),
  };
}

// ─── List CAs ─────────────────────────────────────────────────────────────────

export async function listCAs(): Promise<Omit<CARecord, "privateKeyPem">[]> {
  const pool = await getPool();
  const result = await pool.request().query(
    `SELECT id, common_name, organization, country, serial_number, not_before, not_after, fingerprint, cert_pem, created_at
     FROM smime_ca ORDER BY created_at DESC`
  );
  return result.recordset.map((r: any) => ({
    id: r.id,
    commonName: r.common_name,
    organization: r.organization,
    country: r.country,
    serialNumber: r.serial_number,
    notBefore: r.not_before,
    notAfter: r.not_after,
    fingerprint: r.fingerprint,
    certPem: r.cert_pem,
    createdAt: Number(r.created_at),
  }));
}

export async function getCAById(id: number): Promise<CARecord | null> {
  const pool = await getPool();
  const req = pool.request();
  req.input("id", sql.Int, id);
  const result = await req.query(`SELECT * FROM smime_ca WHERE id = @id`);
  if (!result.recordset.length) return null;
  const r = result.recordset[0];
  return {
    id: r.id,
    commonName: r.common_name,
    organization: r.organization,
    country: r.country,
    serialNumber: r.serial_number,
    notBefore: r.not_before,
    notAfter: r.not_after,
    fingerprint: r.fingerprint,
    certPem: r.cert_pem,
    privateKeyPem: r.private_key_pem,
    createdAt: Number(r.created_at),
  };
}

// ─── Issue S/MIME Certificate ─────────────────────────────────────────────────

export async function issueSmimeCert(req: SMIMECertRequest): Promise<SMIMECertRecord> {
  const ca = await getCAById(req.caId);
  if (!ca) throw new Error(`CA with id ${req.caId} not found`);
  const { generateRsaKeyPair, generateSelfSignedCert, createP12 } = await import("./cryptoEngine.js");
  const kp = await generateRsaKeyPair(2048);
  const result = await generateSelfSignedCert({
    commonName: req.subjectName,
    organization: req.organization,
    organizationalUnit: req.department,
    email: req.email,
    country: req.country,
    validDays: req.validityDays,
    isCA: false,
    subjectAltNames: [`email:${req.email}`],
    privateKeyPem: kp.privateKeyPem,
    signerCertPem: ca.certPem,
    signerKeyPem: ca.privateKeyPem,
  });
  const certPem = result.certPem;
  const certInfo = result.certInfo;
  const fingerprint = certInfo.fingerprint256;
  const serialNumber = certInfo.serialNumber;
  const notBefore = certInfo.notBefore.toISOString();
  const notAfter = certInfo.notAfter.toISOString();
  // Build PKCS#12: private key + leaf cert + CA cert (chain)
  const p12Buffer = createP12(certPem, kp.privateKeyPem, req.p12Password, [ca.certPem]);
  const p12Base64 = p12Buffer.toString("base64");
  const pool = await getPool();
  const dbReq = pool.request();
  dbReq.input("caId", sql.Int, req.caId);
  dbReq.input("subjectName", sql.NVarChar, req.subjectName);
  dbReq.input("email", sql.NVarChar, req.email);
  dbReq.input("org", sql.NVarChar, req.organization);
  dbReq.input("dept", sql.NVarChar, req.department);
  dbReq.input("serial", sql.NVarChar, serialNumber);
  dbReq.input("notBefore", sql.NVarChar, notBefore);
  dbReq.input("notAfter", sql.NVarChar, notAfter);
  dbReq.input("fingerprint", sql.NVarChar, fingerprint);
  dbReq.input("certPem", sql.NVarChar(sql.MAX), certPem);
  dbReq.input("p12Base64", sql.NVarChar(sql.MAX), p12Base64);
  dbReq.input("p12Password", sql.NVarChar, req.p12Password);
  dbReq.input("createdAt", sql.BigInt, Date.now());
  const dbResult = await dbReq.query(
    `INSERT INTO smime_certs (ca_id, subject_name, email, organization, department, serial_number, not_before, not_after, fingerprint, cert_pem, p12_base64, p12_password, status, created_at)
     OUTPUT INSERTED.id
     VALUES (@caId, @subjectName, @email, @org, @dept, @serial, @notBefore, @notAfter, @fingerprint, @certPem, @p12Base64, @p12Password, 'active', @createdAt)`
  );
  return {
    id: dbResult.recordset[0].id,
    caId: req.caId,
    subjectName: req.subjectName,
    email: req.email,
    organization: req.organization,
    department: req.department,
    serialNumber,
    notBefore,
    notAfter,
    fingerprint,
    certPem,
    p12Base64,
    p12Password: req.p12Password,
    status: "active",
    createdAt: Date.now(),
  };
}

// ─── List Certificates ────────────────────────────────────────────────────────

export async function listSmimeCerts(caId?: number): Promise<SMIMECertRecord[]> {
  const pool = await getPool();
  const req = pool.request();
  let query: string;
  if (caId !== undefined) {
    req.input("caId", sql.Int, caId);
    query = `SELECT * FROM smime_certs WHERE ca_id = @caId ORDER BY created_at DESC`;
  } else {
    query = `SELECT * FROM smime_certs ORDER BY created_at DESC`;
  }
  const result = await req.query(query);
  return result.recordset.map((r: any) => ({
    id: r.id,
    caId: r.ca_id,
    subjectName: r.subject_name,
    email: r.email,
    organization: r.organization,
    department: r.department,
    serialNumber: r.serial_number,
    notBefore: r.not_before,
    notAfter: r.not_after,
    fingerprint: r.fingerprint,
    certPem: r.cert_pem,
    p12Base64: r.p12_base64,
    p12Password: r.p12_password,
    status: r.status as "active" | "revoked" | "expired",
    revokedAt: r.revoked_at ? Number(r.revoked_at) : undefined,
    revokedReason: r.revoked_reason ?? undefined,
    createdAt: Number(r.created_at),
  }));
}

export async function getSmimeCertById(id: number): Promise<SMIMECertRecord | null> {
  const pool = await getPool();
  const req = pool.request();
  req.input("id", sql.Int, id);
  const result = await req.query(`SELECT * FROM smime_certs WHERE id = @id`);
  if (!result.recordset.length) return null;
  const r = result.recordset[0];
  return {
    id: r.id,
    caId: r.ca_id,
    subjectName: r.subject_name,
    email: r.email,
    organization: r.organization,
    department: r.department,
    serialNumber: r.serial_number,
    notBefore: r.not_before,
    notAfter: r.not_after,
    fingerprint: r.fingerprint,
    certPem: r.cert_pem,
    p12Base64: r.p12_base64,
    p12Password: r.p12_password,
    status: r.status as "active" | "revoked" | "expired",
    revokedAt: r.revoked_at ? Number(r.revoked_at) : undefined,
    revokedReason: r.revoked_reason ?? undefined,
    createdAt: Number(r.created_at),
  };
}

// ─── Revoke Certificate ───────────────────────────────────────────────────────

export async function revokeSmimeCert(id: number, reason: string): Promise<void> {
  const pool = await getPool();
  const req = pool.request();
  req.input("id", sql.Int, id);
  req.input("revokedAt", sql.BigInt, Date.now());
  req.input("reason", sql.NVarChar, reason);
  await req.query(
    `UPDATE smime_certs SET status = 'revoked', revoked_at = @revokedAt, revoked_reason = @reason WHERE id = @id`
  );
}

// ─── Stats ────────────────────────────────────────────────────────────────────

export async function getSmimeStats(): Promise<{
  totalCAs: number;
  totalCerts: number;
  activeCerts: number;
  revokedCerts: number;
  expiringSoon: number;
}> {
  const pool = await getPool();

  const caCount = await pool.request().query(`SELECT COUNT(*) as cnt FROM smime_ca`);
  const certCount = await pool.request().query(`SELECT COUNT(*) as cnt FROM smime_certs`);
  const activeCount = await pool.request().query(`SELECT COUNT(*) as cnt FROM smime_certs WHERE status = 'active'`);
  const revokedCount = await pool.request().query(`SELECT COUNT(*) as cnt FROM smime_certs WHERE status = 'revoked'`);

  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
  const expiringReq = pool.request();
  expiringReq.input("cutoff", sql.NVarChar, thirtyDaysFromNow.toISOString());
  const expiringCount = await expiringReq.query(
    `SELECT COUNT(*) as cnt FROM smime_certs WHERE status = 'active' AND not_after < @cutoff`
  );

  return {
    totalCAs: caCount.recordset[0].cnt,
    totalCerts: certCount.recordset[0].cnt,
    activeCerts: activeCount.recordset[0].cnt,
    revokedCerts: revokedCount.recordset[0].cnt,
    expiringSoon: expiringCount.recordset[0].cnt,
  };
}
