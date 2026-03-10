/**
 * Signature Policy Enforcement Engine
 * =====================================
 * Defines and enforces per-document-type signing rules:
 *   - Policy rules: required format, minimum level, algorithm whitelist
 *   - Document type matching (PDF, XML, DOCX, binary, email)
 *   - Policy evaluation at signing time
 *   - Policy CRUD with versioning in SQL Server
 *   - ETSI EN 319 102-1 compliance levels
 *
 * Standards:
 *   - ETSI EN 319 102-1: Procedures for creation and validation of AdES
 *   - ETSI EN 319 122-1: CAdES baseline profiles
 *   - ETSI EN 319 132-1: XAdES baseline profiles
 *   - ETSI EN 319 162-1: JAdES baseline profiles
 *   - eIDAS Regulation (EU) 910/2014
 */

import { getPool } from "./db.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SignatureFormat = "PAdES" | "CAdES" | "XAdES" | "JAdES" | "SMIME" | "DOCX" | "any";
export type SignatureLevel = "B" | "T" | "LT" | "LTA" | "any";
export type HashAlgorithm = "SHA-256" | "SHA-384" | "SHA-512" | "any";
export type KeyAlgorithm = "RSA-2048" | "RSA-4096" | "ECDSA-P256" | "ECDSA-P384" | "ECDSA-P521" | "Ed25519" | "any";
export type DocumentType = "pdf" | "xml" | "docx" | "binary" | "email" | "invoice" | "contract" | "any";
export type PolicyAction = "enforce" | "warn" | "audit";
export type EidasLevel = "QES" | "AdES" | "SES" | "none";

export interface PolicyRule {
  id: string;
  name: string;
  description: string;
  documentType: DocumentType;
  requiredFormat: SignatureFormat;
  minimumLevel: SignatureLevel;
  allowedHashAlgorithms: HashAlgorithm[];
  allowedKeyAlgorithms: KeyAlgorithm[];
  requireTimestamp: boolean;
  requireRevocationCheck: boolean;
  requireCertificateChain: boolean;
  minimumKeySize?: number;
  requiredEidasLevel?: EidasLevel;
  action: PolicyAction; // enforce = block, warn = allow with warning, audit = log only
  enabled: boolean;
  priority: number; // lower = higher priority
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface PolicyEvaluationRequest {
  documentType: DocumentType;
  signatureFormat: SignatureFormat;
  signatureLevel: SignatureLevel;
  hashAlgorithm: HashAlgorithm;
  keyAlgorithm: KeyAlgorithm;
  keySize?: number;
  hasTimestamp?: boolean;
  hasRevocationCheck?: boolean;
  hasCertificateChain?: boolean;
  eidasLevel?: EidasLevel;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  action: PolicyAction;
  matchedPolicy?: PolicyRule;
  violations: PolicyViolation[];
  warnings: PolicyWarning[];
  complianceScore: number; // 0-100
  etsiComplianceLevel: string;
  recommendation: string;
}

export interface PolicyViolation {
  field: string;
  required: string;
  actual: string;
  severity: "blocking" | "warning";
  standard: string;
}

export interface PolicyWarning {
  message: string;
  recommendation: string;
}

// ─── Schema Initialization ────────────────────────────────────────────────────

export async function initPolicySchema(): Promise<void> {
  const pool = await getPool();
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='signature_policies' AND xtype='U')
    CREATE TABLE signature_policies (
      id INT IDENTITY(1,1) PRIMARY KEY,
      policy_id NVARCHAR(100) NOT NULL UNIQUE,
      name NVARCHAR(255) NOT NULL,
      description NVARCHAR(MAX) NULL,
      document_type NVARCHAR(50) NOT NULL DEFAULT 'any',
      required_format NVARCHAR(50) NOT NULL DEFAULT 'any',
      minimum_level NVARCHAR(10) NOT NULL DEFAULT 'B',
      allowed_hash_algorithms NVARCHAR(500) NOT NULL DEFAULT 'SHA-256,SHA-384,SHA-512',
      allowed_key_algorithms NVARCHAR(500) NOT NULL DEFAULT 'any',
      require_timestamp BIT NOT NULL DEFAULT 0,
      require_revocation_check BIT NOT NULL DEFAULT 1,
      require_certificate_chain BIT NOT NULL DEFAULT 1,
      minimum_key_size INT NULL,
      required_eidas_level NVARCHAR(10) NULL,
      action NVARCHAR(20) NOT NULL DEFAULT 'warn',
      enabled BIT NOT NULL DEFAULT 1,
      priority INT NOT NULL DEFAULT 100,
      created_by NVARCHAR(255) NOT NULL,
      created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
      updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
      version INT NOT NULL DEFAULT 1
    )
  `);

  // Seed default policies if table is empty
  const countResult = await pool.request().query(`SELECT COUNT(*) as cnt FROM signature_policies`);
  if (countResult.recordset[0].cnt === 0) {
    await seedDefaultPolicies();
  }
}

// ─── Default Policy Seeding ───────────────────────────────────────────────────

async function seedDefaultPolicies(): Promise<void> {
  const defaults = [
    {
      policy_id: "POL-PDF-ENTERPRISE",
      name: "Enterprise PDF Signing Policy",
      description: "Requires PAdES-B-LT or higher for all PDF documents. Enforces SHA-256+ and RSA-2048+ or ECDSA-P256+. Mandatory timestamp and OCSP revocation check.",
      document_type: "pdf",
      required_format: "PAdES",
      minimum_level: "LT",
      allowed_hash_algorithms: "SHA-256,SHA-384,SHA-512",
      allowed_key_algorithms: "RSA-2048,RSA-4096,ECDSA-P256,ECDSA-P384,ECDSA-P521",
      require_timestamp: 1,
      require_revocation_check: 1,
      require_certificate_chain: 1,
      minimum_key_size: 2048,
      required_eidas_level: "AdES",
      action: "enforce",
      enabled: 1,
      priority: 10,
      created_by: "system",
    },
    {
      policy_id: "POL-XML-INVOICE",
      name: "XML Invoice Signing Policy (EN 16931)",
      description: "Requires XAdES-B-B or higher for XML invoices. Enforces SHA-256+ per EN 16931 (European e-invoicing standard).",
      document_type: "invoice",
      required_format: "XAdES",
      minimum_level: "B",
      allowed_hash_algorithms: "SHA-256,SHA-384,SHA-512",
      allowed_key_algorithms: "any",
      require_timestamp: 0,
      require_revocation_check: 1,
      require_certificate_chain: 1,
      minimum_key_size: 2048,
      required_eidas_level: null,
      action: "enforce",
      enabled: 1,
      priority: 20,
      created_by: "system",
    },
    {
      policy_id: "POL-CONTRACT-QES",
      name: "Contract Qualified Electronic Signature Policy",
      description: "Requires QES-level signatures for contracts. Enforces PAdES-B-LTA with SHA-384+, ECDSA-P384+ or RSA-4096. Mandatory timestamp and long-term archival.",
      document_type: "contract",
      required_format: "PAdES",
      minimum_level: "LTA",
      allowed_hash_algorithms: "SHA-384,SHA-512",
      allowed_key_algorithms: "RSA-4096,ECDSA-P384,ECDSA-P521",
      require_timestamp: 1,
      require_revocation_check: 1,
      require_certificate_chain: 1,
      minimum_key_size: 4096,
      required_eidas_level: "QES",
      action: "enforce",
      enabled: 1,
      priority: 5,
      created_by: "system",
    },
    {
      policy_id: "POL-EMAIL-SMIME",
      name: "Email S/MIME Signing Policy",
      description: "Requires S/MIME CMS signatures for email. Enforces SHA-256+ with RSA-2048+ or ECDSA-P256+.",
      document_type: "email",
      required_format: "SMIME",
      minimum_level: "B",
      allowed_hash_algorithms: "SHA-256,SHA-384,SHA-512",
      allowed_key_algorithms: "RSA-2048,RSA-4096,ECDSA-P256,ECDSA-P384,ECDSA-P521",
      require_timestamp: 0,
      require_revocation_check: 1,
      require_certificate_chain: 1,
      minimum_key_size: 2048,
      required_eidas_level: null,
      action: "warn",
      enabled: 1,
      priority: 30,
      created_by: "system",
    },
    {
      policy_id: "POL-BINARY-CADES",
      name: "Binary/Software Signing Policy (CAdES)",
      description: "Requires CAdES-B-T or higher for binary files and software releases. Enforces SHA-256+ with ECDSA-P256+ or RSA-4096.",
      document_type: "binary",
      required_format: "CAdES",
      minimum_level: "T",
      allowed_hash_algorithms: "SHA-256,SHA-384,SHA-512",
      allowed_key_algorithms: "RSA-4096,ECDSA-P256,ECDSA-P384,ECDSA-P521",
      require_timestamp: 1,
      require_revocation_check: 1,
      require_certificate_chain: 1,
      minimum_key_size: 2048,
      required_eidas_level: null,
      action: "enforce",
      enabled: 1,
      priority: 25,
      created_by: "system",
    },
    {
      policy_id: "POL-DEFAULT-AUDIT",
      name: "Default Audit Policy (All Documents)",
      description: "Catch-all audit policy for all document types not matched by a more specific policy. Logs all signing operations for compliance audit trail.",
      document_type: "any",
      required_format: "any",
      minimum_level: "B",
      allowed_hash_algorithms: "SHA-256,SHA-384,SHA-512",
      allowed_key_algorithms: "any",
      require_timestamp: 0,
      require_revocation_check: 0,
      require_certificate_chain: 0,
      minimum_key_size: null,
      required_eidas_level: null,
      action: "audit",
      enabled: 1,
      priority: 999,
      created_by: "system",
    },
  ];

  const pool = await getPool();
  for (const p of defaults) {
    await pool.request()
      .input("policy_id", p.policy_id)
      .input("name", p.name)
      .input("description", p.description)
      .input("document_type", p.document_type)
      .input("required_format", p.required_format)
      .input("minimum_level", p.minimum_level)
      .input("allowed_hash_algorithms", p.allowed_hash_algorithms)
      .input("allowed_key_algorithms", p.allowed_key_algorithms)
      .input("require_timestamp", p.require_timestamp)
      .input("require_revocation_check", p.require_revocation_check)
      .input("require_certificate_chain", p.require_certificate_chain)
      .input("minimum_key_size", p.minimum_key_size ?? null)
      .input("required_eidas_level", p.required_eidas_level ?? null)
      .input("action", p.action)
      .input("enabled", p.enabled)
      .input("priority", p.priority)
      .input("created_by", p.created_by)
      .query(`
        INSERT INTO signature_policies (
          policy_id, name, description, document_type, required_format,
          minimum_level, allowed_hash_algorithms, allowed_key_algorithms,
          require_timestamp, require_revocation_check, require_certificate_chain,
          minimum_key_size, required_eidas_level, action, enabled, priority, created_by
        ) VALUES (
          @policy_id, @name, @description, @document_type, @required_format,
          @minimum_level, @allowed_hash_algorithms, @allowed_key_algorithms,
          @require_timestamp, @require_revocation_check, @require_certificate_chain,
          @minimum_key_size, @required_eidas_level, @action, @enabled, @priority, @created_by
        )
      `);
  }
}

// ─── Policy CRUD ──────────────────────────────────────────────────────────────

function rowToPolicy(row: any): PolicyRule {
  return {
    id: row.policy_id,
    name: row.name,
    description: row.description ?? "",
    documentType: row.document_type as DocumentType,
    requiredFormat: row.required_format as SignatureFormat,
    minimumLevel: row.minimum_level as SignatureLevel,
    allowedHashAlgorithms: (row.allowed_hash_algorithms ?? "any").split(",") as HashAlgorithm[],
    allowedKeyAlgorithms: (row.allowed_key_algorithms ?? "any").split(",") as KeyAlgorithm[],
    requireTimestamp: !!row.require_timestamp,
    requireRevocationCheck: !!row.require_revocation_check,
    requireCertificateChain: !!row.require_certificate_chain,
    minimumKeySize: row.minimum_key_size,
    requiredEidasLevel: row.required_eidas_level as EidasLevel | undefined,
    action: row.action as PolicyAction,
    enabled: !!row.enabled,
    priority: row.priority,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    version: row.version,
  };
}

export async function listPolicies(includeDisabled = false): Promise<PolicyRule[]> {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT * FROM signature_policies
    ${includeDisabled ? "" : "WHERE enabled = 1"}
    ORDER BY priority ASC, created_at ASC
  `);
  return result.recordset.map(rowToPolicy);
}

export async function getPolicyById(policyId: string): Promise<PolicyRule | null> {
  const pool = await getPool();
  const result = await pool.request()
    .input("policyId", policyId)
    .query(`SELECT * FROM signature_policies WHERE policy_id = @policyId`);
  if (!result.recordset[0]) return null;
  return rowToPolicy(result.recordset[0]);
}

export async function createPolicy(
  policy: Omit<PolicyRule, "id" | "createdAt" | "updatedAt" | "version"> & { id?: string },
): Promise<PolicyRule> {
  const pool = await getPool();
  const policyId = policy.id || "POL-" + Date.now().toString(36).toUpperCase();

  await pool.request()
    .input("policyId", policyId)
    .input("name", policy.name)
    .input("description", policy.description)
    .input("documentType", policy.documentType)
    .input("requiredFormat", policy.requiredFormat)
    .input("minimumLevel", policy.minimumLevel)
    .input("allowedHashAlgorithms", policy.allowedHashAlgorithms.join(","))
    .input("allowedKeyAlgorithms", policy.allowedKeyAlgorithms.join(","))
    .input("requireTimestamp", policy.requireTimestamp ? 1 : 0)
    .input("requireRevocationCheck", policy.requireRevocationCheck ? 1 : 0)
    .input("requireCertificateChain", policy.requireCertificateChain ? 1 : 0)
    .input("minimumKeySize", policy.minimumKeySize ?? null)
    .input("requiredEidasLevel", policy.requiredEidasLevel ?? null)
    .input("action", policy.action)
    .input("enabled", policy.enabled ? 1 : 0)
    .input("priority", policy.priority)
    .input("createdBy", policy.createdBy)
    .query(`
      INSERT INTO signature_policies (
        policy_id, name, description, document_type, required_format,
        minimum_level, allowed_hash_algorithms, allowed_key_algorithms,
        require_timestamp, require_revocation_check, require_certificate_chain,
        minimum_key_size, required_eidas_level, action, enabled, priority, created_by
      ) VALUES (
        @policyId, @name, @description, @documentType, @requiredFormat,
        @minimumLevel, @allowedHashAlgorithms, @allowedKeyAlgorithms,
        @requireTimestamp, @requireRevocationCheck, @requireCertificateChain,
        @minimumKeySize, @requiredEidasLevel, @action, @enabled, @priority, @createdBy
      )
    `);

  return (await getPolicyById(policyId))!;
}

export async function updatePolicy(
  policyId: string,
  updates: Partial<Omit<PolicyRule, "id" | "createdAt" | "createdBy">>,
): Promise<PolicyRule> {
  const pool = await getPool();
  const existing = await getPolicyById(policyId);
  if (!existing) throw new Error(`Policy ${policyId} not found`);

  const merged = { ...existing, ...updates };

  await pool.request()
    .input("policyId", policyId)
    .input("name", merged.name)
    .input("description", merged.description)
    .input("documentType", merged.documentType)
    .input("requiredFormat", merged.requiredFormat)
    .input("minimumLevel", merged.minimumLevel)
    .input("allowedHashAlgorithms", merged.allowedHashAlgorithms.join(","))
    .input("allowedKeyAlgorithms", merged.allowedKeyAlgorithms.join(","))
    .input("requireTimestamp", merged.requireTimestamp ? 1 : 0)
    .input("requireRevocationCheck", merged.requireRevocationCheck ? 1 : 0)
    .input("requireCertificateChain", merged.requireCertificateChain ? 1 : 0)
    .input("minimumKeySize", merged.minimumKeySize ?? null)
    .input("requiredEidasLevel", merged.requiredEidasLevel ?? null)
    .input("action", merged.action)
    .input("enabled", merged.enabled ? 1 : 0)
    .input("priority", merged.priority)
    .input("version", existing.version + 1)
    .query(`
      UPDATE signature_policies SET
        name = @name, description = @description, document_type = @documentType,
        required_format = @requiredFormat, minimum_level = @minimumLevel,
        allowed_hash_algorithms = @allowedHashAlgorithms, allowed_key_algorithms = @allowedKeyAlgorithms,
        require_timestamp = @requireTimestamp, require_revocation_check = @requireRevocationCheck,
        require_certificate_chain = @requireCertificateChain, minimum_key_size = @minimumKeySize,
        required_eidas_level = @requiredEidasLevel, action = @action, enabled = @enabled,
        priority = @priority, updated_at = GETUTCDATE(), version = @version
      WHERE policy_id = @policyId
    `);

  return (await getPolicyById(policyId))!;
}

export async function deletePolicy(policyId: string): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("policyId", policyId)
    .query(`DELETE FROM signature_policies WHERE policy_id = @policyId`);
}

// ─── Policy Evaluation ────────────────────────────────────────────────────────

const LEVEL_ORDER: Record<string, number> = { "B": 1, "T": 2, "LT": 3, "LTA": 4, "any": 0 };
const EIDAS_ORDER: Record<string, number> = { "SES": 1, "AdES": 2, "QES": 3, "none": 0 };

export async function evaluatePolicy(req: PolicyEvaluationRequest): Promise<PolicyEvaluationResult> {
  const policies = await listPolicies(false);

  // Find the best matching policy (most specific first, then by priority)
  const matchingPolicy = policies.find(p => {
    if (!p.enabled) return false;
    if (p.documentType !== "any" && p.documentType !== req.documentType) return false;
    return true;
  });

  if (!matchingPolicy) {
    return {
      allowed: true,
      action: "audit",
      violations: [],
      warnings: [{ message: "No matching policy found. Defaulting to audit-only mode.", recommendation: "Create a policy for this document type in the Signature Policy admin page." }],
      complianceScore: 50,
      etsiComplianceLevel: "ETSI EN 319 102-1 — Level B (unverified)",
      recommendation: "No active policy found for this document type. Consider creating one.",
    };
  }

  const violations: PolicyViolation[] = [];
  const warnings: PolicyWarning[] = [];

  // Check format
  if (matchingPolicy.requiredFormat !== "any" && req.signatureFormat !== matchingPolicy.requiredFormat) {
    violations.push({
      field: "signatureFormat",
      required: matchingPolicy.requiredFormat,
      actual: req.signatureFormat,
      severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
      standard: "ETSI EN 319 102-1 §4.3",
    });
  }

  // Check level
  if (matchingPolicy.minimumLevel !== "any") {
    const requiredLevelNum = LEVEL_ORDER[matchingPolicy.minimumLevel] ?? 0;
    const actualLevelNum = LEVEL_ORDER[req.signatureLevel] ?? 0;
    if (actualLevelNum < requiredLevelNum) {
      violations.push({
        field: "signatureLevel",
        required: matchingPolicy.minimumLevel + " or higher",
        actual: req.signatureLevel,
        severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
        standard: "ETSI EN 319 102-1 §5.1",
      });
    }
  }

  // Check hash algorithm
  if (!matchingPolicy.allowedHashAlgorithms.includes("any") && !matchingPolicy.allowedHashAlgorithms.includes(req.hashAlgorithm)) {
    violations.push({
      field: "hashAlgorithm",
      required: matchingPolicy.allowedHashAlgorithms.join(" or "),
      actual: req.hashAlgorithm,
      severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
      standard: "NIST SP 800-131A Rev.2 / ETSI TS 119 312",
    });
  }

  // Check key algorithm
  if (!matchingPolicy.allowedKeyAlgorithms.includes("any") && !matchingPolicy.allowedKeyAlgorithms.includes(req.keyAlgorithm)) {
    violations.push({
      field: "keyAlgorithm",
      required: matchingPolicy.allowedKeyAlgorithms.join(" or "),
      actual: req.keyAlgorithm,
      severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
      standard: "NIST FIPS 186-5 / ETSI TS 119 312",
    });
  }

  // Check key size
  if (matchingPolicy.minimumKeySize && req.keySize && req.keySize < matchingPolicy.minimumKeySize) {
    violations.push({
      field: "keySize",
      required: `>= ${matchingPolicy.minimumKeySize} bits`,
      actual: `${req.keySize} bits`,
      severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
      standard: "NIST SP 800-131A Rev.2",
    });
  }

  // Check timestamp
  if (matchingPolicy.requireTimestamp && !req.hasTimestamp) {
    violations.push({
      field: "timestamp",
      required: "RFC 3161 timestamp required",
      actual: "no timestamp",
      severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
      standard: "RFC 3161 / ETSI EN 319 102-1 §5.2",
    });
  }

  // Check revocation
  if (matchingPolicy.requireRevocationCheck && !req.hasRevocationCheck) {
    violations.push({
      field: "revocationCheck",
      required: "OCSP/CRL revocation check required",
      actual: "no revocation check",
      severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
      standard: "RFC 6960 (OCSP) / RFC 5280 §6.3 (CRL)",
    });
  }

  // Check eIDAS level
  if (matchingPolicy.requiredEidasLevel && req.eidasLevel) {
    const requiredEidasNum = EIDAS_ORDER[matchingPolicy.requiredEidasLevel] ?? 0;
    const actualEidasNum = EIDAS_ORDER[req.eidasLevel] ?? 0;
    if (actualEidasNum < requiredEidasNum) {
      violations.push({
        field: "eidasLevel",
        required: matchingPolicy.requiredEidasLevel + " or higher",
        actual: req.eidasLevel,
        severity: matchingPolicy.action === "enforce" ? "blocking" : "warning",
        standard: "eIDAS Regulation (EU) 910/2014 Art. 25-27",
      });
    }
  }

  // Add post-quantum warning
  if (!["Ed25519"].includes(req.keyAlgorithm)) {
    warnings.push({
      message: `${req.keyAlgorithm} is vulnerable to quantum computing attacks (Shor's algorithm).`,
      recommendation: "Plan migration to NIST post-quantum algorithms (ML-DSA/CRYSTALS-Dilithium, FIPS 204) before 2030.",
    });
  }

  // Compute compliance score
  const blockingViolations = violations.filter(v => v.severity === "blocking").length;
  const warningViolations = violations.filter(v => v.severity === "warning").length;
  let complianceScore = 100 - (blockingViolations * 25) - (warningViolations * 10) - (warnings.length * 5);
  complianceScore = Math.max(0, Math.min(100, complianceScore));

  // Determine ETSI compliance level
  const levelNum = LEVEL_ORDER[req.signatureLevel] ?? 0;
  const etsiComplianceLevel =
    levelNum >= 4 ? "ETSI EN 319 102-1 — PAdES/CAdES/XAdES-B-LTA (Long-Term Archival)" :
    levelNum >= 3 ? "ETSI EN 319 102-1 — PAdES/CAdES/XAdES-B-LT (Long-Term)" :
    levelNum >= 2 ? "ETSI EN 319 102-1 — PAdES/CAdES/XAdES-B-T (Timestamped)" :
    "ETSI EN 319 102-1 — PAdES/CAdES/XAdES-B-B (Baseline)";

  const allowed = matchingPolicy.action !== "enforce" || blockingViolations === 0;

  const recommendation = blockingViolations > 0
    ? `Policy "${matchingPolicy.name}" BLOCKS this signing operation. Fix ${blockingViolations} violation(s) before proceeding.`
    : warningViolations > 0
    ? `Policy "${matchingPolicy.name}" allows this operation with ${warningViolations} warning(s). Review and address warnings.`
    : `Policy "${matchingPolicy.name}" — all checks passed. Compliance score: ${complianceScore}/100.`;

  return {
    allowed,
    action: matchingPolicy.action,
    matchedPolicy: matchingPolicy,
    violations,
    warnings,
    complianceScore,
    etsiComplianceLevel,
    recommendation,
  };
}
