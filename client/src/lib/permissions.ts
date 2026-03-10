/**
 * RBAC Permission Keys
 * Each module has a unique permission key. Admin users with ["*"] can access all.
 */
export const PERMISSIONS = {
  DASHBOARD: "dashboard",
  SIGN_DOCUMENT: "sign",
  VALIDATE_SIGNATURE: "validate",
  DOCUMENT_HISTORY: "history",
  CERTIFICATES: "certificates",
  KEY_GENERATOR: "keys",
  KEY_VAULT: "vault",
  COMPLIANCE_REPORTS: "compliance",
  AUDIT_LOGS: "audit",
  USER_MANAGEMENT: "users",
  API_KEYS: "api_keys",
  BLOCKCHAIN: "blockchain",
  AI_ASSISTANT: "ai",
  ADVANCED_SIGNING: "advanced_signing",
  BULK_SIGNING: "bulk_signing",
  CSR_WIZARD: "csr",
  CERT_IMPORT: "cert_import",
  INTERNAL_CA: "internal_ca",
  WORKFLOWS: "workflows",
  WEBHOOKS: "webhooks",
  EMAIL_SIGNING: "email_signing",
  CERT_RENEWAL: "cert_renewal",
  SIGNATURE_POLICIES: "sig_policies",
  EXCHANGE_PLUGINS: "exchange_plugins",
  PLAYGROUND: "playground",
  EIDAS: "eidas",
  CONFIG: "config",
  CA_PROVIDER: "ca_provider",
  STAFF_PKI: "staff_pki",
  SIGNING_RULES: "signing_rules",
  WORKFLOW_DESIGNER: "workflow_designer",
  APPROVAL_WORKFLOW: "approval_workflow",
  DOC_TYPES: "doc_types",
  SLA_DASHBOARD: "sla_dashboard",
  SYSTEM_LOGS: "system_logs",
  EMPLOYEE_DIRECTORY: "employee_directory",
  DOCUMENT_INBOX: "document_inbox",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Default permissions for each RBAC role
 */
export const ROLE_DEFAULT_PERMISSIONS: Record<string, string[]> = {
  admin: ["*"],
  signer: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.SIGN_DOCUMENT,
    PERMISSIONS.DOCUMENT_HISTORY,
    PERMISSIONS.KEY_GENERATOR,
    PERMISSIONS.KEY_VAULT,
    PERMISSIONS.CERTIFICATES,
    PERMISSIONS.ADVANCED_SIGNING,
    PERMISSIONS.BULK_SIGNING,
    PERMISSIONS.WORKFLOWS,
    PERMISSIONS.APPROVAL_WORKFLOW,
    PERMISSIONS.EMAIL_SIGNING,
    PERMISSIONS.EMPLOYEE_DIRECTORY,
    PERMISSIONS.DOCUMENT_INBOX,
  ],
  auditor: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.VALIDATE_SIGNATURE,
    PERMISSIONS.DOCUMENT_HISTORY,
    PERMISSIONS.AUDIT_LOGS,
    PERMISSIONS.COMPLIANCE_REPORTS,
    PERMISSIONS.EIDAS,
    PERMISSIONS.BLOCKCHAIN,
  ],
  viewer: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.DOCUMENT_HISTORY,
  ],
};

/**
 * Check if a user has a given permission.
 * Admin users with ["*"] pass all checks.
 */
export function hasPermission(userPermissions: string[] | null | undefined, permission: string): boolean {
  if (!userPermissions) return false;
  if (userPermissions.includes("*")) return true;
  return userPermissions.includes(permission);
}

/**
 * Human-readable labels for permission keys
 */
export const PERMISSION_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  sign: "Sign Document",
  validate: "Validate Signature",
  history: "Document History",
  certificates: "Certificates",
  keys: "Key Generator",
  vault: "Key Vault",
  compliance: "Compliance Reports",
  audit: "Audit Logs",
  users: "User Management",
  api_keys: "API Keys",
  blockchain: "Blockchain Explorer",
  ai: "AI Assistant",
  advanced_signing: "Advanced Signing",
  bulk_signing: "Bulk Signing",
  csr: "CSR Wizard",
  cert_import: "Certificate Import",
  internal_ca: "Internal CA",
  workflows: "Multi-Party Workflow",
  webhooks: "Webhooks",
  email_signing: "Email Signing (S/MIME)",
  cert_renewal: "Certificate Renewal",
  sig_policies: "Signature Policies",
  exchange_plugins: "Exchange Plugins",
  playground: "Signature Playground",
  eidas: "eIDAS 2.0 Matrix",
  config: "Feature Configuration",
  ca_provider: "CA Provider",
  staff_pki: "Staff PKI",
  signing_rules: "Signing Rules",
  workflow_designer: "Workflow Designer",
  approval_workflow: "Approval Workflow",
  doc_types: "Document Types",
  sla_dashboard: "SLA Dashboard",
  system_logs: "System Logs",
  employee_directory: "Employee Directory",
  document_inbox: "Document Inbox",
};

/**
 * All available permissions as a flat list for the UI
 */
export const ALL_PERMISSIONS = Object.values(PERMISSIONS);
