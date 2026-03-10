/**
 * P7 Certificate Chain Engine — Node.js 18 crypto (forge-free)
 *
 * Extracts the full certificate chain from a PKCS#12 bundle and produces
 * a PKCS#7 SignedData certificate-only bag (.p7b format).
 */
import crypto from "crypto";
import { storagePut } from "./storage.js";
import { parseP12, parseCertificate, type CertificateInfo } from "./cryptoEngine.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface P7ChainInput {
  /** PEM of the signer's end-entity certificate */
  signerCertPem: string;
  p12Buffer?: Buffer;
  p12Password?: string;
  signatureId: string;
  algorithm: string;
  signatureFormat: string;
  isTestCert: boolean;
  userId: number;
}

export interface P7ChainResult {
  p7bUrl: string;
  p7bKey: string;
  p7bSizeBytes: number;
  endEntityCertPem: string;
  issuerCertPem: string | null;
  rootCertPem: string | null;
  chainDepth: number;
  signerSubject: string;
  signerEmail: string | null;
  issuerSubject: string;
  serialNumber: string;
  certNotBefore: Date;
  certNotAfter: Date;
}

// ─── Build a PKCS#7 certificate-only bag (.p7b) ──────────────────────────────
// This is a DER-encoded ContentInfo wrapping a degenerate SignedData
// (no content, no signerInfos — only the certificates field).
// We build it manually using ASN.1 DER encoding since Node.js crypto
// does not provide a PKCS#7 builder.

function buildDerLength(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x100) return Buffer.from([0x81, len]);
  return Buffer.from([0x82, (len >> 8) & 0xff, len & 0xff]);
}

function buildDerSequence(content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x30]), buildDerLength(content.length), content]);
}

function buildDerSet(content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x31]), buildDerLength(content.length), content]);
}

function buildDerOid(oidDotted: string): Buffer {
  // Encode OID to DER
  const parts = oidDotted.split(".").map(Number);
  const bytes: number[] = [40 * parts[0] + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let val = parts[i];
    const chunk: number[] = [];
    chunk.unshift(val & 0x7f);
    val >>= 7;
    while (val > 0) { chunk.unshift((val & 0x7f) | 0x80); val >>= 7; }
    bytes.push(...chunk);
  }
  const oidBytes = Buffer.from(bytes);
  return Buffer.concat([Buffer.from([0x06]), buildDerLength(oidBytes.length), oidBytes]);
}

function buildDerInteger(val: number): Buffer {
  return Buffer.from([0x02, 0x01, val]);
}

function pemToDer(pem: string): Buffer {
  const b64 = pem.replace(/-----BEGIN[^-]+-----/, "").replace(/-----END[^-]+-----/, "").replace(/\s/g, "");
  return Buffer.from(b64, "base64");
}

function buildP7bBuffer(certPems: string[]): Buffer {
  // Build degenerate SignedData:
  // SEQUENCE {
  //   INTEGER 1 (version)
  //   SET {} (digestAlgorithms — empty)
  //   SEQUENCE { OID data } (encapContentInfo)
  //   [0] EXPLICIT { cert1, cert2, ... } (certificates)
  //   SET {} (signerInfos — empty)
  // }
  const version = buildDerInteger(1);
  const digestAlgs = buildDerSet(Buffer.alloc(0));
  const dataOid = buildDerOid("1.2.840.113549.1.7.1");
  const encapContentInfo = buildDerSequence(dataOid);
  
  // Build certificates context [0]
  const certsDer = Buffer.concat(certPems.map(pemToDer));
  const certsContext = Buffer.concat([
    Buffer.from([0xa0]),
    buildDerLength(certsDer.length),
    certsDer,
  ]);
  
  const signerInfos = buildDerSet(Buffer.alloc(0));
  
  const signedDataContent = Buffer.concat([version, digestAlgs, encapContentInfo, certsContext, signerInfos]);
  const signedData = buildDerSequence(signedDataContent);
  
  // Wrap in ContentInfo: SEQUENCE { OID signedData, [0] EXPLICIT signedData }
  const signedDataOid = buildDerOid("1.2.840.113549.1.7.2");
  const explicitWrapper = Buffer.concat([
    Buffer.from([0xa0]),
    buildDerLength(signedData.length),
    signedData,
  ]);
  const contentInfo = buildDerSequence(Buffer.concat([signedDataOid, explicitWrapper]));
  return contentInfo;
}

// ─── Classify certificates in the chain ──────────────────────────────────────

function isSelfSigned(info: CertificateInfo): boolean {
  const subjectStr = JSON.stringify(info.subject);
  const issuerStr = JSON.stringify(info.issuer);
  return subjectStr === issuerStr;
}

// ─── Main Export ──────────────────────────────────────────────────────────────

export async function buildAndStoreP7Chain(input: P7ChainInput): Promise<P7ChainResult> {
  // 1. Collect cert PEMs
  const certPems: string[] = [input.signerCertPem];
  
  if (input.p12Buffer && !input.isTestCert) {
    try {
      const p12 = await parseP12(input.p12Buffer, input.p12Password ?? "");
      // p12 may include additional chain certs
      if (p12.caCertsPem && p12.caCertsPem.length > 0) {
        certPems.push(...p12.caCertsPem);
      }
    } catch {
      // P12 parsing failed — use only signer cert
    }
  }

  // 2. Parse cert infos
  const certInfos = certPems.map(pem => {
    try { return { pem, info: parseCertificate(pem) }; }
    catch { return null; }
  }).filter((c): c is { pem: string; info: CertificateInfo } => c !== null);

  // 3. Classify
  const signerInfo = certInfos[0];
  const others = certInfos.slice(1);
  const roots = others.filter(c => isSelfSigned(c.info));
  const intermediates = others.filter(c => !isSelfSigned(c.info));

  // 4. Build ordered chain
  const orderedPems = [
    signerInfo.pem,
    ...intermediates.map(c => c.pem),
    ...roots.map(c => c.pem),
  ];

  // 5. Build .p7b binary
  const p7bBuffer = buildP7bBuffer(orderedPems);

  // 6. Upload to S3
  const randomSuffix = crypto.randomBytes(6).toString("hex");
  const p7bKey = `p7chains/${input.userId}/${input.signatureId}-${randomSuffix}.p7b`;
  const { url: p7bUrl } = await storagePut(p7bKey, p7bBuffer, "application/pkcs7-certificates");

  // 7. Extract metadata
  const signerCertInfo = signerInfo.info;
  const issuerCert = intermediates[0] ?? roots[0] ?? null;
  const rootCert = roots[0] ?? null;

  const subjectCN = signerCertInfo.subject["CN"] ?? signerCertInfo.subject["O"] ?? "Unknown";
  const signerEmail = signerCertInfo.subject["emailAddress"] ?? signerCertInfo.subject["E"] ?? null;
  const issuerSubject = issuerCert?.info.subject["CN"] ?? signerCertInfo.issuer["CN"] ?? "Unknown";

  return {
    p7bUrl,
    p7bKey,
    p7bSizeBytes: p7bBuffer.length,
    endEntityCertPem: signerInfo.pem,
    issuerCertPem: issuerCert?.pem ?? null,
    rootCertPem: rootCert?.pem ?? null,
    chainDepth: orderedPems.length,
    signerSubject: subjectCN,
    signerEmail,
    issuerSubject,
    serialNumber: signerCertInfo.serialNumber,
    certNotBefore: signerCertInfo.notBefore,
    certNotAfter: signerCertInfo.notAfter,
  };
}
