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
  department: varchar("department", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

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
