import { and, desc, eq, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  AuditLog,
  InsertAuditLog,
  InsertSignatureRecord,
  InsertUser,
  InsertValidationDocument,
  InsertValidationResult,
  SignatureRecord,
  User,
  ValidationDocument,
  ValidationResult,
  auditLogs,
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
