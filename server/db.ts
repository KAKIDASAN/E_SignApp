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

/**
 * Ensures the Power International Holding Root CA exists in the CA Registry.
 * Called on server startup. Creates the CA if not already present.
 */
export async function ensurePowerHoldingCa(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  try {
    // Check if Power Holding CA already exists
    const existing = await db.select().from(caRegistry)
      .where(eq(caRegistry.name, "Power International Holding Root CA"))
      .limit(1);
    if (existing.length > 0) return; // Already exists

    // Generate the Root CA certificate
    const { createRootCa } = await import('./internalCaService.js');
    const caResult = await createRootCa({
      commonName: "Power International Holding Root CA",
      organization: "Power International Holding",
      organizationalUnit: "PKI Services",
      locality: "Lusail City",
      state: "Qatar",
      country: "QA",
      validityYears: 20,
      keySize: 4096,
    } as any);

    // Store in CA Registry
    await db.insert(caRegistry).values({
      name: "Power International Holding Root CA",
      type: "root",
      certPem: caResult.certPem,
      encryptedPrivateKey: caResult.encryptedPrivateKey,
      subject: caResult.subject,
      serialNumber: caResult.serialNumber,
      validFrom: caResult.validFrom,
      validTo: caResult.validTo,
      status: "active",
    });

    // Create Intermediate CA signed by Root
    const { createIntermediateCa } = await import('./internalCaService.js');
    const intResult = await createIntermediateCa(
      {
        commonName: "Power International Holding Signing CA",
        organization: "Power International Holding",
        organizationalUnit: "PKI Services",
        locality: "Lusail City",
        state: "Qatar",
        country: "QA",
        validityYears: 10,
        keySize: 2048,
      } as any,
      caResult.certPem,
      caResult.encryptedPrivateKey
    );

    await db.insert(caRegistry).values({
      name: "Power International Holding Signing CA",
      type: "intermediate",
      certPem: intResult.certPem,
      encryptedPrivateKey: intResult.encryptedPrivateKey,
      subject: intResult.subject,
      serialNumber: intResult.serialNumber,
      validFrom: intResult.validFrom,
      validTo: intResult.validTo,
      status: "active",
    });

    console.log("[CA] Power International Holding Root CA and Signing CA created successfully");
  } catch (e: any) {
    console.error("[CA] Failed to create Power Holding CA:", e?.message);
  }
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

// ─── Document Routing (raw SQL — table created outside Drizzle) ───────────────
import mysql from "mysql2/promise";

async function getRawPool(): Promise<mysql.Connection> {
  return mysql.createConnection(process.env.DATABASE_URL!);
}

export interface DocumentRouting {
  id: number;
  documentId: number | null;
  documentName: string;
  documentUrl: string | null;
  fromUserId: number;
  fromUserName: string | null;
  fromDesignation: string | null;
  toUserId: number;
  toUserName: string | null;
  toDesignation: string | null;
  toDepartment: string | null;
  stepNumber: number;
  workflowChain: any;
  status: "pending" | "viewed" | "signed" | "rejected" | "forwarded";
  accessKeyHash: string;
  accessKeyDisplay: string;
  message: string | null;
  sentAt: Date;
  viewedAt: Date | null;
  signedAt: Date | null;
  signatureData: string | null;
  signerCertSubject: string | null;
  signerCertSerial: string | null;
  documentHashAtSign: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoutingAudit {
  id: number;
  routingId: number;
  userId: number | null;
  userName: string | null;
  action: string;
  detail: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

export async function createDocumentRouting(data: {
  documentId?: number;
  documentName: string;
  documentUrl?: string;
  fromUserId: number;
  fromUserName?: string;
  fromDesignation?: string;
  toUserId: number;
  toUserName?: string;
  toDesignation?: string;
  toDepartment?: string;
  stepNumber?: number;
  workflowChain?: any;
  accessKeyHash: string;
  accessKeyDisplay: string;
  message?: string;
}): Promise<number> {
  const conn = await getRawPool();
  try {
    const [result] = await conn.execute(
      `INSERT INTO documentRouting (documentId, documentName, documentUrl, fromUserId, fromUserName, fromDesignation, toUserId, toUserName, toDesignation, toDepartment, stepNumber, workflowChain, accessKeyHash, accessKeyDisplay, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.documentId ?? null,
        data.documentName,
        data.documentUrl ?? null,
        data.fromUserId,
        data.fromUserName ?? null,
        data.fromDesignation ?? null,
        data.toUserId,
        data.toUserName ?? null,
        data.toDesignation ?? null,
        data.toDepartment ?? null,
        data.stepNumber ?? 1,
        data.workflowChain ? JSON.stringify(data.workflowChain) : null,
        data.accessKeyHash,
        data.accessKeyDisplay,
        data.message ?? null,
      ]
    );
    return (result as any).insertId as number;
  } finally {
    await conn.end();
  }
}

export async function getDocumentRoutingById(id: number): Promise<DocumentRouting | null> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(`SELECT * FROM documentRouting WHERE id = ?`, [id]);
    const arr = rows as DocumentRouting[];
    return arr[0] ?? null;
  } finally {
    await conn.end();
  }
}

export async function listRoutingByToUser(toUserId: number): Promise<DocumentRouting[]> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT * FROM documentRouting WHERE toUserId = ? ORDER BY sentAt DESC`,
      [toUserId]
    );
    return rows as DocumentRouting[];
  } finally {
    await conn.end();
  }
}

export async function listRoutingByFromUser(fromUserId: number): Promise<DocumentRouting[]> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT * FROM documentRouting WHERE fromUserId = ? ORDER BY sentAt DESC`,
      [fromUserId]
    );
    return rows as DocumentRouting[];
  } finally {
    await conn.end();
  }
}

export async function listAllRoutings(): Promise<DocumentRouting[]> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(`SELECT * FROM documentRouting ORDER BY sentAt DESC`);
    return rows as DocumentRouting[];
  } finally {
    await conn.end();
  }
}

export async function updateRoutingStatus(
  id: number,
  status: "pending" | "viewed" | "signed" | "rejected" | "forwarded",
  extra?: {
    viewedAt?: Date;
    signedAt?: Date;
    signatureData?: string;
    signerCertSubject?: string;
    signerCertSerial?: string;
    documentHashAtSign?: string;
  }
): Promise<void> {
  const conn = await getRawPool();
  try {
    const fields: string[] = ["status = ?"];
    const values: any[] = [status];
    if (extra?.viewedAt) { fields.push("viewedAt = ?"); values.push(extra.viewedAt); }
    if (extra?.signedAt) { fields.push("signedAt = ?"); values.push(extra.signedAt); }
    if (extra?.signatureData) { fields.push("signatureData = ?"); values.push(extra.signatureData); }
    if (extra?.signerCertSubject) { fields.push("signerCertSubject = ?"); values.push(extra.signerCertSubject); }
    if (extra?.signerCertSerial) { fields.push("signerCertSerial = ?"); values.push(extra.signerCertSerial); }
    if (extra?.documentHashAtSign) { fields.push("documentHashAtSign = ?"); values.push(extra.documentHashAtSign); }
    values.push(id);
    await conn.execute(`UPDATE documentRouting SET ${fields.join(", ")} WHERE id = ?`, values);
  } finally {
    await conn.end();
  }
}

export async function deleteDocumentRouting(id: number): Promise<void> {
  const conn = await getRawPool();
  try {
    await conn.execute(`DELETE FROM documentRouting WHERE id = ?`, [id]);
  } finally {
    await conn.end();
  }
}

export async function addRoutingAudit(data: {
  routingId: number;
  userId?: number;
  userName?: string;
  action: string;
  detail?: string;
  ipAddress?: string;
}): Promise<void> {
  const conn = await getRawPool();
  try {
    await conn.execute(
      `INSERT INTO routingAudit (routingId, userId, userName, action, detail, ipAddress) VALUES (?, ?, ?, ?, ?, ?)`,
      [data.routingId, data.userId ?? null, data.userName ?? null, data.action, data.detail ?? null, data.ipAddress ?? null]
    );
  } finally {
    await conn.end();
  }
}

export async function getRoutingAudit(routingId: number): Promise<RoutingAudit[]> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT * FROM routingAudit WHERE routingId = ? ORDER BY createdAt ASC`,
      [routingId]
    );
    return rows as RoutingAudit[];
  } finally {
    await conn.end();
  }
}

// ─── Staff Members (PKI provisioning) ─────────────────────────────────────────
export interface StaffMemberRow {
  id: number;
  staff_id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  department: string | null;
  job_title: string | null;
  hire_date: string | null;
  status: string;
  pki_status: string;
  cert_serial: string | null;
  fingerprint: string | null;
  cert_not_before: string | null;
  cert_not_after: string | null;
  p12_password: string | null;
  public_key_pem: string | null;
  certificate_pem: string | null;
  provisioned_at: string | null;
  signer_role_title: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  state_province: string | null;
  country_region: string | null;
  commitment_type: string | null;
  purpose_for_signing: string | null;
}

export async function listStaffMembers(opts?: {
  page?: number;
  pageSize?: number;
  search?: string;
  department?: string;
  pkiStatus?: string;
}): Promise<{ staff: StaffMemberRow[]; total: number }> {
  const conn = await getRawPool();
  try {
    const page = Math.max(1, Math.floor(Number(opts?.page ?? 1)));
    const pageSize = Math.max(1, Math.min(10000, Math.floor(Number(opts?.pageSize ?? 20))));
    const offset = (page - 1) * pageSize;
    const conditions: string[] = [];
    const params: any[] = [];
    if (opts?.search) {
      conditions.push("(fullName LIKE ? OR email LIKE ? OR staffId LIKE ? OR jobTitle LIKE ?)");
      const s = `%${opts.search}%`;
      params.push(s, s, s, s);
    }
    if (opts?.department) {
      conditions.push("department = ?");
      params.push(opts.department);
    }
    if (opts?.pkiStatus) {
      conditions.push("pkiStatus = ?");
      params.push(opts.pkiStatus);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [countRows] = await conn.execute(
      `SELECT COUNT(*) as cnt FROM staffMembers ${where}`,
      params
    );
    const total = (countRows as any[])[0]?.cnt ?? 0;
    // LIMIT/OFFSET must be inlined as integers — MySQL2 prepared statements
    // reject JS number values for LIMIT/OFFSET in some configurations.
    const [rows] = await conn.execute(
      `SELECT id, staffId as staff_id, firstName as first_name, lastName as last_name,
       fullName as full_name, email, department, jobTitle as job_title, hireDate as hire_date,
       status, pkiStatus as pki_status, certSerial as cert_serial, fingerprint,
       certNotBefore as cert_not_before, certNotAfter as cert_not_after,
       p12Password as p12_password, publicKeyPem as public_key_pem, certificatePem as certificate_pem,
       provisionedAt as provisioned_at, signerRoleTitle as signer_role_title,
       addressLine1 as address_line1, addressLine2 as address_line2, city,
       postalCode as postal_code, stateProvince as state_province, countryRegion as country_region,
       commitmentType as commitment_type, purposeForSigning as purpose_for_signing
       FROM staffMembers ${where} ORDER BY fullName ASC LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );
    return { staff: rows as StaffMemberRow[], total: Number(total) };
  } finally {
    await conn.end();
  }
}

export async function getStaffMemberByStaffId(staffId: string): Promise<StaffMemberRow | null> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT id, staffId as staff_id, firstName as first_name, lastName as last_name,
       fullName as full_name, email, department, jobTitle as job_title, hireDate as hire_date,
       status, pkiStatus as pki_status, certSerial as cert_serial, fingerprint,
       certNotBefore as cert_not_before, certNotAfter as cert_not_after,
       p12Password as p12_password, publicKeyPem as public_key_pem, certificatePem as certificate_pem,
       provisionedAt as provisioned_at, signerRoleTitle as signer_role_title,
       addressLine1 as address_line1, addressLine2 as address_line2, city,
       postalCode as postal_code, stateProvince as state_province, countryRegion as country_region,
       commitmentType as commitment_type, purposeForSigning as purpose_for_signing
       FROM staffMembers WHERE staffId = ?`,
      [staffId]
    );
    return (rows as StaffMemberRow[])[0] ?? null;
  } finally {
    await conn.end();
  }
}

export async function getStaffMemberStats(): Promise<{
  total: number;
  provisioned: number;
  pending: number;
  revoked: number;
  expiringSoon: number;
}> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN pkiStatus = 'provisioned' THEN 1 ELSE 0 END) as provisioned,
         SUM(CASE WHEN pkiStatus = 'pending' THEN 1 ELSE 0 END) as pending,
         SUM(CASE WHEN pkiStatus = 'revoked' THEN 1 ELSE 0 END) as revoked,
         SUM(CASE WHEN pkiStatus = 'provisioned' AND certNotAfter IS NOT NULL
              AND STR_TO_DATE(certNotAfter, '%Y-%m-%d') <= DATE_ADD(NOW(), INTERVAL 30 DAY)
              AND STR_TO_DATE(certNotAfter, '%Y-%m-%d') > NOW()
              THEN 1 ELSE 0 END) as expiringSoon
       FROM staffMembers`
    );
    const r = (rows as any[])[0] ?? {};
    return {
      total: Number(r.total ?? 0),
      provisioned: Number(r.provisioned ?? 0),
      pending: Number(r.pending ?? 0),
      revoked: Number(r.revoked ?? 0),
      expiringSoon: Number(r.expiringSoon ?? 0),
    };
  } finally {
    await conn.end();
  }
}

export async function getStaffDepartments(): Promise<string[]> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT DISTINCT department FROM staffMembers WHERE department IS NOT NULL ORDER BY department ASC`
    );
    return (rows as any[]).map(r => r.department).filter(Boolean);
  } finally {
    await conn.end();
  }
}

export async function insertStaffMember(data: {
  staffId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  department?: string;
  jobTitle?: string;
  hireDate?: string;
}): Promise<number> {
  const conn = await getRawPool();
  try {
    const [result] = await conn.execute(
      `INSERT INTO staffMembers (staffId, firstName, lastName, fullName, email, department, jobTitle, hireDate, status, pkiStatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 'pending')`,
      [data.staffId, data.firstName, data.lastName, data.fullName, data.email,
       data.department ?? null, data.jobTitle ?? null, data.hireDate ?? null]
    );
    return (result as any).insertId as number;
  } finally {
    await conn.end();
  }
}

export async function updateStaffMemberPki(staffId: string, data: {
  pkiStatus: string;
  certSerial?: string;
  fingerprint?: string;
  certNotBefore?: string;
  certNotAfter?: string;
  p12Password?: string;
  publicKeyPem?: string;
  certificatePem?: string;
  encryptedPrivateKey?: string;
  provisionedAt?: Date;
}): Promise<void> {
  const conn = await getRawPool();
  try {
    const fields: string[] = ["pkiStatus = ?"];
    const values: any[] = [data.pkiStatus];
    if (data.certSerial !== undefined) { fields.push("certSerial = ?"); values.push(data.certSerial); }
    if (data.fingerprint !== undefined) { fields.push("fingerprint = ?"); values.push(data.fingerprint); }
    if (data.certNotBefore !== undefined) { fields.push("certNotBefore = ?"); values.push(data.certNotBefore); }
    if (data.certNotAfter !== undefined) { fields.push("certNotAfter = ?"); values.push(data.certNotAfter); }
    if (data.p12Password !== undefined) { fields.push("p12Password = ?"); values.push(data.p12Password); }
    if (data.publicKeyPem !== undefined) { fields.push("publicKeyPem = ?"); values.push(data.publicKeyPem); }
    if (data.certificatePem !== undefined) { fields.push("certificatePem = ?"); values.push(data.certificatePem); }
    if (data.encryptedPrivateKey !== undefined) { fields.push("encryptedPrivateKey = ?"); values.push(data.encryptedPrivateKey); }
    if (data.provisionedAt !== undefined) { fields.push("provisionedAt = ?"); values.push(data.provisionedAt); }
    values.push(staffId);
    await conn.execute(`UPDATE staffMembers SET ${fields.join(", ")} WHERE staffId = ?`, values);
  } finally {
    await conn.end();
  }
}

export async function updateStaffSigningInfo(staffId: string, data: {
  signerRoleTitle?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  postalCode?: string;
  stateProvince?: string;
  countryRegion?: string;
  commitmentType?: string;
  purposeForSigning?: string;
}): Promise<void> {
  const conn = await getRawPool();
  try {
    const fields: string[] = [];
    const values: any[] = [];
    if (data.signerRoleTitle !== undefined) { fields.push("signerRoleTitle = ?"); values.push(data.signerRoleTitle); }
    if (data.addressLine1 !== undefined) { fields.push("addressLine1 = ?"); values.push(data.addressLine1); }
    if (data.addressLine2 !== undefined) { fields.push("addressLine2 = ?"); values.push(data.addressLine2); }
    if (data.city !== undefined) { fields.push("city = ?"); values.push(data.city); }
    if (data.postalCode !== undefined) { fields.push("postalCode = ?"); values.push(data.postalCode); }
    if (data.stateProvince !== undefined) { fields.push("stateProvince = ?"); values.push(data.stateProvince); }
    if (data.countryRegion !== undefined) { fields.push("countryRegion = ?"); values.push(data.countryRegion); }
    if (data.commitmentType !== undefined) { fields.push("commitmentType = ?"); values.push(data.commitmentType); }
    if (data.purposeForSigning !== undefined) { fields.push("purposeForSigning = ?"); values.push(data.purposeForSigning); }
    if (fields.length === 0) return;
    values.push(staffId);
    await conn.execute(`UPDATE staffMembers SET ${fields.join(", ")} WHERE staffId = ?`, values);
  } finally {
    await conn.end();
  }
}

export async function getProvisioningJobStatus(): Promise<{
  running: boolean;
  total: number;
  provisioned: number;
  failed: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  error: string | null;
}> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT * FROM provisioningJob ORDER BY id DESC LIMIT 1`
    );
    const r = (rows as any[])[0];
    if (!r) return { running: false, total: 0, provisioned: 0, failed: 0, startedAt: null, finishedAt: null, error: null };
    return {
      running: Boolean(r.running),
      total: Number(r.total ?? 0),
      provisioned: Number(r.provisioned ?? 0),
      failed: Number(r.failed ?? 0),
      startedAt: r.startedAt ? new Date(r.startedAt) : null,
      finishedAt: r.finishedAt ? new Date(r.finishedAt) : null,
      error: r.error ?? null,
    };
  } finally {
    await conn.end();
  }
}

export async function updateProvisioningJob(data: {
  running?: boolean;
  total?: number;
  provisioned?: number;
  failed?: number;
  startedAt?: Date | null;
  finishedAt?: Date | null;
  error?: string | null;
}): Promise<void> {
  const conn = await getRawPool();
  try {
    const fields: string[] = [];
    const values: any[] = [];
    if (data.running !== undefined) { fields.push("running = ?"); values.push(data.running ? 1 : 0); }
    if (data.total !== undefined) { fields.push("total = ?"); values.push(data.total); }
    if (data.provisioned !== undefined) { fields.push("provisioned = ?"); values.push(data.provisioned); }
    if (data.failed !== undefined) { fields.push("failed = ?"); values.push(data.failed); }
    if (data.startedAt !== undefined) { fields.push("startedAt = ?"); values.push(data.startedAt); }
    if (data.finishedAt !== undefined) { fields.push("finishedAt = ?"); values.push(data.finishedAt); }
    if (data.error !== undefined) { fields.push("error = ?"); values.push(data.error); }
    if (fields.length === 0) return;
    // Upsert: update the single job row (id=1) or insert if missing
    const [existRows] = await conn.execute(`SELECT id FROM provisioningJob LIMIT 1`);
    if ((existRows as any[]).length === 0) {
      await conn.execute(
        `INSERT INTO provisioningJob (running, total, provisioned, failed) VALUES (0, 0, 0, 0)`
      );
    }
    await conn.execute(
      `UPDATE provisioningJob SET ${fields.join(", ")} ORDER BY id LIMIT 1`,
      values
    );
  } finally {
    await conn.end();
  }
}

export async function countStaffMembersTotal(): Promise<number> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(`SELECT COUNT(*) as cnt FROM staffMembers`);
    return Number((rows as any[])[0]?.cnt ?? 0);
  } finally {
    await conn.end();
  }
}

// ─── Staff Member Key Retrieval (for server-side signing) ─────────────────────
// Returns the encrypted private key and certificate PEM for a staff member by email.
// This is used exclusively by the server-side signing endpoint — the key never leaves the server.
export async function getStaffMemberSigningKey(email: string): Promise<{
  staffId: string;
  fullName: string;
  email: string;
  department: string | null;
  jobTitle: string | null;
  certificatePem: string;
  encryptedPrivateKey: string;
  pkiStatus: string;
  certNotAfter: string | null;
  fingerprint: string | null;
} | null> {
  const conn = await getRawPool();
  try {
    const [rows] = await conn.execute(
      `SELECT staffId, fullName, email, department, jobTitle,
       certificatePem, encryptedPrivateKey, pkiStatus, certNotAfter, fingerprint
       FROM staffMembers WHERE email = ? AND pkiStatus = 'provisioned' LIMIT 1`,
      [email]
    );
    const row = (rows as any[])[0];
    if (!row) return null;
    return {
      staffId: row.staffId,
      fullName: row.fullName,
      email: row.email,
      department: row.department ?? null,
      jobTitle: row.jobTitle ?? null,
      certificatePem: row.certificatePem,
      encryptedPrivateKey: row.encryptedPrivateKey,
      pkiStatus: row.pkiStatus,
      certNotAfter: row.certNotAfter ?? null,
      fingerprint: row.fingerprint ?? null,
    };
  } finally {
    await conn.end();
  }
}
