/**
 * Round-trip test: sign a minimal DOCX and verify it.
 * Run: node scripts/test-ooxml-roundtrip.mjs
 */
import { createHash, createSign, createVerify, generateKeyPairSync } from 'crypto';
import JSZip from 'jszip';

// ── Helpers ──────────────────────────────────────────────────────────────────
function sha256b64(data) {
  return createHash('sha256').update(data).digest('base64');
}

function canonicalize(xmlStr) {
  // Strip XML declaration, normalize line endings
  return xmlStr.replace(/^<\?xml[^?]*\?>\s*/i, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

// ── Generate a test RSA key pair ─────────────────────────────────────────────
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

// ── Create a minimal DOCX ZIP ─────────────────────────────────────────────────
const zip = new JSZip();
zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>');
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
const docxBuf = await zip.generateAsync({ type: 'nodebuffer' });

// ── Sign ──────────────────────────────────────────────────────────────────────
const NS_XMLDSIG = 'http://www.w3.org/2000/09/xmldsig#';
const NS_SHA256  = 'http://www.w3.org/2001/04/xmlenc#sha256';
const NS_RSA_SHA256 = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
const NS_C14N    = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

// Build SignedInfo with explicit xmlns
const signedInfoXml = `<SignedInfo xmlns="${NS_XMLDSIG}"><CanonicalizationMethod Algorithm="${NS_C14N}"/><SignatureMethod Algorithm="${NS_RSA_SHA256}"/><Reference URI="/word/document.xml?ContentType=application%2Fxml"><DigestMethod Algorithm="${NS_SHA256}"/><DigestValue>${sha256b64(canonicalize('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>'))}</DigestValue></Reference></SignedInfo>`;

const signedInfoC14n = canonicalize(signedInfoXml);
const signer = createSign('RSA-SHA256');
signer.update(signedInfoC14n);
const sigB64 = signer.sign(privateKey, 'base64');

// Assemble full signature XML (SignedInfo has xmlns on it, Signature also has xmlns)
const fullSigXml = `<?xml version="1.0" encoding="UTF-8"?><Signature Id="idPackageSignature" xmlns="${NS_XMLDSIG}">${signedInfoXml}<SignatureValue>${sigB64}</SignatureValue></Signature>`;

console.log('\n=== SIGNING ===');
console.log('signedInfoXml starts with:', signedInfoXml.substring(0, 80));
console.log('C14N of signedInfoXml (first 80):', signedInfoC14n.substring(0, 80));
console.log('Signature (first 40):', sigB64.substring(0, 40));

// ── Verify ────────────────────────────────────────────────────────────────────
console.log('\n=== VERIFICATION ===');

// Method A: Extract SignedInfo with regex (current broken approach)
const siMatchA = fullSigXml.match(/<SignedInfo[\s\S]*?<\/SignedInfo>/);
const extractedA = siMatchA[0];
const c14nA = canonicalize(extractedA);
console.log('Method A (regex extract) starts with:', extractedA.substring(0, 80));
console.log('C14N of Method A (first 80):', c14nA.substring(0, 80));
const verA = createVerify('RSA-SHA256');
verA.update(c14nA);
const okA = verA.verify(publicKey, sigB64, 'base64');
console.log('Method A verify result:', okA, '(expected: true if xmlns matches)');

// Method B: Ensure xmlns is present (fix approach)
let extractedB = extractedA;
if (!extractedB.includes('xmlns=')) {
  extractedB = extractedB.replace('<SignedInfo', `<SignedInfo xmlns="${NS_XMLDSIG}"`);
}
const c14nB = canonicalize(extractedB);
console.log('\nMethod B (ensure xmlns) starts with:', extractedB.substring(0, 80));
console.log('C14N of Method B (first 80):', c14nB.substring(0, 80));
const verB = createVerify('RSA-SHA256');
verB.update(c14nB);
const okB = verB.verify(publicKey, sigB64, 'base64');
console.log('Method B verify result:', okB, '(expected: true)');

// Method C: Use the original signedInfoXml directly (sanity check)
const c14nC = canonicalize(signedInfoXml);
const verC = createVerify('RSA-SHA256');
verC.update(c14nC);
const okC = verC.verify(publicKey, sigB64, 'base64');
console.log('\nMethod C (original signedInfoXml) verify result:', okC, '(expected: true)');

console.log('\n=== CONCLUSION ===');
if (!okA && okB && okC) {
  console.log('CONFIRMED: Bug is namespace inheritance. Method B (add xmlns if missing) is the fix.');
} else if (okA && okB && okC) {
  console.log('All methods pass — namespace is already present in extracted SignedInfo.');
} else {
  console.log('Unexpected results — deeper investigation needed.');
}
