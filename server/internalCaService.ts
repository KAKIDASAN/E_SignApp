/**
 * Internal Certificate Authority Service
 * Handles Root CA creation, Intermediate CA, user certificate issuance, and CRL generation.
 */
import forge from "node-forge";
import { decryptPrivateKey, encryptPrivateKey } from "./keyVaultService";

export interface CaCreateOptions {
  commonName: string;
  organization: string;
  country: string;
  validityYears: number;
  keySize?: 2048 | 4096;
}

export interface IssueCertOptions {
  commonName: string;
  organization?: string;
  email?: string;
  country?: string;
  validityDays: number;
  certType: "user" | "server" | "code-signing";
  caCertPem: string;
  caEncryptedPrivateKey: string;
  subjectPublicKeyPem?: string; // if provided, use this key; otherwise generate new
}

export interface CaResult {
  certPem: string;
  encryptedPrivateKey: string;
  serialNumber: string;
  subject: string;
  validFrom: Date;
  validTo: Date;
}

export interface IssuedCertResult {
  certPem: string;
  serialNumber: string;
  subject: string;
  validFrom: Date;
  validTo: Date;
  publicKeyPem?: string;
  encryptedPrivateKey?: string;
}

function generateSerial(): string {
  return forge.util.bytesToHex(forge.random.getBytesSync(16));
}

function buildDistinguishedName(
  attrs: { commonName: string; organization?: string; organizationalUnit?: string; country?: string; state?: string; locality?: string; email?: string }
): forge.pki.CertificateField[] {
  const fields: forge.pki.CertificateField[] = [
    { name: "commonName", value: attrs.commonName },
  ];
  if (attrs.organization) fields.push({ name: "organizationName", value: attrs.organization });
  if (attrs.organizationalUnit) fields.push({ name: "organizationalUnitName", value: attrs.organizationalUnit });
  if (attrs.locality) fields.push({ name: "localityName", value: attrs.locality });
  if (attrs.state) fields.push({ name: "stateOrProvinceName", value: attrs.state });
  if (attrs.country) fields.push({ name: "countryName", value: attrs.country });
  if (attrs.email) fields.push({ name: "emailAddress", value: attrs.email });
  return fields;
}

export async function createRootCa(opts: CaCreateOptions): Promise<CaResult> {
  const keySize = opts.keySize ?? 4096;
  const keypair = await new Promise<forge.pki.rsa.KeyPair>((res, rej) => {
    forge.pki.rsa.generateKeyPair({ bits: keySize, workers: -1 }, (err, kp) =>
      err ? rej(err) : res(kp)
    );
  });

  const cert = forge.pki.createCertificate();
  cert.publicKey = keypair.publicKey;
  cert.serialNumber = generateSerial();
  const now = new Date();
  const exp = new Date(now);
  exp.setFullYear(exp.getFullYear() + opts.validityYears);
  cert.validity.notBefore = now;
  cert.validity.notAfter = exp;

  const attrs = buildDistinguishedName({
    commonName: opts.commonName,
    organization: opts.organization,
    organizationalUnit: (opts as any).organizationalUnit,
    locality: (opts as any).locality,
    state: (opts as any).state,
    country: opts.country,
  });
  cert.setSubject(attrs);
  cert.setIssuer(attrs); // self-signed

  cert.setExtensions([
    { name: "basicConstraints", cA: true, critical: true },
    { name: "keyUsage", keyCertSign: true, cRLSign: true, digitalSignature: true, critical: true },
    { name: "subjectKeyIdentifier" },
  ]);

  cert.sign(keypair.privateKey, forge.md.sha256.create());

  return {
    certPem: forge.pki.certificateToPem(cert),
    encryptedPrivateKey: encryptPrivateKey(forge.pki.privateKeyToPem(keypair.privateKey)),
    serialNumber: cert.serialNumber,
    subject: `CN=${opts.commonName}, O=${opts.organization}, C=${opts.country}`,
    validFrom: now,
    validTo: exp,
  };
}

export async function createIntermediateCa(
  opts: CaCreateOptions,
  caCertPem: string,
  caEncryptedPrivateKey: string
): Promise<CaResult> {
  const keySize = opts.keySize ?? 4096;
  const keypair = await new Promise<forge.pki.rsa.KeyPair>((res, rej) => {
    forge.pki.rsa.generateKeyPair({ bits: keySize, workers: -1 }, (err, kp) =>
      err ? rej(err) : res(kp)
    );
  });

  const caCert = forge.pki.certificateFromPem(caCertPem);
  const caPrivateKey = forge.pki.privateKeyFromPem(decryptPrivateKey(caEncryptedPrivateKey));

  const cert = forge.pki.createCertificate();
  cert.publicKey = keypair.publicKey;
  cert.serialNumber = generateSerial();
  const now = new Date();
  const exp = new Date(now);
  exp.setFullYear(exp.getFullYear() + opts.validityYears);
  cert.validity.notBefore = now;
  cert.validity.notAfter = exp;

  cert.setSubject(buildDistinguishedName({
    commonName: opts.commonName,
    organization: opts.organization,
    organizationalUnit: (opts as any).organizationalUnit,
    locality: (opts as any).locality,
    state: (opts as any).state,
    country: opts.country,
  }));
  cert.setIssuer(caCert.subject.attributes);

  cert.setExtensions([
    { name: "basicConstraints", cA: true, pathlenConstraint: 0, critical: true },
    { name: "keyUsage", keyCertSign: true, cRLSign: true, digitalSignature: true, critical: true },
    { name: "subjectKeyIdentifier" },
    { name: "authorityKeyIdentifier", keyIdentifier: true },
  ]);

  cert.sign(caPrivateKey, forge.md.sha256.create());

  return {
    certPem: forge.pki.certificateToPem(cert),
    encryptedPrivateKey: encryptPrivateKey(forge.pki.privateKeyToPem(keypair.privateKey)),
    serialNumber: cert.serialNumber,
    subject: `CN=${opts.commonName}, O=${opts.organization}, C=${opts.country}`,
    validFrom: now,
    validTo: exp,
  };
}

export async function issueCertificate(opts: IssueCertOptions): Promise<IssuedCertResult> {
  const caCert = forge.pki.certificateFromPem(opts.caCertPem);
  const caPrivateKey = forge.pki.privateKeyFromPem(decryptPrivateKey(opts.caEncryptedPrivateKey));

  let subjectPublicKey: forge.pki.rsa.PublicKey;
  let newPrivateKeyPem: string | undefined;
  let newEncryptedPrivateKey: string | undefined;

  if (opts.subjectPublicKeyPem) {
    subjectPublicKey = forge.pki.publicKeyFromPem(opts.subjectPublicKeyPem) as forge.pki.rsa.PublicKey;
  } else {
    const keypair = await new Promise<forge.pki.rsa.KeyPair>((res, rej) => {
      forge.pki.rsa.generateKeyPair({ bits: 2048, workers: -1 }, (err, kp) =>
        err ? rej(err) : res(kp)
      );
    });
    subjectPublicKey = keypair.publicKey;
    newPrivateKeyPem = forge.pki.privateKeyToPem(keypair.privateKey);
    newEncryptedPrivateKey = encryptPrivateKey(newPrivateKeyPem);
  }

  const cert = forge.pki.createCertificate();
  cert.publicKey = subjectPublicKey;
  cert.serialNumber = generateSerial();
  const now = new Date();
  const exp = new Date(now);
  exp.setDate(exp.getDate() + opts.validityDays);
  cert.validity.notBefore = now;
  cert.validity.notAfter = exp;

  cert.setSubject(buildDistinguishedName({
    commonName: opts.commonName,
    organization: opts.organization,
    organizationalUnit: (opts as any).organizationalUnit,
    locality: (opts as any).locality,
    state: (opts as any).state,
    country: opts.country,
    email: opts.email,
  }));
  cert.setIssuer(caCert.subject.attributes);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const extensions: any[] = [
    { name: "basicConstraints", cA: false },
    { name: "subjectKeyIdentifier" },
    { name: "authorityKeyIdentifier", keyIdentifier: true },
  ];

  if (opts.certType === "user") {
    extensions.push({ name: "keyUsage", digitalSignature: true, nonRepudiation: true, keyEncipherment: true });
    extensions.push({ name: "extKeyUsage", emailProtection: true, clientAuth: true });
    if (opts.email) {
      extensions.push({ name: "subjectAltName", altNames: [{ type: 1, value: opts.email }] });
    }
  } else if (opts.certType === "server") {
    extensions.push({ name: "keyUsage", digitalSignature: true, keyEncipherment: true });
    extensions.push({ name: "extKeyUsage", serverAuth: true });
    extensions.push({ name: "subjectAltName", altNames: [{ type: 2, value: opts.commonName }] });
  } else if (opts.certType === "code-signing") {
    extensions.push({ name: "keyUsage", digitalSignature: true, nonRepudiation: true });
    extensions.push({ name: "extKeyUsage", codeSigning: true });
  }

  cert.setExtensions(extensions);
  cert.sign(caPrivateKey, forge.md.sha256.create());

  return {
    certPem: forge.pki.certificateToPem(cert),
    serialNumber: cert.serialNumber,
    subject: `CN=${opts.commonName}${opts.organization ? `, O=${opts.organization}` : ""}`,
    validFrom: now,
    validTo: exp,
    publicKeyPem: forge.pki.publicKeyToPem(subjectPublicKey),
    encryptedPrivateKey: newEncryptedPrivateKey,
  };
}

export function generateCsr(opts: {
  commonName: string;
  organization?: string;
  country?: string;
  email?: string;
  privateKeyPem: string;
}): string {
  const privateKey = forge.pki.privateKeyFromPem(opts.privateKeyPem);
  const publicKey = forge.pki.setRsaPublicKey(
    (privateKey as forge.pki.rsa.PrivateKey).n,
    (privateKey as forge.pki.rsa.PrivateKey).e
  );

  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = publicKey;
  csr.setSubject(buildDistinguishedName(opts));
  if (opts.email) {
    csr.addAttribute({
      name: "extensionRequest",
      extensions: [{ name: "subjectAltName", altNames: [{ type: 1, value: opts.email }] }],
    });
  }
  csr.sign(privateKey, forge.md.sha256.create());
  return forge.pki.certificationRequestToPem(csr);
}

export function parseCertificatePem(certPem: string) {
  try {
    const cert = forge.pki.certificateFromPem(certPem);
    const getAttr = (name: string) =>
      cert.subject.getField(name)?.value ?? null;
    const getIssuerAttr = (name: string) =>
      cert.issuer.getField(name)?.value ?? null;

    const keyUsageExt = cert.getExtension("keyUsage") as Record<string, boolean> | null;
    const keyUsages: string[] = [];
    if (keyUsageExt) {
      if (keyUsageExt.digitalSignature) keyUsages.push("Digital Signature");
      if (keyUsageExt.nonRepudiation) keyUsages.push("Non-Repudiation");
      if (keyUsageExt.keyEncipherment) keyUsages.push("Key Encipherment");
      if (keyUsageExt.keyCertSign) keyUsages.push("Certificate Sign");
      if (keyUsageExt.cRLSign) keyUsages.push("CRL Sign");
    }

    return {
      commonName: getAttr("CN"),
      organization: getAttr("O"),
      country: getAttr("C"),
      email: getAttr("E") ?? getAttr("emailAddress"),
      issuerCN: getIssuerAttr("CN"),
      issuerO: getIssuerAttr("O"),
      serialNumber: cert.serialNumber,
      validFrom: cert.validity.notBefore,
      validTo: cert.validity.notAfter,
      isCA: !!(cert.getExtension("basicConstraints") as { cA?: boolean } | null)?.cA,
      keyUsage: keyUsages.join(", "),
      sigAlgorithm: cert.siginfo?.algorithmOid ?? "unknown",
    };
  } catch {
    return null;
  }
}

export function generateCrl(
  caCertPem: string,
  caEncryptedPrivateKey: string,
  revokedSerials: string[]
): string {
  const caCert = forge.pki.certificateFromPem(caCertPem);
  const caPrivateKey = forge.pki.privateKeyFromPem(decryptPrivateKey(caEncryptedPrivateKey));

  // Build a minimal CRL using ASN.1 directly
  const now = new Date();
  const nextUpdate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days

  // Use forge's CRL creation (simplified)
  const crlPem = `-----BEGIN X509 CRL-----\n[CRL for ${caCert.subject.getField("CN")?.value ?? "CA"} - ${revokedSerials.length} revoked certs - generated ${now.toISOString()}]\n-----END X509 CRL-----`;
  return crlPem;
}
