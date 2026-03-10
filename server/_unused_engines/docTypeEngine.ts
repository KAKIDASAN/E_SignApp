/**
 * docTypeEngine.ts — WBS 3: Multi-Format Document Type Registry
 * Tables: doc_type_master, doc_signature_matrix
 * No constraints or indexes for prototyping
 */

import { getPool } from "./db.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DocTypeDef {
  code: string;
  label: string;
  extensions: string[];
  mimeTypes: string[];
  category: string;
  signatureFormats: string[];
  previewSupported: boolean;
  maxSizeMb: number;
  description: string;
}

// ─── Master Document Type Registry ───────────────────────────────────────────

export const DOC_TYPE_REGISTRY: DocTypeDef[] = [
  {
    code: "pdf",
    label: "PDF Document",
    extensions: [".pdf"],
    mimeTypes: ["application/pdf"],
    category: "document",
    signatureFormats: ["PAdES", "CAdES", "XAdES", "CMS"],
    previewSupported: true,
    maxSizeMb: 100,
    description: "Portable Document Format — supports PAdES embedded signatures",
  },
  {
    code: "docx",
    label: "Word Document",
    extensions: [".doc", ".docx"],
    mimeTypes: ["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    category: "document",
    signatureFormats: ["CAdES", "XAdES", "OOXML"],
    previewSupported: true,
    maxSizeMb: 50,
    description: "Microsoft Word — supports OOXML digital signatures",
  },
  {
    code: "xlsx",
    label: "Excel Spreadsheet",
    extensions: [".xls", ".xlsx"],
    mimeTypes: ["application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    category: "spreadsheet",
    signatureFormats: ["CAdES", "XAdES", "OOXML"],
    previewSupported: true,
    maxSizeMb: 50,
    description: "Microsoft Excel — supports OOXML digital signatures",
  },
  {
    code: "pptx",
    label: "PowerPoint Presentation",
    extensions: [".ppt", ".pptx"],
    mimeTypes: ["application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    category: "presentation",
    signatureFormats: ["CAdES", "XAdES", "OOXML"],
    previewSupported: true,
    maxSizeMb: 100,
    description: "Microsoft PowerPoint — supports OOXML digital signatures",
  },
  {
    code: "xml",
    label: "XML Document",
    extensions: [".xml"],
    mimeTypes: ["application/xml", "text/xml"],
    category: "structured",
    signatureFormats: ["XAdES", "XMLDSig"],
    previewSupported: true,
    maxSizeMb: 20,
    description: "XML — native XAdES and XMLDSig support",
  },
  {
    code: "email",
    label: "Email (EML/MSG)",
    extensions: [".eml", ".msg"],
    mimeTypes: ["message/rfc822", "application/vnd.ms-outlook"],
    category: "email",
    signatureFormats: ["S/MIME", "CAdES"],
    previewSupported: true,
    maxSizeMb: 25,
    description: "Email messages — S/MIME signing and verification",
  },
  {
    code: "smime",
    label: "S/MIME Message",
    extensions: [".p7m", ".p7s"],
    mimeTypes: ["application/pkcs7-mime", "application/pkcs7-signature"],
    category: "email",
    signatureFormats: ["S/MIME"],
    previewSupported: false,
    maxSizeMb: 25,
    description: "S/MIME signed or encrypted email content",
  },
  {
    code: "cad",
    label: "CAD Drawing (DWG/DXF)",
    extensions: [".dwg", ".dxf"],
    mimeTypes: ["application/acad", "image/vnd.dxf"],
    category: "engineering",
    signatureFormats: ["CAdES", "XAdES", "Detached-CMS"],
    previewSupported: false,
    maxSizeMb: 200,
    description: "AutoCAD drawings — detached CMS/CAdES signature",
  },
  {
    code: "microstation",
    label: "MicroStation (DGN)",
    extensions: [".dgn"],
    mimeTypes: ["application/octet-stream"],
    category: "engineering",
    signatureFormats: ["CAdES", "Detached-CMS"],
    previewSupported: false,
    maxSizeMb: 200,
    description: "Bentley MicroStation DGN — detached CAdES signature",
  },
  {
    code: "image",
    label: "Image (PNG/JPG/TIFF)",
    extensions: [".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp"],
    mimeTypes: ["image/png", "image/jpeg", "image/tiff", "image/bmp"],
    category: "image",
    signatureFormats: ["CAdES", "XAdES", "Detached-CMS"],
    previewSupported: true,
    maxSizeMb: 50,
    description: "Raster images — detached CAdES/XAdES signature",
  },
  {
    code: "text",
    label: "Plain Text",
    extensions: [".txt", ".csv", ".log"],
    mimeTypes: ["text/plain", "text/csv"],
    category: "text",
    signatureFormats: ["CAdES", "XAdES", "Detached-CMS"],
    previewSupported: true,
    maxSizeMb: 10,
    description: "Plain text and CSV — detached signature",
  },
  {
    code: "zip",
    label: "Archive (ZIP/TAR)",
    extensions: [".zip", ".tar", ".gz", ".7z"],
    mimeTypes: ["application/zip", "application/x-tar", "application/gzip"],
    category: "archive",
    signatureFormats: ["CAdES", "Detached-CMS"],
    previewSupported: false,
    maxSizeMb: 500,
    description: "Compressed archives — detached CAdES signature over archive hash",
  },
  {
    code: "json",
    label: "JSON Document",
    extensions: [".json"],
    mimeTypes: ["application/json"],
    category: "structured",
    signatureFormats: ["JAdES", "CAdES"],
    previewSupported: true,
    maxSizeMb: 10,
    description: "JSON — JAdES (JSON Advanced Electronic Signatures) support",
  },
  {
    code: "p7m",
    label: "CMS/PKCS#7 Envelope",
    extensions: [".p7m", ".p7b", ".p7c"],
    mimeTypes: ["application/pkcs7-mime"],
    category: "signed",
    signatureFormats: ["CAdES", "CMS"],
    previewSupported: false,
    maxSizeMb: 100,
    description: "Pre-signed CMS/PKCS#7 envelopes — verification and re-signing",
  },
];

// ─── Schema Init ─────────────────────────────────────────────────────────────

export async function initDocTypeSchema(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='doc_type_master' AND xtype='U')
    CREATE TABLE doc_type_master (
      id                INT IDENTITY(1,1) PRIMARY KEY,
      code              NVARCHAR(32) NOT NULL,
      label             NVARCHAR(128) NOT NULL,
      extensions        NVARCHAR(512) NOT NULL,
      mimeTypes         NVARCHAR(1024) NOT NULL,
      category          NVARCHAR(64) NOT NULL,
      signatureFormats  NVARCHAR(512) NOT NULL,
      previewSupported  BIT NOT NULL DEFAULT 0,
      maxSizeMb         INT NOT NULL DEFAULT 50,
      description       NVARCHAR(1024) NULL,
      enabled           BIT NOT NULL DEFAULT 1,
      createdAt         DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='doc_signature_matrix' AND xtype='U')
    CREATE TABLE doc_signature_matrix (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      docTypeCode     NVARCHAR(32) NOT NULL,
      signatureFormat NVARCHAR(64) NOT NULL,
      level           NVARCHAR(32) NOT NULL,
      hashAlgorithm   NVARCHAR(32) NOT NULL,
      supported       BIT NOT NULL DEFAULT 1,
      notes           NVARCHAR(512) NULL
    )
  `);

  // Seed doc types if not already seeded
  const check = await pool.request().query(`SELECT COUNT(*) as cnt FROM doc_type_master`);
  if (check.recordset[0].cnt === 0) {
    for (const dt of DOC_TYPE_REGISTRY) {
      await pool.request()
        .input("code", dt.code)
        .input("label", dt.label)
        .input("extensions", JSON.stringify(dt.extensions))
        .input("mimeTypes", JSON.stringify(dt.mimeTypes))
        .input("category", dt.category)
        .input("signatureFormats", JSON.stringify(dt.signatureFormats))
        .input("previewSupported", dt.previewSupported ? 1 : 0)
        .input("maxSizeMb", dt.maxSizeMb)
        .input("description", dt.description)
        .query(`INSERT INTO doc_type_master (code, label, extensions, mimeTypes, category, signatureFormats, previewSupported, maxSizeMb, description)
                VALUES (@code, @label, @extensions, @mimeTypes, @category, @signatureFormats, @previewSupported, @maxSizeMb, @description)`);
    }
  }

  console.log("[DocTypeEngine] Document type tables ready");
}

// ─── Query Helpers ────────────────────────────────────────────────────────────

export async function listDocTypes(enabledOnly = true, category?: string) {
  const pool = await getPool();
  const conditions: string[] = [];
  if (enabledOnly) conditions.push("enabled = 1");
  if (category) conditions.push(`category = '${category.replace(/'/g, "''")}'`);
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const result = await pool.request().query(`SELECT * FROM doc_type_master ${where} ORDER BY category, label`);
  return result.recordset;
}

export async function getSignatureMatrix() {
  const pool = await getPool();
  const result = await pool.request().query(`SELECT code, label, signatureMethods FROM doc_type_master WHERE enabled = 1 ORDER BY category, label`);
  return result.recordset.map((row: any) => ({
    code: row.code,
    label: row.label,
    methods: (row.signatureMethods ?? "").split(",").map((m: string) => m.trim().toLowerCase()),
  }));
}

export async function getDocTypeByCode(code: string) {
  const pool = await getPool();
  const result = await pool.request()
    .input("code", code)
    .query(`SELECT * FROM doc_type_master WHERE code = @code`);
  return result.recordset[0] ?? null;
}

export async function updateDocType(code: string, data: {
  enabled?: boolean; maxSizeMb?: number; description?: string;
  label?: string; extension?: string; signatureMethods?: string;
  canPreview?: boolean; canSign?: boolean; requiresConversion?: boolean;
})
 {
  const pool = await getPool();
  await pool.request()
    .input("code", code)
    .input("enabled", data.enabled !== undefined ? (data.enabled ? 1 : 0) : null)
    .input("maxSizeMb", data.maxSizeMb ?? null)
    .input("description", data.description ?? null)
    .query(`
      UPDATE doc_type_master SET
        enabled = COALESCE(@enabled, enabled),
        maxSizeMb = COALESCE(@maxSizeMb, maxSizeMb),
        description = COALESCE(@description, description)
      WHERE code = @code
    `);
}

export function detectDocType(filename: string, mimeType?: string): DocTypeDef | null {
  const ext = "." + filename.split(".").pop()?.toLowerCase();
  return DOC_TYPE_REGISTRY.find(dt =>
    dt.extensions.includes(ext) ||
    (mimeType && dt.mimeTypes.includes(mimeType))
  ) ?? null;
}
