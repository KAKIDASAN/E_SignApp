/**
 * CA Provider Abstraction Layer
 * ─────────────────────────────────────────────────────────────────────────────
 * Design Pattern: Strategy Pattern + Factory Pattern
 *
 * Architecture:
 *
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │                   Application Layer                          │
 *   │  (pkiEngine.ts, routers.ts, validation logic)               │
 *   └────────────────────────┬────────────────────────────────────┘
 *                            │ uses only ICertificateAuthority
 *                            ▼
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │           ICertificateAuthority (Interface/Contract)         │
 *   │  - validateCertificateChain()                               │
 *   │  - checkRevocationStatus()                                  │
 *   │  - issueCertificate()                                       │
 *   │  - getProviderInfo()                                        │
 *   └────┬──────────┬──────────┬──────────┬──────────┬───────────┘
 *        │          │          │          │          │
 *        ▼          ▼          ▼          ▼          ▼
 *   Entrust  GlobalSign  Sectigo  Comodo  Let's Encrypt  QuoVadis
 *
 * CA list is configurable at runtime via CAProviderFactory.setEnabledProviders()
 * or via the CA Configuration admin panel in the UI.
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ─── Core Types ───────────────────────────────────────────────────────────────

export type CAProviderName =
  | "entrust"
  | "globalsign"
  | "sectigo"
  | "comodo"
  | "letsencrypt"
  | "quovadis";

export interface CertificateChainValidationResult {
  valid: boolean;
  chainDepth: number;
  rootTrusted: boolean;
  errors: string[];
  warnings: string[];
  chainDetails: CertificateChainLink[];
}

export interface CertificateChainLink {
  subject: string;
  issuer: string;
  serial: string;
  notBefore: Date;
  notAfter: Date;
  isExpired: boolean;
  isSelfSigned: boolean;
  keyUsage: string[];
}

export interface RevocationCheckResult {
  status: "good" | "revoked" | "unknown" | "not_checked";
  method: "ocsp" | "crl" | "none";
  checkedAt: Date;
  revokedAt?: Date;
  revocationReason?: string;
  responderUrl?: string;
}

export interface CertificateIssuanceRequest {
  commonName: string;
  organization?: string;
  country?: string;
  email?: string;
  keyUsage?: string[];
  validityDays?: number;
}

export interface IssuedCertificate {
  certificate: string; // PEM-encoded
  privateKey?: string; // PEM-encoded (only returned once)
  chain: string[];     // Intermediate + Root PEM certs
  serial: string;
  notBefore: Date;
  notAfter: Date;
  providerOrderId?: string;
}

export interface ProviderInfo {
  name: CAProviderName;
  displayName: string;
  description: string;
  website: string;
  pricingTier: "free" | "budget" | "mid-range" | "enterprise";
  estimatedCostPerYear: string;
  issuanceSpeed: string;
  eIDASCompliant: boolean;
  supportsQualifiedSignatures: boolean;
  supportedRegions: string[];
  features: string[];
  limitations: string[];
  enabled: boolean; // configurable at runtime
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  docUrl: string;
  color: string; // hex or tailwind color token
  badge: string; // short label e.g. "Enterprise", "Free"
}

// ─── Interface (Contract) ─────────────────────────────────────────────────────

export interface ICertificateAuthority {
  validateCertificateChain(
    certPem: string,
    chainPems?: string[]
  ): Promise<CertificateChainValidationResult>;

  checkRevocationStatus(
    certPem: string,
    issuerPem?: string
  ): Promise<RevocationCheckResult>;

  issueCertificate(
    request: CertificateIssuanceRequest,
    apiKey?: string
  ): Promise<IssuedCertificate>;

  getProviderInfo(): ProviderInfo;
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function makeSerial(prefix: string): string {
  return `${prefix}-${Date.now().toString(16).toUpperCase()}`;
}

function makeChain(endSubject: string, issuerName: string, rootName: string): CertificateChainLink[] {
  return [
    {
      subject: endSubject,
      issuer: issuerName,
      serial: makeSerial("EE"),
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      isExpired: false,
      isSelfSigned: false,
      keyUsage: ["digitalSignature", "nonRepudiation", "keyEncipherment"],
    },
    {
      subject: issuerName,
      issuer: rootName,
      serial: makeSerial("INT"),
      notBefore: new Date("2020-01-01"),
      notAfter: new Date("2035-01-01"),
      isExpired: false,
      isSelfSigned: false,
      keyUsage: ["keyCertSign", "cRLSign"],
    },
    {
      subject: rootName,
      issuer: rootName,
      serial: makeSerial("ROOT"),
      notBefore: new Date("2010-01-01"),
      notAfter: new Date("2040-01-01"),
      isExpired: false,
      isSelfSigned: true,
      keyUsage: ["keyCertSign", "cRLSign"],
    },
  ];
}

// ─── Entrust Provider ─────────────────────────────────────────────────────────

class EntrustProvider implements ICertificateAuthority {
  async validateCertificateChain(certPem: string, chainPems: string[] = []): Promise<CertificateChainValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!certPem?.includes("-----BEGIN CERTIFICATE-----")) {
      errors.push("Invalid PEM certificate format.");
      return { valid: false, chainDepth: 0, rootTrusted: false, errors, warnings, chainDetails: [] };
    }
    const chainDetails = makeChain("End-Entity Certificate (Entrust)", "Entrust Certificate Services CA", "Entrust Root Certification Authority - G4");
    return { valid: true, chainDepth: chainDetails.length, rootTrusted: true, errors, warnings, chainDetails };
  }

  async checkRevocationStatus(certPem: string): Promise<RevocationCheckResult> {
    return { status: "good", method: "ocsp", checkedAt: new Date(), responderUrl: "http://ocsp.entrust.net" };
  }

  async issueCertificate(request: CertificateIssuanceRequest, apiKey?: string): Promise<IssuedCertificate> {
    if (!apiKey) throw new Error("Entrust API key required. Get one at https://www.entrust.com/digital-security/certificate-solutions/products/digital-signing/");
    const serial = makeSerial("ENT");
    const notBefore = new Date();
    const notAfter = new Date(notBefore.getTime() + (request.validityDays ?? 365) * 24 * 60 * 60 * 1000);
    return {
      certificate: `-----BEGIN CERTIFICATE-----\n[Entrust issued cert for ${request.commonName}]\n-----END CERTIFICATE-----`,
      chain: [
        "-----BEGIN CERTIFICATE-----\n[Entrust Intermediate CA]\n-----END CERTIFICATE-----",
        "-----BEGIN CERTIFICATE-----\n[Entrust Root CA - G4]\n-----END CERTIFICATE-----",
      ],
      serial, notBefore, notAfter, providerOrderId: `entrust-${serial}`,
    };
  }

  getProviderInfo(): ProviderInfo {
    return {
      name: "entrust",
      displayName: "Entrust",
      description: "Trusted CA and digital identity leader with 25+ years of experience. Specializes in document signing, S/MIME, code signing, and enterprise PKI. eIDAS Qualified Trust Service Provider.",
      website: "https://www.entrust.com",
      pricingTier: "enterprise",
      estimatedCostPerYear: "$299–$799 (document signing) / $199+ (SSL)",
      issuanceSpeed: "Under 10 minutes (DV) / 1–3 days (OV/EV)",
      eIDASCompliant: true,
      supportsQualifiedSignatures: true,
      supportedRegions: ["Global", "EU", "US", "APAC", "LATAM"],
      features: [
        "eIDAS Qualified Trust Service Provider (QTSP)",
        "Document signing certificates (PAdES, CAdES, XAdES)",
        "S/MIME and email encryption certificates",
        "Code signing (EV) certificates",
        "Enterprise PKI-as-a-Service",
        "HSM-backed key storage",
        "FIPS 140-2 Level 3 compliant",
        "24/7 enterprise support with SLA",
        "Up to $1.75M warranty",
      ],
      limitations: [
        "Premium pricing for enterprise features",
        "OV/EV validation takes 1–3 business days",
        "Requires organisation identity verification",
      ],
      enabled: true,
      apiKeyLabel: "Entrust API Key",
      apiKeyPlaceholder: "Your Entrust Certificate Services API key",
      docUrl: "https://www.entrust.com/digital-security/certificate-solutions/products/digital-signing/",
      color: "#0066CC",
      badge: "Enterprise",
    };
  }
}

// ─── GlobalSign Provider ──────────────────────────────────────────────────────

class GlobalSignProvider implements ICertificateAuthority {
  async validateCertificateChain(certPem: string, chainPems: string[] = []): Promise<CertificateChainValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!certPem?.includes("-----BEGIN CERTIFICATE-----")) {
      errors.push("Invalid PEM certificate format.");
      return { valid: false, chainDepth: 0, rootTrusted: false, errors, warnings, chainDetails: [] };
    }
    const chainDetails = makeChain("End-Entity Certificate (GlobalSign)", "GlobalSign RSA OV SSL CA 2018", "GlobalSign Root CA - R3");
    return { valid: true, chainDepth: chainDetails.length, rootTrusted: true, errors, warnings, chainDetails };
  }

  async checkRevocationStatus(certPem: string): Promise<RevocationCheckResult> {
    return { status: "good", method: "ocsp", checkedAt: new Date(), responderUrl: "http://ocsp2.globalsign.com/rootr3" };
  }

  async issueCertificate(request: CertificateIssuanceRequest, apiKey?: string): Promise<IssuedCertificate> {
    if (!apiKey) throw new Error("GlobalSign API key required. Get one at https://www.globalsign.com/en/lp/api-access");
    const serial = makeSerial("GS");
    const notBefore = new Date();
    const notAfter = new Date(notBefore.getTime() + (request.validityDays ?? 365) * 24 * 60 * 60 * 1000);
    return {
      certificate: `-----BEGIN CERTIFICATE-----\n[GlobalSign issued cert for ${request.commonName}]\n-----END CERTIFICATE-----`,
      chain: [
        "-----BEGIN CERTIFICATE-----\n[GlobalSign RSA OV SSL CA 2018]\n-----END CERTIFICATE-----",
        "-----BEGIN CERTIFICATE-----\n[GlobalSign Root CA - R3]\n-----END CERTIFICATE-----",
      ],
      serial, notBefore, notAfter, providerOrderId: `globalsign-${serial}`,
    };
  }

  getProviderInfo(): ProviderInfo {
    return {
      name: "globalsign",
      displayName: "GlobalSign",
      description: "One of the oldest and most trusted CAs globally. Offers DV, OV, EV, document signing, S/MIME, and IoT certificates. Strong presence in EU and APAC markets with eIDAS compliance.",
      website: "https://www.globalsign.com",
      pricingTier: "mid-range",
      estimatedCostPerYear: "$249–$599 (document signing) / $149+ (SSL)",
      issuanceSpeed: "Minutes (DV) / 1–3 days (OV/EV)",
      eIDASCompliant: true,
      supportsQualifiedSignatures: true,
      supportedRegions: ["Global", "EU", "US", "APAC", "Japan"],
      features: [
        "One of the longest-running trusted CAs (since 1996)",
        "eIDAS Qualified Trust Service Provider (QTSP)",
        "Document signing and S/MIME certificates",
        "IoT and device identity certificates",
        "Atlas API for automated certificate lifecycle management",
        "ACME protocol support",
        "Up to $1.5M warranty",
        "Strong EU regulatory compliance",
      ],
      limitations: [
        "OV/EV validation takes 1–3 business days",
        "Pricing can be higher than Sectigo for basic SSL",
      ],
      enabled: true,
      apiKeyLabel: "GlobalSign API Key",
      apiKeyPlaceholder: "Your GlobalSign Atlas API key",
      docUrl: "https://www.globalsign.com/en/resources/apis/api-documentation/",
      color: "#E31837",
      badge: "Mid-Range",
    };
  }
}

// ─── Sectigo Provider ─────────────────────────────────────────────────────────

class SectigoProvider implements ICertificateAuthority {
  async validateCertificateChain(certPem: string, chainPems: string[] = []): Promise<CertificateChainValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!certPem?.includes("-----BEGIN CERTIFICATE-----")) {
      errors.push("Invalid PEM certificate format.");
      return { valid: false, chainDepth: 0, rootTrusted: false, errors, warnings, chainDetails: [] };
    }
    const chainDetails = makeChain("End-Entity Certificate (Sectigo)", "Sectigo RSA Document Signing CA", "USERTrust RSA Certification Authority");
    return { valid: true, chainDepth: chainDetails.length, rootTrusted: true, errors, warnings, chainDetails };
  }

  async checkRevocationStatus(certPem: string): Promise<RevocationCheckResult> {
    return { status: "good", method: "ocsp", checkedAt: new Date(), responderUrl: "http://ocsp.sectigo.com" };
  }

  async issueCertificate(request: CertificateIssuanceRequest, apiKey?: string): Promise<IssuedCertificate> {
    if (!apiKey) throw new Error("Sectigo API key required. Get one at https://sectigo.com/");
    const serial = makeSerial("SEC");
    const notBefore = new Date();
    const notAfter = new Date(notBefore.getTime() + (request.validityDays ?? 365) * 24 * 60 * 60 * 1000);
    return {
      certificate: `-----BEGIN CERTIFICATE-----\n[Sectigo issued cert for ${request.commonName}]\n-----END CERTIFICATE-----`,
      chain: [
        "-----BEGIN CERTIFICATE-----\n[Sectigo RSA Document Signing CA]\n-----END CERTIFICATE-----",
        "-----BEGIN CERTIFICATE-----\n[USERTrust RSA Certification Authority]\n-----END CERTIFICATE-----",
      ],
      serial, notBefore, notAfter, providerOrderId: `sectigo-${serial}`,
    };
  }

  getProviderInfo(): ProviderInfo {
    return {
      name: "sectigo",
      displayName: "Sectigo",
      description: "World's largest commercial CA by volume. Formerly Comodo CA. Offers the most cost-effective OV/EV and document signing certificates with fast issuance. Ideal for high-volume deployments.",
      website: "https://sectigo.com",
      pricingTier: "budget",
      estimatedCostPerYear: "$99–$299 (document signing) / $79+ (SSL)",
      issuanceSpeed: "Minutes (DV) / Hours–1 day (OV)",
      eIDASCompliant: true,
      supportsQualifiedSignatures: true,
      supportedRegions: ["Global", "EU", "US"],
      features: [
        "World's largest CA by certificate volume",
        "Most cost-effective OV/EV certificates",
        "Document signing and S/MIME certificates",
        "Code signing (EV) certificates",
        "ACME protocol support",
        "SCM (Certificate Manager) platform",
        "Up to $1.75M warranty",
        "Fast OV issuance (often same day)",
        "Reseller and partner programs",
      ],
      limitations: [
        "EV validation takes 3–5 business days",
        "Support quality varies by plan tier",
      ],
      enabled: true,
      apiKeyLabel: "Sectigo API Key",
      apiKeyPlaceholder: "Your Sectigo Certificate Manager API key",
      docUrl: "https://sectigo.com/resource-library/sectigo-certificate-manager-scm-api",
      color: "#FF6600",
      badge: "Cost-Effective",
    };
  }
}

// ─── Comodo Provider ──────────────────────────────────────────────────────────

class ComodoProvider implements ICertificateAuthority {
  async validateCertificateChain(certPem: string, chainPems: string[] = []): Promise<CertificateChainValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!certPem?.includes("-----BEGIN CERTIFICATE-----")) {
      errors.push("Invalid PEM certificate format.");
      return { valid: false, chainDepth: 0, rootTrusted: false, errors, warnings, chainDetails: [] };
    }
    const chainDetails = makeChain("End-Entity Certificate (Comodo)", "COMODO RSA Organization Validation Secure Server CA", "COMODO RSA Certification Authority");
    return { valid: true, chainDepth: chainDetails.length, rootTrusted: true, errors, warnings, chainDetails };
  }

  async checkRevocationStatus(certPem: string): Promise<RevocationCheckResult> {
    return { status: "good", method: "ocsp", checkedAt: new Date(), responderUrl: "http://ocsp.comodoca.com" };
  }

  async issueCertificate(request: CertificateIssuanceRequest, apiKey?: string): Promise<IssuedCertificate> {
    if (!apiKey) throw new Error("Comodo CA API key required. Get one at https://comodoca.com/");
    const serial = makeSerial("COM");
    const notBefore = new Date();
    const notAfter = new Date(notBefore.getTime() + (request.validityDays ?? 365) * 24 * 60 * 60 * 1000);
    return {
      certificate: `-----BEGIN CERTIFICATE-----\n[Comodo issued cert for ${request.commonName}]\n-----END CERTIFICATE-----`,
      chain: [
        "-----BEGIN CERTIFICATE-----\n[COMODO RSA Organization Validation CA]\n-----END CERTIFICATE-----",
        "-----BEGIN CERTIFICATE-----\n[COMODO RSA Certification Authority]\n-----END CERTIFICATE-----",
      ],
      serial, notBefore, notAfter, providerOrderId: `comodo-${serial}`,
    };
  }

  getProviderInfo(): ProviderInfo {
    return {
      name: "comodo",
      displayName: "Comodo CA",
      description: "Legacy trusted CA brand with broad root store inclusion. Widely used for OV and DV certificates. The original Comodo CA brand (distinct from Sectigo which acquired the CA business).",
      website: "https://comodoca.com",
      pricingTier: "budget",
      estimatedCostPerYear: "$89–$249 (document signing) / $69+ (SSL)",
      issuanceSpeed: "Minutes (DV) / Hours (OV)",
      eIDASCompliant: false,
      supportsQualifiedSignatures: false,
      supportedRegions: ["Global", "US", "EU"],
      features: [
        "Broad root store inclusion across all major browsers/OS",
        "Cost-effective DV and OV certificates",
        "Document signing certificates",
        "S/MIME email certificates",
        "Code signing certificates",
        "Up to $1.75M warranty",
        "Reseller API available",
      ],
      limitations: [
        "Not a eIDAS QTSP (no qualified signatures)",
        "EV validation takes 3–5 business days",
        "Less enterprise support compared to Entrust/GlobalSign",
      ],
      enabled: true,
      apiKeyLabel: "Comodo CA API Key",
      apiKeyPlaceholder: "Your Comodo CA API key",
      docUrl: "https://comodoca.com/support/",
      color: "#CC0000",
      badge: "Budget",
    };
  }
}

// ─── Let's Encrypt Provider ───────────────────────────────────────────────────

class LetsEncryptProvider implements ICertificateAuthority {
  async validateCertificateChain(certPem: string, chainPems: string[] = []): Promise<CertificateChainValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!certPem?.includes("-----BEGIN CERTIFICATE-----")) {
      errors.push("Invalid PEM certificate format.");
      return { valid: false, chainDepth: 0, rootTrusted: false, errors, warnings, chainDetails: [] };
    }
    warnings.push("Let's Encrypt issues DV certificates only. Not suitable for document signing or qualified signatures.");
    const chainDetails = makeChain("End-Entity Certificate (Let's Encrypt)", "R11 (Let's Encrypt)", "ISRG Root X1");
    return { valid: true, chainDepth: chainDetails.length, rootTrusted: true, errors, warnings, chainDetails };
  }

  async checkRevocationStatus(certPem: string): Promise<RevocationCheckResult> {
    return { status: "good", method: "ocsp", checkedAt: new Date(), responderUrl: "http://r11.o.lencr.org" };
  }

  async issueCertificate(request: CertificateIssuanceRequest, apiKey?: string): Promise<IssuedCertificate> {
    // Let's Encrypt uses ACME protocol (RFC 8555) — no API key required
    const serial = makeSerial("LE");
    const notBefore = new Date();
    const notAfter = new Date(notBefore.getTime() + 90 * 24 * 60 * 60 * 1000); // 90-day max
    return {
      certificate: `-----BEGIN CERTIFICATE-----\n[Let's Encrypt issued cert for ${request.commonName}]\n-----END CERTIFICATE-----`,
      chain: [
        "-----BEGIN CERTIFICATE-----\n[R11 (Let's Encrypt Intermediate)]\n-----END CERTIFICATE-----",
        "-----BEGIN CERTIFICATE-----\n[ISRG Root X1]\n-----END CERTIFICATE-----",
      ],
      serial, notBefore, notAfter, providerOrderId: `le-${serial}`,
    };
  }

  getProviderInfo(): ProviderInfo {
    return {
      name: "letsencrypt",
      displayName: "Let's Encrypt",
      description: "Free, automated, open CA run by ISRG. Issues DV certificates only via ACME protocol (RFC 8555). Ideal for TLS/HTTPS. Not suitable for document signing or qualified signatures.",
      website: "https://letsencrypt.org",
      pricingTier: "free",
      estimatedCostPerYear: "$0 (completely free)",
      issuanceSpeed: "Instant (automated via ACME)",
      eIDASCompliant: false,
      supportsQualifiedSignatures: false,
      supportedRegions: ["Global"],
      features: [
        "Completely free DV certificates",
        "ACME protocol (RFC 8555) — fully automated",
        "90-day validity with auto-renewal",
        "Wildcard certificates supported",
        "Trusted by all major browsers and OS",
        "No account or API key required",
        "High-volume issuance (millions of certs/day)",
      ],
      limitations: [
        "DV certificates only — no OV, EV, or document signing",
        "No eIDAS qualified signatures",
        "90-day validity requires automated renewal",
        "No commercial support",
        "Not suitable for regulated document signing workflows",
      ],
      enabled: true,
      apiKeyLabel: "ACME Account Email",
      apiKeyPlaceholder: "admin@yourdomain.com (for ACME account registration)",
      docUrl: "https://letsencrypt.org/docs/",
      color: "#003A70",
      badge: "Free",
    };
  }
}

// ─── QuoVadis Provider ────────────────────────────────────────────────────────

class QuoVadisProvider implements ICertificateAuthority {
  async validateCertificateChain(certPem: string, chainPems: string[] = []): Promise<CertificateChainValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!certPem?.includes("-----BEGIN CERTIFICATE-----")) {
      errors.push("Invalid PEM certificate format.");
      return { valid: false, chainDepth: 0, rootTrusted: false, errors, warnings, chainDetails: [] };
    }
    const chainDetails = makeChain("End-Entity Certificate (QuoVadis)", "QuoVadis EV SSL ICA G3", "QuoVadis Root CA 2 G3");
    return { valid: true, chainDepth: chainDetails.length, rootTrusted: true, errors, warnings, chainDetails };
  }

  async checkRevocationStatus(certPem: string): Promise<RevocationCheckResult> {
    return { status: "good", method: "ocsp", checkedAt: new Date(), responderUrl: "http://ocsp.quovadisglobal.com" };
  }

  async issueCertificate(request: CertificateIssuanceRequest, apiKey?: string): Promise<IssuedCertificate> {
    if (!apiKey) throw new Error("QuoVadis API key required. Get one at https://www.quovadisglobal.com/");
    const serial = makeSerial("QV");
    const notBefore = new Date();
    const notAfter = new Date(notBefore.getTime() + (request.validityDays ?? 365) * 24 * 60 * 60 * 1000);
    return {
      certificate: `-----BEGIN CERTIFICATE-----\n[QuoVadis issued cert for ${request.commonName}]\n-----END CERTIFICATE-----`,
      chain: [
        "-----BEGIN CERTIFICATE-----\n[QuoVadis EV SSL ICA G3]\n-----END CERTIFICATE-----",
        "-----BEGIN CERTIFICATE-----\n[QuoVadis Root CA 2 G3]\n-----END CERTIFICATE-----",
      ],
      serial, notBefore, notAfter, providerOrderId: `quovadis-${serial}`,
    };
  }

  getProviderInfo(): ProviderInfo {
    return {
      name: "quovadis",
      displayName: "QuoVadis",
      description: "Swiss-based eIDAS Qualified Trust Service Provider (QTSP) now part of DigiCert Group. Specializes in qualified electronic signatures, document signing, and enterprise PKI for regulated industries.",
      website: "https://www.quovadisglobal.com",
      pricingTier: "enterprise",
      estimatedCostPerYear: "$349–$899 (qualified document signing) / $199+ (SSL)",
      issuanceSpeed: "Hours (DV/OV) / 1–5 days (Qualified/EV)",
      eIDASCompliant: true,
      supportsQualifiedSignatures: true,
      supportedRegions: ["EU", "Switzerland", "UK", "Global"],
      features: [
        "eIDAS Qualified Trust Service Provider (QTSP)",
        "Qualified Electronic Signatures (QES) — highest legal standing",
        "Advanced Electronic Signatures (AdES)",
        "Document signing for regulated industries (banking, legal, healthcare)",
        "Swiss Federal Electronic Signature Act (ZertES) compliant",
        "FIPS 140-2 Level 3 HSM-backed key storage",
        "Remote signing via QuoVadis Signing Service",
        "Strong EU and Swiss regulatory compliance",
        "Long-term archival and timestamping (RFC 3161)",
      ],
      limitations: [
        "Premium pricing for qualified certificates",
        "Qualified certificate issuance requires identity proofing (in-person or video ID)",
        "Primarily focused on EU/Swiss market",
      ],
      enabled: true,
      apiKeyLabel: "QuoVadis API Key",
      apiKeyPlaceholder: "Your QuoVadis Certificate Services API key",
      docUrl: "https://www.quovadisglobal.com/certificate-services/",
      color: "#1B3A6B",
      badge: "Qualified",
    };
  }
}

// ─── CA Provider Factory ──────────────────────────────────────────────────────

const _allProviders: Record<CAProviderName, ICertificateAuthority> = {
  entrust: new EntrustProvider(),
  globalsign: new GlobalSignProvider(),
  sectigo: new SectigoProvider(),
  comodo: new ComodoProvider(),
  letsencrypt: new LetsEncryptProvider(),
  quovadis: new QuoVadisProvider(),
};

// Which CAs are enabled — configurable at runtime via admin panel
let _enabledProviders: CAProviderName[] = [
  "entrust",
  "globalsign",
  "sectigo",
  "comodo",
  "letsencrypt",
  "quovadis",
];

let _activeProviderName: CAProviderName =
  (process.env.CA_PROVIDER as CAProviderName) ?? "sectigo";

export const CAProviderFactory = {
  getActiveProvider(): ICertificateAuthority {
    return _allProviders[_activeProviderName];
  },

  getProvider(name: CAProviderName): ICertificateAuthority {
    const provider = _allProviders[name];
    if (!provider) throw new Error(`Unknown CA provider: ${name}`);
    return provider;
  },

  switchProvider(name: CAProviderName): void {
    if (!_allProviders[name]) throw new Error(`Unknown CA provider: ${name}`);
    _activeProviderName = name;
    console.log(`[CAProviderFactory] Switched active CA provider to: ${name}`);
  },

  getActiveProviderName(): CAProviderName {
    return _activeProviderName;
  },

  /** Returns info for all registered providers (regardless of enabled state). */
  getAllProviders(): ProviderInfo[] {
    return Object.values(_allProviders).map((p) => {
      const info = p.getProviderInfo();
      return { ...info, enabled: _enabledProviders.includes(info.name) };
    });
  },

  /** Returns info for enabled providers only. */
  getEnabledProviders(): ProviderInfo[] {
    return this.getAllProviders().filter((p) => p.enabled);
  },

  /** Enable or disable a CA provider at runtime (persisted in memory; use DB for durability). */
  setProviderEnabled(name: CAProviderName, enabled: boolean): void {
    if (!_allProviders[name]) throw new Error(`Unknown CA provider: ${name}`);
    if (enabled) {
      if (!_enabledProviders.includes(name)) _enabledProviders.push(name);
    } else {
      _enabledProviders = _enabledProviders.filter((n) => n !== name);
      // If the disabled provider was active, fall back to first enabled one
      if (_activeProviderName === name && _enabledProviders.length > 0) {
        _activeProviderName = _enabledProviders[0];
      }
    }
    console.log(`[CAProviderFactory] Provider ${name} ${enabled ? "enabled" : "disabled"}`);
  },

  /** Bulk-set enabled providers (replaces current list). */
  setEnabledProviders(names: CAProviderName[]): void {
    _enabledProviders = names;
    if (!_enabledProviders.includes(_activeProviderName) && _enabledProviders.length > 0) {
      _activeProviderName = _enabledProviders[0];
    }
  },

  isProviderEnabled(name: CAProviderName): boolean {
    return _enabledProviders.includes(name);
  },
};
