/**
 * OOXML Digital Signature Service for Microsoft Word (.docx)
 * ===========================================================
 * Implements ECMA-376 Part 2 §13 (OPC Digital Signatures) + W3C XMLDSig + XAdES-EPES
 * Produces signatures that Microsoft Word recognises natively in the Signatures pane.
 *
 * ── ARCHITECTURE ────────────────────────────────────────────────────────────
 * Word requires the following exact structure in sig1.xml:
 *
 * <Signature Id="idPackageSignature">
 *   <SignedInfo>
 *     <CanonicalizationMethod Algorithm="c14n"/>
 *     <SignatureMethod Algorithm="rsa-sha256"/>
 *     <Reference URI="#idPackageObject" Type="...Object">   ← digest of idPackageObject
 *     <Reference URI="#idOfficeObject"  Type="...Object">   ← digest of idOfficeObject
 *     <Reference URI="#idSignedProperties" Type="...SignedProperties"> ← XAdES
 *   </SignedInfo>
 *   <SignatureValue/>
 *   <KeyInfo><X509Data><X509Certificate/></X509Data></KeyInfo>
 *
 *   <Object Id="idPackageObject">
 *     <Manifest>  ← one <Reference> per signed part (NOT in SignedInfo)
 *     </Manifest>
 *     <SignatureProperties>
 *       <SignatureProperty Id="idSignatureTime">
 *         <mdssi:SignatureTime><mdssi:Format/><mdssi:Value/></mdssi:SignatureTime>
 *       </SignatureProperty>
 *     </SignatureProperties>
 *   </Object>
 *
 *   <Object Id="idOfficeObject">
 *     <SignatureProperties>
 *       <SignatureProperty Id="idOfficeV1Details" Target="#idPackageSignature">
 *         <dssi:SignatureInfoV1>...</dssi:SignatureInfoV1>
 *       </SignatureProperty>
 *     </SignatureProperties>
 *   </Object>
 *
 *   <Object>
 *     <xd:QualifyingProperties Target="#idPackageSignature">
 *       <xd:SignedProperties Id="idSignedProperties">
 *         <xd:SignedSignatureProperties>
 *           <xd:SigningTime/>
 *           <xd:SigningCertificate><xd:Cert>...</xd:Cert></xd:SigningCertificate>
 *           <xd:SignaturePolicyIdentifier><xd:SignaturePolicyImplied/></xd:SignaturePolicyIdentifier>
 *         </xd:SignedSignatureProperties>
 *       </xd:SignedProperties>
 *     </xd:QualifyingProperties>
 *   </Object>
 * </Signature>
 *
 * ── KEY RULES ────────────────────────────────────────────────────────────────
 * 1. SignedInfo has EXACTLY 3 References: #idPackageObject, #idOfficeObject, #idSignedProperties
 * 2. Part digests go in the Manifest inside idPackageObject (NOT in SignedInfo)
 * 3. XAdES QualifyingProperties is required for Word to show the signature
 * 4. [Content_Types].xml is EXCLUDED from the Manifest (Rule M12.4)
 * 5. .rels parts use RelationshipTransform + C14N
 * 6. XML parts use C14N only
 * 7. SignedInfo is signed over its C14N-canonicalized form
 * ────────────────────────────────────────────────────────────────────────────
 */
import * as crypto from "crypto";
import forgeLib from "node-forge";
const forge = forgeLib;
import JSZip from "jszip";
import { C14nCanonicalization } from "xml-crypto";
import { DOMParser } from "@xmldom/xmldom";

const NS_XMLDSIG       = "http://www.w3.org/2000/09/xmldsig#";
const NS_OPC_DIGSIG    = "http://schemas.openxmlformats.org/package/2006/digital-signature";
const NS_OPC_REL       = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS_OFFICE_DS     = "http://schemas.microsoft.com/office/2006/digsig";
const NS_C14N          = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const NS_SHA256        = "http://www.w3.org/2001/04/xmlenc#sha256";
const NS_RSA_SHA256    = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const NS_REL_TRANSFORM = "http://schemas.openxmlformats.org/package/2006/RelationshipTransform";
const NS_XADES         = "http://uri.etsi.org/01903/v1.3.2#";
const NS_XADES_SIGNED_PROPS = "http://uri.etsi.org/01903#SignedProperties";

export interface OoxmlSignOptions {
  docxBuffer:          Buffer;
  p12Buffer:           Buffer;
  p12Password?:        string;
  commitmentType?:     string;
  tsaUrl?:             string;
  signerName?:         string;
  /** Signer's email address — shown in Word's Signature Details dialog */
  signerEmail?:        string;
  /** Signer's job title / designation — shown in Word's Signature Details dialog */
  signerTitle?:        string;
  /** Signer's organisation — shown in Word's Signature Details dialog */
  signerOrganization?: string;
  /** Signing location (city/country) */
  signerLocation?:     string;
}

export interface OoxmlSignResult {
  signedDocx:    Buffer;
  signerName:    string;
  certSerial:    string;
  certSubject:   string;
  certIssuer:    string;
  certNotBefore: Date;
  certNotAfter:  Date;
  signingTime:   Date;
  timestamped:   boolean;
  signatureXml:  string;
}

export interface OoxmlVerifyResult {
  valid:              boolean;
  integrityOk:        boolean;
  signerName:         string;
  certSerial:         string;
  certSubject:        string;
  certIssuer:         string;
  certNotBefore:      Date | null;
  certNotAfter:       Date | null;
  certExpired:        boolean;
  signingTime:        string | null;
  timestampPresent:   boolean;
  timestampTime:      string | null;
  timestampIssuer:    string | null;
  timestampValid:     boolean;
  xadesLevel:         string; // 'B' | 'T' | 'LT'
  // Extended X.509 fields
  signerEmail:        string | null;
  signerOrg:          string | null;
  sigAlgorithm:       string | null;
  keySize:            number | null;
  fingerprint:        string | null;  // SHA-256 thumbprint hex
  isSelfSigned:       boolean;
  errors:             string[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function sha256b64(data: Buffer | string): string {
  const buf = typeof data === "string" ? Buffer.from(data, "utf-8") : data;
  return crypto.createHash("sha256").update(buf).digest("base64");
}

function isoDate(d: Date): string {
  return d.toISOString().replace(/\.(\d{3})Z$/, "+00:00");
}

function getCN(cert: forge.pki.Certificate): string {
  const cn = cert.subject.getField("CN");
  if (cn) return cn.value as string;
  const o = cert.subject.getField("O");
  if (o) return o.value as string;
  return "Unknown Signer";
}

function formatDN(attrs: forge.pki.CertificateField[]): string {
  const map: Record<string, string> = {
    "2.5.4.3": "CN", "2.5.4.6": "C", "2.5.4.7": "L",
    "2.5.4.8": "ST", "2.5.4.10": "O", "2.5.4.11": "OU",
    "1.2.840.113549.1.9.1": "emailAddress",
  };
  return attrs.map(a => `${map[a.type as string] ?? a.type}=${a.value}`).join(", ");
}

/**
 * W3C Inclusive C14N canonicalization (http://www.w3.org/TR/2001/REC-xml-c14n-20010315)
 * using xml-crypto's C14nCanonicalization, which is the same algorithm Word uses
 * when verifying OPC digital signatures.
 *
 * For XML parts and SignedInfo: parse the XML, canonicalize the root element.
 * For binary parts: return as-is (no canonicalization).
 */
function canonicalizeXmlBytes(xmlBytes: Buffer): Buffer {
  try {
    const xmlStr = xmlBytes.toString("utf-8");
    const doc = new DOMParser().parseFromString(xmlStr, "text/xml");
    const c14n = new C14nCanonicalization();
    const canonical = c14n.process(doc.documentElement, {});
    return Buffer.from(canonical, "utf-8");
  } catch {
    // Fallback: strip XML declaration and normalize line endings
    let s = xmlBytes.toString("utf-8");
    s = s.replace(/^<\?xml[^?]*\?>\s*/i, "");
    s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    return Buffer.from(s, "utf-8");
  }
}

/**
 * Canonicalize a specific element within an XML document by finding it by
 * element name (first occurrence). Used to digest only the <xd:SignedProperties>
 * subtree (not the entire <Object> wrapper) for the XAdES Reference.
 */
function canonicalizeElementByLocalName(xmlStr: string, localName: string): Buffer {
  try {
    const doc = new DOMParser().parseFromString(xmlStr, "text/xml");
    // Walk the document to find the first element with the given local name
    function findElement(node: any): any {
      if (node.nodeType === 1 /* ELEMENT_NODE */) {
        const ln = node.localName ?? node.nodeName?.split(":").pop();
        if (ln === localName) return node;
        for (let i = 0; i < node.childNodes.length; i++) {
          const found = findElement(node.childNodes[i]);
          if (found) return found;
        }
      }
      return null;
    }
    const el = findElement(doc.documentElement);
    if (!el) throw new Error(`Element ${localName} not found`);
    const c14n = new C14nCanonicalization();
    const canonical = c14n.process(el, {});
    return Buffer.from(canonical, "utf-8");
  } catch {
    // Fallback: return the full XML
    return canonicalizeXmlBytes(Buffer.from(xmlStr, "utf-8"));
  }
}

const XML_EXTENSIONS = new Set(["xml", "rels", "vml", "xsl", "xslt", "svg"]);
function isXmlPart(name: string): boolean {
  return XML_EXTENSIONS.has(name.split(".").pop()?.toLowerCase() ?? "");
}

function getContentTypeFromMap(name: string, ctMap: Map<string, string>): string {
  // Try exact match first (with leading slash)
  const withSlash = name.startsWith("/") ? name : `/${name}`;
  if (ctMap.has(withSlash)) return ctMap.get(withSlash)!;
  // Try without leading slash
  if (ctMap.has(name)) return ctMap.get(name)!;
  // Fall back to extension-based lookup
  return getContentTypeByExtension(name);
}

function getContentTypeByExtension(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    xml:  "application/xml",
    rels: "application/vnd.openxmlformats-package.relationships+xml",
    png:  "image/png",
    jpg:  "image/jpeg",
    jpeg: "image/jpeg",
    gif:  "image/gif",
    bin:  "application/octet-stream",
    vml:  "application/vnd.openxmlformats-officedocument.vmlDrawing",
    wmf:  "image/x-wmf",
    emf:  "image/x-emf",
    tiff: "image/tiff",
    bmp:  "image/bmp",
    ttf:  "application/x-font-ttf",
    otf:  "application/x-font-opentype",
  };
  return map[ext] ?? "application/octet-stream";
}

/**
 * Parse [Content_Types].xml to build a map of PartName → ContentType
 */
function parseContentTypes(xml: string): Map<string, string> {
  const map = new Map<string, string>();
  // Parse Override elements: <Override PartName="/word/document.xml" ContentType="..."/>
  const overrideRe = /<Override\s+[^>]*PartName="([^"]+)"[^>]*ContentType="([^"]+)"/g;
  let m;
  while ((m = overrideRe.exec(xml)) !== null) {
    map.set(m[1], m[2]);
  }
  // Also handle ContentType first, PartName second
  const overrideRe2 = /<Override\s+[^>]*ContentType="([^"]+)"[^>]*PartName="([^"]+)"/g;
  while ((m = overrideRe2.exec(xml)) !== null) {
    map.set(m[2], m[1]);
  }
  // Parse Default elements: <Default Extension="rels" ContentType="..."/>
  const defaultRe = /<Default\s+[^>]*Extension="([^"]+)"[^>]*ContentType="([^"]+)"/g;
  while ((m = defaultRe.exec(xml)) !== null) {
    map.set(`*.${m[1]}`, m[2]);
  }
  return map;
}

/**
 * Get content type for a part using the parsed content types map
 */
function resolveContentType(name: string, ctMap: Map<string, string>): string {
  const withSlash = name.startsWith("/") ? name : `/${name}`;
  // Try exact override match
  if (ctMap.has(withSlash)) return ctMap.get(withSlash)!;
  if (ctMap.has(name)) return ctMap.get(name)!;
  // Try default by extension
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ctMap.has(`*.${ext}`)) return ctMap.get(`*.${ext}`)!;
  // Fall back to extension-based lookup
  return getContentTypeByExtension(name);
}

// ── RFC 3161 TSA ─────────────────────────────────────────────────────────────

async function requestTsa(signatureBytes: Buffer, tsaUrl: string): Promise<Buffer | null> {
  try {
    const msgHash = crypto.createHash("sha256").update(signatureBytes).digest();
    const sha256AlgId = Buffer.from([
      0x30, 0x0d,
      0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01,
      0x05, 0x00,
    ]);
    const hashOctet = Buffer.concat([Buffer.from([0x04, msgHash.length]), msgHash]);
    const msgImprintBody = Buffer.concat([sha256AlgId, hashOctet]);
    const msgImprint = Buffer.concat([
      Buffer.from([0x30]), derLen(msgImprintBody.length), msgImprintBody,
    ]);
    const version = Buffer.from([0x02, 0x01, 0x01]);
    const certReq = Buffer.from([0x01, 0x01, 0xff]);
    const body    = Buffer.concat([version, msgImprint, certReq]);
    const tsaReq  = Buffer.concat([Buffer.from([0x30]), derLen(body.length), body]);

    const { default: fetch } = await import("node-fetch");
    const resp = await (fetch as any)(tsaUrl, {
      method:  "POST",
      headers: { "Content-Type": "application/timestamp-query" },
      body:    tsaReq,
      signal:  AbortSignal.timeout(8000),
    });
    if (!resp.ok) return null;
    const response = Buffer.from(await resp.arrayBuffer());
    const idx = response.indexOf(0x30, 5);
    if (idx > 0) return response.slice(idx);
    return null;
  } catch {
    return null;
  }
}

function derLen(n: number): Buffer {
  if (n < 0x80)  return Buffer.from([n]);
  if (n < 0x100) return Buffer.from([0x81, n]);
  return Buffer.from([0x82, (n >> 8) & 0xff, n & 0xff]);
}

// ── Core: signDocx ───────────────────────────────────────────────────────────

export async function signDocx(opts: OoxmlSignOptions): Promise<OoxmlSignResult> {
  const {
    docxBuffer,
    p12Buffer,
    p12Password      = "",
    commitmentType   = "Approved this document",
    tsaUrl,
    signerName:      overrideName,
    signerEmail      = "",
    signerTitle      = "",
    signerOrganization = "",
    signerLocation   = "",
  } = opts;

  // ── STEP 1: Load P12 and extract certificate chain ──────────────────────────
  const p12Der  = forge.util.createBuffer(p12Buffer.toString("binary"));
  const p12Asn1 = forge.asn1.fromDer(p12Der);
  const p12     = forge.pkcs12.pkcs12FromAsn1(p12Asn1, p12Password);

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const keyBags  = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const certBag  = certBags[forge.pki.oids.certBag]?.[0];
  const keyBag   = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];

  if (!certBag?.cert) throw new Error("No certificate found in P12 file");
  if (!keyBag?.key)   throw new Error("No private key found in P12 file");

  const certificate = certBag.cert;
  const privateKey  = keyBag.key as forge.pki.rsa.PrivateKey;

  // Build full chain: all certs from P12, deduplicated, user cert first
  const allCertBags = certBags[forge.pki.oids.certBag] ?? [];
  const allCerts    = allCertBags.map(b => b.cert!).filter(Boolean);

  // Sort: user cert first (the one whose public key matches the private key),
  // then intermediates, then root (self-signed)
  const userCertSerial = certificate.serialNumber;
  const certChain: forge.pki.Certificate[] = [];
  // 1. User cert
  certChain.push(certificate);
  // 2. Intermediates (not self-signed, not the user cert)
  for (const c of allCerts) {
    if (c.serialNumber === userCertSerial) continue;
    const isSelfSigned = c.subject.hash === c.issuer.hash;
    if (!isSelfSigned) certChain.push(c);
  }
  // 3. Root (self-signed)
  for (const c of allCerts) {
    if (c.serialNumber === userCertSerial) continue;
    const isSelfSigned = c.subject.hash === c.issuer.hash;
    if (isSelfSigned) certChain.push(c);
  }
  // Ensure at least the user cert is present
  if (certChain.length === 0) certChain.push(certificate);

  const signingTime = new Date();

  // ── STEP 2: Open DOCX and apply ALL pre-sign ZIP mutations ──────────────────
  //
  // CRITICAL: ALL modifications to the ZIP must happen BEFORE computing part
  // digests. If any part is modified after the Manifest digests are computed,
  // Word will report "content modified" because the digests won't match.
  //
  // Correct order:
  //   a) Strip compat mode from word/settings.xml
  //   b) Add digital-signature/origin to _rels/.rels
  //   c) Add content types for sig parts to [Content_Types].xml
  //   d) Add _xmlsignatures/origin.sigs (empty)
  //   e) Add _xmlsignatures/_rels/.rels
  //   THEN compute digests
  //   THEN sign
  //   THEN add sig1.xml (NOT covered by Manifest — it's in _xmlsignatures/)
  //   NO MORE ZIP CHANGES AFTER SIGNING

  const zip = await JSZip.loadAsync(docxBuffer);

  // 2a. Strip Compatibility Mode from word/settings.xml
  //     This forces Word to open in full OOXML mode and show the Signatures pane.
  const settingsFile = zip.files["word/settings.xml"];
  if (settingsFile) {
    try {
      const settingsXml = (await settingsFile.async("string")) as string;
      const stripped = settingsXml
        .replace(/<w:compat[\s\S]*?<\/w:compat>/gi, "")
        .replace(/<w:compatSetting[^>]*\/>/gi, "");
      zip.file("word/settings.xml", stripped);
    } catch {
      // Non-fatal
    }
  }

  // 2b. Add digital-signature/origin relationship to _rels/.rels
  const originRelType = "http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/origin";
  let rootRels = "";
  if (zip.files["_rels/.rels"]) {
    rootRels = await zip.files["_rels/.rels"].async("string");
  }
  if (!rootRels.includes(originRelType)) {
    const originRel = (
      `<Relationship Id="rIdSigOrigin" ` +
      `Type="${originRelType}" ` +
      `Target="/_xmlsignatures/origin.sigs"/>`
    );
    rootRels = rootRels.includes("</Relationships>")
      ? rootRels.replace("</Relationships>", `${originRel}</Relationships>`)
      : (
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="${NS_OPC_REL}">` +
        originRel +
        `</Relationships>`
      );
    zip.file("_rels/.rels", rootRels);
  }

  // 2c. Add content types for signature parts to [Content_Types].xml
  const sigCt    = "application/vnd.openxmlformats-package.digital-signature-xmlsignature+xml";
  const originCt = "application/vnd.openxmlformats-package.digital-signature-origin";
  let contentTypes = "";
  if (zip.files["[Content_Types].xml"]) {
    contentTypes = await zip.files["[Content_Types].xml"].async("string");
  }
  if (!contentTypes.includes(sigCt)) {
    contentTypes = contentTypes.replace(
      "</Types>",
      `<Override PartName="/_xmlsignatures/sig1.xml" ContentType="${sigCt}"/></Types>`
    );
  }
  if (!contentTypes.includes(originCt)) {
    contentTypes = contentTypes.replace(
      "</Types>",
      `<Override PartName="/_xmlsignatures/origin.sigs" ContentType="${originCt}"/></Types>`
    );
  }
  zip.file("[Content_Types].xml", contentTypes);

  // 2d. Add _xmlsignatures/origin.sigs (empty — required by OPC spec)
  zip.file("_xmlsignatures/origin.sigs", "");

  // 2e. Add _xmlsignatures/_rels/.rels (relationship from origin.sigs to sig1.xml)
  const originRelsXml = (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="${NS_OPC_REL}">` +
    `<Relationship Id="rId1" ` +
    `Type="http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/signature" ` +
    `Target="sig1.xml"/>` +
    `</Relationships>`
  );
  zip.file("_xmlsignatures/_rels/.rels", originRelsXml);

  // ── STEP 3: Parse [Content_Types].xml (now includes sig content types) ───────
  let ctMap = new Map<string, string>();
  const ctXml = await zip.files["[Content_Types].xml"].async("string");
  ctMap = parseContentTypes(ctXml);

  // ── STEP 4: Compute per-part digests for the Manifest ────────────────────────
  //
  // EXCLUDE: [Content_Types].xml (Rule M12.4), _xmlsignatures/*, directories
  // NOTE: _xmlsignatures/origin.sigs and _xmlsignatures/_rels/.rels are
  // excluded because they are in _xmlsignatures/. sig1.xml is also excluded.
  // The _rels/.rels IS included (with RelationshipTransform applied to strip
  // the digital-signature/origin relationship that was just added).
  const partNames = Object.keys(zip.files).filter(
    n => !n.startsWith("_xmlsignatures/") &&
         !n.endsWith("/") &&
         !n.endsWith(".sigs") &&
         n !== "[Content_Types].xml"
  );

  const manifestRefs: string[] = [];

  for (const name of partNames) {
    const rawBytes = await zip.files[name].async("nodebuffer");
    const ct       = resolveContentType(name, ctMap);
    const uri      = `/${name}?ContentType=${encodeURIComponent(ct)}`;

    let digestBytes: Buffer;
    let transforms: string;

    if (name.endsWith(".rels")) {
      // Relationship parts: RelationshipTransform + C14N
      // The RelationshipTransform strips digital-signature relationships so
      // the signature doesn't cover its own relationship entry.
      const filteredRels = applyRelationshipTransform(rawBytes.toString("utf-8"));
      digestBytes = canonicalizeXmlBytes(Buffer.from(filteredRels, "utf-8"));
      transforms  = (
        `<Transforms>` +
        `<Transform Algorithm="${NS_REL_TRANSFORM}"/>` +
        `<Transform Algorithm="${NS_C14N}"/>` +
        `</Transforms>`
      );
    } else if (isXmlPart(name)) {
      // XML parts: C14N only
      digestBytes = canonicalizeXmlBytes(rawBytes);
      transforms  = `<Transforms><Transform Algorithm="${NS_C14N}"/></Transforms>`;
    } else {
      // Binary parts: no transform
      digestBytes = rawBytes;
      transforms  = "";
    }

    const digest = sha256b64(digestBytes);

    manifestRefs.push(
      `<Reference URI="${uri}">` +
      transforms +
      `<DigestMethod Algorithm="${NS_SHA256}"/>` +
      `<DigestValue>${digest}</DigestValue>` +
      `</Reference>`
    );
  }

  // ── STEP 5: Build idPackageObject ────────────────────────────────────────────
  const manifestXml = `<Manifest xmlns="${NS_XMLDSIG}">${manifestRefs.join("")}</Manifest>`;
  const sigPropsXml = (
    `<SignatureProperties xmlns="${NS_XMLDSIG}" Id="id-signature-time-${signingTime.getTime()}">` +
    `<SignatureProperty Id="idSignatureTime" Target="#idPackageSignature">` +
    `<mdssi:SignatureTime xmlns:mdssi="${NS_OPC_DIGSIG}">` +
    `<mdssi:Format>YYYY-MM-DDThh:mm:ssTZD</mdssi:Format>` +
    `<mdssi:Value>${isoDate(signingTime)}</mdssi:Value>` +
    `</mdssi:SignatureTime>` +
    `</SignatureProperty>` +
    `</SignatureProperties>`
  );
  const packageObjectXml = (
    `<Object Id="idPackageObject" xmlns="${NS_XMLDSIG}">` +
    manifestXml + sigPropsXml +
    `</Object>`
  );

  // ── STEP 6: Build idOfficeObject ─────────────────────────────────────────────
  const officeObjectXml = (
    `<Object Id="idOfficeObject" xmlns="${NS_XMLDSIG}">` +
    `<SignatureProperties>` +
    `<SignatureProperty Id="idOfficeV1Details" Target="#idPackageSignature">` +
    `<dssi:SignatureInfoV1 xmlns:dssi="${NS_OFFICE_DS}">` +
    `<dssi:SetupID>{00000000-0000-0000-0000-000000000000}</dssi:SetupID>` +
    `<dssi:SignatureText>${overrideName ?? getCN(certificate)}</dssi:SignatureText>` +
    `<dssi:SignatureImage/>` +
    `<dssi:SignatureComments>${commitmentType}</dssi:SignatureComments>` +
    `<dssi:SignatureType>1</dssi:SignatureType>` +
    `<dssi:SignerInfo>` +
    `<dssi:Name>${overrideName ?? getCN(certificate)}</dssi:Name>` +
    `<dssi:Title>${signerTitle}</dssi:Title>` +
    `<dssi:EMail>${signerEmail}</dssi:EMail>` +
    `<dssi:Organization>${signerOrganization}</dssi:Organization>` +
    `<dssi:Location>${signerLocation}</dssi:Location>` +
    `</dssi:SignerInfo>` +
    `<dssi:WindowsVersion>10.0</dssi:WindowsVersion>` +
    `<dssi:OfficeVersion>16.0</dssi:OfficeVersion>` +
    `<dssi:ApplicationVersion>16.0</dssi:ApplicationVersion>` +
    `<dssi:Monitors>1</dssi:Monitors>` +
    `<dssi:HorizontalResolution>1920</dssi:HorizontalResolution>` +
    `<dssi:VerticalResolution>1080</dssi:VerticalResolution>` +
    `<dssi:ColorDepth>32</dssi:ColorDepth>` +
    `<dssi:SignatureProviderId>{00000000-0000-0000-0000-000000000000}</dssi:SignatureProviderId>` +
    `<dssi:SignatureProviderUrl/>` +
    `<dssi:SignatureProviderDetails>9</dssi:SignatureProviderDetails>` +
    `<dssi:ManifestHashAlgorithm>${NS_SHA256}</dssi:ManifestHashAlgorithm>` +
    `</dssi:SignatureInfoV1>` +
    `</SignatureProperty>` +
    `</SignatureProperties>` +
    `</Object>`
  );

  // ── STEP 7: Build XAdES QualifyingProperties Object ──────────────────────────
  const certDerForDigest = Buffer.from(
    forge.asn1.toDer(forge.pki.certificateToAsn1(certificate)).getBytes(), "binary"
  );
  const certDigest = sha256b64(certDerForDigest);
  const issuerDN   = formatDN(certificate.issuer.attributes);
  const serialHex  = certificate.serialNumber;
  const serialDec  = BigInt("0x" + serialHex).toString(10);

  const xadesObjectXml = (
    `<Object xmlns="${NS_XMLDSIG}">` +
    `<xd:QualifyingProperties xmlns:xd="${NS_XADES}" Target="#idPackageSignature">` +
    `<xd:SignedProperties Id="idSignedProperties">` +
    `<xd:SignedSignatureProperties>` +
    `<xd:SigningTime>${isoDate(signingTime)}</xd:SigningTime>` +
    `<xd:SigningCertificate>` +
    `<xd:Cert>` +
    `<xd:CertDigest>` +
    `<DigestMethod Algorithm="${NS_SHA256}"/>` +
    `<DigestValue>${certDigest}</DigestValue>` +
    `</xd:CertDigest>` +
    `<xd:IssuerSerial>` +
    `<X509IssuerName>${issuerDN}</X509IssuerName>` +
    `<X509SerialNumber>${serialDec}</X509SerialNumber>` +
    `</xd:IssuerSerial>` +
    `</xd:Cert>` +
    `</xd:SigningCertificate>` +
    `<xd:SignaturePolicyIdentifier>` +
    `<xd:SignaturePolicyImplied/>` +
    `</xd:SignaturePolicyIdentifier>` +
    `<xd:SignatureProductionPlace>` +
    `<xd:City>${signerLocation}</xd:City>` +
    `<xd:StateOrProvince/>` +
    `<xd:PostalCode/>` +
    `<xd:CountryName/>` +
    `</xd:SignatureProductionPlace>` +
    `<xd:SignerRole>` +
    `<xd:ClaimedRoles>` +
    `<xd:ClaimedRole>${signerTitle || signerOrganization || "Signer"}</xd:ClaimedRole>` +
    `</xd:ClaimedRoles>` +
    `</xd:SignerRole>` +
    `</xd:SignedSignatureProperties>` +
    `<xd:SignedDataObjectProperties>` +
    `<xd:CommitmentTypeIndication>` +
    `<xd:CommitmentTypeId>` +
    `<xd:Identifier>http://uri.etsi.org/01903/v1.2.2#ProofOfOrigin</xd:Identifier>` +
    `<xd:Description>${commitmentType}</xd:Description>` +
    `</xd:CommitmentTypeId>` +
    `<xd:AllSignedDataObjects/>` +
    `</xd:CommitmentTypeIndication>` +
    `</xd:SignedDataObjectProperties>` +
    `</xd:SignedProperties>` +
    `</xd:QualifyingProperties>` +
    `</Object>`
  );

  // ── STEP 8: Compute Object digests (C14N before hashing) ─────────────────────
  //
  // CRITICAL: The Reference URI="#idSignedProperties" must digest ONLY the
  // <xd:SignedProperties> element, NOT the entire <Object> wrapper.
  // The Reference URI="#idPackageObject" and URI="#idOfficeObject" digest the
  // entire <Object> element (inclusive of the Object element itself).
  const packageObjectDigest = sha256b64(canonicalizeXmlBytes(Buffer.from(packageObjectXml, "utf-8")));
  const officeObjectDigest  = sha256b64(canonicalizeXmlBytes(Buffer.from(officeObjectXml, "utf-8")));
  // For XAdES: digest only the <xd:SignedProperties> subtree (not the Object wrapper)
  const xadesObjectDigest   = sha256b64(canonicalizeElementByLocalName(xadesObjectXml, "SignedProperties"));

  // ── STEP 9: Build SignedInfo (EXACTLY 3 References) ──────────────────────────
  const signedInfoXml = (
    `<SignedInfo xmlns="${NS_XMLDSIG}">` +
    `<CanonicalizationMethod Algorithm="${NS_C14N}"/>` +
    `<SignatureMethod Algorithm="${NS_RSA_SHA256}"/>` +
    `<Reference Type="${NS_XMLDSIG}Object" URI="#idPackageObject">` +
    `<DigestMethod Algorithm="${NS_SHA256}"/>` +
    `<DigestValue>${packageObjectDigest}</DigestValue>` +
    `</Reference>` +
    `<Reference Type="${NS_XMLDSIG}Object" URI="#idOfficeObject">` +
    `<DigestMethod Algorithm="${NS_SHA256}"/>` +
    `<DigestValue>${officeObjectDigest}</DigestValue>` +
    `</Reference>` +
    `<Reference Type="${NS_XADES_SIGNED_PROPS}" URI="#idSignedProperties">` +
    `<Transforms><Transform Algorithm="${NS_C14N}"/></Transforms>` +
    `<DigestMethod Algorithm="${NS_SHA256}"/>` +
    `<DigestValue>${xadesObjectDigest}</DigestValue>` +
    `</Reference>` +
    `</SignedInfo>`
  );

  // ── STEP 10: Sign over C14N-canonicalized SignedInfo ─────────────────────────
  const signedInfoC14n = canonicalizeXmlBytes(Buffer.from(signedInfoXml, "utf-8"));
  const md = forge.md.sha256.create();
  md.update(signedInfoC14n.toString("binary"));
  const signatureBytes = Buffer.from(privateKey.sign(md), "binary");
  const signatureB64   = signatureBytes.toString("base64");

  // ── STEP 11: Build KeyInfo with full X.509 chain ─────────────────────────────
  //
  // Embed ALL certificates: User → Intermediate → Root
  // Word uses this chain to validate the certificate path.
  const certDerList = certChain.map(c =>
    Buffer.from(
      forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes(), "binary"
    ).toString("base64")
  );
  const keyInfoXml = (
    `<KeyInfo xmlns="${NS_XMLDSIG}">` +
    `<X509Data>` +
    certDerList.map(b => `<X509Certificate>${b}</X509Certificate>`).join("") +
    `</X509Data>` +
    `</KeyInfo>`
  );

  // ── STEP 12: RFC 3161 TSA timestamp (XAdES-T) ────────────────────────────────
  //
  // The timestamp covers the SignatureValue bytes (not the whole document).
  // It is placed in UnsignedProperties so it does NOT invalidate the signature.
  // FreeTSA (https://freetsa.org/tsr) is used as the default TSA.
  let unsignedPropsXml = "";
  let timestamped      = false;
  const effectiveTsaUrl = tsaUrl || "https://freetsa.org/tsr";
  const tsaToken = await requestTsa(signatureBytes, effectiveTsaUrl);
  if (tsaToken) {
    timestamped = true;
    unsignedPropsXml = (
      `<Object xmlns="${NS_XMLDSIG}">` +
      `<xd:QualifyingProperties xmlns:xd="${NS_XADES}" Target="#idPackageSignature">` +
      `<xd:UnsignedProperties>` +
      `<xd:UnsignedSignatureProperties>` +
      `<xd:SignatureTimeStamp Id="idSignatureTimeStamp">` +
      `<xd:EncapsulatedTimeStamp Encoding="http://uri.etsi.org/01903/v1.2.2#DER">${tsaToken.toString("base64")}</xd:EncapsulatedTimeStamp>` +
      `</xd:SignatureTimeStamp>` +
      `</xd:UnsignedSignatureProperties>` +
      `</xd:UnsignedProperties>` +
      `</xd:QualifyingProperties>` +
      `</Object>`
    );
  }

  // ── STEP 13: Assemble sig1.xml ───────────────────────────────────────────────
  const signatureXml = (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<Signature Id="idPackageSignature"` +
    ` xmlns="${NS_XMLDSIG}"` +
    ` xmlns:dssi="${NS_OFFICE_DS}"` +
    ` xmlns:mdssi="${NS_OPC_DIGSIG}"` +
    ` xmlns:xd="${NS_XADES}">` +
    signedInfoXml +
    `<SignatureValue Id="idPackageSignature-signature-value">${signatureB64}</SignatureValue>` +
    keyInfoXml +
    packageObjectXml +
    officeObjectXml +
    xadesObjectXml +
    unsignedPropsXml +
    `</Signature>`
  );

  // ── STEP 14: Embed sig1.xml — THIS IS THE LAST ZIP OPERATION ─────────────────
  //
  // sig1.xml is in _xmlsignatures/ which is excluded from the Manifest,
  // so adding it here does NOT invalidate the signature.
  // After this point: NO MORE ZIP MODIFICATIONS.
  zip.file("_xmlsignatures/sig1.xml", signatureXml);

  // ── STEP 15: Generate output ─────────────────────────────────────────────────
  const signedDocx = await zip.generateAsync({
    type:               "nodebuffer",
    compression:        "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const displayName   = overrideName ?? getCN(certificate);
  const certSerial    = certificate.serialNumber.toUpperCase();
  const certSubject   = formatDN(certificate.subject.attributes);
  const certIssuer    = formatDN(certificate.issuer.attributes);
  const certNotBefore = new Date((certificate.validity.notBefore as Date).getTime());
  const certNotAfter  = new Date((certificate.validity.notAfter as Date).getTime());

  return {
    signedDocx,
    signerName:   displayName,
    certSerial,
    certSubject,
    certIssuer,
    certNotBefore,
    certNotAfter,
    signingTime,
    timestamped,
    signatureXml,
  };
}

/**
 * Apply RelationshipTransform: filter .rels XML to only include
 * relationships that are NOT digital-signature related.
 * This ensures the signature doesn't cover its own relationship entry.
 */
function applyRelationshipTransform(relsXml: string): string {
  // Remove digital-signature relationship entries to avoid circular dependency
  const sigTypes = [
    "http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/origin",
    "http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/signature",
  ];
  let result = relsXml;
  for (const sigType of sigTypes) {
    // Remove Relationship elements with this Type
    const re = new RegExp(
      `<Relationship[^>]*Type="${sigType.replace(/\//g, "\\/")}[^"]*"[^>]*\\/>`,
      "g"
    );
    result = result.replace(re, "");
    // Also handle multi-line
    const re2 = new RegExp(
      `<Relationship[^>]*Type="${sigType.replace(/\//g, "\\/")}[^"]*"[\\s\\S]*?\\/>`,
      "g"
    );
    result = result.replace(re2, "");
  }
  return result;
}

// ── Core: verifyDocx ─────────────────────────────────────────────────────────

/**
 * Extract SHA-256 thumbprint (hex) from a DER-encoded certificate buffer.
 */
function certThumbprintSha256(certDer: Buffer): string {
  return crypto.createHash('sha256').update(certDer).digest('hex').toUpperCase();
}

/**
 * Validate an RFC 3161 TimeStampToken against the signature bytes it covers.
 * Returns { valid, genTime, issuer } — never throws.
 */
function validateTimestampToken(
  tstDer: Buffer,
  signatureBytes: Buffer
): { valid: boolean; genTime: string | null; issuer: string | null } {
  try {
    // Parse the TST (ContentInfo > SignedData > TSTInfo)
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(tstDer.toString('binary')));
    type P7Type = {
      certificates?: forge.pki.Certificate[];
      rawCapture?: { authenticatedAttributesDigest?: string; signerInfos?: any[] };
    };
    const p7 = forge.pkcs7.messageFromAsn1(asn1) as P7Type;

    // Extract TSA name from the first certificate in the token
    const tsaCert = p7.certificates?.[0];
    const tsaName = tsaCert
      ? (tsaCert.subject.getField('CN')?.value ?? tsaCert.subject.getField('O')?.value ?? 'RFC 3161 TSA')
      : 'RFC 3161 TSA';

    // Heuristic: scan for GeneralizedTime (0x18, 0x0f, 15-byte YYYYMMDDHHmmssZ)
    let genTime: string | null = null;
    for (let i = 0; i < tstDer.length - 20; i++) {
      if (tstDer[i] === 0x18 && tstDer[i + 1] === 0x0f) {
        const raw = tstDer.subarray(i + 2, i + 17).toString('ascii');
        if (/^\d{14}Z$/.test(raw)) {
          genTime = `${raw.slice(0,4)}-${raw.slice(4,6)}-${raw.slice(6,8)}T${raw.slice(8,10)}:${raw.slice(10,12)}:${raw.slice(12,14)}Z`;
          break;
        }
      }
    }

    // Validate messageImprint: SHA-256 of signatureBytes must match what's in TSTInfo
    // The messageImprint hash is embedded as an OCTET STRING inside TSTInfo.
    // We compute the expected hash and search for it in the token DER.
    const expectedHash = crypto.createHash('sha256').update(signatureBytes).digest();
    const tokenStr = tstDer.toString('binary');
    const expectedHex = expectedHash.toString('hex');
    const tokenHex = tstDer.toString('hex');
    const imprintValid = tokenHex.includes(expectedHex);

    return { valid: imprintValid, genTime, issuer: String(tsaName) };
  } catch {
    return { valid: false, genTime: null, issuer: null };
  }
}

export async function verifyDocx(docxBuffer: Buffer): Promise<OoxmlVerifyResult> {
  const errors: string[] = [];
  const result: OoxmlVerifyResult = {
    valid: false, integrityOk: false,
    signerName: "", certSerial: "", certSubject: "", certIssuer: "",
    certNotBefore: null, certNotAfter: null, certExpired: false,
    signingTime: null,
    timestampPresent: false, timestampTime: null, timestampIssuer: null,
    timestampValid: false,
    xadesLevel: 'B',
    signerEmail: null, signerOrg: null, sigAlgorithm: null,
    keySize: null, fingerprint: null, isSelfSigned: false,
    errors,
  };

  try {
    const zip = await JSZip.loadAsync(docxBuffer);
    const sigFiles = Object.keys(zip.files).filter(
      n => n.startsWith("_xmlsignatures/") && n.endsWith(".xml")
    );
    if (sigFiles.length === 0) {
      errors.push("No digital signature found in document");
      return result;
    }

    const sigXml = await zip.files[sigFiles[0]].async("string");

    const svMatch = sigXml.match(/<SignatureValue[^>]*>([^<]+)<\/SignatureValue>/);
    if (!svMatch) { errors.push("SignatureValue not found"); return result; }
    const sigBytes = Buffer.from(svMatch[1].replace(/\s/g, ""), "base64");

    // ── Certificate extraction ────────────────────────────────────────────────
    const certMatch = sigXml.match(/<X509Certificate>([^<]+)<\/X509Certificate>/);
    if (!certMatch) { errors.push("Certificate not found"); return result; }
    const certDer  = Buffer.from(certMatch[1].replace(/\s/g, ""), "base64");
    const certAsn1 = forge.asn1.fromDer(forge.util.createBuffer(certDer.toString("binary")));
    const cert     = forge.pki.certificateFromAsn1(certAsn1);

    // Basic fields
    result.signerName    = getCN(cert);
    result.certSerial    = cert.serialNumber.toUpperCase();
    result.certSubject   = formatDN(cert.subject.attributes);
    result.certIssuer    = formatDN(cert.issuer.attributes);
    result.certNotBefore = new Date((cert.validity.notBefore as Date).getTime());
    result.certNotAfter  = new Date((cert.validity.notAfter as Date).getTime());
    result.certExpired   = new Date() > result.certNotAfter;
    if (result.certExpired) {
      errors.push(`Certificate expired on ${result.certNotAfter.toISOString()}`);
    }

    // Extended X.509 fields
    const emailAttr = cert.subject.getField('emailAddress') ?? cert.subject.getField('1.2.840.113549.1.9.1');
    result.signerEmail = emailAttr ? String(emailAttr.value) : null;
    const orgAttr = cert.subject.getField('O');
    result.signerOrg = orgAttr ? String(orgAttr.value) : null;

    // Algorithm (siginfo.algorithmOid → friendly name)
    const algOid = (cert.siginfo as { algorithmOid?: string })?.algorithmOid ?? '';
    const algMap: Record<string, string> = {
      '1.2.840.113549.1.1.11': 'SHA256withRSA',
      '1.2.840.113549.1.1.12': 'SHA384withRSA',
      '1.2.840.113549.1.1.13': 'SHA512withRSA',
      '1.2.840.10045.4.3.2':   'SHA256withECDSA',
      '1.2.840.10045.4.3.3':   'SHA384withECDSA',
      '1.2.840.10045.4.3.4':   'SHA512withECDSA',
    };
    result.sigAlgorithm = algMap[algOid] ?? (algOid || 'RSA-SHA256');

    // Key size
    try {
      const rsaKey = cert.publicKey as forge.pki.rsa.PublicKey;
      result.keySize = rsaKey?.n?.bitLength() ?? null;
    } catch { result.keySize = null; }

    // SHA-256 thumbprint
    result.fingerprint = certThumbprintSha256(certDer);

    // Self-signed check
    result.isSelfSigned = result.certSubject === result.certIssuer;

    // ── RFC 3161 Timestamp validation ─────────────────────────────────────────
    const tstMatch = sigXml.match(/<[^:>]*:?EncapsulatedTimeStamp[^>]*>([^<]+)<\/[^:>]*:?EncapsulatedTimeStamp>/);
    if (tstMatch) {
      result.timestampPresent = true;
      result.xadesLevel = 'T';
      try {
        const tstDer = Buffer.from(tstMatch[1].replace(/\s/g, ''), 'base64');
        const tsResult = validateTimestampToken(tstDer, sigBytes);
        result.timestampTime   = tsResult.genTime;
        result.timestampIssuer = tsResult.issuer ?? 'RFC 3161 TSA';
        result.timestampValid  = tsResult.valid;
        if (!tsResult.valid) {
          errors.push('Timestamp messageImprint does not match signature — timestamp may be invalid');
        }
      } catch {
        result.timestampTime   = 'Embedded';
        result.timestampIssuer = 'RFC 3161 TSA';
        result.timestampValid  = false;
      }
    } else {
      result.timestampPresent = false;
      result.xadesLevel = 'B';
    }

    // ── Signature integrity verification ─────────────────────────────────────
    const siMatch = sigXml.match(/<SignedInfo[\s\S]*?<\/SignedInfo>/);
    if (!siMatch) { errors.push("SignedInfo not found"); return result; }

    // Verify over C14N-canonicalized SignedInfo (matches signing)
    const signedInfoC14n = canonicalizeXmlBytes(Buffer.from(siMatch[0], "utf-8"));
    try {
      const pubKey = cert.publicKey as forge.pki.rsa.PublicKey;
      const md = forge.md.sha256.create();
      md.update(signedInfoC14n.toString("binary"));
      result.integrityOk = pubKey.verify(md.digest().bytes(), sigBytes.toString("binary"));
    } catch (e) {
      errors.push(`Signature verification failed: ${e}`);
      result.integrityOk = false;
    }

    // ── Signing time extraction ───────────────────────────────────────────────
    // Priority: XAdES SigningTime > mdssi:Value > xd:SigningTime (any namespace)
    const xadesTimeMatch = sigXml.match(/<(?:xd:)?SigningTime>([^<]+)<\/(?:xd:)?SigningTime>/);
    const mdssiTimeMatch  = sigXml.match(/<(?:mdssi:)?Value>([^<]+)<\/(?:mdssi:)?Value>/);
    if (xadesTimeMatch) result.signingTime = xadesTimeMatch[1].trim();
    else if (mdssiTimeMatch) result.signingTime = mdssiTimeMatch[1].trim();

    result.valid = result.integrityOk && !result.certExpired;
  } catch (e) {
    errors.push(`Verification error: ${e}`);
  }

  return result;
}
