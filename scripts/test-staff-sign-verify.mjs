/**
 * Test: sign a DOCX with a real seeded staff member's P12 and verify it.
 * Run: npx tsx scripts/test-staff-sign-verify.mjs
 */
import { getDb } from '../server/db.js';
import { staffMembers } from '../drizzle/schema.js';
import { decryptPrivateKey } from '../server/keyVaultService.js';
import { signDocx, verifyDocx } from '../server/ooxmlSigningService.js';
import forgeLib from 'node-forge';
import JSZip from 'jszip';
import { writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const forge = forgeLib;

// ── Get a real staff member from the DB ───────────────────────────────────────
const db = await getDb();
const staff = await db.select().from(staffMembers).limit(1);
if (!staff.length) { console.error('No staff members found'); process.exit(1); }
const s = staff[0];
console.log('Staff member:', s.fullName, '|', s.department);
console.log('certificatePem prefix:', s.certificatePem ? s.certificatePem.substring(0, 40) : 'NULL');
console.log('encryptedPrivateKey prefix:', s.encryptedPrivateKey ? s.encryptedPrivateKey.substring(0, 30) : 'NULL');

// ── Decrypt private key ───────────────────────────────────────────────────────
let privKeyPem;
try {
  privKeyPem = decryptPrivateKey(s.encryptedPrivateKey);
  console.log('Decrypted key prefix:', privKeyPem.substring(0, 40));
} catch (e) {
  console.error('decryptPrivateKey failed:', e.message);
  process.exit(1);
}

// ── Build P12 from PEM cert + decrypted private key ───────────────────────────
let p12Buffer;
try {
  const privKey = forge.pki.privateKeyFromPem(privKeyPem);
  const cert = forge.pki.certificateFromPem(s.certificatePem);
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privKey, [cert], 'test-pass', { algorithm: '3des' });
  p12Buffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
  console.log('P12 built, size:', p12Buffer.length);
} catch (e) {
  console.error('P12 build failed:', e.message);
  process.exit(1);
}

// ── Create a minimal DOCX ─────────────────────────────────────────────────────
const zip = new JSZip();
zip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Test document for signing</w:t></w:r></w:p></w:body></w:document>');
zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
const docxBuffer = await zip.generateAsync({ type: 'nodebuffer' });
console.log('\nTest DOCX created, size:', docxBuffer.length);

// ── Sign ──────────────────────────────────────────────────────────────────────
console.log('\n=== SIGNING ===');
let signResult;
try {
  signResult = await signDocx({ docxBuffer, p12Buffer, p12Password: 'test-pass', signerName: s.fullName });
  console.log('Sign result:', { signerName: signResult.signerName, certSerial: signResult.certSerial });
  const outPath = join(tmpdir(), `staff-signed-${Date.now()}.docx`);
  writeFileSync(outPath, signResult.signedDocx);
  console.log('Signed DOCX written to:', outPath);
} catch (e) {
  console.error('SIGN ERROR:', e.message);
  process.exit(1);
}

// ── Verify immediately (same buffer) ─────────────────────────────────────────
console.log('\n=== VERIFY (same buffer) ===');
const verResult1 = await verifyDocx(signResult.signedDocx);
console.log('integrityOk:', verResult1.integrityOk, '| valid:', verResult1.valid);
if (!verResult1.integrityOk) {
  console.error('ERRORS:', verResult1.errors);
  const signedZip = await JSZip.loadAsync(signResult.signedDocx);
  const sigXml = await signedZip.files['_xmlsignatures/sig1.xml'].async('string');
  const siMatch = sigXml.match(/<SignedInfo[\s\S]*?<\/SignedInfo>/);
  if (siMatch) console.log('SignedInfo (first 300):', siMatch[0].substring(0, 300));
}

// ── Simulate base64 round-trip (like frontend upload) ────────────────────────
console.log('\n=== VERIFY (after base64 round-trip) ===');
const b64 = signResult.signedDocx.toString('base64');
const roundTripped = Buffer.from(b64, 'base64');
const verResult2 = await verifyDocx(roundTripped);
console.log('integrityOk:', verResult2.integrityOk, '| valid:', verResult2.valid);
if (!verResult2.integrityOk) console.error('ERRORS:', verResult2.errors);

console.log('\n=== SUMMARY ===');
if (verResult1.integrityOk && verResult2.integrityOk) {
  console.log('✅ Both verifications PASSED.');
} else {
  console.log('❌ Verification FAILED. Bug is in the sign/verify pipeline.');
}
process.exit(0);
