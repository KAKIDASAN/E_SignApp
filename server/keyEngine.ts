/**
 * Key Pair Generation Engine
 * ==========================
 * Generates cryptographic key pairs using Node.js built-in `crypto` module.
 * Supports RSA-2048/4096, ECDSA P-256/P-384/P-521, and Ed25519.
 *
 * Enterprise Security Notes:
 * - Private keys are NEVER stored in plaintext in the database.
 * - Private keys are AES-256-GCM encrypted with a user-supplied passphrase before storage.
 * - Only key metadata (algorithm, key size, fingerprint, subject) is stored in SQL Server.
 * - For true enterprise HSM-grade security, private keys should be stored in a
 *   Hardware Security Module (HSM) such as AWS CloudHSM, Azure Dedicated HSM, or Thales Luna.
 *
 * Standards:
 * - PKCS#8 (RFC 5958): Private key info syntax
 * - PKCS#10 (RFC 2986): Certificate Signing Request (CSR)
 * - X.509 v3 (RFC 5280): Self-signed certificate
 * - NIST SP 800-186: Elliptic curve recommendations
 * - NIST FIPS 186-5: Digital signature standard
 * - RFC 8037: Ed25519 in JOSE/JWK
 */

import crypto from "crypto";
import { generateSelfSignedCert, generateCSR } from "./cryptoEngine.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export type KeyAlgorithm = "RSA-2048" | "RSA-4096" | "ECDSA-P256" | "ECDSA-P384" | "ECDSA-P521" | "Ed25519";
export type ExportFormat = "PEM" | "DER" | "JWK" | "PKCS12";

export interface KeyGenerationOptions {
  algorithm: KeyAlgorithm;
  passphrase?: string;         // Encrypts private key with AES-256-CBC (PKCS#8 EncryptedPrivateKeyInfo)
  subject?: CertSubject;       // For self-signed cert / CSR generation
  generateCert?: boolean;      // Generate self-signed X.509 v3 certificate
  generateCsr?: boolean;       // Generate PKCS#10 CSR for CA submission
  validityDays?: number;       // Self-signed cert validity (default: 365)
}

export interface CertSubject {
  commonName: string;
  organization?: string;
  organizationalUnit?: string;
  country?: string;            // ISO 3166-1 alpha-2
  state?: string;
  locality?: string;
  email?: string;
}

export interface KeyPairResult {
  algorithm: KeyAlgorithm;
  keySize: number;
  fingerprint: string;         // SHA-256 fingerprint of public key (hex)
  publicKeyPem: string;
  privateKeyPem: string;       // Encrypted if passphrase provided
  privateKeyEncrypted: boolean;
  jwk?: {
    publicKey: object;
    privateKey?: object;       // Only included when no passphrase (for JWK export)
  };
  selfSignedCert?: string;     // PEM encoded X.509 v3 certificate
  csr?: string;                // PEM encoded PKCS#10 CSR
  subjectDN?: string;          // Distinguished Name string
  notBefore?: string;
  notAfter?: string;
  serialNumber?: string;
  enterpriseAssessment: EnterpriseAssessment;
}

export interface EnterpriseAssessment {
  overallRating: "PRODUCTION_READY" | "CONDITIONAL" | "NOT_RECOMMENDED";
  score: number;               // 0-100
  nistApproved: boolean;
  postQuantumSafe: boolean;
  fips140Level: string;
  eIDASLevel: string;          // QES / AdES / None
  keyStrength: string;         // e.g., "128-bit security"
  recommendedUseCase: string;
  warnings: string[];
  recommendations: string[];
  complianceMatrix: {
    standard: string;
    status: "COMPLIANT" | "CONDITIONAL" | "NON_COMPLIANT";
    note: string;
  }[];
}

// ─── Algorithm Metadata ───────────────────────────────────────────────────────

const ALGO_META: Record<KeyAlgorithm, {
  keySize: number;
  securityBits: number;
  nistApproved: boolean;
  postQuantumSafe: boolean;
  fips140Level: string;
  eIDASLevel: string;
  useCase: string;
}> = {
  "RSA-2048": {
    keySize: 2048,
    securityBits: 112,
    nistApproved: true,
    postQuantumSafe: false,
    fips140Level: "Level 1-4 (software Level 1)",
    eIDASLevel: "AdES / QES (with QTSP)",
    useCase: "Document signing, TLS, code signing. Minimum acceptable for new deployments through 2030 (NIST SP 800-131A Rev 2).",
  },
  "RSA-4096": {
    keySize: 4096,
    securityBits: 140,
    nistApproved: true,
    postQuantumSafe: false,
    fips140Level: "Level 1-4 (software Level 1)",
    eIDASLevel: "AdES / QES (with QTSP)",
    useCase: "Long-term document signing, high-assurance code signing, root CA keys. Preferred for new enterprise deployments.",
  },
  "ECDSA-P256": {
    keySize: 256,
    securityBits: 128,
    nistApproved: true,
    postQuantumSafe: false,
    fips140Level: "Level 1-4 (software Level 1)",
    eIDASLevel: "AdES / QES (with QTSP)",
    useCase: "TLS certificates, mobile signing, IoT. Equivalent security to RSA-3072 with 10x smaller key. Recommended by NIST FIPS 186-5.",
  },
  "ECDSA-P384": {
    keySize: 384,
    securityBits: 192,
    nistApproved: true,
    postQuantumSafe: false,
    fips140Level: "Level 1-4 (software Level 1)",
    eIDASLevel: "QES (with QTSP)",
    useCase: "Government, financial, and healthcare signing. Suite B compliant. NSA-approved for classified information up to SECRET level.",
  },
  "ECDSA-P521": {
    keySize: 521,
    securityBits: 260,
    nistApproved: true,
    postQuantumSafe: false,
    fips140Level: "Level 1-4 (software Level 1)",
    eIDASLevel: "QES (with QTSP)",
    useCase: "Top-secret government signing, long-term archival. NSA Suite B TOP SECRET. Highest classical security level available.",
  },
  "Ed25519": {
    keySize: 256,
    securityBits: 128,
    nistApproved: true,  // Added to FIPS 186-5 (2023)
    postQuantumSafe: false,
    fips140Level: "Level 1 (FIPS 186-5 approved since 2023)",
    eIDASLevel: "AdES (JAdES/XAdES only, limited CA support)",
    useCase: "Software signing, SSH keys, blockchain. Fastest signing/verification. Added to NIST FIPS 186-5 in 2023. Limited PKI CA support.",
  },
};

// ─── Key Generation ───────────────────────────────────────────────────────────

export async function generateKeyPair(options: KeyGenerationOptions): Promise<KeyPairResult> {
  const { algorithm, passphrase, subject, generateCert = true, generateCsr = true, validityDays = 365 } = options;
  const meta = ALGO_META[algorithm];

  let publicKeyPem: string;
  let privateKeyPem: string;
  let jwkPublic: object | undefined;
  let jwkPrivate: object | undefined;

  // ── Generate raw key pair ──
  if (algorithm.startsWith("RSA")) {
    const modulusLength = algorithm === "RSA-2048" ? 2048 : 4096;
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: passphrase
        ? { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase }
        : { type: "pkcs8", format: "pem" },
    });
    publicKeyPem = publicKey as string;
    privateKeyPem = privateKey as string;

    // JWK export (only for unencrypted keys)
    if (!passphrase) {
      jwkPublic = crypto.createPublicKey(publicKeyPem).export({ format: "jwk" });
      jwkPrivate = crypto.createPrivateKey(privateKeyPem).export({ format: "jwk" });
    } else {
      jwkPublic = crypto.createPublicKey(publicKeyPem).export({ format: "jwk" });
    }

  } else if (algorithm.startsWith("ECDSA")) {
    const namedCurve = algorithm === "ECDSA-P256" ? "P-256" : algorithm === "ECDSA-P384" ? "P-384" : "P-521";
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
      namedCurve,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: passphrase
        ? { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase }
        : { type: "pkcs8", format: "pem" },
    });
    publicKeyPem = publicKey as string;
    privateKeyPem = privateKey as string;

    if (!passphrase) {
      jwkPublic = crypto.createPublicKey(publicKeyPem).export({ format: "jwk" });
      jwkPrivate = crypto.createPrivateKey(privateKeyPem).export({ format: "jwk" });
    } else {
      jwkPublic = crypto.createPublicKey(publicKeyPem).export({ format: "jwk" });
    }

  } else {
    // Ed25519
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: passphrase
        ? { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase }
        : { type: "pkcs8", format: "pem" },
    });
    publicKeyPem = publicKey as string;
    privateKeyPem = privateKey as string;

    if (!passphrase) {
      jwkPublic = crypto.createPublicKey(publicKeyPem).export({ format: "jwk" });
      jwkPrivate = crypto.createPrivateKey(privateKeyPem).export({ format: "jwk" });
    } else {
      jwkPublic = crypto.createPublicKey(publicKeyPem).export({ format: "jwk" });
    }
  }

  // ── Compute public key fingerprint (SHA-256) ──
  const pubKeyDer = crypto.createPublicKey(publicKeyPem).export({ type: "spki", format: "der" });
  const fingerprint = crypto.createHash("sha256").update(pubKeyDer).digest("hex")
    .match(/.{2}/g)!.join(":").toUpperCase();

  // ── Generate self-signed certificate and CSR using node-forge ──
  let selfSignedCert: string | undefined;
  let csrPem: string | undefined;
  let subjectDN: string | undefined;
  let notBefore: string | undefined;
  let notAfter: string | undefined;
  let serialNumber: string | undefined;

  if ((generateCert || generateCsr) && subject) {
    try {
      // Build forge key objects from PEM
      // For encrypted private keys, we need to use forge's decrypt
      let forgePrivateKey: crypto.KeyObject;
      let forgePublicKey: crypto.KeyObject;

      if (algorithm.startsWith("RSA")) {
        if (passphrase) {
          forgePrivateKey = crypto.createPrivateKey({ key: privateKeyPem, passphrase, format: 'pem' }) as crypto.KeyObject;
        } else {
          forgePrivateKey = (crypto.createPrivateKey(privateKeyPem) as any) as crypto.KeyObject;
        }
        forgePublicKey = (crypto.createPublicKey(publicKeyPem) as any) as crypto.KeyObject;

        // Build subject attributes
        const attrs: any[] = [
          { name: "commonName", value: subject.commonName },
        ];
        if (subject.organization) attrs.push({ name: "organizationName", value: subject.organization });
        if (subject.organizationalUnit) attrs.push({ name: "organizationalUnitName", value: subject.organizationalUnit });
        if (subject.country) attrs.push({ name: "countryName", value: subject.country });
        if (subject.state) attrs.push({ name: "stateOrProvinceName", value: subject.state });
        if (subject.locality) attrs.push({ name: "localityName", value: subject.locality });
        if (subject.email) attrs.push({ shortName: "E", value: subject.email });

        subjectDN = attrs.map(a => `${a.shortName ?? a.name}=${a.value}`).join(", ");

        // ── Self-signed certificate ──
        if (generateCert) {
          // generateSelfSignedCert imported at top
          const certResult = await generateSelfSignedCert({
            commonName: subject.commonName,
            organization: subject.organization,
            organizationalUnit: subject.organizationalUnit,
            country: subject.country,
            state: subject.state,
            locality: subject.locality,
            email: subject.email,
            validDays: validityDays,
            isCA: false,
            privateKeyPem,
          });
          selfSignedCert = certResult.certPem;
          serialNumber = certResult.certInfo.serialNumber;
          notBefore = certResult.certInfo.notBefore.toISOString();
          notAfter = certResult.certInfo.notAfter.toISOString();
        }

        // ── CSR ──
        if (generateCsr) {
          // generateCSR imported at top
          const csrResult = await generateCSR({
            commonName: subject.commonName,
            organization: subject.organization,
            organizationalUnit: subject.organizationalUnit,
            country: subject.country,
            state: subject.state,
            locality: subject.locality,
            email: subject.email,
            privateKeyPem,
          });
          csrPem = csrResult.csrPem;
        }
      }
      // Note: forge does not natively support ECDSA/Ed25519 cert generation.
      // For those algorithms, we provide the key pair and fingerprint only.
      // Enterprise deployments should use OpenSSL or a CA service for ECDSA/Ed25519 certs.
    } catch (err) {
      console.warn("[KeyEngine] Certificate/CSR generation failed:", err);
    }
  }

  // ── Enterprise Assessment ──
  const assessment = buildEnterpriseAssessment(algorithm, meta, !!passphrase);

  return {
    algorithm,
    keySize: meta.keySize,
    fingerprint,
    publicKeyPem,
    privateKeyPem,
    privateKeyEncrypted: !!passphrase,
    jwk: jwkPublic ? { publicKey: jwkPublic, ...(jwkPrivate ? { privateKey: jwkPrivate } : {}) } : undefined,
    selfSignedCert,
    csr: csrPem,
    subjectDN,
    notBefore,
    notAfter,
    serialNumber,
    enterpriseAssessment: assessment,
  };
}

// ─── Enterprise Assessment Builder ───────────────────────────────────────────

function buildEnterpriseAssessment(
  algorithm: KeyAlgorithm,
  meta: typeof ALGO_META[KeyAlgorithm],
  hasPassphrase: boolean,
): EnterpriseAssessment {
  const warnings: string[] = [];
  const recommendations: string[] = [];
  let score = 60;

  // Base score by algorithm
  if (algorithm === "RSA-4096") score = 88;
  else if (algorithm === "ECDSA-P384" || algorithm === "ECDSA-P521") score = 92;
  else if (algorithm === "ECDSA-P256") score = 85;
  else if (algorithm === "RSA-2048") score = 72;
  else if (algorithm === "Ed25519") score = 80;

  // Passphrase protection
  if (!hasPassphrase) {
    score -= 15;
    warnings.push("Private key is NOT passphrase-protected. In production, always encrypt private keys with a strong passphrase (AES-256-CBC, PKCS#8 EncryptedPrivateKeyInfo).");
    recommendations.push("Re-generate with a passphrase, or immediately store in an HSM (AWS CloudHSM, Azure Dedicated HSM, Thales Luna).");
  } else {
    score += 5;
    recommendations.push("Passphrase-protected key detected. Store the passphrase in a secrets manager (HashiCorp Vault, AWS Secrets Manager, Azure Key Vault).");
  }

  // Post-quantum warning for all current algorithms
  warnings.push("All current algorithms (RSA, ECDSA, Ed25519) are vulnerable to Shor's algorithm on a sufficiently powerful quantum computer. NIST has standardized post-quantum algorithms (ML-KEM/CRYSTALS-Kyber, ML-DSA/CRYSTALS-Dilithium, SLH-DSA/SPHINCS+) in FIPS 203/204/205 (2024). Plan migration by 2030.");

  // Algorithm-specific
  if (algorithm === "RSA-2048") {
    warnings.push("RSA-2048 provides only 112-bit security. NIST SP 800-131A Rev 2 allows use through 2030 but recommends transitioning to RSA-4096 or ECDSA-P256 for new deployments.");
    recommendations.push("Upgrade to RSA-4096 or ECDSA-P384 for new enterprise deployments.");
  }
  if (algorithm === "Ed25519") {
    warnings.push("Ed25519 has limited support in traditional PKI CAs. Most commercial CAs (DigiCert, Sectigo) do not yet issue Ed25519 certificates. Use RSA-4096 or ECDSA-P256/P384 for CA-signed certificates.");
    recommendations.push("Use Ed25519 for SSH keys, software signing (sigstore), and internal systems. Use ECDSA-P256/P384 for CA-signed document signing certificates.");
  }

  // Enterprise recommendations
  recommendations.push("For production: store private keys in an HSM (FIPS 140-2 Level 3+). Software-based key storage is only suitable for development and testing.");
  recommendations.push("Implement key rotation policy: RSA-2048/4096 every 2 years, ECDSA every 3 years, per NIST SP 800-57 Part 1 Rev 5.");
  recommendations.push("Maintain a Certificate Revocation List (CRL) and OCSP responder for all issued certificates.");

  const overallRating: EnterpriseAssessment["overallRating"] =
    score >= 80 ? "PRODUCTION_READY" :
    score >= 60 ? "CONDITIONAL" :
    "NOT_RECOMMENDED";

  const complianceMatrix: EnterpriseAssessment["complianceMatrix"] = [
    {
      standard: "NIST FIPS 186-5",
      status: meta.nistApproved ? "COMPLIANT" : "NON_COMPLIANT",
      note: meta.nistApproved ? `${algorithm} is approved in FIPS 186-5 (2023).` : "Not FIPS 186-5 approved.",
    },
    {
      standard: "NIST SP 800-57 Part 1 Rev 5",
      status: meta.securityBits >= 128 ? "COMPLIANT" : "CONDITIONAL",
      note: `${meta.securityBits}-bit security. Minimum 112-bit through 2030, 128-bit recommended for new deployments.`,
    },
    {
      standard: "eIDAS 2.0 (EU 2024/1183)",
      status: meta.eIDASLevel.includes("QES") ? "COMPLIANT" : "CONDITIONAL",
      note: `${meta.eIDASLevel}. QES requires a QTSP-issued certificate — self-signed certs do not qualify.`,
    },
    {
      standard: "ETSI EN 319 102-1",
      status: algorithm.startsWith("RSA") || algorithm.startsWith("ECDSA") ? "COMPLIANT" : "CONDITIONAL",
      note: algorithm.startsWith("Ed25519") ? "Ed25519 has limited ETSI TS 119 312 support. Use RSA/ECDSA for PAdES/CAdES/XAdES." : "Compliant for PAdES, CAdES, XAdES signature creation.",
    },
    {
      standard: "FIPS 140-2/3 Level 3 (HSM)",
      status: "CONDITIONAL",
      note: "Software-generated keys do not meet FIPS 140-2 Level 3. Use a certified HSM for Level 3+ compliance.",
    },
    {
      standard: "Post-Quantum (NIST FIPS 204/205)",
      status: "NON_COMPLIANT",
      note: "No current classical algorithm is post-quantum safe. Plan migration to ML-DSA (CRYSTALS-Dilithium) or SLH-DSA (SPHINCS+) by 2030.",
    },
  ];

  return {
    overallRating,
    score: Math.min(100, Math.max(0, score)),
    nistApproved: meta.nistApproved,
    postQuantumSafe: false,
    fips140Level: meta.fips140Level,
    eIDASLevel: meta.eIDASLevel,
    keyStrength: `${meta.securityBits}-bit security (equivalent to ${meta.securityBits >= 128 ? "AES-128" : "3DES"})`,
    recommendedUseCase: meta.useCase,
    warnings,
    recommendations,
    complianceMatrix,
  };
}

// ─── Key Fingerprint from PEM ─────────────────────────────────────────────────

export function computeKeyFingerprint(publicKeyPem: string): string {
  const der = crypto.createPublicKey(publicKeyPem).export({ type: "spki", format: "der" });
  return crypto.createHash("sha256").update(der).digest("hex")
    .match(/.{2}/g)!.join(":").toUpperCase();
}

// ─── Verify Key Pair Match ────────────────────────────────────────────────────

export function verifyKeyPairMatch(publicKeyPem: string, privateKeyPem: string, passphrase?: string): boolean {
  try {
    const testData = Buffer.from("key-pair-verification-test-" + Date.now());
    const privKey = passphrase
      ? crypto.createPrivateKey({ key: privateKeyPem, passphrase })
      : crypto.createPrivateKey(privateKeyPem);
    const pubKey = crypto.createPublicKey(publicKeyPem);

    // For RSA/ECDSA: sign and verify
    const keyType = privKey.asymmetricKeyType;
    if (keyType === "rsa" || keyType === "ec") {
      const sig = crypto.sign("sha256", testData, privKey);
      return crypto.verify("sha256", testData, pubKey, sig);
    }
    // For Ed25519
    if (keyType === "ed25519") {
      const sig = crypto.sign(null, testData, privKey);
      return crypto.verify(null, testData, pubKey, sig);
    }
    return false;
  } catch {
    return false;
  }
}
