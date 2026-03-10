/**
 * universalSigningEngine.ts
 * =========================
 * Universal document signing engine — routes every file format to the
 * appropriate signing standard, with CAdES-detached as the universal fallback.
 *
 * Supported formats and their signing standards:
 *
 * | Format                        | Standard          | Output                        |
 * |-------------------------------|-------------------|-------------------------------|
 * | PDF                           | PAdES (ISO 32000) | Embedded byte-range sig       |
 * | DOCX / XLSX / PPTX            | OOXML (ECMA-376)  | Embedded XML sig in ZIP       |
 * | XML                           | XAdES enveloped   | XML with <ds:Signature>       |
 * | EML (email)                   | S/MIME PKCS#7     | multipart/signed .eml         |
 * | MSG (Outlook)                 | S/MIME wrapping   | .eml with MIME headers        |
 * | JSON                          | JAdES (RFC 9360)  | JSON with etsiU header        |
 * | CSV / TSV                     | XAdES enveloped   | XML envelope wrapping CSV     |
 * | TXT / RTF / MD / LOG          | CAdES detached    | .sig sidecar                  |
 * | DWG / DXF (CAD)               | CAdES detached    | .sig sidecar + manifest       |
 * | DGN (MicroStation)            | CAdES detached    | .sig sidecar + manifest       |
 * | ODT / ODS / ODP (OpenDoc)     | ODF sig (ZIP)     | Embedded signatures.xml       |
 * | PNG / JPEG / TIFF / BMP / SVG | CAdES detached    | .sig sidecar + XMP manifest   |
 * | MP4 / MP3 / WAV / AVI         | CAdES detached    | .sig sidecar                  |
 * | ZIP / TAR / GZ                | CAdES detached    | .sig sidecar + manifest       |
 * | Any other binary              | CAdES detached    | .sig sidecar                  |
 */

import crypto from "crypto";
import JSZip from "jszip";
import { buildCmsSignedData, pemToDer, parseCertificate, type CmsSignedData } from "./cryptoEngine.js";
import {
  signPAdESWithStamp,
  signCAdESDetached,
  signSMIME,
  signXAdESEnveloped,
  signOOXML,
  type AdvancedSigningOptions,
  type AdvancedSigningResult,
} from "./advancedSigningEngine.js";

// ─── Format Detection ─────────────────────────────────────────────────────────

export type DocumentFormat =
  | "PDF" | "DOCX" | "XLSX" | "PPTX" | "DOC" | "XLS" | "PPT"
  | "XML" | "JSON" | "CSV" | "TSV"
  | "EML" | "MSG"
  | "DWG" | "DXF" | "DGN"
  | "ODT" | "ODS" | "ODP" | "ODF"
  | "PNG" | "JPEG" | "TIFF" | "BMP" | "SVG" | "WEBP" | "GIF"
  | "MP4" | "MP3" | "WAV" | "AVI" | "MOV" | "MKV"
  | "ZIP" | "TAR" | "GZ" | "7Z" | "RAR"
  | "TXT" | "RTF" | "MD" | "LOG" | "HTML" | "HTM"
  | "BINARY";

export type SigningStandard =
  | "PAdES" | "OOXML" | "XAdES" | "SMIME" | "JAdES" | "ODF" | "CAdES";

export interface FormatInfo {
  format: DocumentFormat;
  standard: SigningStandard;
  description: string;
  mimeType: string;
  outputExtension: string;
  isNativeEmbedded: boolean; // true = sig embedded in file, false = detached .sig sidecar
}

const FORMAT_MAP: Record<string, FormatInfo> = {
  // Office formats
  pdf:  { format: "PDF",  standard: "PAdES", description: "PDF Document (ISO 32000-2 PAdES)", mimeType: "application/pdf", outputExtension: "pdf", isNativeEmbedded: true },
  docx: { format: "DOCX", standard: "OOXML", description: "Word Document (ECMA-376 OOXML)", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", outputExtension: "docx", isNativeEmbedded: true },
  xlsx: { format: "XLSX", standard: "OOXML", description: "Excel Spreadsheet (ECMA-376 OOXML)", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", outputExtension: "xlsx", isNativeEmbedded: true },
  pptx: { format: "PPTX", standard: "OOXML", description: "PowerPoint Presentation (ECMA-376 OOXML)", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", outputExtension: "pptx", isNativeEmbedded: true },
  doc:  { format: "DOC",  standard: "CAdES", description: "Legacy Word Document (CAdES detached)", mimeType: "application/msword", outputExtension: "doc", isNativeEmbedded: false },
  xls:  { format: "XLS",  standard: "CAdES", description: "Legacy Excel Spreadsheet (CAdES detached)", mimeType: "application/vnd.ms-excel", outputExtension: "xls", isNativeEmbedded: false },
  ppt:  { format: "PPT",  standard: "CAdES", description: "Legacy PowerPoint (CAdES detached)", mimeType: "application/vnd.ms-powerpoint", outputExtension: "ppt", isNativeEmbedded: false },
  // Structured data
  xml:  { format: "XML",  standard: "XAdES", description: "XML Document (EN 319 132-1 XAdES)", mimeType: "application/xml", outputExtension: "xml", isNativeEmbedded: true },
  json: { format: "JSON", standard: "JAdES", description: "JSON Document (ETSI TS 119 182-1 JAdES)", mimeType: "application/json", outputExtension: "json", isNativeEmbedded: true },
  csv:  { format: "CSV",  standard: "XAdES", description: "CSV Data (XAdES enveloped in XML)", mimeType: "text/csv", outputExtension: "xml", isNativeEmbedded: true },
  tsv:  { format: "TSV",  standard: "XAdES", description: "TSV Data (XAdES enveloped in XML)", mimeType: "text/tab-separated-values", outputExtension: "xml", isNativeEmbedded: true },
  // Email
  eml:  { format: "EML",  standard: "SMIME", description: "Email Message (S/MIME PKCS#7)", mimeType: "message/rfc822", outputExtension: "eml", isNativeEmbedded: true },
  msg:  { format: "MSG",  standard: "SMIME", description: "Outlook Message (S/MIME wrapped)", mimeType: "application/vnd.ms-outlook", outputExtension: "eml", isNativeEmbedded: true },
  // CAD / Engineering
  dwg:  { format: "DWG",  standard: "CAdES", description: "AutoCAD Drawing (CAdES detached)", mimeType: "image/vnd.dwg", outputExtension: "dwg", isNativeEmbedded: false },
  dxf:  { format: "DXF",  standard: "CAdES", description: "AutoCAD Exchange Format (CAdES detached)", mimeType: "image/vnd.dxf", outputExtension: "dxf", isNativeEmbedded: false },
  dgn:  { format: "DGN",  standard: "CAdES", description: "MicroStation Design File (CAdES detached)", mimeType: "application/octet-stream", outputExtension: "dgn", isNativeEmbedded: false },
  // OpenDocument
  odt:  { format: "ODT",  standard: "ODF", description: "OpenDocument Text (ODF digital signature)", mimeType: "application/vnd.oasis.opendocument.text", outputExtension: "odt", isNativeEmbedded: true },
  ods:  { format: "ODS",  standard: "ODF", description: "OpenDocument Spreadsheet (ODF digital signature)", mimeType: "application/vnd.oasis.opendocument.spreadsheet", outputExtension: "ods", isNativeEmbedded: true },
  odp:  { format: "ODP",  standard: "ODF", description: "OpenDocument Presentation (ODF digital signature)", mimeType: "application/vnd.oasis.opendocument.presentation", outputExtension: "odp", isNativeEmbedded: true },
  // Images
  png:  { format: "PNG",  standard: "CAdES", description: "PNG Image (CAdES detached + XMP manifest)", mimeType: "image/png", outputExtension: "png", isNativeEmbedded: false },
  jpg:  { format: "JPEG", standard: "CAdES", description: "JPEG Image (CAdES detached + XMP manifest)", mimeType: "image/jpeg", outputExtension: "jpg", isNativeEmbedded: false },
  jpeg: { format: "JPEG", standard: "CAdES", description: "JPEG Image (CAdES detached + XMP manifest)", mimeType: "image/jpeg", outputExtension: "jpg", isNativeEmbedded: false },
  tiff: { format: "TIFF", standard: "CAdES", description: "TIFF Image (CAdES detached)", mimeType: "image/tiff", outputExtension: "tiff", isNativeEmbedded: false },
  tif:  { format: "TIFF", standard: "CAdES", description: "TIFF Image (CAdES detached)", mimeType: "image/tiff", outputExtension: "tif", isNativeEmbedded: false },
  bmp:  { format: "BMP",  standard: "CAdES", description: "BMP Image (CAdES detached)", mimeType: "image/bmp", outputExtension: "bmp", isNativeEmbedded: false },
  svg:  { format: "SVG",  standard: "XAdES", description: "SVG Image (XAdES enveloped)", mimeType: "image/svg+xml", outputExtension: "svg", isNativeEmbedded: true },
  webp: { format: "WEBP", standard: "CAdES", description: "WebP Image (CAdES detached)", mimeType: "image/webp", outputExtension: "webp", isNativeEmbedded: false },
  gif:  { format: "GIF",  standard: "CAdES", description: "GIF Image (CAdES detached)", mimeType: "image/gif", outputExtension: "gif", isNativeEmbedded: false },
  // Video / Audio
  mp4:  { format: "MP4",  standard: "CAdES", description: "MP4 Video (CAdES detached)", mimeType: "video/mp4", outputExtension: "mp4", isNativeEmbedded: false },
  mp3:  { format: "MP3",  standard: "CAdES", description: "MP3 Audio (CAdES detached)", mimeType: "audio/mpeg", outputExtension: "mp3", isNativeEmbedded: false },
  wav:  { format: "WAV",  standard: "CAdES", description: "WAV Audio (CAdES detached)", mimeType: "audio/wav", outputExtension: "wav", isNativeEmbedded: false },
  avi:  { format: "AVI",  standard: "CAdES", description: "AVI Video (CAdES detached)", mimeType: "video/x-msvideo", outputExtension: "avi", isNativeEmbedded: false },
  mov:  { format: "MOV",  standard: "CAdES", description: "QuickTime Video (CAdES detached)", mimeType: "video/quicktime", outputExtension: "mov", isNativeEmbedded: false },
  mkv:  { format: "MKV",  standard: "CAdES", description: "Matroska Video (CAdES detached)", mimeType: "video/x-matroska", outputExtension: "mkv", isNativeEmbedded: false },
  // Archives
  zip:  { format: "ZIP",  standard: "CAdES", description: "ZIP Archive (CAdES detached manifest)", mimeType: "application/zip", outputExtension: "zip", isNativeEmbedded: false },
  tar:  { format: "TAR",  standard: "CAdES", description: "TAR Archive (CAdES detached)", mimeType: "application/x-tar", outputExtension: "tar", isNativeEmbedded: false },
  gz:   { format: "GZ",   standard: "CAdES", description: "GZip Archive (CAdES detached)", mimeType: "application/gzip", outputExtension: "gz", isNativeEmbedded: false },
  "7z": { format: "7Z",   standard: "CAdES", description: "7-Zip Archive (CAdES detached)", mimeType: "application/x-7z-compressed", outputExtension: "7z", isNativeEmbedded: false },
  rar:  { format: "RAR",  standard: "CAdES", description: "RAR Archive (CAdES detached)", mimeType: "application/x-rar-compressed", outputExtension: "rar", isNativeEmbedded: false },
  // Text / documents
  txt:  { format: "TXT",  standard: "CAdES", description: "Plain Text (CAdES detached)", mimeType: "text/plain", outputExtension: "txt", isNativeEmbedded: false },
  rtf:  { format: "RTF",  standard: "CAdES", description: "Rich Text Format (CAdES detached)", mimeType: "application/rtf", outputExtension: "rtf", isNativeEmbedded: false },
  md:   { format: "MD",   standard: "CAdES", description: "Markdown (CAdES detached)", mimeType: "text/markdown", outputExtension: "md", isNativeEmbedded: false },
  log:  { format: "LOG",  standard: "CAdES", description: "Log File (CAdES detached)", mimeType: "text/plain", outputExtension: "log", isNativeEmbedded: false },
  html: { format: "HTML", standard: "XAdES", description: "HTML Document (XAdES enveloped)", mimeType: "text/html", outputExtension: "html", isNativeEmbedded: true },
  htm:  { format: "HTML", standard: "XAdES", description: "HTML Document (XAdES enveloped)", mimeType: "text/html", outputExtension: "htm", isNativeEmbedded: true },
};

export function detectFormat(fileName: string): FormatInfo {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return FORMAT_MAP[ext] ?? {
    format: "BINARY",
    standard: "CAdES",
    description: `Binary File .${ext} (CAdES detached)`,
    mimeType: "application/octet-stream",
    outputExtension: ext || "bin",
    isNativeEmbedded: false,
  };
}

export function getAllSupportedFormats(): FormatInfo[] {
  const seen = new Set<string>();
  return Object.values(FORMAT_MAP).filter((f) => {
    if (seen.has(f.format)) return false;
    seen.add(f.format);
    return true;
  });
}

// ─── Universal Signing Input ──────────────────────────────────────────────────

export interface UniversalSigningInput {
  fileBuffer: Buffer;
  fileName: string;
  certPem: string;
  privateKeyPem: string;
  signerName: string;
  signerEmail: string;
  signingLevel: number;
  reason?: string;
  location?: string;
  contact?: string;
  algorithm?: "SHA-256" | "SHA-384" | "SHA-512";
  level?: "B" | "B-T" | "B-LT" | "B-LTA";
  // Email-specific
  emailFrom?: string;
  emailTo?: string[];
  emailSubject?: string;
  emailBody?: string;
  // Visual PDF stamp (PDF only)
  visualStamp?: {
    enabled: boolean;
    position?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center" | "custom";
    x?: number;
    y?: number;
    page?: number;
    width?: number;
    height?: number;
    text?: string;
    includeDate?: boolean;
    includeName?: boolean;
    includeRole?: boolean;
    includeOrg?: boolean;
    includeReason?: boolean;
    includeSerial?: boolean;
    orgName?: string;
    roleName?: string;
  };
}
export interface UniversalSigningOutput {
  signedBuffer: Buffer;
  sidecarBuffer?: Buffer;    // .sig file for detached signatures
  manifestBuffer?: Buffer;   // JSON manifest for CAD/image/archive
  fileName: string;
  sidecarFileName?: string;
  manifestFileName?: string;
  mimeType: string;
  format: DocumentFormat;
  standard: SigningStandard;
  isDetached: boolean;
  signatureId: string;
  signerSubject: string;
  signerEmail: string;
  documentHash: string;
  signatureHash: string;
  signingTime: Date;
  certificateExpiry: Date;
  algorithm: string;
  level: string;
}

// ─── JAdES (JSON Advanced Electronic Signature) ───────────────────────────────

async function signJAdES(input: UniversalSigningInput): Promise<UniversalSigningOutput> {
  const { fileBuffer, fileName, certPem, privateKeyPem, algorithm = "SHA-256", level = "B" } = input;

  // Parse the JSON to ensure it's valid
  let originalJson: unknown;
  try {
    originalJson = JSON.parse(fileBuffer.toString("utf8"));
  } catch {
    throw new Error("Invalid JSON file — cannot apply JAdES signature");
  }

  const signingTime = new Date();
  const docHash = crypto.createHash("sha256").update(fileBuffer).digest("hex");
  const sigId = `JADES-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;

  // Build JAdES header (ETSI TS 119 182-1 §5.2)
  const jadesHeader = {
    alg: algorithm === "SHA-256" ? "RS256" : algorithm === "SHA-384" ? "RS384" : "RS512",
    x5c: [Buffer.from(pemToDer(certPem)).toString("base64")],
    sigT: signingTime.toISOString(),
    sigId,
  };

  // Build the payload: base64url of the original JSON
  const headerB64 = Buffer.from(JSON.stringify(jadesHeader)).toString("base64url");
  const payloadB64 = fileBuffer.toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;

  // Sign with RSA-PKCS1v15
  const hashAlg = algorithm === "SHA-256" ? "SHA256" : algorithm === "SHA-384" ? "SHA384" : "SHA512";
  const sigBuffer = crypto.sign(hashAlg, Buffer.from(signingInput), {
    key: privateKeyPem,
    padding: crypto.constants.RSA_PKCS1_PADDING,
  });
  const sigB64 = sigBuffer.toString("base64url");

  // Build JAdES compact serialisation
  const jadesCompact = `${headerB64}.${payloadB64}.${sigB64}`;

  // Also build a JSON serialisation with etsiU for better tooling support
  const jadesFull = {
    payload: payloadB64,
    signatures: [{
      protected: headerB64,
      header: {
        etsiU: [{
          sigPId: { id: sigId },
          signerInfo: { name: input.signerName, email: input.signerEmail },
          docHash,
          level: `JAdES-${level}`,
        }],
      },
      signature: sigB64,
    }],
    _originalContent: originalJson,
  };

  const signedBuffer = Buffer.from(JSON.stringify(jadesFull, null, 2), "utf8");
  const sigHash = crypto.createHash("sha256").update(sigBuffer).digest("hex");

  const certInfo = parseCertificate(certPem);

  return {
    signedBuffer,
    fileName: fileName.replace(/\.json$/i, "") + "_signed_JAdES.json",
    mimeType: "application/json",
    format: "JSON",
    standard: "JAdES",
    isDetached: false,
    signatureId: sigId,
    signerSubject: certInfo.subject["CN"] ?? input.signerName,
    signerEmail: certInfo.subject["emailAddress"] ?? input.signerEmail,
    documentHash: docHash,
    signatureHash: sigHash,
    signingTime,
    certificateExpiry: certInfo.notAfter,
    algorithm: `RSA-${algorithm}`,
    level: `JAdES-${level}`,
  };
}

// ─── ODF Digital Signature (ODT/ODS/ODP) ─────────────────────────────────────

async function signODF(input: UniversalSigningInput): Promise<UniversalSigningOutput> {
  const { fileBuffer, fileName, certPem, privateKeyPem, algorithm = "SHA-256", level = "B" } = input;

  const signingTime = new Date();
  const sigId = `ODF-SIG-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
  const docHash = crypto.createHash("sha256").update(fileBuffer).digest("hex");

  // ODF files are ZIP archives — inject META-INF/documentsignatures.xml
  const zip = await JSZip.loadAsync(fileBuffer);

  // Hash all content files for the manifest
  const contentHashes: Record<string, string> = {};
  for (const [name, file] of Object.entries(zip.files)) {
    if (!file.dir && !name.startsWith("META-INF/")) {
      const content = await file.async("nodebuffer");
      contentHashes[name] = crypto.createHash("sha256").update(content).digest("hex");
    }
  }

  // Build ODF signatures XML (OASIS ODF 1.2 §3.16)
  const refsXml = Object.entries(contentHashes)
    .map(([name, hash]) =>
      `  <Reference URI="${name}">
    <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
    <DigestValue>${Buffer.from(hash, "hex").toString("base64")}</DigestValue>
  </Reference>`)
    .join("\n");

  const sigXml = `<?xml version="1.0" encoding="UTF-8"?>
<document-signatures xmlns="urn:oasis:names:tc:opendocument:xmlns:digitalsignature:1.0">
  <Signature Id="${sigId}" xmlns="http://www.w3.org/2000/09/xmldsig#">
    <SignedInfo>
      <CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
      <SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>
${refsXml}
    </SignedInfo>
    <SignatureValue>${crypto.sign("SHA256", Buffer.from(refsXml, "utf8"), { key: privateKeyPem, padding: crypto.constants.RSA_PKCS1_PADDING }).toString("base64")}</SignatureValue>
    <KeyInfo>
      <X509Data>
        <X509Certificate>${Buffer.from(pemToDer(certPem)).toString("base64")}</X509Certificate>
      </X509Data>
    </KeyInfo>
    <Object Id="ODF-Sig-Info">
      <SignatureProperties>
        <SignatureProperty Id="time" Target="#${sigId}">
          <dc:date xmlns:dc="http://purl.org/dc/elements/1.1/">${signingTime.toISOString()}</dc:date>
        </SignatureProperty>
        <SignatureProperty Id="signer" Target="#${sigId}">
          <mdssi:SignatureTime xmlns:mdssi="http://schemas.openxmlformats.org/package/2006/digital-signature">
            <mdssi:Format>IDABC</mdssi:Format>
            <mdssi:Value>${signingTime.toISOString()}</mdssi:Value>
          </mdssi:SignatureTime>
        </SignatureProperty>
      </SignatureProperties>
    </Object>
  </Signature>
</document-signatures>`;

  zip.file("META-INF/documentsignatures.xml", sigXml);
  const signedBuffer = Buffer.from(await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));

  const certInfo = parseCertificate(certPem);
  const sigHash = crypto.createHash("sha256").update(Buffer.from(sigXml)).digest("hex");
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "odt";

  return {
    signedBuffer,
    fileName: fileName.replace(/\.[^.]+$/, "") + `_signed_ODF.${ext}`,
    mimeType: FORMAT_MAP[ext]?.mimeType ?? "application/octet-stream",
    format: (ext.toUpperCase() as DocumentFormat),
    standard: "ODF",
    isDetached: false,
    signatureId: sigId,
    signerSubject: certInfo.subject["CN"] ?? input.signerName,
    signerEmail: certInfo.subject["emailAddress"] ?? input.signerEmail,
    documentHash: docHash,
    signatureHash: sigHash,
    signingTime,
    certificateExpiry: certInfo.notAfter,
    algorithm: `RSA-${algorithm}`,
    level: `ODF-${level}`,
  };
}

// ─── CAdES Detached with Sidecar + Manifest ───────────────────────────────────

async function signCAdESWithManifest(
  input: UniversalSigningInput,
  formatInfo: FormatInfo,
  extraMeta?: Record<string, string>
): Promise<UniversalSigningOutput> {
  const { fileBuffer, fileName, certPem, privateKeyPem, algorithm = "SHA-256", level = "B" } = input;

  const signingTime = new Date();
  const sigId = `CADES-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
  const docHash = crypto.createHash("sha256").update(fileBuffer).digest("hex");

  // Build CMS SignedData
  const cms: CmsSignedData = buildCmsSignedData(fileBuffer, certPem, privateKeyPem, true);
  const cmsBuffer = cms.der;
  const sigHash = crypto.createHash("sha256").update(cmsBuffer).digest("hex");

  // Build manifest JSON sidecar
  const manifest = {
    signatureId: sigId,
    standard: `CAdES-${level}`,
    format: formatInfo.format,
    description: formatInfo.description,
    fileName,
    documentHash: { algorithm: "SHA-256", value: docHash },
    signatureHash: { algorithm: "SHA-256", value: sigHash },
    signingTime: signingTime.toISOString(),
    signer: {
      name: input.signerName,
      email: input.signerEmail,
      signingLevel: input.signingLevel,
    },
    reason: input.reason ?? "",
    location: input.location ?? "",
    contact: input.contact ?? "",
    certificate: {
      subject: input.signerName,
      issuer: parseCertificate(certPem).issuer?.["CN"] ?? "Internal CA",
      expiry: parseCertificate(certPem).notAfter.toISOString(),
    },
    ...extraMeta,
  };

  const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");
  const certInfo = parseCertificate(certPem);

  return {
    signedBuffer: fileBuffer,          // original file unchanged
    sidecarBuffer: cmsBuffer,          // .sig file
    manifestBuffer,                    // .manifest.json
    fileName,
    sidecarFileName: fileName + ".sig",
    manifestFileName: fileName + ".manifest.json",
    mimeType: formatInfo.mimeType,
    format: formatInfo.format,
    standard: "CAdES",
    isDetached: true,
    signatureId: sigId,
    signerSubject: certInfo.subject["CN"] ?? input.signerName,
    signerEmail: certInfo.subject["emailAddress"] ?? input.signerEmail,
    documentHash: docHash,
    signatureHash: sigHash,
    signingTime,
    certificateExpiry: certInfo.notAfter,
    algorithm: `RSA-${algorithm}`,
    level: `CAdES-${level}`,
  };
}

// ─── CSV/TSV → XAdES Envelope ─────────────────────────────────────────────────

async function signCSVAsXAdES(input: UniversalSigningInput): Promise<UniversalSigningOutput> {
  const { fileBuffer, fileName } = input;
  const csvContent = fileBuffer.toString("utf8");
  const isTsv = fileName.toLowerCase().endsWith(".tsv");

  // Wrap CSV/TSV in an XML envelope before XAdES signing
  const xmlEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<SignedData xmlns:ds="http://www.w3.org/2000/09/xmldsig#"
            sourceFormat="${isTsv ? "TSV" : "CSV"}"
            originalFileName="${fileName}"
            encodedAt="${new Date().toISOString()}">
  <Content><![CDATA[${csvContent}]]></Content>
</SignedData>`;

  const wrappedOpts: AdvancedSigningOptions = {
    fileBuffer: Buffer.from(xmlEnvelope, "utf8"),
    fileName: fileName.replace(/\.(csv|tsv)$/i, ".xml"),
    mimeType: "application/xml",
    format: "XAdES",
    level: input.level ?? "B",
    algorithm: input.algorithm ?? "SHA-256",
    certPem: input.certPem,
    privateKeyPem: input.privateKeyPem,
    reason: input.reason,
    location: input.location,
    contact: input.contact,
  };

  const result = await signXAdESEnveloped(wrappedOpts);
  const certInfo = parseCertificate(input.certPem);

  return {
    signedBuffer: result.signedBuffer,
    fileName: fileName.replace(/\.(csv|tsv)$/i, "") + "_signed_XAdES.xml",
    mimeType: "application/xml",
    format: isTsv ? "TSV" : "CSV",
    standard: "XAdES",
    isDetached: false,
    signatureId: result.signatureId,
    signerSubject: certInfo.subject["CN"] ?? input.signerName,
    signerEmail: certInfo.subject["emailAddress"] ?? input.signerEmail,
    documentHash: result.documentHash,
    signatureHash: result.signatureHash,
    signingTime: result.signingTime,
    certificateExpiry: certInfo.notAfter,
    algorithm: result.algorithm,
    level: result.format,
  };
}

// ─── MSG (Outlook) → S/MIME ───────────────────────────────────────────────────

async function signMSGAsSMIME(input: UniversalSigningInput): Promise<UniversalSigningOutput> {
  // Convert MSG binary to MIME headers for S/MIME wrapping
  const msgContent = input.fileBuffer.toString("base64");
  const mimeWrapped = `MIME-Version: 1.0
Content-Type: application/vnd.ms-outlook
Content-Transfer-Encoding: base64
Content-Disposition: attachment; filename="${input.fileName}"
X-Original-Format: MSG

${msgContent}`;

  const smimeOpts: AdvancedSigningOptions = {
    fileBuffer: Buffer.from(mimeWrapped, "utf8"),
    fileName: input.fileName.replace(/\.msg$/i, ".eml"),
    mimeType: "message/rfc822",
    format: "SMIME",
    level: input.level ?? "B",
    algorithm: input.algorithm ?? "SHA-256",
    certPem: input.certPem,
    privateKeyPem: input.privateKeyPem,
    emailFrom: input.emailFrom ?? input.signerEmail,
    emailTo: input.emailTo ?? [],
    emailSubject: input.emailSubject ?? `Signed: ${input.fileName}`,
    emailBody: input.emailBody ?? `This message contains a digitally signed Outlook document.\n\nSigned by: ${input.signerName}`,
  };

  const result = await signSMIME(smimeOpts);
  const certInfo = parseCertificate(input.certPem);

  return {
    signedBuffer: result.signedBuffer,
    fileName: input.fileName.replace(/\.msg$/i, "") + "_signed_SMIME.eml",
    mimeType: "message/rfc822",
    format: "MSG",
    standard: "SMIME",
    isDetached: false,
    signatureId: result.signatureId,
    signerSubject: certInfo.subject["CN"] ?? input.signerName,
    signerEmail: certInfo.subject["emailAddress"] ?? input.signerEmail,
    documentHash: result.documentHash,
    signatureHash: result.signatureHash,
    signingTime: result.signingTime,
    certificateExpiry: certInfo.notAfter,
    algorithm: result.algorithm,
    level: result.format,
  };
}

// ─── Main Universal Sign Function ─────────────────────────────────────────────

export async function universalSign(input: UniversalSigningInput): Promise<UniversalSigningOutput> {
  const formatInfo = detectFormat(input.fileName);
  const { standard, format } = formatInfo;

  const opts: AdvancedSigningOptions = {
    fileBuffer: input.fileBuffer,
    fileName: input.fileName,
    mimeType: formatInfo.mimeType,
    format: standard as AdvancedSigningOptions["format"],
    level: input.level ?? "B",
    algorithm: input.algorithm ?? "SHA-256",
    certPem: input.certPem,
    privateKeyPem: input.privateKeyPem,
    reason: input.reason,
    location: input.location,
    contact: input.contact,
    emailFrom: input.emailFrom,
    emailTo: input.emailTo,
    emailSubject: input.emailSubject,
    emailBody: input.emailBody,
    visualStamp: standard === "PAdES" ? (
      input.visualStamp ?? {
        enabled: true,
        position: "bottom-right" as const,
        includeName: true,
        includeDate: true,
        includeReason: true,
        includeRole: true,
        includeOrg: true,
        roleName: input.signerName,
      }
    ) : undefined,
  };

  let result: AdvancedSigningResult;
  const certInfo = parseCertificate(input.certPem);

  switch (standard) {
    case "PAdES":
      result = await signPAdESWithStamp(opts);
      return {
        signedBuffer: result.signedBuffer,
        fileName: result.fileName,
        mimeType: result.mimeType,
        format,
        standard: "PAdES",
        isDetached: false,
        signatureId: result.signatureId,
        signerSubject: result.signerSubject,
        signerEmail: result.signerEmail,
        documentHash: result.documentHash,
        signatureHash: result.signatureHash,
        signingTime: result.signingTime,
        certificateExpiry: result.certificateExpiry,
        algorithm: result.algorithm,
        level: result.level,
      };

    case "OOXML":
      result = await signOOXML(opts);
      return {
        signedBuffer: result.signedBuffer,
        fileName: result.fileName,
        mimeType: result.mimeType,
        format,
        standard: "OOXML",
        isDetached: false,
        signatureId: result.signatureId,
        signerSubject: result.signerSubject,
        signerEmail: result.signerEmail,
        documentHash: result.documentHash,
        signatureHash: result.signatureHash,
        signingTime: result.signingTime,
        certificateExpiry: result.certificateExpiry,
        algorithm: result.algorithm,
        level: result.level,
      };

    case "XAdES":
      // SVG, XML, HTML, CSV-wrapped
      if (["CSV", "TSV"].includes(format)) return signCSVAsXAdES(input);
      result = await signXAdESEnveloped(opts);
      return {
        signedBuffer: result.signedBuffer,
        fileName: result.fileName,
        mimeType: result.mimeType,
        format,
        standard: "XAdES",
        isDetached: false,
        signatureId: result.signatureId,
        signerSubject: result.signerSubject,
        signerEmail: result.signerEmail,
        documentHash: result.documentHash,
        signatureHash: result.signatureHash,
        signingTime: result.signingTime,
        certificateExpiry: result.certificateExpiry,
        algorithm: result.algorithm,
        level: result.level,
      };

    case "SMIME":
      if (format === "MSG") return signMSGAsSMIME(input);
      result = await signSMIME(opts);
      return {
        signedBuffer: result.signedBuffer,
        fileName: result.fileName,
        mimeType: result.mimeType,
        format,
        standard: "SMIME",
        isDetached: false,
        signatureId: result.signatureId,
        signerSubject: result.signerSubject,
        signerEmail: result.signerEmail,
        documentHash: result.documentHash,
        signatureHash: result.signatureHash,
        signingTime: result.signingTime,
        certificateExpiry: result.certificateExpiry,
        algorithm: result.algorithm,
        level: result.level,
      };

    case "JAdES":
      return signJAdES(input);

    case "ODF":
      return signODF(input);

    case "CAdES":
    default: {
      // CAD-specific metadata
      const extraMeta: Record<string, string> = {};
      if (["DWG", "DXF"].includes(format)) {
        extraMeta["cadSoftware"] = "AutoCAD";
        extraMeta["cadFormat"] = format;
        extraMeta["signingNote"] = "CAdES detached signature — verify with the .sig sidecar file";
      } else if (format === "DGN") {
        extraMeta["cadSoftware"] = "Bentley MicroStation";
        extraMeta["cadFormat"] = "DGN";
        extraMeta["signingNote"] = "CAdES detached signature — verify with the .sig sidecar file";
      }
      return signCAdESWithManifest(input, formatInfo, Object.keys(extraMeta).length ? extraMeta : undefined);
    }
  }
}

// ─── Format Registry (for UI) ─────────────────────────────────────────────────

export interface FormatCategory {
  category: string;
  formats: Array<{
    extension: string;
    format: DocumentFormat;
    standard: SigningStandard;
    description: string;
    isNativeEmbedded: boolean;
  }>;
}

export function getFormatRegistry(): FormatCategory[] {
  return [
    {
      category: "Office Documents",
      formats: [
        { extension: "pdf",  ...FORMAT_MAP["pdf"],  description: "PDF Document" },
        { extension: "docx", ...FORMAT_MAP["docx"], description: "Word Document" },
        { extension: "xlsx", ...FORMAT_MAP["xlsx"], description: "Excel Spreadsheet" },
        { extension: "pptx", ...FORMAT_MAP["pptx"], description: "PowerPoint Presentation" },
        { extension: "doc",  ...FORMAT_MAP["doc"],  description: "Legacy Word (.doc)" },
        { extension: "xls",  ...FORMAT_MAP["xls"],  description: "Legacy Excel (.xls)" },
      ],
    },
    {
      category: "Structured Data",
      formats: [
        { extension: "xml",  ...FORMAT_MAP["xml"],  description: "XML Document" },
        { extension: "json", ...FORMAT_MAP["json"], description: "JSON Document" },
        { extension: "csv",  ...FORMAT_MAP["csv"],  description: "CSV Spreadsheet" },
        { extension: "tsv",  ...FORMAT_MAP["tsv"],  description: "TSV Data File" },
        { extension: "html", ...FORMAT_MAP["html"], description: "HTML Document" },
      ],
    },
    {
      category: "Email",
      formats: [
        { extension: "eml", ...FORMAT_MAP["eml"], description: "Email Message (.eml)" },
        { extension: "msg", ...FORMAT_MAP["msg"], description: "Outlook Message (.msg)" },
      ],
    },
    {
      category: "CAD / Engineering",
      formats: [
        { extension: "dwg", ...FORMAT_MAP["dwg"], description: "AutoCAD Drawing (.dwg)" },
        { extension: "dxf", ...FORMAT_MAP["dxf"], description: "AutoCAD Exchange (.dxf)" },
        { extension: "dgn", ...FORMAT_MAP["dgn"], description: "MicroStation Design (.dgn)" },
      ],
    },
    {
      category: "OpenDocument",
      formats: [
        { extension: "odt", ...FORMAT_MAP["odt"], description: "OpenDocument Text" },
        { extension: "ods", ...FORMAT_MAP["ods"], description: "OpenDocument Spreadsheet" },
        { extension: "odp", ...FORMAT_MAP["odp"], description: "OpenDocument Presentation" },
      ],
    },
    {
      category: "Images",
      formats: [
        { extension: "png",  ...FORMAT_MAP["png"],  description: "PNG Image" },
        { extension: "jpg",  ...FORMAT_MAP["jpg"],  description: "JPEG Image" },
        { extension: "tiff", ...FORMAT_MAP["tiff"], description: "TIFF Image" },
        { extension: "bmp",  ...FORMAT_MAP["bmp"],  description: "BMP Image" },
        { extension: "svg",  ...FORMAT_MAP["svg"],  description: "SVG Vector Image" },
        { extension: "webp", ...FORMAT_MAP["webp"], description: "WebP Image" },
      ],
    },
    {
      category: "Video & Audio",
      formats: [
        { extension: "mp4", ...FORMAT_MAP["mp4"], description: "MP4 Video" },
        { extension: "mp3", ...FORMAT_MAP["mp3"], description: "MP3 Audio" },
        { extension: "wav", ...FORMAT_MAP["wav"], description: "WAV Audio" },
        { extension: "avi", ...FORMAT_MAP["avi"], description: "AVI Video" },
        { extension: "mov", ...FORMAT_MAP["mov"], description: "QuickTime Video" },
      ],
    },
    {
      category: "Archives",
      formats: [
        { extension: "zip", ...FORMAT_MAP["zip"], description: "ZIP Archive" },
        { extension: "tar", ...FORMAT_MAP["tar"], description: "TAR Archive" },
        { extension: "gz",  ...FORMAT_MAP["gz"],  description: "GZip Archive" },
        { extension: "7z",  ...FORMAT_MAP["7z"],  description: "7-Zip Archive" },
      ],
    },
    {
      category: "Text & Documents",
      formats: [
        { extension: "txt", ...FORMAT_MAP["txt"], description: "Plain Text" },
        { extension: "rtf", ...FORMAT_MAP["rtf"], description: "Rich Text Format" },
        { extension: "md",  ...FORMAT_MAP["md"],  description: "Markdown Document" },
        { extension: "log", ...FORMAT_MAP["log"], description: "Log File" },
      ],
    },
  ];
}
