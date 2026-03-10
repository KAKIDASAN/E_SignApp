import { and, desc, eq, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  AuditLog,
  InsertAuditLog,
  InsertSignatureRecord,
  InsertUser,
  InsertValidationDocument,
  InsertValidationResult,
  LocalAuth,
  SignatureRecord,
  User,
  ValidationDocument,
  ValidationResult,
  auditLogs,
  localAuth,
  signatureRecords,
  users,
  validationDocuments,
  validationResults,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ────────────────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const value = user[field];
    if (value === undefined) continue;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string): Promise<User | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0] ?? null;
}

export async function getAllUsers(limit = 100, offset = 0): Promise<User[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(desc(users.createdAt)).limit(limit).offset(offset);
}

export async function getUserById(id: number): Promise<User | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result[0] ?? null;
}

export async function updateUserRole(id: number, role: "user" | "admin"): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ role }).where(eq(users.id, id));
}

export async function deleteUser(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(users).where(eq(users.id, id));
}

export async function countUsers(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(users);
  return result[0]?.count ?? 0;
}

// ─── Validation Documents ─────────────────────────────────────────────────────

export async function createValidationDocument(doc: InsertValidationDocument): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(validationDocuments).values(doc);
  return (result[0] as { insertId: number }).insertId;
}

export async function getValidationDocumentById(id: number): Promise<ValidationDocument | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(validationDocuments).where(eq(validationDocuments.id, id)).limit(1);
  return result[0] ?? null;
}

export async function listValidationDocuments(
  userId?: number,
  limit = 50,
  offset = 0
): Promise<ValidationDocument[]> {
  const db = await getDb();
  if (!db) return [];
  const query = db.select().from(validationDocuments).orderBy(desc(validationDocuments.createdAt)).limit(limit).offset(offset);
  if (userId) query.where(eq(validationDocuments.uploadedBy, userId));
  return query;
}

export async function deleteValidationDocument(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(validationDocuments).where(eq(validationDocuments.id, id));
}

export async function countValidationDocuments(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(validationDocuments);
  return result[0]?.count ?? 0;
}

// ─── Validation Results ───────────────────────────────────────────────────────

export async function createValidationResult(res: InsertValidationResult): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(validationResults).values(res);
  return (result[0] as { insertId: number }).insertId;
}

export async function getValidationResultByDocumentId(documentId: number): Promise<ValidationResult | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select()
    .from(validationResults)
    .where(eq(validationResults.documentId, documentId))
    .orderBy(desc(validationResults.validatedAt))
    .limit(1);
  return result[0] ?? null;
}

export async function getValidationResultById(id: number): Promise<ValidationResult | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(validationResults).where(eq(validationResults.id, id)).limit(1);
  return result[0] ?? null;
}

export async function listValidationResults(limit = 50, offset = 0): Promise<ValidationResult[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(validationResults).orderBy(desc(validationResults.validatedAt)).limit(limit).offset(offset);
}

export async function deleteValidationResult(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(validationResults).where(eq(validationResults.id, id));
}

export async function countValidationResults(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(validationResults);
  return result[0]?.count ?? 0;
}

export async function countValidResultsByScore(): Promise<{ valid: number; invalid: number; partial: number }> {
  const db = await getDb();
  if (!db) return { valid: 0, invalid: 0, partial: 0 };
  const result = await db
    .select({ isValid: validationResults.isValid, overallScore: validationResults.overallScore, count: sql<number>`count(*)` })
    .from(validationResults)
    .groupBy(validationResults.isValid, validationResults.overallScore);

  let valid = 0, invalid = 0, partial = 0;
  for (const row of result) {
    if (row.isValid && row.overallScore >= 80) valid += row.count;
    else if (!row.isValid && row.overallScore < 40) invalid += row.count;
    else partial += row.count;
  }
  return { valid, invalid, partial };
}

// ─── Signature Records ────────────────────────────────────────────────────────

export async function createSignatureRecord(sig: InsertSignatureRecord): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(signatureRecords).values(sig);
  return (result[0] as { insertId: number }).insertId;
}

export async function getSignatureRecordsByValidationId(validationId: number): Promise<SignatureRecord[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(signatureRecords)
    .where(eq(signatureRecords.validationId, validationId))
    .orderBy(signatureRecords.signatureIndex);
}

export async function getSignatureRecordById(id: number): Promise<SignatureRecord | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(signatureRecords).where(eq(signatureRecords.id, id)).limit(1);
  return result[0] ?? null;
}

export async function deleteSignatureRecordsByValidationId(validationId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(signatureRecords).where(eq(signatureRecords.validationId, validationId));
}

// ─── Audit Logs ───────────────────────────────────────────────────────────────

export async function createAuditLog(log: InsertAuditLog): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.insert(auditLogs).values(log);
}

export async function listAuditLogs(
  userId?: number,
  documentId?: number,
  action?: string,
  limit = 100,
  offset = 0
): Promise<AuditLog[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (userId) conditions.push(eq(auditLogs.userId, userId));
  if (documentId) conditions.push(eq(auditLogs.documentId, documentId));
  if (action) conditions.push(like(auditLogs.action, `%${action}%`));
  const query = db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit).offset(offset);
  if (conditions.length > 0) query.where(and(...conditions));
  return query;
}

export async function countAuditLogs(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(auditLogs);
  return result[0]?.count ?? 0;
}

// ─── Key Vault ────────────────────────────────────────────────────────────────
import {
  KeyVaultEntry, InsertKeyVaultEntry, keyVault,
  PkiCertificate, InsertPkiCertificate, pkiCertificates,
  CaRegistryEntry, InsertCaRegistryEntry, caRegistry,
  CsrRequest, InsertCsrRequest, csrRequests,
  SignedDocument, InsertSignedDocument, signedDocuments,
  WorkflowTemplate, InsertWorkflowTemplate, workflowTemplates,
  WorkflowInstance, InsertWorkflowInstance, workflowInstances,
  WorkflowStep, InsertWorkflowStep, workflowSteps,
  WorkflowAudit, InsertWorkflowAudit, workflowAudit,
  ApiKey, InsertApiKey, apiKeys,
  Webhook, InsertWebhook, webhooks,
  FeatureFlag, featureFlags,
} from "../drizzle/schema";

export async function createKeyVaultEntry(entry: InsertKeyVaultEntry): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(keyVault).values(entry);
  return (result[0] as { insertId: number }).insertId;
}

export async function listKeyVaultEntries(userId: number): Promise<KeyVaultEntry[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(keyVault).where(and(eq(keyVault.userId, userId), eq(keyVault.status, "active"))).orderBy(desc(keyVault.createdAt));
}

export async function getKeyVaultEntryById(id: number): Promise<KeyVaultEntry | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(keyVault).where(eq(keyVault.id, id)).limit(1);
  return result[0] ?? null;
}

export async function deleteKeyVaultEntry(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(keyVault).set({ status: "revoked" }).where(eq(keyVault.id, id));
}

export async function countKeyVaultEntries(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(keyVault).where(and(eq(keyVault.userId, userId), eq(keyVault.status, "active")));
  return result[0]?.count ?? 0;
}

// ─── PKI Certificates ─────────────────────────────────────────────────────────

export async function createPkiCertificate(cert: InsertPkiCertificate): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(pkiCertificates).values(cert);
  return (result[0] as { insertId: number }).insertId;
}

export async function listPkiCertificates(userId: number, limit = 50): Promise<PkiCertificate[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(pkiCertificates).where(eq(pkiCertificates.userId, userId)).orderBy(desc(pkiCertificates.createdAt)).limit(limit);
}

export async function getPkiCertificateById(id: number): Promise<PkiCertificate | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(pkiCertificates).where(eq(pkiCertificates.id, id)).limit(1);
  return result[0] ?? null;
}

export async function deletePkiCertificate(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(pkiCertificates).set({ status: "revoked" }).where(eq(pkiCertificates.id, id));
}

export async function countPkiCertificates(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(pkiCertificates).where(and(eq(pkiCertificates.userId, userId), eq(pkiCertificates.status, "active")));
  return result[0]?.count ?? 0;
}

// ─── CA Registry ──────────────────────────────────────────────────────────────

export async function createCaEntry(ca: InsertCaRegistryEntry): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(caRegistry).values(ca);
  return (result[0] as { insertId: number }).insertId;
}

export async function listCaEntries(): Promise<CaRegistryEntry[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(caRegistry).where(eq(caRegistry.status, "active")).orderBy(desc(caRegistry.createdAt));
}

export async function getCaEntryById(id: number): Promise<CaRegistryEntry | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(caRegistry).where(eq(caRegistry.id, id)).limit(1);
  return result[0] ?? null;
}

export async function deleteCaEntry(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(caRegistry).set({ status: "revoked" }).where(eq(caRegistry.id, id));
}

// ─── CSR Requests ─────────────────────────────────────────────────────────────

export async function createCsrRequest(csr: InsertCsrRequest): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(csrRequests).values(csr);
  return (result[0] as { insertId: number }).insertId;
}

export async function listCsrRequests(userId: number): Promise<CsrRequest[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(csrRequests).where(eq(csrRequests.userId, userId)).orderBy(desc(csrRequests.createdAt));
}

export async function getCsrRequestById(id: number): Promise<CsrRequest | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(csrRequests).where(eq(csrRequests.id, id)).limit(1);
  return result[0] ?? null;
}

export async function updateCsrStatus(id: number, status: string, issuedCertId?: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(csrRequests).set({ status, ...(issuedCertId ? { issuedCertId } : {}) }).where(eq(csrRequests.id, id));
}

// ─── Signed Documents ─────────────────────────────────────────────────────────

export async function createSignedDocument(doc: InsertSignedDocument): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(signedDocuments).values(doc);
  return (result[0] as { insertId: number }).insertId;
}

export async function listSignedDocuments(userId: number, limit = 50): Promise<SignedDocument[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(signedDocuments).where(eq(signedDocuments.userId, userId)).orderBy(desc(signedDocuments.signedAt)).limit(limit);
}

export async function getSignedDocumentById(id: number): Promise<SignedDocument | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(signedDocuments).where(eq(signedDocuments.id, id)).limit(1);
  return result[0] ?? null;
}

export async function countSignedDocuments(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(signedDocuments).where(eq(signedDocuments.userId, userId));
  return result[0]?.count ?? 0;
}

// ─── Workflow Templates ───────────────────────────────────────────────────────

export async function createWorkflowTemplate(tmpl: InsertWorkflowTemplate): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(workflowTemplates).values(tmpl);
  return (result[0] as { insertId: number }).insertId;
}

export async function listWorkflowTemplates(userId: number): Promise<WorkflowTemplate[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(workflowTemplates).where(eq(workflowTemplates.createdBy, userId)).orderBy(desc(workflowTemplates.createdAt));
}

export async function getWorkflowTemplateById(id: number): Promise<WorkflowTemplate | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(workflowTemplates).where(eq(workflowTemplates.id, id)).limit(1);
  return result[0] ?? null;
}

// ─── Workflow Instances ───────────────────────────────────────────────────────

export async function createWorkflowInstance(inst: InsertWorkflowInstance): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(workflowInstances).values(inst);
  return (result[0] as { insertId: number }).insertId;
}

export async function listWorkflowInstances(userId: number | null, limit = 50): Promise<WorkflowInstance[]> {
  const db = await getDb();
  if (!db) return [];
  if (userId === null || userId === 0) {
    // Admin: fetch all workflows
    return db.select().from(workflowInstances).orderBy(desc(workflowInstances.createdAt)).limit(limit);
  }
  return db.select().from(workflowInstances).where(eq(workflowInstances.createdBy, userId)).orderBy(desc(workflowInstances.createdAt)).limit(limit);
}

export async function getWorkflowInstanceById(id: number): Promise<WorkflowInstance | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(workflowInstances).where(eq(workflowInstances.id, id)).limit(1);
  return result[0] ?? null;
}

export async function updateWorkflowInstanceStatus(id: number, status: string, currentStep?: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(workflowInstances).set({
    status,
    ...(currentStep !== undefined ? { currentStep } : {}),
    ...(status === "completed" ? { completedAt: new Date() } : {}),
  }).where(eq(workflowInstances.id, id));
}

// ─── API Keys ─────────────────────────────────────────────────────────────────

export async function createApiKey(key: InsertApiKey): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(apiKeys).values(key);
  return (result[0] as { insertId: number }).insertId;
}

export async function listApiKeys(userId: number): Promise<ApiKey[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(apiKeys).where(and(eq(apiKeys.userId, userId), eq(apiKeys.status, "active"))).orderBy(desc(apiKeys.createdAt));
}

export async function revokeApiKey(id: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(apiKeys).set({ status: "revoked" }).where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId)));
}

// ─── Webhooks ─────────────────────────────────────────────────────────────────

export async function createWebhook(hook: InsertWebhook): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(webhooks).values(hook);
  return (result[0] as { insertId: number }).insertId;
}

export async function listWebhooks(userId: number): Promise<Webhook[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(webhooks).where(eq(webhooks.userId, userId)).orderBy(desc(webhooks.createdAt));
}

export async function deleteWebhook(id: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, userId)));
}

export async function updateWebhookStatus(id: number, active: boolean): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(webhooks).set({ active }).where(eq(webhooks.id, id));
}

// ─── Feature Flags ────────────────────────────────────────────────────────────

export async function listFeatureFlags(): Promise<FeatureFlag[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(featureFlags).orderBy(featureFlags.featureName);
}

export async function updateFeatureFlag(featureName: string, enabled: boolean, updatedBy: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(featureFlags).set({ enabled, updatedBy }).where(eq(featureFlags.featureName, featureName));
}

// ─── CA Providers (raw SQL - new table not in drizzle schema) ────────────────

export async function listCaProviders() {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute("SELECT * FROM caProviders ORDER BY isActive DESC, createdAt ASC" as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function getCaProviderById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.execute(`SELECT * FROM caProviders WHERE id = ${id} LIMIT 1` as any);
  const rows = (result[0] as unknown as any[]) ?? [];
  return rows[0] ?? null;
}

export async function createCaProvider(data: { name: string; type: string; endpoint?: string | null; apiKey?: string | null; config?: string | null }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.execute(`INSERT INTO caProviders (name, type, endpoint, apiKey, config) VALUES (${JSON.stringify(data.name)}, ${JSON.stringify(data.type)}, ${data.endpoint ? JSON.stringify(data.endpoint) : 'NULL'}, ${data.apiKey ? JSON.stringify(data.apiKey) : 'NULL'}, ${data.config ? JSON.stringify(data.config) : 'NULL'})` as any);
  return (result[0] as any).insertId as number;
}

export async function updateCaProvider(id: number, data: { name?: string; endpoint?: string | null; apiKey?: string | null; config?: string | null; isActive?: boolean }) {
  const db = await getDb();
  if (!db) return;
  const sets: string[] = [];
  if (data.name !== undefined) sets.push(`name = ${JSON.stringify(data.name)}`);
  if (data.endpoint !== undefined) sets.push(`endpoint = ${data.endpoint ? JSON.stringify(data.endpoint) : 'NULL'}`);
  if (data.apiKey !== undefined) sets.push(`apiKey = ${data.apiKey ? JSON.stringify(data.apiKey) : 'NULL'}`);
  if (data.config !== undefined) sets.push(`config = ${data.config ? JSON.stringify(data.config) : 'NULL'}`);
  if (data.isActive !== undefined) sets.push(`isActive = ${data.isActive ? 1 : 0}`);
  if (sets.length === 0) return;
  await db.execute(`UPDATE caProviders SET ${sets.join(', ')} WHERE id = ${id}` as any);
}

export async function setActiveCaProvider(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.execute("UPDATE caProviders SET isActive = 0" as any);
  await db.execute(`UPDATE caProviders SET isActive = 1 WHERE id = ${id}` as any);
}

export async function deleteCaProvider(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.execute(`DELETE FROM caProviders WHERE id = ${id}` as any);
}

// ─── Signature Policies ───────────────────────────────────────────────────────

export async function listSignaturePolicies(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(`SELECT * FROM signaturePolicies WHERE userId = ${userId} ORDER BY isDefault DESC, createdAt DESC` as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function createSignaturePolicy(data: { userId: number; name: string; description?: string; sigType?: string; hashAlgorithm?: string; requireTimestamp?: boolean; requireOcsp?: boolean; tsaUrl?: string; rules?: string; isDefault?: boolean }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  if (data.isDefault) {
    await db.execute(`UPDATE signaturePolicies SET isDefault = 0 WHERE userId = ${data.userId}` as any);
  }
  const result = await db.execute(`INSERT INTO signaturePolicies (userId, name, description, sigType, hashAlgorithm, requireTimestamp, requireOcsp, tsaUrl, rules, isDefault) VALUES (${data.userId}, ${JSON.stringify(data.name)}, ${data.description ? JSON.stringify(data.description) : 'NULL'}, ${JSON.stringify(data.sigType ?? 'PKCS7')}, ${JSON.stringify(data.hashAlgorithm ?? 'SHA256')}, ${data.requireTimestamp ? 1 : 0}, ${data.requireOcsp ? 1 : 0}, ${data.tsaUrl ? JSON.stringify(data.tsaUrl) : 'NULL'}, ${data.rules ? JSON.stringify(data.rules) : 'NULL'}, ${data.isDefault ? 1 : 0})` as any);
  return (result[0] as any).insertId as number;
}

export async function deleteSignaturePolicy(id: number, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db.execute(`DELETE FROM signaturePolicies WHERE id = ${id} AND userId = ${userId}` as any);
}

// ─── Bulk Signing Jobs ────────────────────────────────────────────────────────

export async function listBulkSigningJobs(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(`SELECT * FROM bulkSigningJobs WHERE userId = ${userId} ORDER BY createdAt DESC LIMIT 50` as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function createBulkSigningJob(data: { userId: number; name?: string; totalDocs: number; certId?: number; policyId?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.execute(`INSERT INTO bulkSigningJobs (userId, name, totalDocs, certId, policyId, status) VALUES (${data.userId}, ${data.name ? JSON.stringify(data.name) : 'NULL'}, ${data.totalDocs}, ${data.certId ?? 'NULL'}, ${data.policyId ?? 'NULL'}, 'pending')` as any);
  return (result[0] as any).insertId as number;
}

export async function updateBulkSigningJob(id: number, data: { status?: string; processedDocs?: number; failedDocs?: number; results?: string; completedAt?: Date }) {
  const db = await getDb();
  if (!db) return;
  const sets: string[] = [];
  if (data.status) sets.push(`status = ${JSON.stringify(data.status)}`);
  if (data.processedDocs !== undefined) sets.push(`processedDocs = ${data.processedDocs}`);
  if (data.failedDocs !== undefined) sets.push(`failedDocs = ${data.failedDocs}`);
  if (data.results) sets.push(`results = ${JSON.stringify(data.results)}`);
  if (data.completedAt) sets.push(`completedAt = NOW()`);
  if (sets.length === 0) return;
  await db.execute(`UPDATE bulkSigningJobs SET ${sets.join(', ')} WHERE id = ${id}` as any);
}

// ─── S/MIME Keys ──────────────────────────────────────────────────────────────

export async function listSmimeKeys(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(`SELECT id, userId, email, certPem, status, createdAt FROM smimeKeys WHERE userId = ${userId} ORDER BY createdAt DESC` as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function createSmimeKey(data: { userId: number; email: string; certPem: string; encryptedPrivateKey: string }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.execute(`INSERT INTO smimeKeys (userId, email, certPem, encryptedPrivateKey, status) VALUES (${data.userId}, ${JSON.stringify(data.email)}, ${JSON.stringify(data.certPem)}, ${JSON.stringify(data.encryptedPrivateKey)}, 'active')` as any);
  return (result[0] as any).insertId as number;
}

export async function deleteSmimeKey(id: number, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db.execute(`DELETE FROM smimeKeys WHERE id = ${id} AND userId = ${userId}` as any);
}

// ─── Staff PKI ────────────────────────────────────────────────────────────────

export async function listStaffPki() {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute("SELECT sp.*, u.name as userName, u.email as userEmail, pc.commonName as certName FROM staffPki sp LEFT JOIN users u ON sp.userId = u.id LEFT JOIN pkiCertificates pc ON sp.certId = pc.id ORDER BY sp.assignedAt DESC" as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function createStaffPkiEntry(data: { userId: number; staffName: string; department?: string; jobTitle?: string; certId?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.execute(`INSERT INTO staffPki (userId, staffName, department, jobTitle, certId, status) VALUES (${data.userId}, ${JSON.stringify(data.staffName)}, ${data.department ? JSON.stringify(data.department) : 'NULL'}, ${data.jobTitle ? JSON.stringify(data.jobTitle) : 'NULL'}, ${data.certId ?? 'NULL'}, 'active')` as any);
  return (result[0] as any).insertId as number;
}

export async function deleteStaffPkiEntry(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.execute(`DELETE FROM staffPki WHERE id = ${id}` as any);
}

// ─── eIDAS Matrix ─────────────────────────────────────────────────────────────

export async function listEidasMatrix() {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute("SELECT * FROM eidasMatrix ORDER BY country ASC" as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function upsertEidasEntry(data: { country: string; level: string; status: string; requirements?: string; notes?: string }) {
  const db = await getDb();
  if (!db) return;
  await db.execute(`INSERT INTO eidasMatrix (country, level, status, requirements, notes) VALUES (${JSON.stringify(data.country)}, ${JSON.stringify(data.level)}, ${JSON.stringify(data.status)}, ${data.requirements ? JSON.stringify(data.requirements) : 'NULL'}, ${data.notes ? JSON.stringify(data.notes) : 'NULL'}) ON DUPLICATE KEY UPDATE level = VALUES(level), status = VALUES(status), requirements = VALUES(requirements), notes = VALUES(notes)` as any);
}

// ─── Dashboard chart data ─────────────────────────────────────────────────────

export async function getWeeklyActivityData() {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(`
    SELECT DATE(validatedAt) as date, COUNT(*) as count
    FROM validationResults
    WHERE validatedAt >= DATE_SUB(NOW(), INTERVAL 7 DAY)
    GROUP BY DATE(validatedAt)
    ORDER BY date ASC
  ` as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function getSigningActivityData() {
  const db = await getDb();
  if (!db) return [];
  const result = await db.execute(`
    SELECT DATE(signedAt) as date, COUNT(*) as count
    FROM signedDocuments
    WHERE signedAt >= DATE_SUB(NOW(), INTERVAL 7 DAY)
    GROUP BY DATE(signedAt)
    ORDER BY date ASC
  ` as any);
  return (result[0] as unknown as any[]) ?? [];
}

export async function getStatusDistribution() {
  const db = await getDb();
  if (!db) return { valid: 0, invalid: 0, partial: 0, pending: 0 };
  const result = await db.execute(`
    SELECT
      SUM(CASE WHEN isValid = 1 AND overallScore >= 80 THEN 1 ELSE 0 END) as valid,
      SUM(CASE WHEN isValid = 0 THEN 1 ELSE 0 END) as invalid,
      SUM(CASE WHEN isValid = 1 AND overallScore < 80 THEN 1 ELSE 0 END) as partial
    FROM validationResults
  ` as any);
  const row = ((result[0] as unknown as any[])[0]) ?? {};
  return {
    valid: Number(row.valid ?? 0),
    invalid: Number(row.invalid ?? 0),
    partial: Number(row.partial ?? 0),
    pending: 0,
  };
}

export async function countPendingDocuments() {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.execute(`
    SELECT COUNT(*) as cnt FROM validationDocuments vd
    WHERE NOT EXISTS (SELECT 1 FROM validationResults vr WHERE vr.documentId = vd.id)
  ` as any);
  return Number(((result[0] as unknown as any[])[0])?.cnt ?? 0);
}

// ─── SQL Server Compatibility Shims ──────────────────────────────────────────
// These shims allow reference engines that were written for SQL Server (mssql)
// to gracefully degrade when running on MySQL/TiDB (our actual database).
// Engines that call getPool() will receive null and should handle it gracefully.

export interface MockPool {
  request: () => {
    input: (name: string, type: unknown, value: unknown) => MockPool["request"] extends () => infer R ? R : never;
    query: (sql: string) => Promise<{ recordset: unknown[]; rowsAffected: number[] }>;
  };
  connected: boolean;
}

export async function getPool(): Promise<null> {
  // Our project uses MySQL/TiDB via Drizzle ORM, not SQL Server.
  // Return null so engines that check `if (!pool) return` degrade gracefully.
  return null;
}

export async function closeDb(): Promise<void> {
  // No-op for MySQL/Drizzle
}

// ─── RBAC User Management ─────────────────────────────────────────────────────

export async function createLocalUser(params: {
  name: string;
  email: string;
  designation?: string;
  department?: string;
  rbacRole: "admin" | "signer" | "auditor" | "viewer";
  permissions: string[];
  passwordHash: string;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  // Generate a unique openId for local users
  const openId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const result = await db.insert(users).values({
    openId,
    name: params.name,
    email: params.email,
    designation: params.designation ?? null,
    department: params.department ?? null,
    rbacRole: params.rbacRole,
    role: params.rbacRole === "admin" ? "admin" : "user",
    permissions: params.permissions,
    isLocalAuth: true,
    loginMethod: "local",
    lastSignedIn: new Date(),
  });
  const userId = (result[0] as any).insertId as number;
  // Store password hash
  await db.insert(localAuth).values({
    userId,
    passwordHash: params.passwordHash,
  });
  return userId;
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result[0] ?? null;
}

export async function getLocalAuthByUserId(userId: number): Promise<LocalAuth | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(localAuth).where(eq(localAuth.userId, userId)).limit(1);
  return result[0] ?? null;
}

export async function updateUserRbac(id: number, params: {
  rbacRole?: "admin" | "signer" | "auditor" | "viewer";
  designation?: string;
  department?: string;
  permissions?: string[];
}): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const updateSet: Record<string, unknown> = {};
  if (params.rbacRole !== undefined) {
    updateSet.rbacRole = params.rbacRole;
    updateSet.role = params.rbacRole === "admin" ? "admin" : "user";
  }
  if (params.designation !== undefined) updateSet.designation = params.designation;
  if (params.department !== undefined) updateSet.department = params.department;
  if (params.permissions !== undefined) updateSet.permissions = params.permissions;
  if (Object.keys(updateSet).length > 0) {
    await db.update(users).set(updateSet).where(eq(users.id, id));
  }
}

export async function updateLocalAuthPassword(userId: number, passwordHash: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(localAuth).set({ passwordHash, mustChangePassword: false }).where(eq(localAuth.userId, userId));
}

export async function ensureAdminUser(): Promise<void> {
  // Called at server startup to ensure at least one admin exists
  const db = await getDb();
  if (!db) return;
  const adminCount = await db.select({ count: sql<number>`count(*)` }).from(users).where(eq(users.role, "admin"));
  if ((adminCount[0]?.count ?? 0) > 0) return;
  // No admin exists — create default admin
  const bcrypt = await import("bcryptjs");
  const hash = await bcrypt.hash("Admin@123", 12);
  await createLocalUser({
    name: "System Administrator",
    email: "admin@esign.local",
    designation: "System Administrator",
    rbacRole: "admin",
    permissions: ["*"], // all permissions
    passwordHash: hash,
  });
  console.log("[Auth] Default admin created: admin@esign.local / Admin@123");
}

// ─── Workflow Steps ───────────────────────────────────────────────────────────
export async function createWorkflowSteps(steps: InsertWorkflowStep[]): Promise<void> {
  const db = await getDb();
  if (!db || steps.length === 0) return;
  await db.insert(workflowSteps).values(steps);
}

export async function getWorkflowSteps(instanceId: number): Promise<WorkflowStep[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(workflowSteps)
    .where(eq(workflowSteps.instanceId, instanceId))
    .orderBy(workflowSteps.stepOrder);
}

export async function getWorkflowStep(stepId: number): Promise<WorkflowStep | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(workflowSteps).where(eq(workflowSteps.id, stepId)).limit(1);
  return rows[0] ?? null;
}

export async function updateWorkflowStep(
  stepId: number,
  update: Partial<Pick<WorkflowStep, "status" | "signedAt" | "rejectedAt" | "comment" | "signatureData" | "signerCertSubject" | "signerCertSerial" | "signerCertExpiry" | "documentHashAtSign">>
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(workflowSteps).set(update as Record<string, unknown>).where(eq(workflowSteps.id, stepId));
}

export async function getMyPendingSteps(userId: number): Promise<(WorkflowStep & { instanceName: string | null; documentName: string | null; instanceStatus: string })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: workflowSteps.id,
      instanceId: workflowSteps.instanceId,
      stepOrder: workflowSteps.stepOrder,
      assignedUserId: workflowSteps.assignedUserId,
      assignedDesignation: workflowSteps.assignedDesignation,
      assignedName: workflowSteps.assignedName,
      status: workflowSteps.status,
      signedAt: workflowSteps.signedAt,
      rejectedAt: workflowSteps.rejectedAt,
      comment: workflowSteps.comment,
      signatureData: workflowSteps.signatureData,
      signerCertSubject: workflowSteps.signerCertSubject,
      signerCertSerial: workflowSteps.signerCertSerial,
      signerCertExpiry: workflowSteps.signerCertExpiry,
      documentHashAtSign: workflowSteps.documentHashAtSign,
      createdAt: workflowSteps.createdAt,
      instanceName: workflowInstances.name,
      documentName: workflowInstances.documentName,
      instanceStatus: workflowInstances.status,
    })
    .from(workflowSteps)
    .innerJoin(workflowInstances, eq(workflowSteps.instanceId, workflowInstances.id))
    .where(and(eq(workflowSteps.assignedUserId, userId), eq(workflowSteps.status, "pending")))
    .orderBy(workflowSteps.createdAt);
  return rows as (WorkflowStep & { instanceName: string | null; documentName: string | null; instanceStatus: string })[];
}

// ─── Workflow Audit ───────────────────────────────────────────────────────────
export async function addWorkflowAudit(entry: InsertWorkflowAudit): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.insert(workflowAudit).values(entry);
}

export async function getWorkflowAudit(instanceId: number): Promise<WorkflowAudit[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(workflowAudit)
    .where(eq(workflowAudit.instanceId, instanceId))
    .orderBy(workflowAudit.timestamp);
}
