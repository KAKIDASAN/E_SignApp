/**
 * Test OOXML signing with a real-world DOCX file (proper Word structure)
 * Creates a proper DOCX with styles, themes, and fonts, then signs it
 */
import * as fs from "fs";
import * as crypto from "crypto";
import JSZip from "jszip";
import forge from "node-forge";
import { signDocx, verifyDocx } from "./ooxmlSigningService.js";

// Create a proper DOCX file with all required parts
async function createProperDocx(): Promise<Buffer> {
  const zip = new JSZip();
  
  // [Content_Types].xml
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`);
  
  // _rels/.rels
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`);
  
  // word/document.xml
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:cx="http://schemas.microsoft.com/office/drawing/2014/chartex" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:aink="http://schemas.microsoft.com/office/drawing/2016/ink" xmlns:am3d="http://schemas.microsoft.com/office/drawing/2017/model3d" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:oel="http://schemas.microsoft.com/office/2019/extlst" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:w16cex="http://schemas.microsoft.com/office/word/2018/wordml/cex" xmlns:w16cid="http://schemas.microsoft.com/office/word/2016/wordml/cid" xmlns:w16="http://schemas.microsoft.com/office/word/2018/wordml" xmlns:w16sdtdh="http://schemas.microsoft.com/office/word/2020/wordml/sdtdatahash" xmlns:w16se="http://schemas.microsoft.com/office/word/2015/wordml/symex" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" mc:Ignorable="w14 w15 w16se w16cid w16 w16cex w16sdtdh wp14">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Power International Holding</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>This document has been digitally signed using the PIH E-Signature System.</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Document Reference: PIH-2026-001</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Date: 2026-03-23</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`);
  
  // word/_rels/document.xml.rels
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`);
  
  // word/styles.xml (minimal)
  zip.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorEastAsia" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/>
        <w:sz w:val="24"/>
        <w:szCs w:val="24"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="32"/>
    </w:rPr>
  </w:style>
</w:styles>`);
  
  // word/settings.xml
  zip.file("word/settings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:defaultTabStop w:val="720"/>
  <w:displayBackgroundShape/>
</w:settings>`);
  
  // docProps/core.xml
  zip.file("docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>PIH Test Document</dc:title>
  <dc:creator>Power International Holding</dc:creator>
  <cp:lastModifiedBy>PIH E-Sign System</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">2026-03-23T00:00:00Z</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">2026-03-23T00:00:00Z</dcterms:modified>
</cp:coreProperties>`);
  
  // docProps/app.xml
  zip.file("docProps/app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Microsoft Office Word</Application>
  <DocSecurity>0</DocSecurity>
  <ScaleCrop>false</ScaleCrop>
  <Company>Power International Holding</Company>
  <LinksUpToDate>false</LinksUpToDate>
  <CharactersWithSpaces>200</CharactersWithSpaces>
  <SharedDoc>false</SharedDoc>
  <HyperlinksChanged>false</HyperlinksChanged>
  <AppVersion>16.0000</AppVersion>
</Properties>`);
  
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// Generate a test certificate
function generateTestCert() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = Date.now().toString(16);
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000);
  const attrs = [
    { name: "commonName", value: "Ahmed Al-Rashidi" },
    { name: "organizationName", value: "Power International Holding" },
    { name: "organizationalUnitName", value: "Finance" },
    { shortName: "C", value: "QA" },
    { name: "localityName", value: "Lusail City" },
    { name: "stateOrProvinceName", value: "Qatar" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert, privateKey: keys.privateKey };
}

console.log("Creating proper DOCX...");
const docxBuf = await createProperDocx();
fs.writeFileSync("/tmp/test-proper-original.docx", docxBuf);
console.log("Original DOCX size:", docxBuf.length);

console.log("Generating test certificate...");
const { cert, privateKey } = generateTestCert();
const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privateKey, [cert], "test123", { algorithm: "3des" });
const p12Buf = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), "binary");

console.log("Signing DOCX...");
const result = await signDocx({
  docxBuffer: docxBuf,
  p12Buffer: p12Buf,
  p12Password: "test123",
  signerName: "Ahmed Al-Rashidi",
  signerEmail: "ahmed.rashidi@powerholding.com",
  signerTitle: "Finance Manager",
  signerOrganization: "Power International Holding",
  commitmentType: "Approved this document",
  signerLocation: "Lusail City, Qatar",
  tsaUrl: "https://freetsa.org/tsr",
});

fs.writeFileSync("/tmp/test-proper-signed.docx", result.signedDocx);
console.log("Signed DOCX size:", result.signedDocx.length);
console.log("Signer:", result.signerName);
console.log("Timestamped:", result.timestamped);
console.log("Cert subject:", result.certSubject);

// Verify the signed DOCX
console.log("\nVerifying signed DOCX...");
const verifyResult = await verifyDocx(result.signedDocx);
console.log("Valid:", verifyResult.valid);
console.log("Integrity OK:", verifyResult.integrityOk);
console.log("Signer name:", verifyResult.signerName);
console.log("Signing time:", verifyResult.signingTime);
console.log("Timestamp present:", verifyResult.timestampPresent);
console.log("Timestamp time:", verifyResult.timestampTime);
console.log("XAdES level:", verifyResult.xadesLevel);
console.log("Errors:", verifyResult.errors);

// Check ZIP integrity
const signedZip = await JSZip.loadAsync(result.signedDocx);
const files = Object.keys(signedZip.files);
console.log("\nSigned DOCX files:", files);
console.log("Has sig1.xml:", files.includes("_xmlsignatures/sig1.xml"));
console.log("Has origin.sigs:", files.includes("_xmlsignatures/origin.sigs"));

if (verifyResult.valid && verifyResult.integrityOk) {
  console.log("\n✓ SIGNATURE IS VALID - Word should show this as a valid signature");
} else {
  console.log("\n✗ SIGNATURE INVALID");
  console.log("Errors:", verifyResult.errors);
}
