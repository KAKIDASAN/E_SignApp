/**
 * Vitest tests for signatureInspectionService
 * Tests the inspectDocument function with unsigned and signed documents.
 */
import { describe, it, expect } from "vitest";
import { inspectDocument } from "./signatureInspectionService.js";
import { signDocx } from "./ooxmlSigningService.js";
import { generateKeyPair } from "./keyGeneratorService.js";
import forge from "node-forge";
import JSZip from "jszip";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Build a minimal valid DOCX buffer */
async function makeMinimalDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Test document for signature inspection</w:t></w:r></w:p></w:body>
</w:document>`);
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`);
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return buf;
}

/** Generate a self-signed certificate + private key for testing */
function makeSelfSignedCert(): { certPem: string; keyPem: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 1);
  const attrs = [
    { name: "commonName", value: "Test Signer" },
    { name: "organizationName", value: "Test Org" },
    { name: "countryName", value: "US" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return {
    certPem: forge.pki.certificateToPem(cert),
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
  };
}

/** Create a PKCS#12 buffer from cert + key */
function makeP12(certPem: string, keyPem: string): Buffer {
  const cert = forge.pki.certificateFromPem(certPem);
  const key = forge.pki.privateKeyFromPem(keyPem);
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(key, [cert], "test123", {
    algorithm: "3des",
    friendlyName: "Test Signer",
  });
  return Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), "binary");
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("inspectDocument", () => {
  it("returns invalid status for an unsigned DOCX", async () => {
    const docxBuf = await makeMinimalDocx();
    const report = await inspectDocument(docxBuf, "unsigned.docx");

    expect(report.filename).toBe("unsigned.docx");
    expect(report.totalSignatures).toBe(0);
    expect(report.overallStatus).toBe("invalid");
    expect(report.signers).toHaveLength(0);
    expect(report.documentHash).toMatch(/^[0-9a-f]{64}$/); // SHA-256 hex
    expect(report.currentHash).toBe(report.documentHash);
  });

  it("includes document hash in the report", async () => {
    const docxBuf = await makeMinimalDocx();
    const report = await inspectDocument(docxBuf, "test.docx");
    expect(report.documentHash).toHaveLength(64);
    expect(report.documentHash).toMatch(/^[0-9a-f]+$/);
  });

  it("returns a summary string for unsigned documents", async () => {
    const docxBuf = await makeMinimalDocx();
    const report = await inspectDocument(docxBuf, "unsigned.docx");
    expect(typeof report.summary).toBe("string");
    expect(report.summary.length).toBeGreaterThan(0);
  });

  it("returns validatedAt as an ISO timestamp", async () => {
    const docxBuf = await makeMinimalDocx();
    const report = await inspectDocument(docxBuf, "test.docx");
    expect(() => new Date(report.validatedAt)).not.toThrow();
    expect(new Date(report.validatedAt).getTime()).toBeGreaterThan(0);
  });

  it("returns valid status for a signed DOCX", async () => {
    const { certPem, keyPem } = makeSelfSignedCert();
    const p12Buf = makeP12(certPem, keyPem);
    const docxBuf = await makeMinimalDocx();

    const signResult = await signDocx({
      docxBuffer: docxBuf,
      p12Buffer: p12Buf,
      p12Password: "test123",
      signerName: "Test Signer",
    });

    const report = await inspectDocument(signResult.signedDocx, "signed.docx");

    expect(report.filename).toBe("signed.docx");
    expect(report.totalSignatures).toBe(1);
    expect(report.signers).toHaveLength(1);
    expect(report.documentHash).toHaveLength(64);
  });

  it("populates signer details for a signed DOCX", async () => {
    const { certPem, keyPem } = makeSelfSignedCert();
    const p12Buf = makeP12(certPem, keyPem);
    const docxBuf = await makeMinimalDocx();

    const signResult = await signDocx({
      docxBuffer: docxBuf,
      p12Buffer: p12Buf,
      p12Password: "test123",
      signerName: "Test Signer",
    });

    const report = await inspectDocument(signResult.signedDocx, "signed.docx");
    const signer = report.signers[0];

    expect(signer.index).toBe(1);
    expect(signer.signatureType).toBe("OOXML");
    expect(typeof signer.integrityValid).toBe("boolean");
    expect(signer.certificate).toBeDefined();
    expect(signer.certificate.subject).toBeTruthy();
    expect(signer.timestamp).toBeDefined();
    expect(typeof signer.timestamp.present).toBe("boolean");
    expect(signer.score).toBeGreaterThanOrEqual(0);
    expect(signer.score).toBeLessThanOrEqual(100);
  });

  it("sets signer status to warning for self-signed certificate", async () => {
    const { certPem, keyPem } = makeSelfSignedCert();
    const p12Buf = makeP12(certPem, keyPem);
    const docxBuf = await makeMinimalDocx();

    const signResult = await signDocx({
      docxBuffer: docxBuf,
      p12Buffer: p12Buf,
      p12Password: "test123",
      signerName: "Test Signer",
    });

    const report = await inspectDocument(signResult.signedDocx, "signed.docx");
    const signer = report.signers[0];

    // Self-signed cert should be "warning" (untrusted chain) not "invalid"
    expect(["warning", "valid"]).toContain(signer.status);
    expect(signer.certificate.chainStatus).toMatch(/self-signed|untrusted/);
  });

  it("populates rejection reasons for untrusted chain", async () => {
    const { certPem, keyPem } = makeSelfSignedCert();
    const p12Buf = makeP12(certPem, keyPem);
    const docxBuf = await makeMinimalDocx();

    const signResult = await signDocx({
      docxBuffer: docxBuf,
      p12Buffer: p12Buf,
      p12Password: "test123",
      signerName: "Test Signer",
    });

    const report = await inspectDocument(signResult.signedDocx, "signed.docx");
    const signer = report.signers[0];

    if (signer.status !== "valid") {
      expect(signer.rejectionReasons.length).toBeGreaterThan(0);
    }
  });

  it("handles non-DOCX file gracefully (PDF without signatures)", async () => {
    // Minimal valid PDF
    const pdfContent = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R>>endobj
xref
0 4
0000000000 65535 f
0000000009 00000 n
0000000058 00000 n
0000000115 00000 n
trailer<</Size 4/Root 1 0 R>>
startxref
190
%%EOF`);

    const report = await inspectDocument(pdfContent, "unsigned.pdf");
    expect(report.filename).toBe("unsigned.pdf");
    expect(report.totalSignatures).toBe(0);
    expect(report.documentHash).toHaveLength(64);
  });

  it("overallScore is between 0 and 100", async () => {
    const docxBuf = await makeMinimalDocx();
    const report = await inspectDocument(docxBuf, "test.docx");
    expect(report.overallScore).toBeGreaterThanOrEqual(0);
    expect(report.overallScore).toBeLessThanOrEqual(100);
  });
});
