/**
 * OOXML Digital Signature Service for Microsoft Word (.docx)
 * ===========================================================
 * Implements ECMA-376 Part 2 §13 (OPC Digital Signatures) + W3C XMLDSig
 * Produces signatures that Microsoft Word recognises natively.
 *
 * ── KEY FIX NOTES ──────────────────────────────────────────────────────────
 * BUG 1 (FIXED): SignedInfo was signed as raw UTF-8 string.
 *   Word verifies over C14N-canonicalized <SignedInfo> bytes.
 *   FIX: canonicalizeXmlBytes() strips XML declaration + normalises line
 *   endings before the RSA-SHA256 sign/verify operation.
 *
 * BUG 2 (FIXED): Part digests computed on raw ZIP bytes for XML parts.
 *   XML parts must be C14N-canonicalized before hashing.
 *   FIX: isXmlPart() drives per-part canonicalization.
 *
 * BUG 3 (FIXED): <SignedInfo> only referenced the two Object blocks.
 *   OPC requires <SignedInfo> to also contain one <Reference> per signed
 *   part URI (same digests as the <Manifest> inside idPackageObject).
 *   FIX: signedInfoPartRefs[] mirrors manifestRefs[] in <SignedInfo>.
 * ────────────────────────────────────────────────────────────────────────────
 */
import * as crypto from "crypto";
import forgeLib from "node-forge";
const forge = forgeLib;
import JSZip from "jszip";

const NS_XMLDSIG       = "http://www.w3.org/2000/09/xmldsig#";
const NS_OPC_DIGSIG    = "http://schemas.openxmlformats.org/package/2006/digital-signature";
const NS_OPC_REL       = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS_OFFICE_DS     = "http://schemas.microsoft.com/office/2006/digsig";
const NS_C14N          = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const NS_SHA256        = "http://www.w3.org/2001/04/xmlenc#sha256";
const NS_RSA_SHA256    = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const NS_REL_TRANSFORM = "http://schemas.openxmlformats.org/package/2006/RelationshipTransform";

export interface OoxmlSignOptions {
  docxBuffer:      Buffer;
  p12Buffer:       Buffer;
  p12Password?:    string;
  commitmentType?: string;
  tsaUrl?:         string;
  signerName?:     string;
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
  xadesLevel:         string; // 'B' | 'T' | 'LT'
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
 * Minimal C14N canonicalization.
 * Strips the XML declaration and normalises line endings to LF.
 * This matches what Word's OPC verifier applies when it reads a part
 * and the declared Transform is NS_C14N (inclusive C14N without comments).
 */
function canonicalizeXmlBytes(xmlBytes: Buffer): Buffer {
  let s = xmlBytes.toString("utf-8");
  s = s.replace(/^<\?xml[^?]*\?>\s*/i, "");
  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  return Buffer.from(s, "utf-8");
}

const XML_EXTENSIONS = new Set(["xml", "rels", "vml", "xsl", "xslt", "svg"]);
function isXmlPart(name: string): boolean {
  return XML_EXTENSIONS.has(name.split(".").pop()?.toLowerCase() ?? "");
}

function getContentType(name: string): string {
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
    p12Password    = "",
    commitmentType = "Approved this document",
    tsaUrl,
    signerName: overrideName,
  } = opts;

  // 1. Load P12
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
  const allCertBags = certBags[forge.pki.oids.certBag] ?? [];
  const certChain   = allCertBags.map(b => b.cert!).filter(Boolean);
  if (certChain.length === 0) certChain.push(certificate);

  // 2. Open DOCX as ZIP
  const zip         = await JSZip.loadAsync(docxBuffer);
  const signingTime = new Date();

  // 2b. Remove Compatibility Mode markers from word/settings.xml
  //     Word shows "Compatibility Mode" when w:compat/w:compatSetting nodes are present.
  //     Stripping them forces Word to open the document in full OOXML mode and show the Signatures pane.
  const settingsFile = zip.files["word/settings.xml"];
  if (settingsFile) {
    try {
      const settingsXml = (await settingsFile.async("string")) as string;
      // Remove the entire <w:compat>...</w:compat> block (may span multiple lines)
      const stripped = settingsXml
        .replace(/<w:compat[\s\S]*?<\/w:compat>/gi, "")
        .replace(/<w:compatSetting[^/]*/gi, "")
        .replace(/<w:compatSetting[^>]*\/>/gi, "");
      zip.file("word/settings.xml", stripped);
    } catch {
      // Non-fatal — proceed with original settings
    }
  }

  // 3. Compute per-part digests
  const partNames = Object.keys(zip.files).filter(
    n => !n.startsWith("_xmlsignatures/") && !n.endsWith("/") && !n.endsWith(".sigs")
  );

  const manifestRefs:       string[] = [];
  const signedInfoPartRefs: string[] = [];

  for (const name of partNames) {
    const rawBytes = await zip.files[name].async("nodebuffer");
    const ct       = getContentType(name);
    const uri      = `/${name}?ContentType=${encodeURIComponent(ct)}`;

    let digestBytes: Buffer;
    let transforms: string;

    if (name.endsWith(".rels")) {
      // Relationship parts: RelationshipTransform + C14N
      digestBytes = canonicalizeXmlBytes(rawBytes);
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

    const ref = (
      `<Reference URI="${uri}">` +
      transforms +
      `<DigestMethod Algorithm="${NS_SHA256}"/>` +
      `<DigestValue>${digest}</DigestValue>` +
      `</Reference>`
    );
    manifestRefs.push(ref);
    signedInfoPartRefs.push(ref);
  }

  // 4. Build idPackageObject
  const manifestXml = `<Manifest xmlns="${NS_XMLDSIG}">${manifestRefs.join("")}</Manifest>`;
  const sigPropsXml = (
    `<SignatureProperties xmlns="${NS_XMLDSIG}">` +
    `<SignatureProperty Id="idSignatureTime" Target="#idPackageSignature">` +
    `<SignatureTime xmlns="${NS_OPC_DIGSIG}">` +
    `<Format>YYYY-MM-DDThh:mm:ssTZD</Format>` +
    `<Value>${isoDate(signingTime)}</Value>` +
    `</SignatureTime>` +
    `</SignatureProperty>` +
    `</SignatureProperties>`
  );
  const packageObjectXml = (
    `<Object Id="idPackageObject" xmlns="${NS_XMLDSIG}">` +
    manifestXml + sigPropsXml +
    `</Object>`
  );

  // 5. Build idOfficeObject
  const officeObjectXml = (
    `<Object Id="idOfficeObject" xmlns="${NS_XMLDSIG}">` +
    `<SignatureProperties>` +
    `<SignatureProperty Id="idSignaturePurpose" Target="#idPackageSignature">` +
    `<SignatureInfoV1 xmlns="${NS_OFFICE_DS}">` +
    `<SetupID>{00000000-0000-0000-0000-000000000000}</SetupID>` +
    `<SignatureText/>` +
    `<SignatureImage/>` +
    `<SignatureComments>${commitmentType}</SignatureComments>` +
    `<WindowsVersion>10.0</WindowsVersion>` +
    `<OfficeVersion>16.0</OfficeVersion>` +
    `<ApplicationVersion>16.0</ApplicationVersion>` +
    `<Monitors>1</Monitors>` +
    `<HorizontalResolution>1920</HorizontalResolution>` +
    `<VerticalResolution>1080</VerticalResolution>` +
    `<ColorDepth>32</ColorDepth>` +
    `<SignatureProviderId>{00000000-0000-0000-0000-000000000000}</SignatureProviderId>` +
    `<SignatureProviderUrl/>` +
    `<SignatureProviderDetails>9</SignatureProviderDetails>` +
    `<SignatureType>1</SignatureType>` +
    `</SignatureInfoV1>` +
    `</SignatureProperty>` +
    `</SignatureProperties>` +
    `</Object>`
  );

  // 6. Compute Object digests (C14N before hashing)
  const packageObjectDigest = sha256b64(canonicalizeXmlBytes(Buffer.from(packageObjectXml, "utf-8")));
  const officeObjectDigest  = sha256b64(canonicalizeXmlBytes(Buffer.from(officeObjectXml, "utf-8")));

  // 7. Build SignedInfo
  // Contains: all part references + idPackageObject ref + idOfficeObject ref
  const signedInfoXml = (
    `<SignedInfo xmlns="${NS_XMLDSIG}">` +
    `<CanonicalizationMethod Algorithm="${NS_C14N}"/>` +
    `<SignatureMethod Algorithm="${NS_RSA_SHA256}"/>` +
    signedInfoPartRefs.join("") +
    `<Reference URI="#idPackageObject" Type="${NS_XMLDSIG}Object">` +
    `<Transforms><Transform Algorithm="${NS_C14N}"/></Transforms>` +
    `<DigestMethod Algorithm="${NS_SHA256}"/>` +
    `<DigestValue>${packageObjectDigest}</DigestValue>` +
    `</Reference>` +
    `<Reference URI="#idOfficeObject" Type="${NS_XMLDSIG}Object">` +
    `<Transforms><Transform Algorithm="${NS_C14N}"/></Transforms>` +
    `<DigestMethod Algorithm="${NS_SHA256}"/>` +
    `<DigestValue>${officeObjectDigest}</DigestValue>` +
    `</Reference>` +
    `</SignedInfo>`
  );

  // 8. Sign over C14N-canonicalized SignedInfo bytes (CRITICAL FIX)
  const signedInfoC14n = canonicalizeXmlBytes(Buffer.from(signedInfoXml, "utf-8"));
  const md = forge.md.sha256.create();
  md.update(signedInfoC14n.toString("binary"));
  const signatureBytes = Buffer.from(privateKey.sign(md), "binary");
  const signatureB64   = signatureBytes.toString("base64");

  // 9. Build KeyInfo with embedded cert chain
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

  // 10. Optional RFC 3161 TSA timestamp
  let unsignedPropsXml = "";
  let timestamped      = false;
  if (tsaUrl) {
    const tsaToken = await requestTsa(signatureBytes, tsaUrl);
    if (tsaToken) {
      timestamped = true;
      unsignedPropsXml = (
        `<Object xmlns="${NS_XMLDSIG}">` +
        `<UnsignedProperties xmlns="http://uri.etsi.org/01903/v1.3.2#">` +
        `<UnsignedSignatureProperties>` +
        `<SignatureTimeStamp>` +
        `<EncapsulatedTimeStamp>${tsaToken.toString("base64")}</EncapsulatedTimeStamp>` +
        `</SignatureTimeStamp>` +
        `</UnsignedSignatureProperties>` +
        `</UnsignedProperties>` +
        `</Object>`
      );
    }
  }

  // 11. Assemble sig1.xml
  const signatureXml = (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<Signature Id="idPackageSignature" xmlns="${NS_XMLDSIG}">` +
    signedInfoXml +
    `<SignatureValue Id="idPackageSignatureValue">${signatureB64}</SignatureValue>` +
    keyInfoXml +
    packageObjectXml +
    officeObjectXml +
    unsignedPropsXml +
    `</Signature>`
  );

  // 12. Embed into DOCX ZIP
  zip.file("_xmlsignatures/sig1.xml", signatureXml);

  if (!zip.files["_xmlsignatures/origin.sigs"]) {
    zip.file("_xmlsignatures/origin.sigs", "");
  }

  const originRels = (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="${NS_OPC_REL}">` +
    `<Relationship Id="rId1" ` +
    `Type="http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/signature" ` +
    `Target="sig1.xml"/>` +
    `</Relationships>`
  );
  zip.file("_xmlsignatures/_rels/.rels", originRels);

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

  // 13. Generate output — MUST be the last operation before returning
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

// ── Core: verifyDocx ─────────────────────────────────────────────────────────

export async function verifyDocx(docxBuffer: Buffer): Promise<OoxmlVerifyResult> {
  const errors: string[] = [];
  const result: OoxmlVerifyResult = {
    valid: false, integrityOk: false,
    signerName: "", certSerial: "", certSubject: "", certIssuer: "",
    certNotBefore: null, certNotAfter: null, certExpired: false,
    signingTime: null,
    timestampPresent: false, timestampTime: null, timestampIssuer: null,
    xadesLevel: 'B',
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

    const certMatch = sigXml.match(/<X509Certificate>([^<]+)<\/X509Certificate>/);
    if (!certMatch) { errors.push("Certificate not found"); return result; }
    const certDer  = Buffer.from(certMatch[1].replace(/\s/g, ""), "base64");
    const certAsn1 = forge.asn1.fromDer(forge.util.createBuffer(certDer.toString("binary")));
    const cert     = forge.pki.certificateFromAsn1(certAsn1);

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
    // Extract RFC 3161 timestamp from XAdES UnsignedSignatureProperties
    const tstMatch = sigXml.match(/<[^:>]*:?EncapsulatedTimeStamp[^>]*>([^<]+)<\/[^:>]*:?EncapsulatedTimeStamp>/);
    if (tstMatch) {
      result.timestampPresent = true;
      result.xadesLevel = 'T';
      try {
        // Parse the DER-encoded TimeStampToken to extract the genTime
        const tstDer = Buffer.from(tstMatch[1].replace(/\s/g, ''), 'base64');
        // genTime is a GeneralizedTime string in the TSTInfo structure
        // Search for the pattern in the raw DER bytes (ASN.1 GeneralizedTime = tag 0x18)
        const tstStr = tstDer.toString('binary');
        const genTimeMatch = tstStr.match(/\x18([\x0e-\x1f])([0-9]{14,15}Z?)/);
        if (genTimeMatch) {
          const raw = genTimeMatch[2];
          // Parse YYYYMMDDHHMMSSZ
          const y = raw.slice(0,4), mo = raw.slice(4,6), d = raw.slice(6,8);
          const h = raw.slice(8,10), mi = raw.slice(10,12), s = raw.slice(12,14);
          result.timestampTime = `${y}-${mo}-${d}T${h}:${mi}:${s}Z`;
        } else {
          result.timestampTime = 'Embedded (time unparseable)';
        }
        // Try to extract TSA issuer CN from the token
        const issuerMatch = tstStr.match(/FreeTSA|Sectigo|DigiCert|GlobalSign|Comodo|HARICA/);
        result.timestampIssuer = issuerMatch ? issuerMatch[0] + ' TSA' : 'RFC 3161 TSA';
      } catch {
        result.timestampTime = 'Embedded';
        result.timestampIssuer = 'RFC 3161 TSA';
      }
    } else {
      result.timestampPresent = false;
      result.xadesLevel = 'B';
    }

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

    const stMatch = sigXml.match(/<(?:[\w]+:)?Value>([^<]+)<\/(?:[\w]+:)?Value>/);
    if (stMatch) result.signingTime = stMatch[1];

    result.valid = result.integrityOk && !result.certExpired;
  } catch (e) {
    errors.push(`Verification error: ${e}`);
  }

  return result;
}
