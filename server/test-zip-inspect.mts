import { signDocx } from './ooxmlSigningService.js';
import { generateSelfSignedCert } from './cryptoEngine.js';
import forge from 'node-forge';
import * as fs from 'fs';
import JSZip from 'jszip';
import { execSync } from 'child_process';

async function main() {
  // Create a minimal valid DOCX
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Test document</w:t></w:r></w:p></w:body>
</w:document>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`);
  zip.file('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
</w:settings>`);
  zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:creator>Test</dc:creator>
</cp:coreProperties>`);
  zip.file('docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Test</Application>
</Properties>`);
  
  const docxBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  
  // Save original for comparison
  fs.writeFileSync('/tmp/test-original.docx', docxBuf);
  console.log('Original DOCX ZIP test:');
  try { execSync('unzip -t /tmp/test-original.docx 2>&1', { stdio: 'inherit' }); } catch(e) {}
  
  // Generate a test cert
  const certResult = await generateSelfSignedCert({
    commonName: 'Test User',
    organization: 'Power International Holding',
    country: 'QA',
    validityDays: 365
  });
  
  console.log('Cert result keys:', Object.keys(certResult));
  
  // Build P12 - try both field names
  const privKeyPem = (certResult as any).privateKeyPem || (certResult as any).privateKey;
  const certPem = (certResult as any).certPem || (certResult as any).certificatePem || (certResult as any).certificate || (certResult as any).selfSignedCert;
  console.log('privKeyPem starts:', privKeyPem?.substring(0, 40));
  console.log('certPem starts:', certPem?.substring(0, 40));
  
  const privKey = forge.pki.privateKeyFromPem(privKeyPem);
  const cert = forge.pki.certificateFromPem(certPem);
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privKey, [cert], 'test123', { algorithm: '3des' });
  const p12Buf = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
  
  console.log('\nSigning DOCX...');
  try {
    const result = await signDocx({
      docxBuffer: docxBuf,
      p12Buffer: p12Buf,
      p12Password: 'test123',
      signerName: 'Test User',
      signerEmail: 'test@powerholding.com',
      signerTitle: 'Engineer',
      signerOrganization: 'Power International Holding',
      commitmentType: 'Test signing',
      signerLocation: 'Lusail City'
    });
    const signed = result.signedDocx;
    
    fs.writeFileSync('/tmp/test-signed.docx', signed);
    console.log('Signed DOCX written, size:', signed.length);
    
    console.log('\nSigned DOCX ZIP test:');
    try { execSync('unzip -t /tmp/test-signed.docx 2>&1', { stdio: 'inherit' }); } catch(e) {}
    
    console.log('\nSigned DOCX file list:');
    try { execSync('unzip -l /tmp/test-signed.docx 2>&1', { stdio: 'inherit' }); } catch(e) {}
    
    // Check [Content_Types].xml
    console.log('\n[Content_Types].xml content:');
    try { execSync('unzip -p /tmp/test-signed.docx "[Content_Types].xml" 2>&1', { stdio: 'inherit' }); } catch(e) {}
    
    // Check _rels/.rels
    console.log('\n_rels/.rels content:');
    try { execSync('unzip -p /tmp/test-signed.docx "_rels/.rels" 2>&1', { stdio: 'inherit' }); } catch(e) {}
    
  } catch(err: any) {
    console.error('Signing failed:', err.message);
    console.error(err.stack);
  }
}

main().catch(console.error);
