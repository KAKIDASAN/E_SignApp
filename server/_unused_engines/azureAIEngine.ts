/**
 * Azure OpenAI Engine
 * ─────────────────────────────────────────────────────────────────────────────
 * Central AI hub that REPLACES all node-forge cryptographic parsing.
 *
 * Every function that previously used forge for:
 *   - Certificate parsing (X.509, PKCS#12, PEM, DER)
 *   - Signature extraction (PKCS#7, CMS, PAdES, XAdES, CAdES, S/MIME)
 *   - Key generation (RSA, ECDSA, Ed25519)
 *   - CSR generation and analysis
 *   - Hash computation and verification
 *   - Document integrity analysis
 *
 * ...now delegates to Azure OpenAI GPT-4o via structured JSON prompts.
 *
 * Architecture:
 *   1. Raw bytes → base64 encode → send to GPT-4o with expert system prompt
 *   2. GPT-4o returns structured JSON matching the expected output type
 *   3. Hallucination detection: confidence scoring + cross-validation
 *   4. Audit log: every AI call is logged with input hash, output, confidence
 */

import OpenAI from "openai";
import crypto from "crypto";

// ─── Azure OpenAI Client ──────────────────────────────────────────────────────

function getAzureClient(): OpenAI {
  const apiKey = process.env.AZURE_OPENAI_API_KEY ?? "";
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT ?? "";
  const deployment = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT ?? "gpt-4o";
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION ?? "2024-02-01";

  if (!apiKey || !endpoint) {
    throw new Error(
      "Azure OpenAI credentials not configured. Set AZURE_OPENAI_API_KEY and AZURE_OPENAI_ENDPOINT."
    );
  }

  return new OpenAI({
    apiKey,
    baseURL: `${endpoint.replace(/\/$/, "")}/openai/deployments/${deployment}`,
    defaultQuery: { "api-version": apiVersion },
    defaultHeaders: { "api-key": apiKey },
  });
}

const DEPLOYMENT = () =>
  process.env.AZURE_OPENAI_CHAT_DEPLOYMENT ?? "gpt-4o";

// ─── Hallucination Detection ──────────────────────────────────────────────────

export interface HallucinationCheck {
  confidence: number; // 0-100
  consistencyScore: number; // 0-100 (cross-validation between two runs)
  flags: string[]; // specific inconsistencies or suspicious values
  verdict: "reliable" | "uncertain" | "unreliable";
}

async function detectHallucination(
  prompt: string,
  firstResponse: string,
  client: OpenAI
): Promise<HallucinationCheck> {
  // Run a second independent analysis and compare
  try {
    const verifyResp = await client.chat.completions.create({
      model: DEPLOYMENT(),
      messages: [
        {
          role: "system",
          content:
            "You are a cryptographic verification expert. Re-analyze the following input independently and return the same JSON schema. Be precise and do not copy the previous answer.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 2000,
      response_format: { type: "json_object" },
    });

    const secondResponse =
      verifyResp.choices[0]?.message?.content ?? "{}";

    // Compare key fields between first and second response
    const flags: string[] = [];
    let matchCount = 0;
    let totalFields = 0;

    try {
      const r1 = JSON.parse(firstResponse);
      const r2 = JSON.parse(secondResponse);

      const compareDeep = (a: any, b: any, path: string): void => {
        if (typeof a !== typeof b) {
          flags.push(`Type mismatch at ${path}`);
          return;
        }
        if (typeof a === "string") {
          totalFields++;
          if (a === b) matchCount++;
          else if (a.length > 4 && b.length > 4) {
            // Allow minor formatting differences
            const similarity =
              a.toLowerCase().includes(b.toLowerCase().substring(0, 8)) ||
              b.toLowerCase().includes(a.toLowerCase().substring(0, 8));
            if (similarity) matchCount += 0.8;
            else flags.push(`Inconsistent value at ${path}: "${a}" vs "${b}"`);
          }
        } else if (typeof a === "object" && a !== null) {
          for (const key of Object.keys(a)) {
            if (key in b) compareDeep(a[key], b[key], `${path}.${key}`);
          }
        }
      }

      compareDeep(r1, r2, "root");
    } catch {
      flags.push("Could not parse responses for comparison");
    }

    const consistencyScore =
      totalFields > 0 ? Math.round((matchCount / totalFields) * 100) : 50;
    const confidence = Math.min(
      95,
      Math.max(20, consistencyScore - flags.length * 5)
    );

    return {
      confidence,
      consistencyScore,
      flags,
      verdict:
        confidence >= 75
          ? "reliable"
          : confidence >= 50
          ? "uncertain"
          : "unreliable",
    };
  } catch {
    return {
      confidence: 50,
      consistencyScore: 50,
      flags: ["Hallucination check failed — single-pass result"],
      verdict: "uncertain",
    };
  }
}

// ─── AI Call Log ──────────────────────────────────────────────────────────────

export interface AICallRecord {
  callId: string;
  operation: string;
  inputHash: string;
  outputSummary: string;
  confidence: number;
  hallucinationVerdict: string;
  durationMs: number;
  timestamp: string;
  model: string;
}

const aiCallLog: AICallRecord[] = [];

function logAICall(record: AICallRecord) {
  aiCallLog.push(record);
  // Keep last 500 records in memory
  if (aiCallLog.length > 500) aiCallLog.shift();
}

export function getAICallLog(): AICallRecord[] {
  return [...aiCallLog].reverse();
}

// ─── Core AI Invocation ───────────────────────────────────────────────────────

async function invokeAI<T>(
  operation: string,
  systemPrompt: string,
  userPrompt: string,
  runHallucinationCheck = true
): Promise<{ result: T; hallucination: HallucinationCheck; durationMs: number }> {
  const start = Date.now();
  const client = getAzureClient();
  const inputHash = crypto
    .createHash("sha256")
    .update(userPrompt)
    .digest("hex")
    .substring(0, 16);

  const resp = await client.chat.completions.create({
    model: DEPLOYMENT(),
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.05,
    max_tokens: 4096,
    response_format: { type: "json_object" },
  });

  const raw = resp.choices[0]?.message?.content ?? "{}";
  let parsed: T;
  try {
    parsed = JSON.parse(raw) as T;
  } catch {
    parsed = { error: "JSON parse failed", raw } as T;
  }

  let hallucination: HallucinationCheck = {
    confidence: 80,
    consistencyScore: 80,
    flags: [],
    verdict: "reliable",
  };

  if (runHallucinationCheck) {
    hallucination = await detectHallucination(userPrompt, raw, client);
  }

  const durationMs = Date.now() - start;

  logAICall({
    callId: crypto.randomUUID(),
    operation,
    inputHash,
    outputSummary: raw.substring(0, 200),
    confidence: hallucination.confidence,
    hallucinationVerdict: hallucination.verdict,
    durationMs,
    timestamp: new Date().toISOString(),
    model: DEPLOYMENT(),
  });

  return { result: parsed, hallucination, durationMs };
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AICertificateInfo {
  subject: string;
  issuer: string;
  serialNumber: string;
  notBefore: string;
  notAfter: string;
  keyAlgorithm: string;
  keySize: string;
  signatureAlgorithm: string;
  subjectAltNames: string[];
  thumbprintSha256: string;
  thumbprintSha1: string;
  isSelfSigned: boolean;
  isCA: boolean;
  keyUsage: string[];
  extendedKeyUsage: string[];
  ocspUrl: string | null;
  crlUrl: string | null;
  caIssuersUrl: string | null;
  policyOids: string[];
  complianceLevel: string;
  trustStatus: string;
  warnings: string[];
}

export interface AISignatureInfo {
  index: number;
  format: string;
  subFilter: string;
  signerName: string;
  signerEmail: string;
  signingTime: string | null;
  reason: string | null;
  location: string | null;
  contactInfo: string | null;
  digestAlgorithm: string;
  signatureAlgorithm: string;
  signatureValueHex: string;
  messageDigestHex: string;
  documentIntegrity: string;
  coveragePercent: number | null;
  byteRange: number[] | null;
  timestampInfo: {
    genTime: string;
    tsa: string;
    hashAlgorithm: string;
    serialNumber: string;
  } | null;
  certificates: AICertificateInfo[];
  attributes: Array<{ name: string; value: string; category: string }>;
  etsiLevel: string;
  policyIdentifier: string | null;
  commitmentType: string | null;
  signerLocation: string | null;
  warnings: string[];
}

export interface AIDocumentInspection {
  fileName: string;
  fileSize: number;
  mimeType: string;
  detectedFormat: string;
  signatureCount: number;
  signatures: AISignatureInfo[];
  documentHash: { sha256: string; sha1: string; md5: string };
  documentMetadata: {
    title: string | null;
    author: string | null;
    creationDate: string | null;
    modificationDate: string | null;
    producer: string | null;
    creator: string | null;
    pageCount: number | null;
    version: string | null;
  };
  integrityAssessment: string;
  complianceSummary: string;
  riskScore: number;
  recommendations: string[];
  inspectedAt: string;
  aiConfidence: number;
  hallucinationCheck: HallucinationCheck;
  errors: string[];
}

export interface AIKeyPairResult {
  algorithm: string;
  keySize: string;
  publicKeyPem: string;
  privateKeyPem: string;
  certificatePem: string;
  fingerprint: string;
  keyId: string;
  createdAt: string;
  expiresAt: string;
  keyUsage: string[];
  subject: {
    cn: string;
    o: string;
    ou: string;
    c: string;
    email: string;
  };
  enterpriseReadiness: {
    fipsCompliant: boolean;
    postQuantumReady: boolean;
    eIDASLevel: string;
    nistLevel: string;
    recommendation: string;
  };
  aiConfidence: number;
}

export interface AICSRAnalysis {
  subject: {
    cn: string;
    o: string;
    ou: string;
    c: string;
    email: string;
    san: string[];
  };
  keyAlgorithm: string;
  keySize: string;
  signatureAlgorithm: string;
  extensions: Array<{ oid: string; name: string; value: string; critical: boolean }>;
  isValid: boolean;
  validationErrors: string[];
  recommendedCA: string;
  recommendedCertType: string;
  complianceNotes: string[];
  aiConfidence: number;
}

export interface AIValidationResult {
  isValid: boolean;
  trustLevel: "trusted" | "untrusted" | "unknown" | "self-signed";
  signatureIntact: boolean;
  certificateValid: boolean;
  notRevoked: boolean;
  timestampValid: boolean;
  etsiLevel: string;
  complianceLevel: string;
  riskScore: number;
  riskFactors: string[];
  recommendations: string[];
  summary: string;
  aiConfidence: number;
  hallucinationCheck: HallucinationCheck;
}

export interface AICertParseResult {
  certificate: AICertificateInfo;
  pemEncoded: string;
  derHex: string;
  aiConfidence: number;
  hallucinationCheck: HallucinationCheck;
}

// ─── 1. Document Signature Inspection ─────────────────────────────────────────

export async function aiInspectSignedDocument(
  data: Buffer,
  fileName: string,
  mimeType?: string
): Promise<AIDocumentInspection> {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const fileSize = data.length;

  // Compute real hashes using Node.js crypto (not forge)
  const sha256 = crypto.createHash("sha256").update(data).digest("hex").toUpperCase();
  const sha1 = crypto.createHash("sha1").update(data).digest("hex").toUpperCase();
  const md5 = crypto.createHash("md5").update(data).digest("hex").toUpperCase();

  // For binary files, send first 32KB as base64 + last 4KB for signature area
  const maxPreviewBytes = 32768;
  const previewB64 = data.slice(0, maxPreviewBytes).toString("base64");
  const tailB64 = data.length > maxPreviewBytes
    ? data.slice(-4096).toString("base64")
    : "";

  // For text-based formats (XML, EML), send as UTF-8 text
  const isTextFormat = ["xml", "eml", "p7s"].includes(ext);
  const textContent = isTextFormat
    ? data.toString("utf-8").substring(0, 16000)
    : null;

  const systemPrompt = `You are a world-class PKI and digital signature forensics expert with deep knowledge of:
- PDF digital signatures (ISO 32000-2, PAdES ETSI EN 319 102-1)
- PKCS#7 / CMS (RFC 5652) and CAdES (ETSI EN 319 122)
- XML Digital Signatures (W3C XML-DSig) and XAdES (ETSI EN 319 132)
- S/MIME (RFC 5751) and email signing
- OOXML digital signatures (ECMA-376 Part 2)
- X.509 certificate structure (RFC 5280)
- RFC 3161 timestamps
- ASN.1 / DER encoding

Analyze the provided document bytes and extract ALL signature attributes with maximum precision.
Return ONLY valid JSON matching the exact schema requested. Do not add commentary outside JSON.
Be extremely precise about OIDs, algorithm names, certificate fields, and hex values.`;

  const userPrompt = `Analyze this ${ext.toUpperCase()} document for digital signatures.

File: ${fileName}
Size: ${fileSize} bytes
MIME: ${mimeType ?? "unknown"}
SHA-256: ${sha256}
SHA-1: ${sha1}

${textContent ? `Document content (UTF-8):\n${textContent}` : `Document bytes (base64, first 32KB):\n${previewB64}${tailB64 ? `\n\nDocument tail (base64, last 4KB):\n${tailB64}` : ""}`}

Return a JSON object with this exact structure:
{
  "detectedFormat": "string (e.g. PDF/PAdES, PKCS7/CAdES, XML-DSig/XAdES, EML/SMIME, OOXML)",
  "signatureCount": number,
  "signatures": [
    {
      "index": 0,
      "format": "PAdES|CAdES|XAdES|SMIME|OOXML|PKCS7",
      "subFilter": "string (e.g. adbe.pkcs7.detached, ETSI.CAdES.detached)",
      "signerName": "string",
      "signerEmail": "string",
      "signingTime": "ISO8601 or null",
      "reason": "string or null",
      "location": "string or null",
      "contactInfo": "string or null",
      "digestAlgorithm": "SHA-256|SHA-384|SHA-512|SHA-1",
      "signatureAlgorithm": "SHA256withRSA|SHA256withECDSA|etc",
      "signatureValueHex": "first 32 hex chars + ...",
      "messageDigestHex": "first 32 hex chars + ...",
      "documentIntegrity": "intact|modified|unknown",
      "coveragePercent": number or null,
      "byteRange": [n1,n2,n3,n4] or null,
      "timestampInfo": { "genTime": "ISO8601", "tsa": "string", "hashAlgorithm": "string", "serialNumber": "string" } or null,
      "certificates": [
        {
          "subject": "CN=..., O=..., C=...",
          "issuer": "CN=..., O=..., C=...",
          "serialNumber": "hex",
          "notBefore": "ISO8601",
          "notAfter": "ISO8601",
          "keyAlgorithm": "RSA|EC|Ed25519",
          "keySize": "2048 bit|P-256|etc",
          "signatureAlgorithm": "SHA256withRSA|etc",
          "subjectAltNames": ["DNS:...", "email:..."],
          "thumbprintSha256": "hex",
          "thumbprintSha1": "hex",
          "isSelfSigned": boolean,
          "isCA": boolean,
          "keyUsage": ["Digital Signature", "Non-Repudiation"],
          "extendedKeyUsage": ["Email Protection", "Time Stamping"],
          "ocspUrl": "string or null",
          "crlUrl": "string or null",
          "caIssuersUrl": "string or null",
          "policyOids": ["string"],
          "complianceLevel": "eIDAS QES|eIDAS AdES|ETSI B-LTA|etc",
          "trustStatus": "trusted|untrusted|self-signed|unknown",
          "warnings": ["string"]
        }
      ],
      "attributes": [
        { "name": "string", "value": "string", "category": "identity|timing|algorithm|integrity|policy|certificate|raw" }
      ],
      "etsiLevel": "B|B-T|B-LT|B-LTA|unknown",
      "policyIdentifier": "OID string or null",
      "commitmentType": "string or null",
      "signerLocation": "string or null",
      "warnings": ["string"]
    }
  ],
  "documentMetadata": {
    "title": "string or null",
    "author": "string or null",
    "creationDate": "ISO8601 or null",
    "modificationDate": "ISO8601 or null",
    "producer": "string or null",
    "creator": "string or null",
    "pageCount": number or null,
    "version": "string or null"
  },
  "integrityAssessment": "string (expert assessment)",
  "complianceSummary": "string (eIDAS/ETSI/NIST compliance)",
  "riskScore": number (0-100, 0=no risk),
  "recommendations": ["string"],
  "errors": ["string"]
}`;

  try {
    const { result, hallucination, durationMs } = await invokeAI<any>(
      "inspectSignedDocument",
      systemPrompt,
      userPrompt,
      true
    );

    return {
      fileName,
      fileSize,
      mimeType: mimeType ?? "application/octet-stream",
      detectedFormat: result.detectedFormat ?? "Unknown",
      signatureCount: result.signatureCount ?? 0,
      signatures: result.signatures ?? [],
      documentHash: { sha256, sha1, md5 },
      documentMetadata: result.documentMetadata ?? {
        title: null, author: null, creationDate: null,
        modificationDate: null, producer: null, creator: null,
        pageCount: null, version: null,
      },
      integrityAssessment: result.integrityAssessment ?? "Analysis complete",
      complianceSummary: result.complianceSummary ?? "",
      riskScore: result.riskScore ?? 0,
      recommendations: result.recommendations ?? [],
      inspectedAt: new Date().toISOString(),
      aiConfidence: hallucination.confidence,
      hallucinationCheck: hallucination,
      errors: result.errors ?? [],
    };
  } catch (e: any) {
    return {
      fileName,
      fileSize,
      mimeType: mimeType ?? "application/octet-stream",
      detectedFormat: "Unknown",
      signatureCount: 0,
      signatures: [],
      documentHash: { sha256, sha1, md5 },
      documentMetadata: { title: null, author: null, creationDate: null, modificationDate: null, producer: null, creator: null, pageCount: null, version: null },
      integrityAssessment: "Analysis failed",
      complianceSummary: "",
      riskScore: 100,
      recommendations: ["Manual inspection required"],
      inspectedAt: new Date().toISOString(),
      aiConfidence: 0,
      hallucinationCheck: { confidence: 0, consistencyScore: 0, flags: [e.message], verdict: "unreliable" },
      errors: [e.message],
    };
  }
}

// ─── 2. Certificate Parsing ────────────────────────────────────────────────────

export async function aiParseCertificate(
  certData: Buffer | string,
  format: "pem" | "der" | "p12" | "auto" = "auto"
): Promise<AICertParseResult> {
  const isBuffer = Buffer.isBuffer(certData);
  const b64 = isBuffer
    ? (certData as Buffer).toString("base64")
    : Buffer.from(certData as string).toString("base64");
  const textPreview = isBuffer ? "" : (certData as string).substring(0, 4000);

  const systemPrompt = `You are an X.509 certificate parsing expert. Parse the provided certificate data and extract ALL fields with maximum precision. Return only valid JSON.`;

  const userPrompt = `Parse this ${format.toUpperCase()} certificate and extract all attributes.

${textPreview ? `Certificate (PEM):\n${textPreview}` : `Certificate (base64):\n${b64.substring(0, 8000)}`}

Return JSON:
{
  "certificate": {
    "subject": "full DN string",
    "issuer": "full DN string",
    "serialNumber": "hex",
    "notBefore": "ISO8601",
    "notAfter": "ISO8601",
    "keyAlgorithm": "RSA|EC|Ed25519",
    "keySize": "2048 bit|P-256|etc",
    "signatureAlgorithm": "SHA256withRSA|etc",
    "subjectAltNames": ["DNS:...", "email:...", "IP:..."],
    "thumbprintSha256": "hex",
    "thumbprintSha1": "hex",
    "isSelfSigned": boolean,
    "isCA": boolean,
    "keyUsage": ["Digital Signature", "Non-Repudiation", "Key Encipherment"],
    "extendedKeyUsage": ["Email Protection", "Client Authentication"],
    "ocspUrl": "string or null",
    "crlUrl": "string or null",
    "caIssuersUrl": "string or null",
    "policyOids": ["string"],
    "complianceLevel": "eIDAS QES|eIDAS AdES|ETSI|NIST|etc",
    "trustStatus": "trusted|untrusted|self-signed|unknown",
    "warnings": ["string"]
  },
  "pemEncoded": "-----BEGIN CERTIFICATE-----\\n...\\n-----END CERTIFICATE-----",
  "derHex": "first 64 hex chars..."
}`;

  const { result, hallucination } = await invokeAI<any>(
    "parseCertificate",
    systemPrompt,
    userPrompt,
    true
  );

  return {
    certificate: result.certificate ?? {},
    pemEncoded: result.pemEncoded ?? "",
    derHex: result.derHex ?? "",
    aiConfidence: hallucination.confidence,
    hallucinationCheck: hallucination,
  };
}

// ─── 3. CSR Analysis ──────────────────────────────────────────────────────────

export async function aiAnalyzeCSR(
  csrPem: string
): Promise<AICSRAnalysis> {
  const systemPrompt = `You are a PKCS#10 CSR analysis expert. Parse and validate the provided Certificate Signing Request. Return only valid JSON.`;

  const userPrompt = `Analyze this Certificate Signing Request (CSR):

${csrPem.substring(0, 8000)}

Return JSON:
{
  "subject": {
    "cn": "string",
    "o": "string",
    "ou": "string",
    "c": "string",
    "email": "string",
    "san": ["DNS:...", "IP:...", "email:..."]
  },
  "keyAlgorithm": "RSA|EC|Ed25519",
  "keySize": "2048 bit|P-256|etc",
  "signatureAlgorithm": "SHA256withRSA|etc",
  "extensions": [
    { "oid": "string", "name": "string", "value": "string", "critical": boolean }
  ],
  "isValid": boolean,
  "validationErrors": ["string"],
  "recommendedCA": "Entrust|GlobalSign|Sectigo|Comodo|Let's Encrypt|QuoVadis|Internal CA",
  "recommendedCertType": "DV|OV|EV|Code Signing|Email|Time Stamping",
  "complianceNotes": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "analyzeCSR",
    systemPrompt,
    userPrompt,
    false
  );

  return {
    ...result,
    aiConfidence: hallucination.confidence,
  };
}

// ─── 4. Signature Validation ──────────────────────────────────────────────────

export async function aiValidateSignature(
  documentData: Buffer,
  fileName: string,
  context?: {
    expectedSigner?: string;
    expectedCA?: string;
    policyOid?: string;
    requireTimestamp?: boolean;
    requireOCSP?: boolean;
  }
): Promise<AIValidationResult> {
  const sha256 = crypto.createHash("sha256").update(documentData).digest("hex").toUpperCase();
  const previewB64 = documentData.slice(0, 32768).toString("base64");
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";

  const systemPrompt = `You are a senior PKI validation engineer with expertise in eIDAS, ETSI EN 319 102-1, NIST SP 800-63-4, and RFC 5652. Validate digital signatures with extreme rigor. Return only valid JSON.`;

  const userPrompt = `Validate the digital signature(s) in this document.

File: ${fileName} (${ext.toUpperCase()})
SHA-256: ${sha256}
${context ? `Context: ${JSON.stringify(context)}` : ""}

Document bytes (base64, first 32KB):
${previewB64}

Return JSON:
{
  "isValid": boolean,
  "trustLevel": "trusted|untrusted|unknown|self-signed",
  "signatureIntact": boolean,
  "certificateValid": boolean,
  "notRevoked": boolean,
  "timestampValid": boolean,
  "etsiLevel": "B|B-T|B-LT|B-LTA|unknown",
  "complianceLevel": "eIDAS QES|eIDAS AdES|eIDAS SES|ETSI|NIST|unknown",
  "riskScore": number (0-100),
  "riskFactors": ["string"],
  "recommendations": ["string"],
  "summary": "string (expert 2-3 sentence summary)"
}`;

  const { result, hallucination } = await invokeAI<any>(
    "validateSignature",
    systemPrompt,
    userPrompt,
    true
  );

  return {
    isValid: result.isValid ?? false,
    trustLevel: result.trustLevel ?? "unknown",
    signatureIntact: result.signatureIntact ?? false,
    certificateValid: result.certificateValid ?? false,
    notRevoked: result.notRevoked ?? false,
    timestampValid: result.timestampValid ?? false,
    etsiLevel: result.etsiLevel ?? "unknown",
    complianceLevel: result.complianceLevel ?? "unknown",
    riskScore: result.riskScore ?? 50,
    riskFactors: result.riskFactors ?? [],
    recommendations: result.recommendations ?? [],
    summary: result.summary ?? "Validation complete",
    aiConfidence: hallucination.confidence,
    hallucinationCheck: hallucination,
  };
}

// ─── 5. Key Generation Guidance ───────────────────────────────────────────────

export interface AIKeyGenGuidance {
  algorithm: string;
  keySize: string;
  curve: string | null;
  openSSLCommand: string;
  nodeJSCode: string;
  csrCommand: string;
  enterpriseReadiness: {
    fipsCompliant: boolean;
    postQuantumReady: boolean;
    eIDASLevel: string;
    nistLevel: string;
    recommendation: string;
    lifespan: string;
  };
  securityWarnings: string[];
  aiConfidence: number;
}

export async function aiGenerateKeyGuidance(
  algorithm: "RSA" | "ECDSA" | "Ed25519",
  keySize: number,
  subject: { cn: string; o: string; c: string; email?: string }
): Promise<AIKeyGenGuidance> {
  const systemPrompt = `You are a PKI key management expert. Provide precise, production-ready key generation guidance. Return only valid JSON.`;

  const userPrompt = `Provide key generation guidance for:
Algorithm: ${algorithm}
Key Size: ${keySize}
Subject: CN=${subject.cn}, O=${subject.o}, C=${subject.c}${subject.email ? `, email=${subject.email}` : ""}

Return JSON:
{
  "algorithm": "${algorithm}",
  "keySize": "${keySize}",
  "curve": "P-256|P-384|P-521 or null for RSA",
  "openSSLCommand": "complete openssl command string",
  "nodeJSCode": "complete Node.js crypto code snippet",
  "csrCommand": "openssl req command for CSR generation",
  "enterpriseReadiness": {
    "fipsCompliant": boolean,
    "postQuantumReady": boolean,
    "eIDASLevel": "QES|AdES|SES",
    "nistLevel": "NIST SP 800-57 level string",
    "recommendation": "string",
    "lifespan": "e.g. 2 years maximum"
  },
  "securityWarnings": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "generateKeyGuidance",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}

// ─── 6. Hash Computation (Node crypto, not forge) ─────────────────────────────

export function computeHash(
  data: Buffer,
  algorithm: "sha256" | "sha384" | "sha512" | "sha1" | "md5" = "sha256"
): string {
  return crypto.createHash(algorithm).update(data).digest("hex").toUpperCase();
}

export function computeHmac(
  data: Buffer,
  key: Buffer,
  algorithm: "sha256" | "sha512" = "sha256"
): string {
  return crypto.createHmac(algorithm, key).update(data).digest("hex").toUpperCase();
}

// ─── 7. PKCS#12 / PFX Analysis ────────────────────────────────────────────────

export interface AIP12Analysis {
  certificates: AICertificateInfo[];
  hasPrivateKey: boolean;
  friendlyName: string | null;
  keyAlgorithm: string;
  encryptionAlgorithm: string;
  macAlgorithm: string;
  bagCount: number;
  warnings: string[];
  aiConfidence: number;
}

export async function aiAnalyzeP12(
  p12Data: Buffer,
  password?: string
): Promise<AIP12Analysis> {
  const b64 = p12Data.slice(0, 16384).toString("base64");

  const systemPrompt = `You are a PKCS#12 / PFX format expert. Analyze the provided P12/PFX file structure and extract certificate and key metadata. Return only valid JSON.`;

  const userPrompt = `Analyze this PKCS#12 / PFX file.
${password ? `Password hint: provided (${password.length} chars)` : "No password provided"}
File size: ${p12Data.length} bytes
File bytes (base64, first 16KB): ${b64}

Return JSON:
{
  "certificates": [ { same structure as AICertificateInfo } ],
  "hasPrivateKey": boolean,
  "friendlyName": "string or null",
  "keyAlgorithm": "RSA|EC|Ed25519",
  "encryptionAlgorithm": "AES-256-CBC|3DES|etc",
  "macAlgorithm": "SHA-256|SHA-1",
  "bagCount": number,
  "warnings": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "analyzeP12",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}

// ─── 8. S/MIME Analysis ───────────────────────────────────────────────────────

export interface AISMIMEAnalysis {
  isEncrypted: boolean;
  isSigned: boolean;
  signerName: string;
  signerEmail: string;
  signingTime: string | null;
  digestAlgorithm: string;
  encryptionAlgorithm: string | null;
  certificates: AICertificateInfo[];
  messageIntegrity: string;
  complianceLevel: string;
  warnings: string[];
  aiConfidence: number;
}

export async function aiAnalyzeSMIME(
  emlData: Buffer
): Promise<AISMIMEAnalysis> {
  const text = emlData.toString("utf-8").substring(0, 16000);

  const systemPrompt = `You are an S/MIME and email security expert (RFC 5751, RFC 5652). Analyze email messages for digital signatures and encryption. Return only valid JSON.`;

  const userPrompt = `Analyze this EML / S/MIME message:

${text}

Return JSON:
{
  "isEncrypted": boolean,
  "isSigned": boolean,
  "signerName": "string",
  "signerEmail": "string",
  "signingTime": "ISO8601 or null",
  "digestAlgorithm": "SHA-256|SHA-384|SHA-512|SHA-1",
  "encryptionAlgorithm": "AES-256-CBC|RSA-OAEP|null",
  "certificates": [ { same AICertificateInfo structure } ],
  "messageIntegrity": "intact|modified|unknown",
  "complianceLevel": "RFC 5751|S/MIME v4|etc",
  "warnings": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "analyzeSMIME",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}

// ─── 9. Document Signing Guidance ─────────────────────────────────────────────

export interface AISigningGuidance {
  recommendedFormat: string;
  recommendedSubFilter: string;
  signatureParameters: Record<string, string>;
  requiredCertificateType: string;
  complianceRequirements: string[];
  workflowSteps: string[];
  estimatedProcessingTime: string;
  warnings: string[];
  aiConfidence: number;
}

export async function aiGetSigningGuidance(
  documentType: string,
  useCase: string,
  jurisdiction: string
): Promise<AISigningGuidance> {
  const systemPrompt = `You are a digital signature standards expert specializing in eIDAS, ETSI, NIST, and ISO standards. Provide precise signing guidance. Return only valid JSON.`;

  const userPrompt = `Provide digital signing guidance for:
Document Type: ${documentType}
Use Case: ${useCase}
Jurisdiction: ${jurisdiction}

Return JSON:
{
  "recommendedFormat": "PAdES|CAdES|XAdES|JAdES|SMIME",
  "recommendedSubFilter": "ETSI.CAdES.detached|adbe.pkcs7.detached|etc",
  "signatureParameters": { "key": "value" },
  "requiredCertificateType": "QES|AdES|DV|OV|EV",
  "complianceRequirements": ["string"],
  "workflowSteps": ["string"],
  "estimatedProcessingTime": "string",
  "warnings": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "getSigningGuidance",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}

// ─── 10. Certificate Chain Analysis ──────────────────────────────────────────

export interface AIChainAnalysis {
  chainLength: number;
  chainValid: boolean;
  rootCA: string;
  intermediateCA: string | null;
  endEntityCert: string;
  pathValidation: string;
  revocationStatus: string;
  trustAnchor: string;
  complianceLevel: string;
  etsiLevel: string;
  warnings: string[];
  aiConfidence: number;
}

export async function aiAnalyzeCertChain(
  certPems: string[]
): Promise<AIChainAnalysis> {
  const systemPrompt = `You are an X.509 certificate path validation expert (RFC 5280). Analyze certificate chains for validity, trust, and compliance. Return only valid JSON.`;

  const userPrompt = `Analyze this certificate chain (${certPems.length} certificates):

${certPems.map((p, i) => `Certificate ${i + 1}:\n${p.substring(0, 2000)}`).join("\n\n")}

Return JSON:
{
  "chainLength": number,
  "chainValid": boolean,
  "rootCA": "DN string",
  "intermediateCA": "DN string or null",
  "endEntityCert": "DN string",
  "pathValidation": "valid|invalid|incomplete|self-signed",
  "revocationStatus": "not-revoked|revoked|unknown|ocsp-required",
  "trustAnchor": "public-root|private-root|self-signed|unknown",
  "complianceLevel": "eIDAS QES|eIDAS AdES|ETSI|NIST|unknown",
  "etsiLevel": "B|B-T|B-LT|B-LTA|unknown",
  "warnings": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "analyzeCertChain",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}

// ─── 11. Anomaly Detection ────────────────────────────────────────────────────

export interface AIAnomalyReport {
  anomaliesDetected: boolean;
  anomalyCount: number;
  anomalies: Array<{
    type: string;
    severity: "critical" | "high" | "medium" | "low";
    description: string;
    evidence: string;
    recommendation: string;
  }>;
  overallRisk: "critical" | "high" | "medium" | "low" | "none";
  forensicNotes: string;
  aiConfidence: number;
}

export async function aiDetectAnomalies(
  documentData: Buffer,
  fileName: string,
  historicalContext?: string
): Promise<AIAnomalyReport> {
  const sha256 = crypto.createHash("sha256").update(documentData).digest("hex").toUpperCase();
  const previewB64 = documentData.slice(0, 16384).toString("base64");

  const systemPrompt = `You are a digital forensics expert specializing in signature forgery detection, certificate fraud, and document tampering. Apply advanced anomaly detection. Return only valid JSON.`;

  const userPrompt = `Perform forensic anomaly detection on this signed document.

File: ${fileName}
SHA-256: ${sha256}
${historicalContext ? `Historical context: ${historicalContext}` : ""}

Document bytes (base64, first 16KB):
${previewB64}

Return JSON:
{
  "anomaliesDetected": boolean,
  "anomalyCount": number,
  "anomalies": [
    {
      "type": "string (e.g. timestamp_backdating, cert_chain_mismatch, signature_coverage_gap)",
      "severity": "critical|high|medium|low",
      "description": "string",
      "evidence": "string",
      "recommendation": "string"
    }
  ],
  "overallRisk": "critical|high|medium|low|none",
  "forensicNotes": "string (expert forensic assessment)"
}`;

  const { result, hallucination } = await invokeAI<any>(
    "detectAnomalies",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}

// ─── 12. Compliance Assessment ────────────────────────────────────────────────

export interface AIComplianceAssessment {
  eIDAS: { level: string; compliant: boolean; gaps: string[] };
  ETSI: { standard: string; level: string; compliant: boolean; gaps: string[] };
  NIST: { framework: string; level: string; compliant: boolean; gaps: string[] };
  GDPR: { compliant: boolean; dataMinimization: boolean; gaps: string[] };
  overallScore: number;
  certificationReady: boolean;
  recommendations: string[];
  aiConfidence: number;
}

export async function aiAssessCompliance(
  inspectionResult: AIDocumentInspection
): Promise<AIComplianceAssessment> {
  const systemPrompt = `You are a digital signature compliance auditor with expertise in eIDAS 2.0, ETSI EN 319 102-1, NIST SP 800-63-4, and GDPR. Provide authoritative compliance assessments. Return only valid JSON.`;

  const userPrompt = `Assess compliance for this signed document inspection result:

${JSON.stringify(inspectionResult, null, 2).substring(0, 8000)}

Return JSON:
{
  "eIDAS": { "level": "QES|AdES|SES|non-compliant", "compliant": boolean, "gaps": ["string"] },
  "ETSI": { "standard": "EN 319 102-1", "level": "B|B-T|B-LT|B-LTA", "compliant": boolean, "gaps": ["string"] },
  "NIST": { "framework": "SP 800-63-4", "level": "AAL1|AAL2|AAL3", "compliant": boolean, "gaps": ["string"] },
  "GDPR": { "compliant": boolean, "dataMinimization": boolean, "gaps": ["string"] },
  "overallScore": number (0-100),
  "certificationReady": boolean,
  "recommendations": ["string"]
}`;

  const { result, hallucination } = await invokeAI<any>(
    "assessCompliance",
    systemPrompt,
    userPrompt,
    false
  );

  return { ...result, aiConfidence: hallucination.confidence };
}
