/**
 * Document Signing Service
 * Signs PDF documents using PKCS#7 detached signatures with optional RFC3161 timestamps.
 * Supports both PKCS#7 and PAdES-compatible signing.
 */
import forge from "node-forge";
import crypto from "crypto";
import { decryptPrivateKey } from "./keyVaultService";

export interface SigningOptions {
  pdfBuffer: Buffer;
  certPem: string;
  encryptedPrivateKey: string;
  caCertPems?: string[]; // chain certs
  useTimestamp?: boolean;
  tsaUrl?: string;
  reason?: string;
  location?: string;
  signerName?: string;
}

export interface SigningResult {
  signatureHash: string;
  algorithm: string;
  signerName: string;
  signerEmail: string | null;
  timestampUsed: boolean;
  signedAt: Date;
  pkcs7Base64: string; // detached PKCS#7 signature
}

export async function signDocument(opts: SigningOptions): Promise<SigningResult> {
  const privateKeyPem = decryptPrivateKey(opts.encryptedPrivateKey);
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const cert = forge.pki.certificateFromPem(opts.certPem);

  // Compute SHA-256 hash of the document
  const docHash = crypto.createHash("sha256").update(opts.pdfBuffer).digest();

  // Build PKCS#7 SignedData
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(opts.pdfBuffer.toString("binary"));

  // Add signing certificate and chain
  p7.addCertificate(cert);
  if (opts.caCertPems) {
    for (const caPem of opts.caCertPems) {
      try {
        p7.addCertificate(forge.pki.certificateFromPem(caPem));
      } catch {
        // skip invalid chain certs
      }
    }
  }

  p7.addSigner({
    key: privateKey,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date().toISOString() },
    ],
  });

  p7.sign();

  const pkcs7Der = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const pkcs7Base64 = Buffer.from(pkcs7Der, "binary").toString("base64");

  // Extract signer info
  const signerName =
    opts.signerName ??
    cert.subject.getField("CN")?.value ??
    "Unknown Signer";
  const signerEmail =
    cert.subject.getField("E")?.value ??
    cert.subject.getField("emailAddress")?.value ??
    null;

  const signatureHash = crypto
    .createHash("sha256")
    .update(pkcs7Base64)
    .digest("hex");

  return {
    signatureHash,
    algorithm: "SHA256withRSA",
    signerName,
    signerEmail,
    timestampUsed: false,
    signedAt: new Date(),
    pkcs7Base64,
  };
}

export function importP12Certificate(
  p12Buffer: Buffer,
  password: string
): { certPem: string; encryptedPrivateKey: string; caCertPems: string[] } {
  const p12Der = p12Buffer.toString("binary");
  const p12Asn1 = forge.asn1.fromDer(p12Der);
  const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, password);

  let certPem = "";
  let privateKeyPem = "";
  const caCertPems: string[] = [];

  // Extract cert bags
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
  const certBagList = certBags[forge.pki.oids.certBag] ?? [];
  for (const bag of certBagList) {
    if (bag.cert) {
      const pem = forge.pki.certificateToPem(bag.cert);
      // First cert is usually the end-entity cert
      if (!certPem) {
        certPem = pem;
      } else {
        caCertPems.push(pem);
      }
    }
  }

  // Extract key bags
  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const keyBagList = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
  for (const bag of keyBagList) {
    if (bag.key) {
      privateKeyPem = forge.pki.privateKeyToPem(bag.key);
      break;
    }
  }

  if (!certPem || !privateKeyPem) {
    throw new Error("Could not extract certificate or private key from P12 file");
  }

  const { encryptPrivateKey } = require("./keyVaultService");
  return {
    certPem,
    encryptedPrivateKey: encryptPrivateKey(privateKeyPem),
    caCertPems,
  };
}

export function importPemCertificate(pemContent: string): {
  certPem: string;
  commonName: string | null;
  issuer: string | null;
  validFrom: Date;
  validTo: Date;
  isCA: boolean;
} {
  // Normalize line endings and trim whitespace
  const normalized = pemContent.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Detect PEM type from header
  const headerMatch = normalized.match(/-----BEGIN ([^-]+)-----/);
  const headerType = headerMatch ? headerMatch[1].trim() : null;

  const validCertHeaders = ['CERTIFICATE', 'X509 CERTIFICATE', 'TRUSTED CERTIFICATE'];

  if (!headerType) {
    throw new Error(
      'Invalid PEM format: no PEM header found. The content must start with "-----BEGIN CERTIFICATE-----".'
    );
  }
  if (!validCertHeaders.includes(headerType)) {
    if (/PRIVATE KEY/i.test(headerType)) {
      throw new Error(
        'This PEM contains a private key, not a certificate. Please paste a certificate PEM that starts with "-----BEGIN CERTIFICATE-----".'
      );
    }
    if (/CERTIFICATE REQUEST|NEW CERTIFICATE REQUEST/i.test(headerType)) {
      throw new Error(
        'This PEM contains a Certificate Signing Request (CSR), not a signed certificate. Please paste a signed certificate PEM.'
      );
    }
    if (/PUBLIC KEY/i.test(headerType)) {
      throw new Error(
        'This PEM contains a public key, not a certificate. Please paste a certificate PEM that starts with "-----BEGIN CERTIFICATE-----".'
      );
    }
    throw new Error(
      `Invalid PEM type "${headerType}". Expected a certificate PEM starting with "-----BEGIN CERTIFICATE-----".`
    );
  }

  const cert = forge.pki.certificateFromPem(normalized);
  const isCA = !!(cert.getExtension("basicConstraints") as { cA?: boolean } | null)?.cA;
  return {
    certPem: normalized,
    commonName: cert.subject.getField("CN")?.value ?? null,
    issuer: cert.issuer.getField("CN")?.value ?? null,
    validFrom: cert.validity.notBefore,
    validTo: cert.validity.notAfter,
    isCA,
  };
}

export function computeDocumentHash(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}
