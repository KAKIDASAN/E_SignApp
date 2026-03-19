/**
 * Diagnostic: generate a signed DOCX and dump the sig1.xml + ZIP structure
 * Run: npx tsx server/word-diag.ts
 */
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import forgeLib from "node-forge";
const forge = forgeLib;
import { signDocx } from "./ooxmlSigningService.js";

async function createMinimalDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Test Document</w:t></w:r></w:p></w:body>
</w:document>`);
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function generateTestCert(): Promise<{ p12Buffer: Buffer; p12Password: string }> {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const attrs = [{ name: "commonName", value: "Word Test Signer" }, { name: "organizationName", value: "Test Org" }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12Password = "test";
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], p12Password, { algorithm: "3des" });
  const p12Buffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), "binary");
  return { p12Buffer, p12Password };
}

async function main() {
  console.log("=== Word Signature Diagnostic ===\n");
  const docxBuffer = await createMinimalDocx();
  const { p12Buffer, p12Password } = await generateTestCert();

  const result = await signDocx({
    docxBuffer,
    p12Buffer,
    p12Password,
    commitmentType: "Approved",
    signerName: "Word Test Signer",
    // No tsaUrl — skip TSA for faster diagnosis
  });

  // Save the signed DOCX
  const outPath = "/tmp/word-test-signed.docx";
  fs.writeFileSync(outPath, result.signedDocx);
  console.log(`Signed DOCX saved to: ${outPath}`);
  console.log(`Timestamped: ${result.timestamped}\n`);

  // Inspect ZIP structure
  const zip = await JSZip.loadAsync(result.signedDocx);
  const files = Object.keys(zip.files).sort();
  console.log("=== ZIP Contents ===");
  for (const f of files) {
    const isDir = zip.files[f].dir;
    console.log(`  ${isDir ? "[DIR]" : "     "} ${f}`);
  }

  // Dump key files
  const keyFiles = [
    "[Content_Types].xml",
    "_rels/.rels",
    "_xmlsignatures/_rels/.rels",
    "_xmlsignatures/sig1.xml",
  ];

  for (const f of keyFiles) {
    if (zip.files[f]) {
      const content = await zip.files[f].async("string");
      console.log(`\n=== ${f} ===`);
      console.log(content.substring(0, 3000));
      if (content.length > 3000) console.log("... [truncated]");
    } else {
      console.log(`\n=== ${f} === [NOT FOUND]`);
    }
  }
}

main().catch(err => { console.error(err); process.exit(1); });
