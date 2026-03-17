/**
 * PKCS#7 / CMS SignedData Parser
 * Uses node-forge to parse PKCS#7 DER-encoded signature blobs.
 * Extracts signer info, certificates, and unsigned attributes (timestamps).
 */
import forgeLib from "node-forge";
const forge = forgeLib;

export interface ParsedCertificate {
  subject: Record<string, string>;
  issuer: Record<string, string>;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  sigAlgorithm: string;
  keySize: number;
  fingerprint: string;
  subjectAltNames: string[];
  ocspUrls: string[];
  crlUrls: string[];
  isCA: boolean;
  keyUsage: string[];
  extKeyUsage: string[];
  pem: string;
}

export interface ParsedTimestamp {
  time: string;
  tsaName: string;
  hashAlgorithm: string;
  serialNumber: string;
  isValid: boolean;
}

export interface ParsedSignerInfo {
  signerCert: ParsedCertificate | null;
  certChain: ParsedCertificate[];
  digestAlgorithm: string;
  signatureAlgorithm: string;
  timestamp: ParsedTimestamp | null;
  rawSignatureHex: string;
}

export interface ParsedPkcs7 {
  signers: ParsedSignerInfo[];
  allCerts: ParsedCertificate[];
  contentType: string;
}

// ─── Internal forge type helpers ─────────────────────────────────────────────

type ForgeAsn1 = {
  tagClass: number;
  type: number;
  constructed: boolean;
  value: ForgeAsn1[] | string;
};

type ForgePkcs7SignedData = {
  certificates?: forge.pki.Certificate[];
  signers?: Array<{
    serialNumber?: string;
    digestAlgorithm?: string;
    signature?: string;
  }>;
  rawCapture?: {
    signerInfos?: ForgeAsn1[];
  };
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getAttrValue(attrs: forge.pki.CertificateField[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const attr of attrs) {
    const name = (attr.shortName ?? attr.name ?? attr.type ?? "").toString();
    const value = (attr.value ?? "").toString();
    if (name) result[name] = value;
  }
  return result;
}

function getCertFingerprint(cert: forge.pki.Certificate): string {
  try {
    const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert));
    const md = forge.md.sha1.create();
    md.update(der.data);
    return md.digest().toHex();
  } catch {
    return "";
  }
}

function extractOcspUrls(cert: forge.pki.Certificate): string[] {
  const urls: string[] = [];
  try {
    const ext = cert.getExtension("authorityInfoAccess") as { value: string } | null;
    if (ext?.value) {
      const matches = ext.value.match(/https?:\/\/[^\s,]+/g);
      if (matches) {
        for (const url of matches) {
          if (url.toLowerCase().includes("ocsp")) urls.push(url);
        }
      }
    }
  } catch { /* ignore */ }
  return urls;
}

function extractCrlUrls(cert: forge.pki.Certificate): string[] {
  const urls: string[] = [];
  try {
    const ext = cert.getExtension("cRLDistributionPoints") as { value: string } | null;
    if (ext?.value) {
      const matches = ext.value.match(/https?:\/\/[^\s,]+/g);
      if (matches) urls.push(...matches);
    }
  } catch { /* ignore */ }
  return urls;
}

function extractKeyUsage(cert: forge.pki.Certificate): string[] {
  const usages: string[] = [];
  try {
    const ext = cert.getExtension("keyUsage") as Record<string, boolean> | null;
    if (ext) {
      const flags = ["digitalSignature", "nonRepudiation", "keyEncipherment", "dataEncipherment", "keyAgreement", "keyCertSign", "cRLSign"];
      for (const flag of flags) {
        if (ext[flag]) usages.push(flag);
      }
    }
  } catch { /* ignore */ }
  return usages;
}

function extractExtKeyUsage(cert: forge.pki.Certificate): string[] {
  const usages: string[] = [];
  try {
    const ext = cert.getExtension("extKeyUsage") as Record<string, boolean> | null;
    if (ext) {
      const flags = ["serverAuth", "clientAuth", "codeSigning", "emailProtection", "timeStamping", "OCSPSigning"];
      for (const flag of flags) {
        if (ext[flag]) usages.push(flag);
      }
    }
  } catch { /* ignore */ }
  return usages;
}

function parseForgeCert(cert: forge.pki.Certificate): ParsedCertificate {
  const rsaKey = cert.publicKey as forge.pki.rsa.PublicKey;
  const keySize = rsaKey?.n ? rsaKey.n.bitLength() : 0;

  const subjectAltNames: string[] = [];
  try {
    const san = cert.getExtension("subjectAltName") as { altNames: Array<{ type: number; value: string }> } | null;
    if (san?.altNames) {
      for (const alt of san.altNames) {
        subjectAltNames.push(alt.value);
      }
    }
  } catch { /* ignore */ }

  const isCA = (() => {
    try {
      const bc = cert.getExtension("basicConstraints") as { cA?: boolean } | null;
      return bc?.cA ?? false;
    } catch { return false; }
  })();

  return {
    subject: getAttrValue(cert.subject.attributes),
    issuer: getAttrValue(cert.issuer.attributes),
    serialNumber: cert.serialNumber,
    validFrom: cert.validity.notBefore.toISOString(),
    validTo: cert.validity.notAfter.toISOString(),
    sigAlgorithm: (cert.siginfo as { algorithmOid?: string })?.algorithmOid ?? "unknown",
    keySize,
    fingerprint: getCertFingerprint(cert),
    subjectAltNames,
    ocspUrls: extractOcspUrls(cert),
    crlUrls: extractCrlUrls(cert),
    isCA,
    keyUsage: extractKeyUsage(cert),
    extKeyUsage: extractExtKeyUsage(cert),
    pem: forge.pki.certificateToPem(cert),
  };
}

function parseTimestampToken(tstDer: string): ParsedTimestamp | null {
  try {
    const tstAsn1 = forge.asn1.fromDer(forge.util.createBuffer(tstDer));
    const p7 = forge.pkcs7.messageFromAsn1(tstAsn1) as ForgePkcs7SignedData;

    const tstCerts = p7.certificates ?? [];
    const tsaName = tstCerts[0]
      ? getAttrValue(tstCerts[0].subject.attributes)["CN"] ??
        getAttrValue(tstCerts[0].subject.attributes)["O"] ??
        "Unknown TSA"
      : "Unknown TSA";

    // Try to extract time from TSTInfo encapsulated content
    let time = new Date().toISOString();
    try {
      const sdValues = (tstAsn1.value as ForgeAsn1[])?.[1];
      const sdContent = (sdValues?.value as ForgeAsn1[])?.[0];
      if (sdContent) {
        // Find encapContentInfo (context-specific tag 2)
        const sdSeqValues = sdContent.value as ForgeAsn1[];
        for (const v of sdSeqValues ?? []) {
          if (v.tagClass === 0xa0 || v.tagClass === forge.asn1.Class.CONTEXT_SPECIFIC) {
            const inner = (v.value as ForgeAsn1[])?.[0];
            if (inner) {
              const tstInfoDer = (inner.value as ForgeAsn1[])?.[0];
              if (tstInfoDer?.value && typeof tstInfoDer.value === "string") {
                const tstInfo = forge.asn1.fromDer(forge.util.createBuffer(tstInfoDer.value));
                const genTime = (tstInfo.value as ForgeAsn1[])?.[4];
                if (genTime?.value && typeof genTime.value === "string") {
                  const raw = genTime.value;
                  time = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(8, 10)}:${raw.slice(10, 12)}:${raw.slice(12, 14)}Z`;
                }
              }
            }
          }
        }
      }
    } catch { /* use default time */ }

    return { time, tsaName, hashAlgorithm: "SHA-256", serialNumber: "", isValid: true };
  } catch {
    return null;
  }
}

function parseTimestampFromUnsignedAttrs(rawCapture: ForgePkcs7SignedData["rawCapture"]): ParsedTimestamp | null {
  if (!rawCapture?.signerInfos) return null;

  for (const signerInfoAsn1 of rawCapture.signerInfos) {
    // signerInfo[6] = unauthenticatedAttrs
    const unauthAttrs = (signerInfoAsn1.value as ForgeAsn1[])?.[6];
    if (!unauthAttrs) continue;

    for (const attr of (unauthAttrs.value as ForgeAsn1[]) ?? []) {
      const attrOidAsn1 = (attr.value as ForgeAsn1[])?.[0];
      if (!attrOidAsn1 || typeof attrOidAsn1.value !== "string") continue;

      let oid: string;
      try {
        oid = forge.asn1.derToOid(attrOidAsn1.value);
      } catch { continue; }

      // id-aa-signatureTimeStampToken = 1.2.840.113549.1.9.16.2.14
      if (oid === "1.2.840.113549.1.9.16.2.14") {
        const attrValueSet = (attr.value as ForgeAsn1[])?.[1];
        const tst = (attrValueSet?.value as ForgeAsn1[])?.[0];
        if (!tst) continue;

        try {
          const tstDer = forge.asn1.toDer(tst as unknown as forge.asn1.Asn1).getBytes();
          const result = parseTimestampToken(tstDer);
          if (result) return result;
        } catch { /* continue */ }
      }
    }
  }
  return null;
}

// ─── Main export ─────────────────────────────────────────────────────────────

export function parsePkcs7(derBuffer: Buffer): ParsedPkcs7 {
  let p7: ForgePkcs7SignedData;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(derBuffer.toString("binary")));
    p7 = forge.pkcs7.messageFromAsn1(asn1) as ForgePkcs7SignedData;
  } catch (err) {
    throw new Error(`Failed to parse PKCS#7: ${err instanceof Error ? err.message : String(err)}`);
  }

  const allCerts: ParsedCertificate[] = (p7.certificates ?? []).map(parseForgeCert);
  const timestamp = parseTimestampFromUnsignedAttrs(p7.rawCapture);

  const signers: ParsedSignerInfo[] = [];
  for (const signer of p7.signers ?? []) {
    let signerCert: ParsedCertificate | null = null;
    for (const cert of p7.certificates ?? []) {
      if (cert.serialNumber === signer.serialNumber) {
        signerCert = parseForgeCert(cert);
        break;
      }
    }
    if (!signerCert && allCerts.length > 0) signerCert = allCerts[0];

    signers.push({
      signerCert,
      certChain: allCerts,
      digestAlgorithm: signer.digestAlgorithm ?? "SHA-256",
      signatureAlgorithm: signerCert?.sigAlgorithm ?? "RSA",
      timestamp,
      rawSignatureHex: Buffer.from(signer.signature ?? "", "binary").toString("hex"),
    });
  }

  // Fallback: if no explicit signers but certs exist
  if (signers.length === 0 && allCerts.length > 0) {
    signers.push({
      signerCert: allCerts[0],
      certChain: allCerts,
      digestAlgorithm: "SHA-256",
      signatureAlgorithm: allCerts[0].sigAlgorithm,
      timestamp,
      rawSignatureHex: "",
    });
  }

  return { signers, allCerts, contentType: "1.2.840.113549.1.7.2" };
}
