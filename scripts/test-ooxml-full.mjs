/**
 * Full end-to-end OOXML sign+verify test using signDocx and verifyDocx.
 * Generates a real RSA P12 cert, signs a minimal DOCX, then verifies it.
 * Run: node scripts/test-ooxml-full.mjs
 */
import { execSync } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import JSZip from 'jszip';

// ── Generate a test P12 using openssl ────────────────────────────────────────
const tmpDir = join(tmpdir(), 'ooxml-test-' + Date.now());
mkdirSync(tmpDir, { recursive: true });
const keyFile  = join(tmpDir, 'key.pem');
const certFile = join(tmpDir, 'cert.pem');
const p12File  = join(tmpDir, 'test.p12');
const p12Pass  = 'testpass123';

console.log('Generating test RSA key and self-signed certificate...');
execSync(`openssl genrsa -out "${keyFile}" 2048 2>/dev/null`);
execSync(`openssl req -new -x509 -key "${keyFile}" -out "${certFile}" -days 365 -subj "/CN=Test Signer/O=Test Org/C=US" 2>/dev/null`);
execSync(`openssl pkcs12 -export -out "${p12File}" -inkey "${keyFile}" -in "${certFile}" -passout pass:${p12Pass} 2>/dev/null`);
const p12Buffer = readFileSync(p12File);
console.log('P12 generated, size:', p12Buffer.length, 'bytes');

// ── Create a minimal DOCX ─────────────────────────────────────────────────────
const zip = new JSZip();
zip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello World - Test Document</w:t></w:r></w:p></w:body></w:document>');
zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
const docxBuffer = await zip.generateAsync({ type: 'nodebuffer' });
console.log('Test DOCX created, size:', docxBuffer.length, 'bytes');

// ── Import signDocx and verifyDocx ────────────────────────────────────────────
// We need to transpile the TS file first
const { signDocx, verifyDocx } = await import('../server/ooxmlSigningService.js').catch(async () => {
  // Try via tsx
  console.log('Direct import failed, using tsx...');
  return null;
});

if (!signDocx) {
  console.log('Cannot import directly. Using a subprocess approach...');
  // Write a small wrapper
  const wrapperCode = `
import { signDocx, verifyDocx } from './server/ooxmlSigningService.js';
import { readFileSync, writeFileSync } from 'fs';
const p12 = readFileSync('${p12File}');
const docx = readFileSync('${join(tmpDir, 'test.docx')}');
writeFileSync('${join(tmpDir, 'test.docx')}', docx);
const result = await signDocx({ docxBuffer: docx, p12Buffer: p12, p12Password: '${p12Pass}', signerName: 'Test Signer' });
writeFileSync('${join(tmpDir, 'signed.docx')}', result.signedDocx);
console.log(JSON.stringify({ signerName: result.signerName, certSerial: result.certSerial }));
const vResult = await verifyDocx(result.signedDocx);
console.log(JSON.stringify(vResult));
`;
  writeFileSync(join(tmpDir, 'test.docx'), docxBuffer);
  writeFileSync(join(tmpDir, 'wrapper.mjs'), wrapperCode);
  try {
    const out = execSync(`cd /home/ubuntu/esign-system && node --loader tsx/esm ${join(tmpDir, 'wrapper.mjs')} 2>&1`, { encoding: 'utf-8', timeout: 30000 });
    console.log('Output:', out);
  } catch (e) {
    console.error('Error:', e.stdout, e.stderr);
  }
  process.exit(0);
}

// ── Sign ──────────────────────────────────────────────────────────────────────
console.log('\n=== SIGNING ===');
let signResult;
try {
  signResult = await signDocx({ docxBuffer, p12Buffer, p12Password: p12Pass, signerName: 'Test Signer' });
  console.log('Sign result:', { signerName: signResult.signerName, certSerial: signResult.certSerial, certSubject: signResult.certSubject });
  writeFileSync(join(tmpDir, 'signed.docx'), signResult.signedDocx);
  console.log('Signed DOCX written to:', join(tmpDir, 'signed.docx'));
} catch (e) {
  console.error('SIGN ERROR:', e.message);
  process.exit(1);
}

// ── Verify ────────────────────────────────────────────────────────────────────
console.log('\n=== VERIFICATION ===');
try {
  const verResult = await verifyDocx(signResult.signedDocx);
  console.log('Verify result:', JSON.stringify(verResult, null, 2));
  if (verResult.integrityOk) {
    console.log('\n✅ SUCCESS: Signature verified correctly!');
  } else {
    console.log('\n❌ FAILURE: Signature verification failed. Errors:', verResult.errors);
    // Debug: dump the SignedInfo from the signed file
    const signedZip = await JSZip.loadAsync(signResult.signedDocx);
    const sigXml = await signedZip.files['_xmlsignatures/sig1.xml'].async('string');
    const siMatch = sigXml.match(/<SignedInfo[\s\S]*?<\/SignedInfo>/);
    if (siMatch) {
      console.log('\nExtracted SignedInfo (first 200 chars):', siMatch[0].substring(0, 200));
    }
    const svMatch = sigXml.match(/<SignatureValue[^>]*>([^<]+)<\/SignatureValue>/);
    if (svMatch) {
      console.log('SignatureValue (first 40):', svMatch[1].substring(0, 40));
    }
  }
} catch (e) {
  console.error('VERIFY ERROR:', e.message);
}
