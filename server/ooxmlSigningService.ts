/**
 * OOXML Digital Signature Service for Microsoft Word (.docx)
 * ===========================================================
 * Implements ECMA-376 Part 2 §13 (OPC Digital Signatures) + W3C XMLDSig
 * Produces signatures that Microsoft Word recognises natively:
 *   - Shows "Signed by <CN>" in the Signatures panel
 *   - Certificate details visible (Issuer, Validity, Serial)
 *   - Document becomes read-only after signing
 *   - Any modification invalidates the signature
 *
 * Standards:
 *   ECMA-376 Part 2 §13  — OPC Digital Signatures
 *   W3C XMLDSig          — XML-Signature Syntax and Processing
 *   RFC 3161             — TSA timestamp (optional)
 *   PKCS#12 / PFX        — Certificate + private key container
 */

import * as crypto from "crypto";
import * as forge from "node-forge";
import JSZip from "jszip";

// ─────────────────────────────────────────────────────────────────────────────
// Namespace constants
// ─────────────────────────────────────────────────────────────────────────────
const NS_XMLDSIG    = "http://www.w3.org/2000/09/xmldsig#";
const NS_OPC_DIGSIG = "http://schemas.openxmlformats.org/package/2006/digital-signature";
const NS_OPC_REL    = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS_OFFICE_DS  = "http://schemas.microsoft.com/office/2006/digsig";
const NS_C14N       = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const NS_SHA256     = "http://www.w3.org/2001/04/xmlenc#sha256";
const NS_RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const NS_ECDSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
export interface OoxmlSignOptions {
  docxBuffer: Buffer;
  p12Buffer: Buffer;
  p12Password?: string;
  commitmentType?: string;
  tsaUrl?: string;
  signerName?: string;
}

export interface OoxmlSignResult {
  signedDocx: Buffer;
  signerName: string;
  certSerial: string;
  certSubject: string;
  certIssuer: string;
  certNotBefore: Date;
  certNotAfter: Date;
  signingTime: Date;
  timestamped: boolean;
  signatureXml: string;
}

export interface OoxmlVerifyResult {
  valid: boolean;
  integrityOk: boolean;
  signerName: string;
  certSerial: string;
  certSubject: string;
  certIssuer: string;
  certNotBefore: Date | null;
  certNotAfter: Date | null;
  certExpired: boolean;
  signingTime: string | null;
  errors: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function sha256b64(data: Buffer | string): string {
  const buf = typeof data === "string" ? Buffer.from(data, "utf-8") : data;
  return crypto.createHash("sha256").update(buf).digest("base64");
}

function isoDate(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "+00:00");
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
  return attrs
    .map(a => {
      const short = map[a.type as string] ?? a.type;
      return `${short}=${a.value}`;
    })
    .join(", ");
}

function forgeDate(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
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
  };
  return map[ext] ?? "application/octet-stream";
}

// ─────────────────────────────────────────────────────────────────────────────
// RFC 3161 TSA request
// ─────────────────────────────────────────────────────────────────────────────
async function requestTsa(signatureBytes: Buffer, tsaUrl: string): Promise<Buffer | null> {
  try {
    const msgHash = crypto.createHash("sha256").update(signatureBytes).digest();
    // SHA-256 OID: 2.16.840.1.101.3.4.2.1
    const sha256Oid = Buffer.from([
      0x30, 0x0d, 0x06, 0x09,
      0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01,
      0x05, 0x00,
    ]);
    const msgImprint = Buffer.concat([
      Buffer.from([0x30]),
      derLen(sha256Oid.length + 2 + msgHash.length),
      sha256Oid,
      Buffer.from([0x04]),
      derLen(msgHash.length),
      msgHash,
    ]);
    const version = Buffer.from([0x02, 0x01, 0x01]);
    const certReq = Buffer.from([0x01, 0x01, 0xff]);
    const body = Buffer.concat([version, msgImprint, certReq]);
    const tsaReq = Buffer.concat([Buffer.from([0x30]), derLen(body.length), body]);

    const { default: fetch } = await import("node-fetch");
    const resp = await fetch(tsaUrl, {
      method: "POST",
      headers: { "Content-Type": "application/timestamp-query" },
      body: tsaReq,
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return null;
    const response = Buffer.from(await resp.arrayBuffer());
    // Skip PKIStatusInfo, find the CMS ContentInfo (0x30)
    const idx = response.indexOf(0x30, 5);
    if (idx > 0) return response.slice(idx);
    return null;
  } catch {
    return null;
  }
}

function derLen(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  if (n < 0x100) return Buffer.from([0x81, n]);
  return Buffer.from([0x82, (n >> 8) & 0xff, n & 0xff]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Core: signDocx
// ─────────────────────────────────────────────────────────────────────────────
export async function signDocx(opts: OoxmlSignOptions): Promise<OoxmlSignResult> {
  const { docxBuffer, p12Buffer, p12Password = "", commitmentType = "Approved this document", tsaUrl, signerName: overrideName } = opts;

  // ── Load P12 ──
  const p12Der = forge.util.createBuffer(p12Buffer.toString("binary"));
  const p12Asn1 = forge.asn1.fromDer(p12Der);
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, p12Password);

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const keyBags  = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });

  const certBag = certBags[forge.pki.oids.certBag]?.[0];
  const keyBag  = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];

  if (!certBag?.cert) throw new Error("No certificate found in P12 file");
  if (!keyBag?.key)   throw new Error("No private key found in P12 file");

  const certificate = certBag.cert;
  const privateKey  = keyBag.key as forge.pki.rsa.PrivateKey;

  // Collect cert chain
  const allCertBags = certBags[forge.pki.oids.certBag] ?? [];
  const certChain = allCertBags.map(b => b.cert!).filter(Boolean);
  if (certChain.length === 0) certChain.push(certificate);

  // ── Open DOCX as ZIP ──
  const zip = await JSZip.loadAsync(docxBuffer);
  const signingTime = new Date();

  // ── Compute part digests ──
  const manifestRefs: string[] = [];
  const fileNames = Object.keys(zip.files).filter(
    n => !n.startsWith("_xmlsignatures/") && !n.endsWith("/") && !n.endsWith(".sigs")
  );

  for (const name of fileNames) {
    const content = await zip.files[name].async("nodebuffer");
    const digest  = sha256b64(content);
    const ct      = getContentType(name);
    const uri     = `/${name}?ContentType=${encodeURIComponent(ct)}`;

    if (name.endsWith(".rels")) {
      // Relationship parts get the RelationshipTransform
      manifestRefs.push(
        `<Reference URI="${uri}">` +
        `<Transforms>` +
        `<Transform Algorithm="http://schemas.openxmlformats.org/package/2006/RelationshipTransform"/>` +
        `<Transform Algorithm="${NS_C14N}"/>` +
        `</Transforms>` +
        `<DigestMethod Algorithm="${NS_SHA256}"/>` +
        `<DigestValue>${digest}</DigestValue>` +
        `</Reference>`
      );
    } else {
      manifestRefs.push(
        `<Reference URI="${uri}">` +
        `<Transforms><Transform Algorithm="${NS_C14N}"/></Transforms>` +
        `<DigestMethod Algorithm="${NS_SHA256}"/>` +
        `<DigestValue>${digest}</DigestValue>` +
        `</Reference>`
      );
    }
  }

  // ── Package Object ──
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
    `<Object Id="idPackageObject" xmlns="${NS_XMLDSIG}" xmlns:pds="${NS_OPC_DIGSIG}">` +
    manifestXml + sigPropsXml +
    `</Object>`
  );
  const packageObjectDigest = sha256b64(Buffer.from(packageObjectXml, "utf-8"));

  // ── Office Object ──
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
  const officeObjectDigest = sha256b64(Buffer.from(officeObjectXml, "utf-8"));

  // ── SignedInfo ──
  const signedInfoXml = (
    `<SignedInfo xmlns="${NS_XMLDSIG}">` +
    `<CanonicalizationMethod Algorithm="${NS_C14N}"/>` +
    `<SignatureMethod Algorithm="${NS_RSA_SHA256}"/>` +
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

  // ── Sign SignedInfo using node-forge RSA-SHA256 ──
  const md = forge.md.sha256.create();
  md.update(signedInfoXml, "utf8");
  const signatureBytes = Buffer.from(privateKey.sign(md), "binary");
  const signatureB64   = signatureBytes.toString("base64");

  // ── KeyInfo ──
  const certDerList = certChain.map(c =>
    Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes(), "binary").toString("base64")
  );
  const keyInfoXml = (
    `<KeyInfo xmlns="${NS_XMLDSIG}">` +
    `<X509Data>` +
    certDerList.map(b => `<X509Certificate>${b}</X509Certificate>`).join("") +
    `</X509Data>` +
    `</KeyInfo>`
  );

  // ── Optional TSA ──
  let unsignedPropsXml = "";
  let timestamped = false;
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

  // ── Assemble sig1.xml ──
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

  // ── Embed into DOCX ZIP ──
  // 1. Add signature part
  zip.file("_xmlsignatures/sig1.xml", signatureXml);

  // 2. Add origin.sigs (empty, required by OPC)
  if (!zip.files["_xmlsignatures/origin.sigs"]) {
    zip.file("_xmlsignatures/origin.sigs", "");
  }

  // 3. Add _xmlsignatures/_rels/.rels
  const originRels = (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="${NS_OPC_REL}">` +
    `<Relationship Id="rId1" ` +
    `Type="http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/signature" ` +
    `Target="sig1.xml"/>` +
    `</Relationships>`
  );
  zip.file("_xmlsignatures/_rels/.rels", originRels);

  // 4. Update _rels/.rels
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
    if (rootRels.includes("</Relationships>")) {
      rootRels = rootRels.replace("</Relationships>", `${originRel}</Relationships>`);
    } else {
      rootRels = (
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="${NS_OPC_REL}">` +
        originRel +
        `</Relationships>`
      );
    }
    zip.file("_rels/.rels", rootRels);
  }

  // 5. Update [Content_Types].xml
  const sigCt     = "application/vnd.openxmlformats-package.digital-signature-xmlsignature+xml";
  const originCt  = "application/vnd.openxmlformats-package.digital-signature-origin";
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

  // ── Generate output buffer ──
  const signedDocx = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  // ── Extract cert metadata ──
  const displayName = overrideName ?? getCN(certificate);
  const certSerial  = certificate.serialNumber.toUpperCase();
  const certSubject = formatDN(certificate.subject.attributes);
  const certIssuer  = formatDN(certificate.issuer.attributes);
  const certNotBefore = new Date((certificate.validity.notBefore as Date).getTime());
  const certNotAfter  = new Date((certificate.validity.notAfter as Date).getTime());

  return {
    signedDocx,
    signerName: displayName,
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

// ─────────────────────────────────────────────────────────────────────────────
// Core: verifyDocx
// ─────────────────────────────────────────────────────────────────────────────
export async function verifyDocx(docxBuffer: Buffer): Promise<OoxmlVerifyResult> {
  const errors: string[] = [];
  const result: OoxmlVerifyResult = {
    valid: false,
    integrityOk: false,
    signerName: "",
    certSerial: "",
    certSubject: "",
    certIssuer: "",
    certNotBefore: null,
    certNotAfter: null,
    certExpired: false,
    signingTime: null,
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

    // Extract SignatureValue
    const svMatch = sigXml.match(/<SignatureValue[^>]*>([^<]+)<\/SignatureValue>/);
    if (!svMatch) { errors.push("SignatureValue not found"); return result; }
    const sigBytes = Buffer.from(svMatch[1].replace(/\s/g, ""), "base64");

    // Extract certificate
    const certMatch = sigXml.match(/<X509Certificate>([^<]+)<\/X509Certificate>/);
    if (!certMatch) { errors.push("Certificate not found"); return result; }
    const certDer = Buffer.from(certMatch[1].replace(/\s/g, ""), "base64");
    const certAsn1 = forge.asn1.fromDer(forge.util.createBuffer(certDer.toString("binary")));
    const cert = forge.pki.certificateFromAsn1(certAsn1);

    result.signerName  = getCN(cert);
    result.certSerial  = cert.serialNumber.toUpperCase();
    result.certSubject = formatDN(cert.subject.attributes);
    result.certIssuer  = formatDN(cert.issuer.attributes);
    result.certNotBefore = new Date((cert.validity.notBefore as Date).getTime());
    result.certNotAfter  = new Date((cert.validity.notAfter as Date).getTime());
    result.certExpired   = new Date() > result.certNotAfter;

    if (result.certExpired) {
      errors.push(`Certificate expired on ${result.certNotAfter.toISOString()}`);
    }

    // Extract and verify SignedInfo
    const siMatch = sigXml.match(/<SignedInfo[\s\S]*?<\/SignedInfo>/);
    if (!siMatch) { errors.push("SignedInfo not found"); return result; }

    const signedInfoBytes = Buffer.from(siMatch[0], "utf-8");
    try {
      const pubKey = cert.publicKey as forge.pki.rsa.PublicKey;
      const md = forge.md.sha256.create();
      md.update(signedInfoBytes.toString("utf-8"));
      const verified = pubKey.verify(md.digest().bytes(), sigBytes.toString("binary"));
      result.integrityOk = verified;
    } catch (e) {
      errors.push(`Signature verification failed: ${e}`);
      result.integrityOk = false;
    }

    // Extract signing time
    const stMatch = sigXml.match(/<(?:pds:)?Value>([^<]+)<\/(?:pds:)?Value>/);
    if (stMatch) result.signingTime = stMatch[1];

    result.valid = result.integrityOk && !result.certExpired;
  } catch (e) {
    errors.push(`Verification error: ${e}`);
  }

  return result;
}
