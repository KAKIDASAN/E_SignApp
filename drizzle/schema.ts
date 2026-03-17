import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  bigint,
  float,
  boolean,
  json,
} from "drizzle-orm/mysql-core";

// ─── Users ────────────────────────────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  // RBAC extended role: admin | signer | auditor | viewer
  rbacRole: mysqlEnum("rbacRole", ["admin", "signer", "auditor", "viewer"]).default("viewer").notNull(),
  designation: varchar("designation", { length: 256 }),
  department: varchar("department", { length: 128 }),
  // JSON array of permission keys e.g. ["dashboard","sign","validate"]
  permissions: json("permissions").$type<string[]>().default([]),
  isLocalAuth: boolean("isLocalAuth").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
// ─── Local Auth (email + bcrypt password for admin-created users) ─────────────
export const localAuth = mysqlTable("localAuth", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 256 }).notNull(),
  mustChangePassword: boolean("mustChangePassword").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type LocalAuth = typeof localAuth.$inferSelect;
export type InsertLocalAuth = typeof localAuth.$inferInsert;

// ─── Validation Documents ─────────────────────────────────────────────────────
export const validationDocuments = mysqlTable("validationDocuments", {
  id: int("id").autoincrement().primaryKey(),
  filename: varchar("filename", { length: 512 }).notNull(),
  originalName: varchar("originalName", { length: 512 }),
  fileUrl: text("fileUrl").notNull(),
  fileKey: varchar("fileKey", { length: 512 }).notNull(),
  fileSize: bigint("fileSize", { mode: "number" }),
  mimeType: varchar("mimeType", { length: 128 }),
  uploadedBy: int("uploadedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ValidationDocument = typeof validationDocuments.$inferSelect;
export type InsertValidationDocument = typeof validationDocuments.$inferInsert;

// ─── Validation Results ───────────────────────────────────────────────────────
export const validationResults = mysqlTable("validationResults", {
  id: int("id").autoincrement().primaryKey(),
  documentId: int("documentId").notNull(),
  overallScore: int("overallScore").default(0).notNull(),
  isValid: boolean("isValid").default(false).notNull(),
  signerCount: int("signerCount").default(0).notNull(),
  integrityValid: boolean("integrityValid").default(false).notNull(),
  certTrusted: boolean("certTrusted").default(false).notNull(),
  timestampPresent: boolean("timestampPresent").default(false).notNull(),
  ocspStatus: varchar("ocspStatus", { length: 32 }),
  summary: text("summary"),
  rawReport: json("rawReport"),
  validatedAt: timestamp("validatedAt").defaultNow().notNull(),
  validatedBy: int("validatedBy"),
});
export type ValidationResult = typeof validationResults.$inferSelect;
export type InsertValidationResult = typeof validationResults.$inferInsert;

// ─── Signature Records ────────────────────────────────────────────────────────
export const signatureRecords = mysqlTable("signatureRecords", {
  id: int("id").autoincrement().primaryKey(),
  validationId: int("validationId").notNull(),
  signerName: varchar("signerName", { length: 512 }),
  signerEmail: varchar("signerEmail", { length: 320 }),
  signerOrg: varchar("signerOrg", { length: 512 }),
  issuerName: varchar("issuerName", { length: 512 }),
  issuerOrg: varchar("issuerOrg", { length: 512 }),
  serialNumber: varchar("serialNumber", { length: 256 }),
  validFrom: timestamp("validFrom"),
  validTo: timestamp("validTo"),
  sigAlgorithm: varchar("sigAlgorithm", { length: 128 }),
  keySize: int("keySize"),
  ocspStatus: varchar("ocspStatus", { length: 32 }).default("unknown"),
  ocspUrl: varchar("ocspUrl", { length: 1024 }),
  ocspCheckedAt: timestamp("ocspCheckedAt"),
  timestampPresent: boolean("timestampPresent").default(false).notNull(),
  timestampTime: timestamp("timestampTime"),
  tsaName: varchar("tsaName", { length: 512 }),
  timestampValid: boolean("timestampValid").default(false).notNull(),
  integrityValid: boolean("integrityValid").default(false).notNull(),
  certTrusted: boolean("certTrusted").default(false).notNull(),
  certChain: json("certChain"),
  fingerprint: varchar("fingerprint", { length: 128 }),
  signatureIndex: int("signatureIndex").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type SignatureRecord = typeof signatureRecords.$inferSelect;
export type InsertSignatureRecord = typeof signatureRecords.$inferInsert;

// ─── Audit Logs ───────────────────────────────────────────────────────────────
export const auditLogs = mysqlTable("auditLogs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  userEmail: varchar("userEmail", { length: 320 }),
  action: varchar("action", { length: 128 }).notNull(),
  documentId: int("documentId"),
  details: text("details"),
  ipAddress: varchar("ipAddress", { length: 64 }),
  status: mysqlEnum("status", ["success", "failure", "warning"]).default("success").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

// ─── Key Vault ────────────────────────────────────────────────────────────────
export const keyVault = mysqlTable("keyVault", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  keyName: varchar("keyName", { length: 256 }).notNull(),
  keyType: varchar("keyType", { length: 32 }).default("RSA").notNull(),
  algorithm: varchar("algorithm", { length: 64 }).default("RSA").notNull(),
  keySize: int("keySize").default(2048).notNull(),
  publicKey: text("publicKey").notNull(),
  encryptedPrivateKey: text("encryptedPrivateKey").notNull(),
  fingerprint: varchar("fingerprint", { length: 128 }),
  status: varchar("status", { length: 32 }).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type KeyVaultEntry = typeof keyVault.$inferSelect;
export type InsertKeyVaultEntry = typeof keyVault.$inferInsert;

// ─── PKI Certificates ─────────────────────────────────────────────────────────
export const pkiCertificates = mysqlTable("pkiCertificates", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  subject: varchar("subject", { length: 512 }),
  commonName: varchar("commonName", { length: 256 }),
  organization: varchar("organization", { length: 256 }),
  email: varchar("email", { length: 320 }),
  issuer: varchar("issuer", { length: 512 }),
  serialNumber: varchar("serialNumber", { length: 256 }),
  certPem: text("certPem"),
  keyVaultId: int("keyVaultId"),
  isCA: boolean("isCA").default(false).notNull(),
  parentCaId: int("parentCaId"),
  validFrom: timestamp("validFrom"),
  validTo: timestamp("validTo"),
  status: varchar("status", { length: 32 }).default("active").notNull(),
  certType: varchar("certType", { length: 64 }).default("user").notNull(),
  sigAlgorithm: varchar("sigAlgorithm", { length: 128 }),
  keyUsage: varchar("keyUsage", { length: 512 }),
  importedFrom: varchar("importedFrom", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PkiCertificate = typeof pkiCertificates.$inferSelect;
export type InsertPkiCertificate = typeof pkiCertificates.$inferInsert;

// ─── CA Registry ──────────────────────────────────────────────────────────────
export const caRegistry = mysqlTable("caRegistry", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  type: varchar("type", { length: 32 }).default("root").notNull(),
  certPem: text("certPem"),
  encryptedPrivateKey: text("encryptedPrivateKey"),
  subject: varchar("subject", { length: 512 }),
  serialNumber: varchar("serialNumber", { length: 256 }),
  validFrom: timestamp("validFrom"),
  validTo: timestamp("validTo"),
  status: varchar("status", { length: 32 }).default("active").notNull(),
  parentCaId: int("parentCaId"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CaRegistryEntry = typeof caRegistry.$inferSelect;
export type InsertCaRegistryEntry = typeof caRegistry.$inferInsert;

// ─── CSR Requests ─────────────────────────────────────────────────────────────
export const csrRequests = mysqlTable("csrRequests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  csrPem: text("csrPem"),
  subject: varchar("subject", { length: 512 }),
  commonName: varchar("commonName", { length: 256 }),
  organization: varchar("organization", { length: 256 }),
  email: varchar("email", { length: 320 }),
  keyVaultId: int("keyVaultId"),
  status: varchar("status", { length: 32 }).default("pending").notNull(),
  issuedCertId: int("issuedCertId"),
  caId: int("caId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CsrRequest = typeof csrRequests.$inferSelect;
export type InsertCsrRequest = typeof csrRequests.$inferInsert;

// ─── Signed Documents ─────────────────────────────────────────────────────────
export const signedDocuments = mysqlTable("signedDocuments", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  originalName: varchar("originalName", { length: 512 }),
  originalFileUrl: text("originalFileUrl"),
  originalFileKey: varchar("originalFileKey", { length: 512 }),
  signedFileUrl: text("signedFileUrl"),
  signedFileKey: varchar("signedFileKey", { length: 512 }),
  certId: int("certId"),
  signerName: varchar("signerName", { length: 512 }),
  signerEmail: varchar("signerEmail", { length: 320 }),
  algorithm: varchar("algorithm", { length: 128 }),
  timestampUsed: boolean("timestampUsed").default(false).notNull(),
  tsaUrl: varchar("tsaUrl", { length: 512 }),
  signatureHash: varchar("signatureHash", { length: 256 }),
  fileSize: bigint("fileSize", { mode: "number" }),
  signedAt: timestamp("signedAt").defaultNow().notNull(),
});
export type SignedDocument = typeof signedDocuments.$inferSelect;
export type InsertSignedDocument = typeof signedDocuments.$inferInsert;

// ─── Workflow Templates ───────────────────────────────────────────────────────
export const workflowTemplates = mysqlTable("workflowTemplates", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  description: text("description"),
  type: varchar("type", { length: 32 }).default("sequential").notNull(),
  steps: json("steps"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type WorkflowTemplate = typeof workflowTemplates.$inferSelect;
export type InsertWorkflowTemplate = typeof workflowTemplates.$inferInsert;

// ─── Workflow Instances ───────────────────────────────────────────────────────
export const workflowInstances = mysqlTable("workflowInstances", {
  id: int("id").autoincrement().primaryKey(),
  templateId: int("templateId"),
  name: varchar("name", { length: 256 }),
  documentName: varchar("documentName", { length: 512 }),
  documentUrl: text("documentUrl"),
  documentKey: varchar("documentKey", { length: 512 }),
  status: varchar("status", { length: 32 }).default("pending").notNull(),
  currentStep: int("currentStep").default(0).notNull(),
  signers: json("signers"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});
export type WorkflowInstance = typeof workflowInstances.$inferSelect;
export type InsertWorkflowInstance = typeof workflowInstances.$inferInsert;

// ─── API Keys ─────────────────────────────────────────────────────────────────
export const apiKeys = mysqlTable("apiKeys", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 256 }).notNull(),
  keyPrefix: varchar("keyPrefix", { length: 16 }).notNull(),
  keyHash: varchar("keyHash", { length: 256 }).notNull(),
  permissions: json("permissions"),
  lastUsedAt: timestamp("lastUsedAt"),
  expiresAt: timestamp("expiresAt"),
  status: varchar("status", { length: 32 }).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ApiKey = typeof apiKeys.$inferSelect;
export type InsertApiKey = typeof apiKeys.$inferInsert;

// ─── Webhooks ─────────────────────────────────────────────────────────────────
export const webhooks = mysqlTable("webhooks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 256 }).notNull(),
  url: text("url").notNull(),
  events: json("events"),
  secret: varchar("secret", { length: 256 }),
  active: boolean("active").default(true).notNull(),
  lastTriggeredAt: timestamp("lastTriggeredAt"),
  failureCount: int("failureCount").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Webhook = typeof webhooks.$inferSelect;
export type InsertWebhook = typeof webhooks.$inferInsert;

// ─── Feature Flags ────────────────────────────────────────────────────────────
export const featureFlags = mysqlTable("featureFlags", {
  id: int("id").autoincrement().primaryKey(),
  featureName: varchar("featureName", { length: 128 }).notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  description: text("description"),
  updatedBy: int("updatedBy"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type FeatureFlag = typeof featureFlags.$inferSelect;
export type InsertFeatureFlag = typeof featureFlags.$inferInsert;

// ─── Workflow Steps ───────────────────────────────────────────────────────────
// Each row is one step in a workflow instance (one per signer in the chain)
export const workflowSteps = mysqlTable("workflowSteps", {
  id: int("id").autoincrement().primaryKey(),
  instanceId: int("instanceId").notNull(),
  stepOrder: int("stepOrder").notNull(),           // 1-based order
  assignedUserId: int("assignedUserId"),            // null = any user with matching designation
  assignedDesignation: varchar("assignedDesignation", { length: 128 }), // e.g. "Senior Manager"
  assignedName: varchar("assignedName", { length: 256 }),
  // Status: pending | in_progress | signed | rejected | skipped
  status: varchar("status", { length: 32 }).default("pending").notNull(),
  signedAt: timestamp("signedAt"),
  rejectedAt: timestamp("rejectedAt"),
  comment: text("comment"),
  // PKCS#7 signature data (base64 encoded)
  signatureData: text("signatureData"),
  // Certificate info used for signing
  signerCertSubject: varchar("signerCertSubject", { length: 512 }),
  signerCertSerial: varchar("signerCertSerial", { length: 128 }),
  signerCertExpiry: timestamp("signerCertExpiry"),
  // Hash of the document at time of signing (for integrity verification)
  documentHashAtSign: varchar("documentHashAtSign", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type WorkflowStep = typeof workflowSteps.$inferSelect;
export type InsertWorkflowStep = typeof workflowSteps.$inferInsert;

// ─── Workflow Audit Trail ─────────────────────────────────────────────────────
export const workflowAudit = mysqlTable("workflowAudit", {
  id: int("id").autoincrement().primaryKey(),
  instanceId: int("instanceId").notNull(),
  stepId: int("stepId"),                           // null for instance-level events
  userId: int("userId"),
  userName: varchar("userName", { length: 256 }),
  action: varchar("action", { length: 64 }).notNull(), // created|signed|rejected|verified|completed|delegated
  detail: text("detail"),
  ipAddress: varchar("ipAddress", { length: 64 }),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});
export type WorkflowAudit = typeof workflowAudit.$inferSelect;
export type InsertWorkflowAudit = typeof workflowAudit.$inferInsert;

// ─── Document Routing (Send to Next User) ─────────────────────────────────────
export const documentRouting = mysqlTable("documentRouting", {
  id: int("id").autoincrement().primaryKey(),
  documentId: int("documentId").notNull(),
  fromUserId: int("fromUserId").notNull(),
  toUserId: int("toUserId").notNull(),
  fromUserName: varchar("fromUserName", { length: 256 }),
  toUserName: varchar("toUserName", { length: 256 }),
  department: varchar("department", { length: 128 }),
  designation: varchar("designation", { length: 256 }),
  workflowStep: varchar("workflowStep", { length: 128 }),
  status: varchar("status", { length: 32 }).default("pending").notNull(), // pending | viewed | signed | rejected
  message: text("message"),
  sentAt: timestamp("sentAt").defaultNow().notNull(),
  viewedAt: timestamp("viewedAt"),
  completedAt: timestamp("completedAt"),
});
export type DocumentRouting = typeof documentRouting.$inferSelect;
export type InsertDocumentRouting = typeof documentRouting.$inferInsert;

// ─── Staff Members (PKI provisioning) ─────────────────────────────────────────
// This table stores the full staff directory used for PKI certificate provisioning.
// It is separate from the `users` table (which is for platform login) and represents
// the organisation's staff roster that needs digital certificates.
export const staffMembers = mysqlTable("staffMembers", {
  id: int("id").autoincrement().primaryKey(),
  staffId: varchar("staffId", { length: 64 }).notNull().unique(),  // e.g. "EMP-001"
  firstName: varchar("firstName", { length: 128 }).notNull(),
  lastName: varchar("lastName", { length: 128 }).notNull(),
  fullName: varchar("fullName", { length: 256 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  department: varchar("department", { length: 128 }),
  jobTitle: varchar("jobTitle", { length: 256 }),
  hireDate: varchar("hireDate", { length: 32 }),
  status: varchar("status", { length: 32 }).default("active").notNull(),
  // PKI provisioning fields
  pkiStatus: varchar("pkiStatus", { length: 32 }).default("pending").notNull(), // pending | provisioned | revoked
  certSerial: varchar("certSerial", { length: 128 }),
  fingerprint: varchar("fingerprint", { length: 256 }),
  certNotBefore: varchar("certNotBefore", { length: 64 }),
  certNotAfter: varchar("certNotAfter", { length: 64 }),
  p12Password: varchar("p12Password", { length: 128 }),
  publicKeyPem: text("publicKeyPem"),
  certificatePem: text("certificatePem"),
  encryptedPrivateKey: text("encryptedPrivateKey"),
  provisionedAt: timestamp("provisionedAt"),
  // Additional signing information (for Word/PDF signature appearance)
  signerRoleTitle: varchar("signerRoleTitle", { length: 256 }),
  addressLine1: varchar("addressLine1", { length: 256 }),
  addressLine2: varchar("addressLine2", { length: 256 }),
  city: varchar("city", { length: 128 }),
  postalCode: varchar("postalCode", { length: 32 }),
  stateProvince: varchar("stateProvince", { length: 128 }),
  countryRegion: varchar("countryRegion", { length: 128 }),
  commitmentType: varchar("commitmentType", { length: 256 }),
  purposeForSigning: varchar("purposeForSigning", { length: 512 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type StaffMember = typeof staffMembers.$inferSelect;
export type InsertStaffMember = typeof staffMembers.$inferInsert;

// ─── Provisioning Job State ────────────────────────────────────────────────────
// Tracks the state of the background provisioning job (runs server-side).
export const provisioningJob = mysqlTable("provisioningJob", {
  id: int("id").autoincrement().primaryKey(),
  running: boolean("running").default(false).notNull(),
  total: int("total").default(0).notNull(),
  provisioned: int("provisioned").default(0).notNull(),
  failed: int("failed").default(0).notNull(),
  startedAt: timestamp("startedAt"),
  finishedAt: timestamp("finishedAt"),
  error: text("error"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type ProvisioningJob = typeof provisioningJob.$inferSelect;
