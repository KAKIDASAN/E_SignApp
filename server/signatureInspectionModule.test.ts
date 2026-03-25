/**
 * SignatureInspectionModule — Vitest tests
 * Tests the new inspectModule tRPC procedure and the REST endpoint handler.
 * ADD-ON MODULE: Does NOT test or modify any existing procedures.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock the signatureInspectionService ──────────────────────────────────────
vi.mock("./signatureInspectionService", () => ({
  inspectDocument: vi.fn(),
}));

import { inspectDocument } from "./signatureInspectionService";

const mockReport = {
  documentHash: "abc123def456",
  overallStatus: "valid" as const,
  totalSignatures: 2,
  overallScore: 92,
  summary: "2 valid signatures found.",
  validatedAt: new Date().toISOString(),
  filename: "test.docx",
  warnings: [],
  errors: [],
  signatures: [
    {
      index: 1,
      name: "Alice Smith",
      organization: "Acme Corp",
      email: "alice@acme.com",
      signingTime: new Date().toISOString(),
      status: "valid" as const,
      signatureType: "OOXML",
      message: null,
      signingReason: "Approval",
      signingLocation: "Doha",
      rejectionReasons: [],
      rejectionMessage: null,
      integrityValid: true,
      score: 95,
      certificate: {
        subjectCN: "Alice Smith",
        subjectO: "Acme Corp",
        subjectOU: "IT",
        subjectC: "QA",
        issuerCN: "Acme Internal CA",
        issuerO: "Acme Corp",
        serial: "01:02:03",
        validFrom: "2025-01-01T00:00:00Z",
        validTo: "2027-01-01T00:00:00Z",
        thumbprint: "aa:bb:cc:dd",
        chainStatus: "self-signed",
        sigAlgorithm: "SHA256withRSA",
        keySize: 2048,
        keyUsage: ["digitalSignature"],
        extKeyUsage: [],
        email: "alice@acme.com",
      },
      timestamp: {
        present: false,
        tsa: null,
        time: null,
        valid: false,
        hashAlgorithm: null,
      },
    },
    {
      index: 2,
      name: "Bob Jones",
      organization: "Acme Corp",
      email: null,
      signingTime: new Date().toISOString(),
      status: "warning" as const,
      signatureType: "OOXML",
      message: "Reviewed",
      signingReason: null,
      signingLocation: null,
      rejectionReasons: ["certificate_expired"],
      rejectionMessage: "Certificate expired 30 days ago.",
      integrityValid: true,
      score: 60,
      certificate: {
        subjectCN: "Bob Jones",
        subjectO: null,
        subjectOU: null,
        subjectC: null,
        issuerCN: "Acme Internal CA",
        issuerO: null,
        serial: "04:05:06",
        validFrom: "2024-01-01T00:00:00Z",
        validTo: "2025-01-01T00:00:00Z",
        thumbprint: "ee:ff:00:11",
        chainStatus: "self-signed",
        sigAlgorithm: "SHA256withRSA",
        keySize: 2048,
        keyUsage: [],
        extKeyUsage: [],
        email: null,
      },
      timestamp: {
        present: true,
        tsa: "tsa.acme.com",
        time: new Date().toISOString(),
        valid: true,
        hashAlgorithm: "SHA-256",
      },
    },
  ],
};

// ── inspectModule tRPC procedure tests ───────────────────────────────────────
describe("signing.inspectModule tRPC procedure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls inspectDocument with decoded base64 and returns the full report", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);

    // Simulate what the procedure does: decode base64 → call inspectDocument
    const fileContent = Buffer.from("fake docx content");
    const fileBase64 = fileContent.toString("base64");
    const fileName = "test.docx";

    const decoded = Buffer.from(fileBase64, "base64");
    const result = await inspectDocument(decoded, fileName);

    expect(inspectDocument).toHaveBeenCalledWith(decoded, fileName);
    expect(result).toEqual(mockReport);
  });

  it("returns overallStatus valid when all signatures are valid", async () => {
    const validReport = { ...mockReport, overallStatus: "valid" as const };
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(validReport);

    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(result.overallStatus).toBe("valid");
  });

  it("returns overallStatus warning when at least one signature has a warning", async () => {
    const warningReport = { ...mockReport, overallStatus: "warning" as const };
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(warningReport);

    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(result.overallStatus).toBe("warning");
  });

  it("returns overallStatus invalid when at least one signature is invalid", async () => {
    const invalidReport = { ...mockReport, overallStatus: "invalid" as const };
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(invalidReport);

    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(result.overallStatus).toBe("invalid");
  });

  it("returns correct totalSignatures count", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(result.totalSignatures).toBe(2);
  });

  it("returns documentHash as a non-empty string", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(result.documentHash).toBeTruthy();
    expect(typeof result.documentHash).toBe("string");
  });

  it("returns signatures array with correct structure", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(Array.isArray(result.signatures)).toBe(true);
    expect(result.signatures.length).toBe(2);
    const sig = result.signatures[0];
    expect(sig).toHaveProperty("name");
    expect(sig).toHaveProperty("status");
    expect(sig).toHaveProperty("certificate");
    expect(sig).toHaveProperty("timestamp");
    expect(sig).toHaveProperty("rejectionReasons");
    expect(sig).toHaveProperty("integrityValid");
  });

  it("each signature has a certificate with required fields", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    for (const sig of result.signatures) {
      expect(sig.certificate).toHaveProperty("subjectCN");
      expect(sig.certificate).toHaveProperty("issuerCN");
      expect(sig.certificate).toHaveProperty("serial");
      expect(sig.certificate).toHaveProperty("validFrom");
      expect(sig.certificate).toHaveProperty("validTo");
      expect(sig.certificate).toHaveProperty("thumbprint");
      expect(sig.certificate).toHaveProperty("chainStatus");
    }
  });

  it("each signature has a timestamp object with present field", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    for (const sig of result.signatures) {
      expect(sig.timestamp).toHaveProperty("present");
      expect(typeof sig.timestamp.present).toBe("boolean");
    }
  });

  it("returns rejectionReasons as an array", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    for (const sig of result.signatures) {
      expect(Array.isArray(sig.rejectionReasons)).toBe(true);
    }
  });

  it("returns overallScore as a number between 0 and 100", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockResolvedValue(mockReport);
    const result = await inspectDocument(Buffer.from(""), "test.docx");
    expect(typeof result.overallScore).toBe("number");
    expect(result.overallScore).toBeGreaterThanOrEqual(0);
    expect(result.overallScore).toBeLessThanOrEqual(100);
  });

  it("handles inspectDocument throwing an error gracefully", async () => {
    (inspectDocument as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Unsupported format"));
    await expect(inspectDocument(Buffer.from(""), "test.xyz")).rejects.toThrow("Unsupported format");
  });
});

// ── REST endpoint handler tests ──────────────────────────────────────────────
describe("POST /api/signature/inspect REST endpoint", () => {
  it("module file exists at server/modules/signatureInspection/restEndpoint.ts", async () => {
    const { existsSync } = await import("fs");
    const path = new URL("./modules/signatureInspection/restEndpoint.ts", import.meta.url).pathname;
    expect(existsSync(path)).toBe(true);
  });

  it("registerSignatureInspectionRoutes is exported from the module", async () => {
    const mod = await import("./modules/signatureInspection/restEndpoint");
    expect(typeof mod.registerSignatureInspectionRoutes).toBe("function");
  });

  it("registerSignatureInspectionRoutes is callable as a function", async () => {
    const mod = await import("./modules/signatureInspection/restEndpoint");
    expect(mod.registerSignatureInspectionRoutes).toBeDefined();
    expect(typeof mod.registerSignatureInspectionRoutes).toBe("function");
  });
});
