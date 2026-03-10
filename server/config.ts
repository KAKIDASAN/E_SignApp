/**
 * Central Feature Flag Configuration System
 * ==========================================
 * All advanced features default to FALSE (need-to-do basis).
 * Override by editing config.json at the project root.
 * The system reads config.json at startup and merges it over defaults.
 *
 * config.json example:
 * {
 *   "features": {
 *     "ocspRevocationCheck": true,
 *     "aiAssistant": true
 *   }
 * }
 */

import fs from "fs";
import path from "path";

// ─── Feature Flag Definitions ────────────────────────────────────────────────

export interface FeatureFlags {
  // ── PKI / Cryptographic Engine ──────────────────────────────────────────
  /** Real X.509 certificate parsing with @peculiar/x509. Default: true (core). */
  x509Parsing: boolean;
  /** Live OCSP HTTP revocation checking. Default: false (network cost). */
  ocspRevocationCheck: boolean;
  /** CRL (Certificate Revocation List) fallback when OCSP fails. Default: false. */
  crlFallback: boolean;
  /** RFC 3161 timestamp token verification. Default: false. */
  timestampVerification: boolean;
  /** ETSI EN 319 102-1 compliance level detection (B/B-T/B-LT/B-LTA). Default: false. */
  etsiComplianceLevels: boolean;
  /** Post-quantum readiness assessment (NIST FIPS 204 / ML-DSA). Default: false. */
  postQuantumAssessment: boolean;
  /** Multi-factor risk scoring engine (0-100). Default: true (core). */
  riskScoring: boolean;
  /** Certificate chain path building and validation. Default: true (core). */
  certificateChainValidation: boolean;

  // ── Signature Formats ────────────────────────────────────────────────────
  /** PAdES (PDF Advanced Electronic Signatures) validation. Default: true. */
  padesValidation: boolean;
  /** CAdES (CMS Advanced Electronic Signatures) validation. Default: true. */
  cadesValidation: boolean;
  /** XAdES (XML Advanced Electronic Signatures) validation. Default: true. */
  xadesValidation: boolean;
  /** JAdES (JSON Advanced Electronic Signatures) validation. Default: false. */
  jadesValidation: boolean;
  /** W3C Verifiable Credentials 2.0 validation. Default: false. */
  verifiableCredentials: boolean;

  // ── AI & Intelligence ────────────────────────────────────────────────────
  /** Azure OpenAI / GPT-4o powered validation analysis. Default: false. */
  aiAssistant: boolean;
  /** Rule-based fallback analysis when AI is unavailable. Default: true. */
  ruleBasedAnalysis: boolean;
  /** Anomaly detection using AI pattern recognition. Default: false. */
  anomalyDetection: boolean;

  // ── Blockchain Approval ──────────────────────────────────────────────────
  /** Intra-company hash-linked approval chains. Default: false. */
  blockchainApproval: boolean;
  /** Inter-company multi-party approval workflows. Default: false. */
  interCompanyWorkflows: boolean;
  /** Merkle tree integrity verification for approval chains. Default: false. */
  merkleTreeIntegrity: boolean;

  // ── Compliance & Reporting ───────────────────────────────────────────────
  /** eIDAS 2.0 compliance matrix and reporting. Default: false. */
  eidasCompliance: boolean;
  /** ESIGN Act compliance checks. Default: false. */
  esignActCompliance: boolean;
  /** GDPR compliance reporting. Default: false. */
  gdprCompliance: boolean;
  /** NIST SP 800-63-4 compliance matrix. Default: false. */
  nistCompliance: boolean;
  /** Exportable compliance reports (JSON/PDF). Default: false. */
  complianceExports: boolean;

  // ── Document Management ──────────────────────────────────────────────────
  /** Batch document validation (multiple files at once). Default: false. */
  batchValidation: boolean;
  /** Document signing workflow (generate signed documents). Default: true. */
  documentSigning: boolean;
  /** Document history persistence in SQL Server. Default: true. */
  documentHistory: boolean;
  /** Document deletion by admin users. Default: true. */
  documentDeletion: boolean;

  // ── API & Integration ────────────────────────────────────────────────────
  /** REST API key management for third-party integrations. Default: false. */
  restApiKeys: boolean;
  /** Webhook notifications on validation completion. Default: false. */
  webhookNotifications: boolean;
  /** Rate limiting on API endpoints. Default: false. */
  apiRateLimiting: boolean;

  // ── CA Provider ──────────────────────────────────────────────────────────
  /** CA provider switching (ZeroSSL → DigiCert → SSL.com). Default: true. */
  caProviderSwitching: boolean;
  /** Automatic certificate renewal via ACME protocol. Default: false. */
  acmeAutoRenewal: boolean;
  /** EU Trusted List (EUTL) integration for QTSP verification. Default: false. */
  eutlIntegration: boolean;

  // ── Audit & Security ─────────────────────────────────────────────────────
  /** Immutable audit logging to SQL Server. Default: true. */
  auditLogging: boolean;
  /** Real-time audit log streaming via SSE. Default: false. */
  realtimeAuditStream: boolean;
  /** IP-based access control for admin endpoints. Default: false. */
  ipAccessControl: boolean;

  // ── UI / UX ──────────────────────────────────────────────────────────────
  /** Alt+F1 contextual help system. Default: true. */
  contextualHelp: boolean;
  /** Alt+F2 database object inspector overlay. Default: false. */
  dbObjectInspector: boolean;
  /** Dashboard analytics charts (Recharts). Default: true. */
  dashboardCharts: boolean;
  /** Certificate chain visual explorer. Default: false. */
  certChainVisualizer: boolean;
}

// ─── Default Configuration (Need-to-Do Basis) ────────────────────────────────

export const DEFAULT_CONFIG: FeatureFlags = {
  // Core PKI (always on)
  x509Parsing: true,
  ocspRevocationCheck: false,
  crlFallback: false,
  timestampVerification: false,
  etsiComplianceLevels: false,
  postQuantumAssessment: false,
  riskScoring: true,
  certificateChainValidation: true,

  // Signature formats (core on, advanced off)
  padesValidation: true,
  cadesValidation: true,
  xadesValidation: true,
  jadesValidation: false,
  verifiableCredentials: false,

  // AI (off by default — requires API key)
  aiAssistant: false,
  ruleBasedAnalysis: true,
  anomalyDetection: false,

  // Blockchain (off by default)
  blockchainApproval: false,
  interCompanyWorkflows: false,
  merkleTreeIntegrity: false,

  // Compliance (off by default)
  eidasCompliance: false,
  esignActCompliance: false,
  gdprCompliance: false,
  nistCompliance: false,
  complianceExports: false,

  // Document management (core on)
  batchValidation: false,
  documentSigning: true,
  documentHistory: true,
  documentDeletion: true,

  // API & Integration (off by default)
  restApiKeys: false,
  webhookNotifications: false,
  apiRateLimiting: false,

  // CA Provider (switching on, advanced off)
  caProviderSwitching: true,
  acmeAutoRenewal: false,
  eutlIntegration: false,

  // Audit (core on, advanced off)
  auditLogging: true,
  realtimeAuditStream: false,
  ipAccessControl: false,

  // UI/UX (core on, advanced off)
  contextualHelp: true,
  dbObjectInspector: false,
  dashboardCharts: true,
  certChainVisualizer: false,
};

// ─── Feature Metadata (for UI display) ───────────────────────────────────────

export interface FeatureMeta {
  key: keyof FeatureFlags;
  label: string;
  description: string;
  category: string;
  tier: "core" | "standard" | "advanced" | "enterprise";
  requiresSecret?: string;
  standard?: string;
}

export const FEATURE_METADATA: FeatureMeta[] = [
  // PKI Engine
  { key: "x509Parsing", label: "X.509 Certificate Parsing", description: "Parse and inspect X.509 digital certificates including subject, issuer, SANs, key usage, and validity period using @peculiar/x509.", category: "PKI Engine", tier: "core", standard: "RFC 5280" },
  { key: "ocspRevocationCheck", label: "OCSP Revocation Checking", description: "Make live HTTP requests to the certificate's OCSP responder to verify in real-time whether a certificate has been revoked. Requires network access to CA infrastructure.", category: "PKI Engine", tier: "standard", standard: "RFC 6960" },
  { key: "crlFallback", label: "CRL Fallback", description: "Download and cache Certificate Revocation Lists as a fallback when OCSP is unavailable. CRLs can be large (MB+) and are cached for their validity period.", category: "PKI Engine", tier: "standard", standard: "RFC 5280 §6.3" },
  { key: "timestampVerification", label: "RFC 3161 Timestamp Verification", description: "Verify trusted timestamps embedded in signatures to prove a document was signed before a specific time, enabling Long-Term Validation (LTV) even after certificate expiry.", category: "PKI Engine", tier: "standard", standard: "RFC 3161" },
  { key: "etsiComplianceLevels", label: "ETSI Compliance Level Detection", description: "Detect the ETSI EN 319 102-1 compliance level of a signature: B (basic), B-T (with timestamp), B-LT (with revocation data), or B-LTA (archival). Required for eIDAS QES.", category: "PKI Engine", tier: "advanced", standard: "ETSI EN 319 102-1" },
  { key: "postQuantumAssessment", label: "Post-Quantum Readiness", description: "Assess whether signature algorithms are vulnerable to quantum computing attacks. Flags RSA/ECDSA as 'at risk' and identifies NIST FIPS 204 (ML-DSA) compliant algorithms.", category: "PKI Engine", tier: "enterprise", standard: "NIST FIPS 204" },
  { key: "riskScoring", label: "Risk Scoring Engine", description: "Compute a 0-100 risk score for each validation based on algorithm strength, key size, certificate age, revocation status, and timestamp freshness.", category: "PKI Engine", tier: "core" },
  { key: "certificateChainValidation", label: "Certificate Chain Validation", description: "Build and validate the full X.509 certificate chain from end-entity to root CA, verifying each link's signature, validity period, and key usage constraints.", category: "PKI Engine", tier: "core", standard: "RFC 5280 §6" },

  // Signature Formats
  { key: "padesValidation", label: "PAdES Validation (PDF)", description: "Validate PDF Advanced Electronic Signatures embedded in PDF documents. Supports PAdES-B, PAdES-T, PAdES-LT, and PAdES-LTA profiles.", category: "Signature Formats", tier: "core", standard: "ETSI EN 319 122-1" },
  { key: "cadesValidation", label: "CAdES Validation (CMS)", description: "Validate CMS Advanced Electronic Signatures in binary/PKCS#7 format. Used for software releases, firmware signing, and binary document signing.", category: "Signature Formats", tier: "core", standard: "ETSI EN 319 122-1" },
  { key: "xadesValidation", label: "XAdES Validation (XML)", description: "Validate XML Advanced Electronic Signatures embedded in or detached from XML documents. Common in e-invoicing (UBL, EDIFACT) and legal XML documents.", category: "Signature Formats", tier: "core", standard: "ETSI EN 319 132-1" },
  { key: "jadesValidation", label: "JAdES Validation (JSON)", description: "Validate JSON Advanced Electronic Signatures per ETSI TS 119 182-1. Emerging standard for API-native signing in REST/JSON environments.", category: "Signature Formats", tier: "advanced", standard: "ETSI TS 119 182-1" },
  { key: "verifiableCredentials", label: "W3C Verifiable Credentials", description: "Validate W3C Verifiable Credentials 2.0 — the emerging standard for decentralized digital identity and credential presentation used in eIDAS 2.0 EUDI Wallet.", category: "Signature Formats", tier: "enterprise", standard: "W3C VC 2.0" },

  // AI & Intelligence
  { key: "aiAssistant", label: "AI Validation Assistant (GPT-4o)", description: "Use Azure OpenAI GPT-4o to provide expert natural-language analysis of validation results, referencing ETSI, NIST, and eIDAS standards. Requires AZURE_OPENAI_API_KEY secret.", category: "AI & Intelligence", tier: "advanced", requiresSecret: "AZURE_OPENAI_API_KEY" },
  { key: "ruleBasedAnalysis", label: "Rule-Based Analysis", description: "Deterministic rule engine that generates structured analysis reports without AI. Always available as a fallback. Covers algorithm assessment, chain issues, and compliance gaps.", category: "AI & Intelligence", tier: "core" },
  { key: "anomalyDetection", label: "Anomaly Detection", description: "AI-powered pattern recognition to flag unusual signature patterns, unexpected certificate issuers, or suspicious timestamp sequences that may indicate forgery attempts.", category: "AI & Intelligence", tier: "enterprise", requiresSecret: "AZURE_OPENAI_API_KEY" },

  // Blockchain
  { key: "blockchainApproval", label: "Blockchain Approval Chains", description: "Create SHA3-256 hash-linked approval chains for documents requiring multi-party sign-off within your organization. Each approval block is cryptographically linked to the previous.", category: "Blockchain Approval", tier: "advanced" },
  { key: "interCompanyWorkflows", label: "Inter-Company Workflows", description: "Extend approval chains across organizational boundaries, enabling Company A to sign, Company B to countersign, and a notary to finalize — all in a tamper-evident chain.", category: "Blockchain Approval", tier: "enterprise" },
  { key: "merkleTreeIntegrity", label: "Merkle Tree Integrity", description: "Build a Merkle tree over all approval blocks for efficient integrity proofs. Allows proving a specific approval is part of the chain without revealing all blocks.", category: "Blockchain Approval", tier: "enterprise" },

  // Compliance
  { key: "eidasCompliance", label: "eIDAS 2.0 Compliance Matrix", description: "Full compliance matrix against EU Regulation 2024/1183 (eIDAS 2.0) covering QES, AdES, SES levels, QTSP requirements, and EUDI Wallet compatibility.", category: "Compliance", tier: "advanced", standard: "EU 2024/1183" },
  { key: "esignActCompliance", label: "ESIGN Act Compliance", description: "Compliance checks against the U.S. Electronic Signatures in Global and National Commerce Act (15 U.S.C. § 7001) for legally binding electronic signatures.", category: "Compliance", tier: "standard", standard: "15 U.S.C. § 7001" },
  { key: "gdprCompliance", label: "GDPR Compliance Reporting", description: "Assess signature validation processes against GDPR requirements: data minimization, purpose limitation, retention periods, and cross-border transfer rules.", category: "Compliance", tier: "advanced", standard: "EU 2016/679" },
  { key: "nistCompliance", label: "NIST SP 800-63-4 Compliance", description: "Validate against NIST Digital Identity Guidelines SP 800-63-4, covering identity assurance levels (IAL), authentication assurance levels (AAL), and federation assurance levels (FAL).", category: "Compliance", tier: "enterprise", standard: "NIST SP 800-63-4" },
  { key: "complianceExports", label: "Compliance Report Exports", description: "Generate downloadable compliance reports in JSON and PDF format for regulatory submissions, internal audits, and third-party assessments.", category: "Compliance", tier: "standard" },

  // Document Management
  { key: "batchValidation", label: "Batch Document Validation", description: "Upload and validate multiple signed documents simultaneously. Results are processed in parallel and aggregated into a batch report.", category: "Document Management", tier: "standard" },
  { key: "documentSigning", label: "Document Signing Workflow", description: "6-step guided wizard to digitally sign documents using PAdES, CAdES, XAdES, or JAdES format with PKCS#12 certificates.", category: "Document Management", tier: "core" },
  { key: "documentHistory", label: "Document History", description: "Persist all signed and validated documents to SQL Server with full metadata: direction, format, signer DN, risk score, compliance level, and timestamps.", category: "Document Management", tier: "core" },
  { key: "documentDeletion", label: "Document Deletion", description: "Allow admin users to delete document records with a confirmation dialog. All deletions are recorded in the audit log.", category: "Document Management", tier: "core" },

  // API & Integration
  { key: "restApiKeys", label: "REST API Key Management", description: "Generate and manage API keys for programmatic access to the validation engine via REST endpoints. Supports per-key rate limits and scopes.", category: "API & Integration", tier: "standard" },
  { key: "webhookNotifications", label: "Webhook Notifications", description: "Send HTTP POST callbacks to configured URLs when validation completes, a signature fails, or a certificate is about to expire.", category: "API & Integration", tier: "advanced" },
  { key: "apiRateLimiting", label: "API Rate Limiting", description: "Enforce per-key and per-IP rate limits on all API endpoints to prevent abuse and ensure fair resource allocation.", category: "API & Integration", tier: "standard" },

  // CA Provider
  { key: "caProviderSwitching", label: "CA Provider Switching", description: "Switch between ZeroSSL (free), DigiCert (enterprise), SSL.com (document signing), and self-hosted CA providers at runtime without code changes.", category: "CA Provider", tier: "core" },
  { key: "acmeAutoRenewal", label: "ACME Auto-Renewal", description: "Automatically renew certificates via the ACME protocol (RFC 8555) before expiry. Supports Let's Encrypt, ZeroSSL, and any ACME-compatible CA.", category: "CA Provider", tier: "advanced", standard: "RFC 8555" },
  { key: "eutlIntegration", label: "EU Trusted List (EUTL)", description: "Query the European Commission's Trusted List Browser to verify whether a signer's certificate was issued by an EU-recognized Qualified Trust Service Provider (QTSP).", category: "CA Provider", tier: "enterprise", standard: "EU 2024/1183 Art. 22" },

  // Audit & Security
  { key: "auditLogging", label: "Audit Logging", description: "Record all validation activities, user actions, and system events to an immutable SQL Server audit log table for regulatory compliance and forensic investigation.", category: "Audit & Security", tier: "core" },
  { key: "realtimeAuditStream", label: "Real-Time Audit Stream", description: "Stream audit log entries to the browser in real-time via Server-Sent Events (SSE) for live monitoring dashboards and SIEM integrations.", category: "Audit & Security", tier: "advanced" },
  { key: "ipAccessControl", label: "IP Access Control", description: "Restrict admin endpoints to a whitelist of IP addresses or CIDR ranges. Requests from unlisted IPs receive a 403 Forbidden response.", category: "Audit & Security", tier: "enterprise" },

  // UI/UX
  { key: "contextualHelp", label: "Alt+F1 Contextual Help", description: "Press Alt+F1 on any screen to see plain-language explanations of every UI element, button, field, and data column with references to relevant cryptographic standards.", category: "UI / UX", tier: "core" },
  { key: "dbObjectInspector", label: "Alt+F2 DB Object Inspector", description: "Press Alt+F2 to display the SQL Server tables and columns used by the current page in small font at the bottom-left of the screen — for developer debugging.", category: "UI / UX", tier: "standard" },
  { key: "dashboardCharts", label: "Dashboard Analytics Charts", description: "Recharts-powered analytics on the dashboard: weekly validation trend, status distribution donut, format breakdown, and risk score histogram.", category: "UI / UX", tier: "core" },
  { key: "certChainVisualizer", label: "Certificate Chain Visualizer", description: "Interactive visual diagram of the full X.509 certificate chain from end-entity to root CA, with color-coded validity, revocation status, and key usage indicators.", category: "UI / UX", tier: "advanced" },
];

// ─── Config Loader ────────────────────────────────────────────────────────────

const CONFIG_FILE_PATH = path.resolve(process.cwd(), "config.json");

let _config: FeatureFlags | null = null;

export function loadConfig(): FeatureFlags {
  if (_config) return _config;

  let overrides: Partial<{ features: Partial<FeatureFlags> }> = {};

  if (fs.existsSync(CONFIG_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(CONFIG_FILE_PATH, "utf-8");
      overrides = JSON.parse(raw);
      console.log("[Config] Loaded config.json — applying feature overrides");
    } catch (err) {
      console.warn("[Config] Failed to parse config.json, using defaults:", err);
    }
  } else {
    console.log("[Config] No config.json found — running in minimal mode (need-to-do basis)");
  }

  _config = {
    ...DEFAULT_CONFIG,
    ...(overrides.features ?? {}),
  };

  // Log enabled features
  const enabled = Object.entries(_config)
    .filter(([, v]) => v)
    .map(([k]) => k);
  console.log(`[Config] ${enabled.length} features enabled:`, enabled.join(", "));

  return _config;
}

export function getConfig(): FeatureFlags {
  return _config ?? loadConfig();
}

/** Reload config from disk (used after admin updates config.json) */
export function reloadConfig(): FeatureFlags {
  _config = null;
  return loadConfig();
}

/** Update a single feature flag at runtime and persist to config.json */
export function updateFeatureFlag(key: keyof FeatureFlags, value: boolean): FeatureFlags {
  const current = getConfig();
  current[key] = value;
  _config = current;

  // Persist to config.json
  let existing: Record<string, unknown> = {};
  if (fs.existsSync(CONFIG_FILE_PATH)) {
    try {
      existing = JSON.parse(fs.readFileSync(CONFIG_FILE_PATH, "utf-8"));
    } catch {
      existing = {};
    }
  }

  const updated = {
    ...existing,
    features: {
      ...((existing.features as Record<string, unknown>) ?? {}),
      [key]: value,
    },
  };

  fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(updated, null, 2), "utf-8");
  console.log(`[Config] Feature '${key}' set to ${value} and persisted to config.json`);

  return _config;
}

/** Get all feature flags with their metadata for UI display */
export function getConfigWithMeta(): Array<FeatureMeta & { enabled: boolean }> {
  const cfg = getConfig();
  return FEATURE_METADATA.map(meta => ({
    ...meta,
    enabled: cfg[meta.key],
  }));
}
