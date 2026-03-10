/**
 * Signing Engine — Node.js 18 crypto (forge-free)
 * ================================================
 * PAdES, CAdES, XAdES, JAdES, OOXML signing using Node.js 18 built-in crypto.
 * PAdES uses @signpdf + pdf-lib for proper ByteRange/PKCS#7 embedding.
 */
import crypto from "crypto";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { SignPdf } from "@signpdf/signpdf";
import { P12Signer } from "@signpdf/signer-p12";
import { pdflibAddPlaceholder } from "@signpdf/placeholder-pdf-lib";
import { addTimestampToPdf, PUBLIC_TSA_SERVERS } from "./tsaEngine.js";
import {
  generateSelfSignedCert,
  parseP12,
  buildCmsSignedData,
  signData,
  type CertificateInfo,
} from "./cryptoEngine.js";

export type SignatureFormat = "PAdES" | "CAdES" | "XAdES" | "JAdES" | "OOXML";
export type SignatureLevel = "B" | "B-T" | "B-LT" | "B-LTA";
export type HashAlgorithm = "SHA-256" | "SHA-384" | "SHA-512" | "SHA3-256";

export interface SigningOptions {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  format: SignatureFormat;
  level: SignatureLevel;
  algorithm: HashAlgorithm;
  useTestCert: boolean;
  certBuffer?: Buffer;
  certPassword?: string;
  reason?: string;
  location?: string;
  contact?: string;
  policyOid?: string;
}

export interface SigningResult {
  signedBuffer: Buffer;
  fileName: string;
  mimeType: string;
  signatureId: string;
  signerSubject: string;
  signerEmail: string;
  issuer: string;
  serialNumber: string;
  algorithm: string;
  format: SignatureFormat;
  level: SignatureLevel;
  documentHash: string;
  signatureHash: string;
  signingTime: Date;
  certificateExpiry: Date;
  isTestCert: boolean;
  signerCertPem: string;
  // RFC 3161 timestamp metadata (present when level is B-T, B-LT, or B-LTA)
  tsaName?: string;
  tsaUrl?: string;
  tsaGenTime?: Date;
  tsaTokenSize?: number;
  tsaEmbedded?: boolean;
}

interface SignerContext {
  certPem: string;
  privateKeyPem: string;
  certInfo: CertificateInfo;
}

async function generateTestSignerCert(): Promise<SignerContext> {
  return generateSelfSignedCert({
    commonName: "Test Signer Certificate",
    organization: "Digital Signature Platform (Test)",
    organizationalUnit: "PKI Test Infrastructure",
    country: "US",
    email: "test-signer@platform.local",
    validDays: 730,
    keyBits: 2048,
    isCA: false,
  });
}

async function parsePkcs12ForSigning(certBuffer: Buffer, password: string): Promise<SignerContext> {
  const p12 = await parseP12(certBuffer, password);
  return { certPem: p12.certificatePem, privateKeyPem: p12.privateKeyPem, certInfo: p12.certInfo };
}

function computeHash(data: Buffer, algorithm: HashAlgorithm): string {
  const alg = algorithm === "SHA3-256" ? "sha3-256" : algorithm.toLowerCase().replace("-", "");
  return crypto.createHash(alg).update(data).digest("hex");
}

function generateSignatureId(): string {
  return "SIG-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

function certPemToDerB64(certPem: string): string {
  return certPem.replace(/-----BEGIN CERTIFICATE-----/, "").replace(/-----END CERTIFICATE-----/, "").replace(/\s/g, "");
}

interface PadesSignResult { signedPdf: Buffer; tsaMeta?: { tsaName?: string; tsaUrl?: string; tsaGenTime?: Date; tsaTokenSize?: number; tsaEmbedded?: boolean } }
async function signPAdES(fileBuffer: Buffer, signer: SignerContext, opts: SigningOptions, p12Buffer?: Buffer, p12Password?: string): Promise<PadesSignResult> {
  // If we have the original P12 buffer, use @signpdf for proper ByteRange/PKCS#7 embedding
  if (p12Buffer && p12Buffer.length > 0) {
    try {
      const pdfDoc = await PDFDocument.load(fileBuffer);
      // Use a 32768 hex-char placeholder (= 16384 bytes) to accommodate PKCS#7 + RFC 3161 timestamp token
      // signatureLength in pdflibAddPlaceholder is in HEX CHARS (not bytes), so 32768 = 16384 bytes
      // RSA-4096 PKCS#7: ~3564 bytes (7128 hex) + DigiCert TSR: ~6011 bytes (12022 hex) = ~19150 hex
      // 32768 hex chars gives 13618 hex chars of headroom — sufficient for any public TSA response
      const SIGNATURE_PLACEHOLDER_SIZE = 32768;
      pdflibAddPlaceholder({
        pdfDoc,
        reason: opts.reason || "Digitally signed by PIH Qatar",
        contactInfo: signer.certInfo.subject["emailAddress"] || signer.certInfo.subject["E"] || "",
        name: signer.certInfo.subject["CN"] || "PIH Qatar Staff",
        location: opts.location || "Doha, Qatar",
        signatureLength: SIGNATURE_PLACEHOLDER_SIZE,
      });
      const pdfWithPlaceholder = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));
      const p12Signer = new P12Signer(p12Buffer, { passphrase: p12Password || "" });
      const signpdf = new SignPdf();
      const signedPdf = await signpdf.sign(pdfWithPlaceholder, p12Signer);

      // PAdES-B-T / B-LT / B-LTA: embed RFC 3161 trusted timestamp
      const level = (opts.level || "B").toUpperCase().replace("B-", "");
      if (level === "T" || level === "LT" || level === "LTA") {
        try {
          console.log(`[PAdES] Requesting RFC 3161 timestamp for PAdES-${opts.level}...`);
          const tsResult = await addTimestampToPdf(signedPdf, PUBLIC_TSA_SERVERS);
          console.log(`[PAdES] Timestamp embedded from ${tsResult.tsaName} at ${tsResult.genTime.toISOString()} (token: ${tsResult.tokenSize} bytes)`);
          return {
            signedPdf: tsResult.signedPdf,
            tsaMeta: {
              tsaName: tsResult.tsaName,
              tsaUrl: tsResult.tsaUrl,
              tsaGenTime: tsResult.genTime,
              tsaTokenSize: tsResult.tokenSize,
              tsaEmbedded: true,
            },
          };
        } catch (tsErr: any) {
          // Graceful degradation: log the failure but return PAdES-B rather than failing the whole signing
          console.error(`[PAdES] RFC 3161 timestamp unavailable, returning PAdES-B: ${tsErr.message}`);
          return { signedPdf, tsaMeta: { tsaEmbedded: false } };
        }
      }

      return { signedPdf, tsaMeta: undefined };
    } catch (err: any) {
      throw new Error(`PAdES signing failed: ${err.message}`);
    }
  }
  // Fallback: test cert path — build a minimal valid signed PDF using CMS
  const docHash = computeHash(fileBuffer, opts.algorithm);
  const signingTime = new Date().toISOString();
  const signedAttrs = [
    `Reason: ${opts.reason || "Digitally signed"}`,
    `Location: ${opts.location || ""}`,
    `Contact: ${opts.contact || ""}`,
    `SigningTime: ${signingTime}`,
    `DocumentHash-${opts.algorithm}: ${docHash}`,
    `Format: PAdES-${opts.level}`,
    `Standard: ETSI EN 319 122-1`,
  ].join("\n");
  const cms = buildCmsSignedData(Buffer.from(signedAttrs, "utf8"), signer.certPem, signer.privateKeyPem, true);
  const sigBlock = `\n%%DSigBegin\n%%Format: PAdES-${opts.level}\n%%CMS: ${cms.base64}\n%%DSigEnd\n`;
  return { signedPdf: Buffer.concat([fileBuffer, Buffer.from(sigBlock, "utf8")]) };
}

function signCAdES(fileBuffer: Buffer, signer: SignerContext, _opts: SigningOptions): Buffer {
  const cms = buildCmsSignedData(fileBuffer, signer.certPem, signer.privateKeyPem, false);
  return cms.der;
}

function signXAdES(fileBuffer: Buffer, signer: SignerContext, opts: SigningOptions): Buffer {
  const docHash = computeHash(fileBuffer, opts.algorithm);
  const sigId = "SIG-" + crypto.randomBytes(8).toString("hex").toUpperCase();
  const signingTime = new Date().toISOString();
  const signed = signData(fileBuffer, signer.privateKeyPem, opts.algorithm === "SHA-384" ? "SHA384" : opts.algorithm === "SHA-512" ? "SHA512" : "SHA256");
  const certDerB64 = certPemToDerB64(signer.certPem);
  const xadesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Signature xmlns="http://www.w3.org/2000/09/xmldsig#" Id="${sigId}">
  <SignedInfo>
    <CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
    <SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>
    <Reference URI="#document-content">
      <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
      <DigestValue>${Buffer.from(docHash, "hex").toString("base64")}</DigestValue>
    </Reference>
  </SignedInfo>
  <SignatureValue>${signed.signatureB64}</SignatureValue>
  <KeyInfo><X509Data><X509Certificate>${certDerB64}</X509Certificate></X509Data></KeyInfo>
  <Object Id="document-content">${fileBuffer.toString("base64")}</Object>
  <Object Id="idPackageObject">
    <xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="#${sigId}">
      <xades:SignedProperties Id="idSignedProperties">
        <xades:SignedSignatureProperties>
          <xades:SigningTime>${signingTime}</xades:SigningTime>
          <xades:SigningCertificate><xades:Cert><xades:CertDigest>
            <ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
            <ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${signer.certInfo.fingerprint256.replace(/:/g, "")}</ds:DigestValue>
          </xades:CertDigest></xades:Cert></xades:SigningCertificate>
        </xades:SignedSignatureProperties>
      </xades:SignedProperties>
    </xades:QualifyingProperties>
  </Object>
</Signature>`;
  return Buffer.from(xadesXml, "utf8");
}

function signJAdES(fileBuffer: Buffer, signer: SignerContext, opts: SigningOptions): Buffer {
  const docHash = computeHash(fileBuffer, opts.algorithm);
  const signingTime = new Date().toISOString();
  const signed = signData(fileBuffer, signer.privateKeyPem, opts.algorithm === "SHA-384" ? "SHA384" : opts.algorithm === "SHA-512" ? "SHA512" : "SHA256");
  const certDerB64 = certPemToDerB64(signer.certPem);
  const header = { alg: "RS256", typ: "jose+json", x5c: [certDerB64], sigT: signingTime, crit: ["sigT"] };
  const payload = {
    documentHash: docHash, algorithm: opts.algorithm, format: `JAdES-${opts.level}`,
    standard: "ETSI TS 119 182-1", reason: opts.reason || "Digitally signed",
    location: opts.location || "", contact: opts.contact || "", policyOid: opts.policyOid || "", signingTime,
  };
  const jades = { header, payload, signature: signed.signatureB64, protected: Buffer.from(JSON.stringify(header)).toString("base64url") };
  return Buffer.from(JSON.stringify(jades, null, 2), "utf8");
}

async function signOOXML(fileBuffer: Buffer, signer: SignerContext, _opts: SigningOptions): Promise<Buffer> {
  const sigId = "SIG-" + crypto.randomBytes(8).toString("hex").toUpperCase();
  const signingTime = new Date();
  const zip = await JSZip.loadAsync(fileBuffer);
  const docXml = await zip.file("word/document.xml")?.async("string") || "";
  const docHash = crypto.createHash("sha256").update(docXml).digest("hex");
  const certDerB64 = certPemToDerB64(signer.certPem);
  const signed = signData(Buffer.from(docHash, "utf8"), signer.privateKeyPem, "SHA256");
  const signatureXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Signature xmlns="http://www.w3.org/2000/09/xmldsig#" Id="${sigId}">
  <SignedInfo>
    <CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
    <SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>
    <Reference URI="#idPackageObject">
      <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
      <DigestValue>${Buffer.from(docHash, "hex").toString("base64")}</DigestValue>
    </Reference>
  </SignedInfo>
  <SignatureValue>${signed.signatureB64}</SignatureValue>
  <KeyInfo><X509Data><X509Certificate>${certDerB64}</X509Certificate></X509Data></KeyInfo>
  <Object Id="idPackageObject">
    <SignatureProperties>
      <SignatureProperty Id="idSignatureTime" Target="#${sigId}">
        <mdssi:SignatureTime xmlns:mdssi="http://schemas.openxmlformats.org/package/2006/digital-signature">
          <mdssi:Format>YYYY-MM-DDThh:mm:ssTZD</mdssi:Format>
          <mdssi:Value>${signingTime.toISOString()}</mdssi:Value>
        </mdssi:SignatureTime>
      </SignatureProperty>
    </SignatureProperties>
  </Object>
</Signature>`;
  zip.file(`_xmlsignatures/sig1.xml`, signatureXml);
  const ctXml = await zip.file("[Content_Types].xml")?.async("string") || "";
  const updatedCt = ctXml.includes("xmlsignatures") ? ctXml : ctXml.replace("</Types>", `  <Override PartName="/_xmlsignatures/sig1.xml" ContentType="application/vnd.openxmlformats-package.digital-signature-xmlsignature+xml"/>\n</Types>`);
  zip.file("[Content_Types].xml", updatedCt);
  return Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
}

export async function signDocument(opts: SigningOptions): Promise<SigningResult> {
  let signer: SignerContext;
  let isTestCert = false;
  if (opts.useTestCert || !opts.certBuffer) {
    signer = await generateTestSignerCert();
    isTestCert = true;
  } else {
    signer = await parsePkcs12ForSigning(opts.certBuffer, opts.certPassword ?? "");
  }
  const documentHash = computeHash(opts.fileBuffer, opts.algorithm);
  let signedBuffer: Buffer;
  let outputMimeType: string;
  let outputExtension: string;
  let tsaMeta: PadesSignResult["tsaMeta"] | undefined;
  switch (opts.format) {
    case "PAdES": {
      const padesResult = await signPAdES(opts.fileBuffer, signer, opts, opts.certBuffer, opts.certPassword);
      signedBuffer = padesResult.signedPdf;
      tsaMeta = padesResult.tsaMeta;
      outputMimeType = "application/pdf";
      outputExtension = ".pdf";
      break;
    }
    case "CAdES": signedBuffer = signCAdES(opts.fileBuffer, signer, opts); outputMimeType = "application/pkcs7-mime"; outputExtension = ".p7m"; break;
    case "XAdES": signedBuffer = signXAdES(opts.fileBuffer, signer, opts); outputMimeType = "application/xml"; outputExtension = ".xades.xml"; break;
    case "JAdES": signedBuffer = signJAdES(opts.fileBuffer, signer, opts); outputMimeType = "application/jose+json"; outputExtension = ".jades.json"; break;
    case "OOXML": signedBuffer = await signOOXML(opts.fileBuffer, signer, opts); outputMimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; outputExtension = ".docx"; break;
    default: throw new Error(`Unsupported format: ${opts.format}`);
  }
  const signatureHash = computeHash(signedBuffer, opts.algorithm);
  const subjectCN = signer.certInfo.subject["CN"] ?? "Unknown";
  const subjectEmail = signer.certInfo.subject["emailAddress"] ?? signer.certInfo.subject["E"] ?? "";
  const issuerCN = signer.certInfo.issuer["CN"] ?? "Unknown";
  const rawName = opts.fileName.replace(/[\\/]/g, "");
  const baseName = rawName.replace(/\.[^.]*$/, "");
  const cleanBase = baseName || rawName;
  return {
    signedBuffer, fileName: `${cleanBase}_signed_${opts.format}${outputExtension}`,
    mimeType: outputMimeType, signatureId: generateSignatureId(),
    signerSubject: subjectCN, signerEmail: subjectEmail, issuer: issuerCN,
    serialNumber: signer.certInfo.serialNumber, algorithm: opts.algorithm,
    format: opts.format, level: opts.level, documentHash, signatureHash,
    signingTime: new Date(), certificateExpiry: signer.certInfo.notAfter,
    isTestCert, signerCertPem: signer.certPem,
    // RFC 3161 timestamp metadata
    tsaName: tsaMeta?.tsaName,
    tsaUrl: tsaMeta?.tsaUrl,
    tsaGenTime: tsaMeta?.tsaGenTime,
    tsaTokenSize: tsaMeta?.tsaTokenSize,
    tsaEmbedded: tsaMeta?.tsaEmbedded,
  };
}
