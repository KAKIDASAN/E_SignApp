/**
 * Deep verification of OOXML signature structure
 * Tests all digest values to find where the signature breaks
 */
import * as fs from "fs";
import * as crypto from "crypto";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { C14nCanonicalization } from "xml-crypto";

const sigFile = "/tmp/test-signed.docx";
const buf = fs.readFileSync(sigFile);
const zip = await JSZip.loadAsync(buf);

// Read sig1.xml
const sigXml = await zip.files["_xmlsignatures/sig1.xml"].async("string");
const doc = new DOMParser().parseFromString(sigXml, "text/xml");

// Helper: C14N canonicalize
function c14n(xml: string): Buffer {
  try {
    const d = new DOMParser().parseFromString(xml, "text/xml");
    const c = new C14nCanonicalization();
    return Buffer.from(c.process(d.documentElement, {}), "utf-8");
  } catch (e) {
    console.error("C14N error:", e);
    return Buffer.from(xml, "utf-8");
  }
}

function sha256b64(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("base64");
}

// Get all elements by tag
function getElements(doc: any, ns: string, local: string): any[] {
  const result: any[] = [];
  function walk(node: any) {
    if (!node) return;
    if (node.nodeType === 1) {
      const ln = node.localName || node.nodeName?.split(":").pop();
      const nsu = node.namespaceURI;
      if (ln === local && (!ns || nsu === ns)) result.push(node);
      if (node.childNodes) {
        for (let i = 0; i < node.childNodes.length; i++) walk(node.childNodes[i]);
      }
    }
  }
  if (doc && doc.documentElement) walk(doc.documentElement);
  else if (doc) walk(doc);
  return result;
}

function getTextContent(node: any): string {
  let text = "";
  for (let i = 0; i < node.childNodes.length; i++) {
    const c = node.childNodes[i];
    if (c.nodeType === 3) text += c.nodeValue;
    else text += getTextContent(c);
  }
  return text;
}

function nodeToString(node: any): string {
  // Serialize node back to string
  if (node.toString) return node.toString();
  return "";
}

console.log("=== OOXML Signature Deep Verification ===\n");

// 1. Check SignedInfo references
const signedInfoEls = getElements(doc, "http://www.w3.org/2000/09/xmldsig#", "SignedInfo");
console.log("SignedInfo found:", signedInfoEls.length > 0);

// 2. Get all Object elements
const objectEls = getElements(doc, "http://www.w3.org/2000/09/xmldsig#", "Object");
console.log("Object elements:", objectEls.length);
for (const obj of objectEls) {
  const id = obj.getAttribute("Id");
  console.log(`  Object Id="${id}"`);
}

// 3. Verify each Reference in SignedInfo
const refs = getElements(signedInfoEls[0], "http://www.w3.org/2000/09/xmldsig#", "Reference");
console.log("\n=== SignedInfo References ===");
for (const ref of refs) {
  const uri = ref.getAttribute("URI");
  const type = ref.getAttribute("Type");
  const digestValueEl = getElements(ref, "http://www.w3.org/2000/09/xmldsig#", "DigestValue")[0];
  const expectedDigest = getTextContent(digestValueEl).trim();
  console.log(`\nReference URI="${uri}"`);
  console.log(`  Type: ${type}`);
  console.log(`  Expected digest: ${expectedDigest}`);
  
  if (uri.startsWith("#")) {
    // Find the referenced Object element
    const id = uri.slice(1);
    let targetEl: any = null;
    for (const obj of objectEls) {
      if (obj.getAttribute("Id") === id) { targetEl = obj; break; }
    }
    // Also check SignedProperties
    const spEls = getElements(doc, "http://uri.etsi.org/01903/v1.3.2#", "SignedProperties");
    for (const sp of spEls) {
      if (sp.getAttribute("Id") === id) { targetEl = sp; break; }
    }
    
    if (!targetEl) {
      console.log(`  ERROR: Target element #${id} not found!`);
      continue;
    }
    
    // Compute C14N digest of the target element
    const c = new C14nCanonicalization();
    const canonical = c.process(targetEl, {});
    const actualDigest = sha256b64(Buffer.from(canonical, "utf-8"));
    console.log(`  Actual digest:   ${actualDigest}`);
    console.log(`  MATCH: ${actualDigest === expectedDigest ? "✓ YES" : "✗ NO"}`);
    
    if (actualDigest !== expectedDigest) {
      console.log(`  Canonical bytes (first 200): ${canonical.slice(0, 200)}`);
    }
  }
}

// 4. Verify Manifest references (inside idPackageObject)
console.log("\n=== Manifest References ===");
const manifestEls = getElements(doc, "http://www.w3.org/2000/09/xmldsig#", "Manifest");
if (manifestEls.length > 0) {
  const manifestRefs = getElements(manifestEls[0], "http://www.w3.org/2000/09/xmldsig#", "Reference");
  for (const ref of manifestRefs) {
    const uri = ref.getAttribute("URI");
    const digestValueEl = getElements(ref, "http://www.w3.org/2000/09/xmldsig#", "DigestValue")[0];
    const expectedDigest = getTextContent(digestValueEl).trim();
    
    // Parse the URI to get the part name
    const urlParts = uri.split("?");
    const partPath = urlParts[0].replace(/^\//, "");
    const ctParam = urlParts[1] || "";
    
    console.log(`\n  Part: ${partPath}`);
    
    if (!zip.files[partPath]) {
      console.log(`  ERROR: Part not found in ZIP!`);
      continue;
    }
    
    const rawBytes = await zip.files[partPath].async("nodebuffer");
    let digestBytes: Buffer;
    
    const transforms = getElements(ref, "http://www.w3.org/2000/09/xmldsig#", "Transform");
    const hasRelTransform = transforms.some((t: any) => 
      t.getAttribute("Algorithm") === "http://schemas.openxmlformats.org/package/2006/RelationshipTransform"
    );
    const hasC14N = transforms.some((t: any) => 
      t.getAttribute("Algorithm") === "http://www.w3.org/TR/2001/REC-xml-c14n-20010315"
    );
    
    if (hasRelTransform) {
      // Apply relationship transform: remove digital-signature relationships
      let relsXml = rawBytes.toString("utf-8");
      // Parse and filter
      const relsDoc = new DOMParser().parseFromString(relsXml, "text/xml");
      const relEls = getElements(relsDoc, "http://schemas.openxmlformats.org/package/2006/relationships", "Relationship");
      const sigTypes = [
        "http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/origin",
        "http://schemas.openxmlformats.org/package/2006/relationships/digital-signature/signature",
      ];
      // Rebuild without sig relationships
      const filtered = relEls.filter((r: any) => !sigTypes.includes(r.getAttribute("Type")));
      const filteredXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${filtered.map((r: any) => {
        const id = r.getAttribute("Id");
        const type = r.getAttribute("Type");
        const target = r.getAttribute("Target");
        const mode = r.getAttribute("TargetMode");
        return `<Relationship Id="${id}" Type="${type}" Target="${target}"${mode ? ` TargetMode="${mode}"` : ""}/>`;
      }).join("")}</Relationships>`;
      digestBytes = c14n(filteredXml);
    } else if (hasC14N) {
      digestBytes = c14n(rawBytes.toString("utf-8"));
    } else {
      digestBytes = rawBytes;
    }
    
    const actualDigest = sha256b64(digestBytes);
    console.log(`  Expected: ${expectedDigest}`);
    console.log(`  Actual:   ${actualDigest}`);
    console.log(`  MATCH: ${actualDigest === expectedDigest ? "✓ YES" : "✗ NO"}`);
  }
}

console.log("\n=== Done ===");
