/**
 * documentAccessRoutes.ts
 *
 * REST endpoints for the PendingDocumentsCard / PrivateKeyVerificationModal flow.
 *
 *  GET  /api/documents/pending        — list routing records (status=pending) for the current user
 *  POST /api/verify-private-key       — verify that a supplied private key matches the document's public key
 *  POST /api/document/access          — mark a routing record as viewed and return the document URL
 */

import type { Express } from "express";
import crypto from "crypto";
import { sdk } from "./_core/sdk";
import { getDb } from "./db";

// ─── helpers ──────────────────────────────────────────────────────────────────

async function requireUser(req: any, res: any) {
  try {
    return await sdk.authenticateRequest(req);
  } catch {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
}

function computeKeyFingerprint(pem: string): string {
  const der = Buffer.from(
    pem
      .replace(/-----BEGIN [^-]+-----/, "")
      .replace(/-----END [^-]+-----/, "")
      .replace(/\s+/g, ""),
    "base64"
  );
  return crypto.createHash("sha256").update(der).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

// ─── route registration ───────────────────────────────────────────────────────

export function registerDocumentAccessRoutes(app: Express) {
  /**
   * GET /api/documents/pending
   * Returns routing records (status = 'pending') addressed to the current user,
   * joined with the document details needed by PendingDocumentsCard.
   */
  app.get("/api/documents/pending", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    try {
      const db = await getDb();
      if (!db) {
        res.json({ documents: [] });
        return;
      }

      const rows = await db.execute(
        `SELECT
           dr.id            AS accessId,
           dr.documentId    AS documentId,
           COALESCE(vd.originalName, sd.originalName, dr.documentName) AS originalName,
           COALESCE(vd.fileUrl, sd.signedFileUrl, dr.documentUrl)      AS fileUrl,
           COALESCE(vd.fileKey, sd.signedFileKey, '')                  AS fileKey,
           COALESCE(vd.mimeType, 'application/octet-stream')           AS mimeType,
           COALESCE(vd.fileSize, sd.fileSize, 0)                       AS fileSize,
           COALESCE(sd.algorithm, 'RSA-2048')                          AS algorithm,
           dr.toDepartment                                             AS department,
           dr.sentAt                                                    AS createdAt
         FROM documentRouting dr
         LEFT JOIN validationDocuments vd ON vd.id = dr.documentId
         LEFT JOIN signedDocuments     sd ON sd.id = dr.documentId
         WHERE dr.toUserId = ${user.id} AND dr.status = 'pending'
         ORDER BY dr.sentAt DESC` as any
      );

      // Drizzle execute returns [rows, fields] for MySQL
      const documents = Array.isArray(rows) ? (Array.isArray(rows[0]) ? rows[0] : rows) : [];
      res.json({ documents });
    } catch (err: any) {
      console.error("[DocumentAccess] Pending documents failed:", err.message);
      res.status(500).json({ error: "Failed to load pending documents" });
    }
  });

  /**
   * POST /api/verify-private-key
   * Body: { documentId: number, privateKeyPem: string, passphrase?: string }
   * Returns { match: boolean }.
   */
  app.post("/api/verify-private-key", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    let privateKeyPem: string = String(req.body?.privateKeyPem ?? "");
    const documentId = Number(req.body?.documentId);
    const passphrase: string | undefined = req.body?.passphrase
      ? String(req.body.passphrase)
      : undefined;

    if (!documentId || !privateKeyPem) {
      res.status(400).json({ error: "documentId and privateKeyPem are required" });
      return;
    }

    let derivedPublicKeyPem = "";
    try {
      const db = await getDb();
      if (!db) {
        res.status(503).json({ error: "Database unavailable" });
        return;
      }

      // Verify a pending routing record exists for this user+document
      const routingRows = await db.execute(
        `SELECT dr.id, dr.status
         FROM documentRouting dr
         WHERE dr.toUserId = ${user.id} AND dr.documentId = ${documentId} AND dr.status = 'pending'
         LIMIT 1` as any
      );
      const routingList = Array.isArray(routingRows)
        ? (Array.isArray(routingRows[0]) ? routingRows[0] : routingRows)
        : [];

      if (!routingList || (routingList as any[]).length === 0) {
        res.status(404).json({ error: "Pending access request not found" });
        return;
      }

      // Derive public key from the supplied private key
      const privateKey = passphrase
        ? crypto.createPrivateKey({ key: privateKeyPem, passphrase })
        : crypto.createPrivateKey(privateKeyPem);
      derivedPublicKeyPem = crypto
        .createPublicKey(privateKey)
        .export({ type: "spki", format: "pem" })
        .toString();

      // Check if there is a stored public key on the signing certificate
      const certRows = await db.execute(
        `SELECT pkc.publicKeyPem
         FROM signedDocuments sd
         LEFT JOIN pkiCertificates pkc ON pkc.id = sd.certId
         WHERE sd.id = ${documentId}
         LIMIT 1` as any
      );
      const certList = Array.isArray(certRows)
        ? (Array.isArray(certRows[0]) ? certRows[0] : certRows)
        : [];

      if (certList && (certList as any[]).length > 0 && (certList as any[])[0].publicKeyPem) {
        const expectedFingerprint = computeKeyFingerprint((certList as any[])[0].publicKeyPem);
        const providedFingerprint = computeKeyFingerprint(derivedPublicKeyPem);
        const match = safeEqual(expectedFingerprint, providedFingerprint);
        res.json({ match });
      } else {
        // No stored public key to compare against — accept any valid private key
        res.json({ match: true });
      }
    } catch (err: any) {
      res.status(400).json({ error: "Invalid private key or passphrase" });
    } finally {
      privateKeyPem = "";
      derivedPublicKeyPem = "";
    }
  });

  /**
   * POST /api/document/access
   * Body: { documentId: number }
   * Marks the routing record as viewed and returns the document URL.
   */
  app.post("/api/document/access", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const documentId = Number(req.body?.documentId);
    if (!documentId) {
      res.status(400).json({ error: "documentId is required" });
      return;
    }

    try {
      const db = await getDb();
      if (!db) {
        res.status(503).json({ error: "Database unavailable" });
        return;
      }

      const rows = await db.execute(
        `SELECT dr.id, dr.status,
                COALESCE(vd.originalName, sd.originalName, dr.documentName) AS originalName,
                COALESCE(vd.fileUrl, sd.signedFileUrl, dr.documentUrl)      AS fileUrl,
                COALESCE(vd.mimeType, 'application/octet-stream')           AS mimeType,
                COALESCE(vd.fileSize, sd.fileSize, 0)                       AS fileSize
         FROM documentRouting dr
         LEFT JOIN validationDocuments vd ON vd.id = dr.documentId
         LEFT JOIN signedDocuments     sd ON sd.id = dr.documentId
         WHERE dr.toUserId = ${user.id} AND dr.documentId = ${documentId}
         ORDER BY dr.sentAt DESC LIMIT 1` as any
      );

      const list = Array.isArray(rows)
        ? (Array.isArray(rows[0]) ? rows[0] : rows)
        : [];

      if (!list || (list as any[]).length === 0) {
        res.status(404).json({ error: "Access request not found" });
        return;
      }

      const record = (list as any[])[0];
      if (record.status !== "pending") {
        res.status(409).json({ error: "Document already accessed" });
        return;
      }

      // Mark as viewed
      await db.execute(
        `UPDATE documentRouting SET status = 'viewed', viewedAt = NOW() WHERE id = ${record.id}` as any
      );

      res.json({
        success: true,
        document: {
          id: documentId,
          originalName: record.originalName,
          fileUrl: record.fileUrl,
          mimeType: record.mimeType,
          fileSize: record.fileSize,
        },
      });
    } catch (err: any) {
      console.error("[DocumentAccess] Access failed:", err.message);
      res.status(500).json({ error: "Failed to access document" });
    }
  });
}
