import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  AuditLog,
  Certificate,
  Document,
  InsertAuditLog,
  InsertCertificate,
  InsertDocument,
  InsertSignature,
  InsertUser,
  Signature,
  User,
  auditLogs,
  certificates,
  documents,
  signatures,
  users,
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

export async function getUserByOpenId(openId: string): Promise<User | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getAllUsers(limit = 100, offset = 0): Promise<User[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(desc(users.createdAt)).limit(limit).offset(offset);
}

export async function getUserById(id: number): Promise<User | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result[0];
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

// ─── Documents ────────────────────────────────────────────────────────────────

export async function createDocument(doc: InsertDocument): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(documents).values(doc);
  return (result[0] as { insertId: number }).insertId;
}

export async function getDocumentById(id: number): Promise<Document | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  return result[0];
}

export async function listDocuments(
  userId?: number,
  status?: string,
  search?: string,
  limit = 50,
  offset = 0
): Promise<Document[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (userId) conditions.push(eq(documents.uploadedBy, userId));
  if (status) conditions.push(eq(documents.status, status as Document["status"]));
  if (search) conditions.push(like(documents.title, `%${search}%`));
  const query = db.select().from(documents).orderBy(desc(documents.createdAt)).limit(limit).offset(offset);
  if (conditions.length > 0) query.where(and(...conditions));
  return query;
}

export async function updateDocumentStatus(id: number, status: Document["status"]): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(documents).set({ status }).where(eq(documents.id, id));
}

export async function updateDocumentHash(id: number, hashValue: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(documents).set({ hashValue }).where(eq(documents.id, id));
}

export async function deleteDocument(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(documents).where(eq(documents.id, id));
}

export async function countDocuments(userId?: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const query = db.select({ count: sql<number>`count(*)` }).from(documents);
  if (userId) query.where(eq(documents.uploadedBy, userId));
  const result = await query;
  return result[0]?.count ?? 0;
}

export async function countDocumentsByStatus(): Promise<Record<string, number>> {
  const db = await getDb();
  if (!db) return {};
  const result = await db
    .select({ status: documents.status, count: sql<number>`count(*)` })
    .from(documents)
    .groupBy(documents.status);
  return Object.fromEntries(result.map((r) => [r.status, r.count]));
}

// ─── Signatures ───────────────────────────────────────────────────────────────

export async function createSignature(sig: InsertSignature): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(signatures).values(sig);
  return (result[0] as { insertId: number }).insertId;
}

export async function getSignaturesByDocument(documentId: number): Promise<Signature[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(signatures).where(eq(signatures.documentId, documentId)).orderBy(desc(signatures.signatureTime));
}

export async function getSignatureById(id: number): Promise<Signature | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(signatures).where(eq(signatures.id, id)).limit(1);
  return result[0];
}

export async function deleteSignature(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(signatures).where(eq(signatures.id, id));
}

export async function countSignatures(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(signatures);
  return result[0]?.count ?? 0;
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

// ─── Certificates ─────────────────────────────────────────────────────────────

export async function createCertificate(cert: InsertCertificate): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(certificates).values(cert);
  return (result[0] as { insertId: number }).insertId;
}

export async function getCertificateByUserId(userId: number): Promise<Certificate | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(certificates).where(eq(certificates.userId, userId)).orderBy(desc(certificates.createdAt)).limit(1);
  return result[0];
}

export async function deleteCertificate(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(certificates).where(eq(certificates.id, id));
}
