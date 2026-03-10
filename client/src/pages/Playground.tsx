import { useState, useEffect, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import {
  Key, Shield, FileText, Send, CheckCircle, XCircle,
  ChevronRight, RotateCcw, Info, User, Bot, Lock,
  Hash, Award, ArrowRight, Eye, Loader2, Play,
  AlertCircle, Clock, Fingerprint, ShieldCheck, ChevronDown, ChevronUp,
  Download, Terminal, Upload, FileCheck, FileX, Search
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
type StepStatus = "idle" | "running" | "done" | "error";

interface Step {
  id: number;
  agent: "shahul" | "risho" | "system";
  icon: React.ReactNode;
  title: string;
  description: string;
  result?: string;
  status: StepStatus;
}

type SigningMode = "embedded" | "detached";

interface PlaygroundState {
  privateKeyPem: string;
  certPem: string;
  certSerial: string;
  certSubject: string;
  certExpiry: string;
  signatureBase64: string;
  documentBase64: string; // only populated in detached mode
  documentHash: string;
  signingTime: string;
  algorithm: string;
  hashAlgorithm: string;
  finalVerdict: boolean | null;
}

// ─── Step-specific educational content ────────────────────────────────────────
interface StepInfo {
  title: string;
  subtitle: string;
  sections: Array<{
    heading: string;
    color: string;
    content: React.ReactNode;
  }>;
}

function getStepInfo(stepId: number): StepInfo {
  switch (stepId) {
    case 1:
      return {
        title: "Step 1 — Generate RSA-2048 Key Pair",
        subtitle: "Shahul creates two mathematically linked numbers: a private key (secret) and a public key (shareable)",
        sections: [
          {
            heading: "What is an RSA Key Pair?",
            color: "blue",
            content: (
              <div className="space-y-3 text-sm text-slate-300">
                <p>Think of it like a padlock and key. Shahul keeps the <strong className="text-blue-400">private key</strong> (the only key that opens the lock) and hands out copies of the <strong className="text-emerald-400">public key</strong> (the open padlock) to anyone who wants to send him a verified message.</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-blue-950/40 border border-blue-800/50 rounded-lg p-3">
                    <p className="text-blue-400 font-semibold text-xs uppercase tracking-wide mb-1">Private Key</p>
                    <p className="text-xs text-slate-400">2048-bit number. Never leaves Shahul's machine. Used to <strong>create</strong> signatures.</p>
                  </div>
                  <div className="bg-emerald-950/40 border border-emerald-800/50 rounded-lg p-3">
                    <p className="text-emerald-400 font-semibold text-xs uppercase tracking-wide mb-1">Public Key</p>
                    <p className="text-xs text-slate-400">2048-bit number. Sent to Risho inside the certificate. Used to <strong>verify</strong> signatures.</p>
                  </div>
                </div>
              </div>
            ),
          },
          {
            heading: "Why RSA-2048?",
            color: "yellow",
            content: (
              <table className="w-full text-xs">
                <thead><tr className="border-b border-slate-700"><th className="text-left text-slate-400 py-1 pr-3">Property</th><th className="text-left text-slate-400 py-1">Value / Reason</th></tr></thead>
                <tbody>
                  {[
                    ["Algorithm", "RSA (Rivest–Shamir–Adleman, 1977)"],
                    ["Key size", "2048 bits — minimum accepted by NIST, eIDAS, ETSI"],
                    ["Public exponent", "65537 — standard prime, fast to compute"],
                    ["Format", "PKCS#8 PEM — portable, accepted by OpenSSL / Java / .NET"],
                    ["Security level", "~112-bit equivalent — safe until ~2030"],
                  ].map(([k, v]) => (
                    <tr key={k} className="border-b border-slate-800">
                      <td className="py-1.5 pr-3 text-slate-400 font-mono">{k}</td>
                      <td className="py-1.5 text-slate-300">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ),
          },
        ],
      };

    case 2:
      return {
        title: "Step 2 — Issue X.509 Certificate",
        subtitle: "The Internal CA stamps Shahul's public key with its own signature, creating a trusted identity card",
        sections: [
          {
            heading: "What is an X.509 Certificate?",
            color: "yellow",
            content: (
              <div className="space-y-3 text-sm text-slate-300">
                <p>A certificate is a <strong className="text-yellow-400">digitally signed identity card</strong>. It says: <em>"I, the Certificate Authority, confirm that this public key belongs to Shahul."</em></p>
                <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 font-mono text-xs space-y-1">
                  <div className="flex gap-2"><span className="text-slate-500 w-24">Subject:</span><span className="text-yellow-400">CN=Shahul (Agent), O=Playground, C=US</span></div>
                  <div className="flex gap-2"><span className="text-slate-500 w-24">Issuer:</span><span className="text-blue-400">CN=Playground Internal CA</span></div>
                  <div className="flex gap-2"><span className="text-slate-500 w-24">Public Key:</span><span className="text-emerald-400">RSA-2048 (Shahul's)</span></div>
                  <div className="flex gap-2"><span className="text-slate-500 w-24">Valid:</span><span className="text-slate-300">Today → +365 days</span></div>
                  <div className="flex gap-2"><span className="text-slate-500 w-24">Key Usage:</span><span className="text-slate-300">digitalSignature, nonRepudiation</span></div>
                  <div className="flex gap-2"><span className="text-slate-500 w-24">CA Signature:</span><span className="text-purple-400">SHA-256 with RSA (proves CA approved this)</span></div>
                </div>
              </div>
            ),
          },
          {
            heading: "Why does Risho need this certificate?",
            color: "emerald",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>Without the certificate, Risho would receive a public key but have <strong className="text-red-400">no proof it belongs to Shahul</strong>. Anyone could generate a key pair and claim to be Shahul.</p>
                <p>The certificate solves this: the CA's signature on the certificate is the proof. Risho trusts the CA, so he trusts the certificate, so he trusts the public key, so he trusts the signature.</p>
                <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-800 rounded p-2">
                  <span className="text-blue-400">Shahul signs doc</span>
                  <ArrowRight className="w-3 h-3" />
                  <span className="text-yellow-400">cert proves key = Shahul</span>
                  <ArrowRight className="w-3 h-3" />
                  <span className="text-emerald-400">Risho trusts signature</span>
                </div>
              </div>
            ),
          },
        ],
      };

    case 3:
      return {
        title: "Step 3 — Load MSA Document",
        subtitle: "The document being signed is plain text — MSA_Version_1.docx content is stored as UTF-8 string in the playground",
        sections: [
          {
            heading: "What exactly is the 'document' here?",
            color: "blue",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>In this playground, <strong className="text-blue-400">MSA_Version_1.docx</strong> is simulated as a UTF-8 text string containing the full Master Services Agreement text (~800 words). It is <em>not</em> a real binary .docx file — it is the text content of the agreement.</p>
                <p>In a real-world system, the document would be the actual binary bytes of the .docx, .pdf, or .xml file. The signing process is identical — you hash the bytes and sign the hash.</p>
              </div>
            ),
          },
          {
            heading: "Document content preview",
            color: "slate",
            content: (
              <div className="bg-slate-900 rounded p-3 text-xs font-mono text-slate-400 max-h-28 overflow-y-auto leading-relaxed">
                {`Master Service Agreement\n\nTHIS MASTER SERVICE AGREEMENT (the "Agreement") is made and entered into as of this ____ day of ________, 20__...\n\n1. Services — The Contractor shall perform the services described in each SOW...\n2. Term — Commences on Effective Date...\n3. Compensation — Client pays per SOW terms within 30 days...\n...and 8 more clauses`}
              </div>
            ),
          },
        ],
      };

    case 4:
      return {
        title: "Step 4 — Hash Document (SHA-256)",
        subtitle: "The document is compressed into a 32-byte fingerprint. This fingerprint — not the full document — is what gets signed.",
        sections: [
          {
            heading: "Why hash instead of signing the whole document?",
            color: "yellow",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>RSA can only sign small amounts of data (≤256 bytes for RSA-2048). A Word document can be megabytes. So instead of signing the document directly, you sign its <strong className="text-yellow-400">SHA-256 fingerprint</strong> — a fixed 32-byte digest that uniquely represents the document.</p>
                <div className="bg-slate-800 rounded p-3 text-xs font-mono space-y-1">
                  <div><span className="text-slate-500">Input: </span><span className="text-slate-300">~800 words of MSA text (≈5,000 bytes)</span></div>
                  <div><span className="text-slate-500">Output:</span><span className="text-yellow-400"> e3b0c44298fc1c149afb... (32 bytes, always)</span></div>
                </div>
              </div>
            ),
          },
          {
            heading: "SHA-256 properties that make it safe",
            color: "yellow",
            content: (
              <table className="w-full text-xs">
                <tbody>
                  {[
                    ["Deterministic", "Same document always produces the same hash"],
                    ["One-way", "Cannot reverse the hash to get the document back"],
                    ["Avalanche effect", "Change 1 character → completely different hash"],
                    ["Collision resistant", "Practically impossible to find 2 docs with same hash"],
                    ["Fixed size", "Always 256 bits regardless of document size"],
                  ].map(([k, v]) => (
                    <tr key={k} className="border-b border-slate-800">
                      <td className="py-1.5 pr-3 text-yellow-400 font-mono w-1/3">{k}</td>
                      <td className="py-1.5 text-slate-300">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ),
          },
        ],
      };

    case 5:
      return {
        title: "Step 5 — Sign with Private Key",
        subtitle: "Shahul encrypts the document hash with his private key, then wraps everything into a single PKCS#7 CMS SignedData envelope",
        sections: [
          {
            heading: "What does 'signing' actually mean?",
            color: "blue",
            content: (
              <div className="text-sm text-slate-300 space-y-3">
                <p>Signing is <strong className="text-blue-400">not encryption of the document</strong>. It is a mathematical operation on the <em>hash</em>:</p>
                <div className="bg-slate-800 rounded-lg p-3 font-mono text-xs space-y-1.5">
                  <div className="text-slate-500">// Step A — compute hash of document</div>
                  <div><span className="text-yellow-400">hash</span> = SHA256(<span className="text-slate-300">documentContent</span>)</div>
                  <div className="text-slate-500 mt-2">// Step B — RSA-sign the hash with private key</div>
                  <div><span className="text-blue-400">signature</span> = RSA_Encrypt(<span className="text-yellow-400">hash</span>, <span className="text-red-400">privateKey</span>)</div>
                  <div className="text-slate-500 mt-2">// Step C — wrap into CMS SignedData envelope</div>
                  <div><span className="text-purple-400">p7.content</span> = <span className="text-slate-300">documentContent</span>  <span className="text-muted-foreground">// ← document embedded here</span></div>
                  <div><span className="text-purple-400">p7.signature</span> = <span className="text-blue-400">signature</span></div>
                  <div><span className="text-purple-400">p7.certificate</span> = <span className="text-yellow-400">shahulCert</span></div>
                  <div><span className="text-purple-400">p7.signingTime</span> = <span className="text-slate-300">now()</span></div>
                </div>
              </div>
            ),
          },
          {
            heading: "Is the document embedded or sent separately to Risho?",
            color: "emerald",
            content: (
              <div className="text-sm text-slate-300 space-y-3">
                <div className="bg-emerald-950/40 border border-emerald-700/50 rounded-lg p-3">
                  <p className="text-emerald-400 font-semibold mb-1">In this playground: EMBEDDED (Opaque Signing)</p>
                  <p className="text-xs text-slate-400">The document text is placed <em>inside</em> the PKCS#7 envelope (<code className="text-emerald-400">p7.content = documentContent</code>). Risho receives <strong>one single Base64 blob</strong> that contains the document, the signature, the certificate, and the signing time — all in one.</p>
                </div>
                <div className="bg-slate-800/60 border border-slate-700 rounded-lg p-3">
                  <p className="text-slate-300 font-semibold mb-1 text-xs">In the real world: two common patterns</p>
                  <div className="space-y-2 text-xs text-slate-400">
                    <div className="flex gap-2">
                      <span className="text-yellow-400 font-semibold w-20 flex-shrink-0">Embedded</span>
                      <span>Document + signature in one file. Used in PDF (PAdES), S/MIME email. Risho gets 1 file.</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="text-blue-400 font-semibold w-20 flex-shrink-0">Detached</span>
                      <span>Document stays as-is (.docx). Signature is a separate .p7s file. Risho gets 2 files. Used in XML (XAdES), software releases.</span>
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
          {
            heading: "Anatomy of the PKCS#7 CMS SignedData envelope",
            color: "purple",
            content: (
              <div className="space-y-2">
                <p className="text-xs text-slate-400 mb-2">This is the exact structure of the Base64 blob Shahul sends to Risho:</p>
                <div className="border border-purple-700/50 rounded-lg overflow-hidden text-xs font-mono">
                  <div className="bg-purple-900/30 px-3 py-2 text-purple-300 font-semibold border-b border-purple-700/30">
                    CMS SignedData (DER-encoded, Base64-wrapped)
                  </div>
                  <div className="divide-y divide-slate-800">
                    {[
                      { label: "version", value: "1", color: "text-slate-400", indent: 1 },
                      { label: "digestAlgorithms", value: "[ SHA-256 ]", color: "text-yellow-400", indent: 1 },
                      { label: "encapContentInfo", value: "", color: "text-emerald-400", indent: 1, isParent: true },
                      { label: "  eContentType", value: "id-data (1.2.840.113549.1.7.1)", color: "text-slate-400", indent: 2 },
                      { label: "  eContent", value: "\"Master Service Agreement...\" (UTF-8 text)", color: "text-emerald-400", indent: 2, highlight: true },
                      { label: "certificates", value: "", color: "text-yellow-400", indent: 1, isParent: true },
                      { label: "  [0]", value: "Shahul's X.509 cert (RSA-2048 public key + CA signature)", color: "text-yellow-400", indent: 2 },
                      { label: "signerInfos", value: "", color: "text-blue-400", indent: 1, isParent: true },
                      { label: "  version", value: "1", color: "text-slate-400", indent: 2 },
                      { label: "  signerIdentifier", value: "issuer + serialNumber of Shahul's cert", color: "text-slate-400", indent: 2 },
                      { label: "  digestAlgorithm", value: "SHA-256", color: "text-yellow-400", indent: 2 },
                      { label: "  signedAttrs", value: "", color: "text-slate-400", indent: 2, isParent: true },
                      { label: "    contentType", value: "id-data", color: "text-slate-400", indent: 3 },
                      { label: "    messageDigest", value: "SHA256(document) — 32 bytes", color: "text-yellow-400", indent: 3 },
                      { label: "    signingTime", value: "2026-02-27T06:00:00Z", color: "text-slate-400", indent: 3 },
                      { label: "  signatureAlgorithm", value: "RSA-PKCS1-v1.5", color: "text-slate-400", indent: 2 },
                      { label: "  signature", value: "RSA_Encrypt(SHA256(signedAttrs), privateKey) — 256 bytes", color: "text-blue-400", indent: 2, highlight: true },
                    ].map((row, i) => (
                      <div key={i} className={`flex gap-3 px-3 py-1.5 ${row.highlight ? "bg-slate-700/40" : ""}`} style={{ paddingLeft: `${(row.indent ?? 1) * 12}px` }}>
                        <span className="text-slate-500 w-36 flex-shrink-0">{row.label}</span>
                        <span className={row.color}>{row.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  <span className="text-emerald-400">eContent</span> = the actual document text is inside the envelope.{" "}
                  <span className="text-blue-400">signature</span> = the RSA-encrypted hash proves Shahul signed it.{" "}
                  <span className="text-yellow-400">certificate</span> = Risho can verify the public key without any external lookup.
                </p>
              </div>
            ),
          },
          {
            heading: "What Risho actually receives",
            color: "slate",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>Risho receives <strong>one Base64 string</strong> (the PKCS#7 envelope). There is no separate .docx file. The document text, the signature, and the certificate are all packed inside that one blob.</p>
                <div className="bg-slate-800 rounded p-3 text-xs font-mono text-slate-400 break-all">
                  MIIHqAYJKoZIhvcNAQcCoIIHmTCCB5UCAQExDzANBglghkgBZQMEAgEFADCB...
                  <span className="text-muted-foreground"> (Base64-encoded DER — contains doc + sig + cert)</span>
                </div>
                <p className="text-xs text-slate-500">Risho's validation engine calls <code className="text-emerald-400">forge.pkcs7.messageFromAsn1()</code> to unpack this blob and extract the document, signature bytes, and certificate separately.</p>
              </div>
            ),
          },
          {
            heading: "Inspect the downloaded .p7m file with OpenSSL",
            color: "purple",
            content: (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">After clicking <strong className="text-purple-300">Download .p7m</strong>, run these commands in your terminal to inspect the file structure:</p>
                <div className="space-y-2">
                  {[
                    {
                      label: "Print full ASN.1 structure",
                      cmd: "openssl cms -in MSA_Version_1_signed.p7m -inform DER -noout -print",
                      desc: "Shows the complete CMS SignedData tree: version, digestAlgorithms, encapContentInfo, certificates, signerInfos"
                    },
                    {
                      label: "Extract the embedded document",
                      cmd: "openssl cms -in MSA_Version_1_signed.p7m -inform DER -verify -noverify -out extracted_doc.txt",
                      desc: "Writes the original MSA text to extracted_doc.txt — proves the document is inside the envelope"
                    },
                    {
                      label: "Extract the signer certificate",
                      cmd: "openssl cms -in MSA_Version_1_signed.p7m -inform DER -noout -signer signer.pem && openssl x509 -in signer.pem -text -noout",
                      desc: "Extracts Shahul's X.509 certificate and prints Subject, Issuer, Serial, Key Usage, Validity"
                    },
                    {
                      label: "Decode raw ASN.1 bytes",
                      cmd: "openssl asn1parse -in MSA_Version_1_signed.p7m -inform DER",
                      desc: "Shows every ASN.1 tag, length, and value offset — useful for byte-level inspection"
                    },
                    {
                      label: "Verify signature (self-signed CA)",
                      cmd: "openssl cms -in MSA_Version_1_signed.p7m -inform DER -verify -CAfile signer.pem -out /dev/null",
                      desc: "Verifies the RSA signature. Use signer.pem as the CA since this is a self-signed playground cert"
                    },
                  ].map(({ label, cmd, desc }) => (
                    <div key={label} className="bg-slate-800 rounded-lg overflow-hidden">
                      <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-700/50 border-b border-slate-700">
                        <Terminal className="w-3 h-3 text-purple-400" />
                        <span className="text-purple-300 text-xs font-semibold">{label}</span>
                      </div>
                      <div className="px-3 py-2">
                        <code className="text-xs text-emerald-400 font-mono break-all block mb-1">{cmd}</code>
                        <p className="text-xs text-slate-500">{desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="bg-blue-950/40 border border-blue-800/50 rounded p-2 text-xs text-blue-300">
                  <strong>Tip:</strong> On macOS/Linux, OpenSSL is pre-installed. On Windows, use Git Bash or WSL. The file is binary DER format — do not open it in a text editor.
                </div>
              </div>
            ),
          },
        ],
      };

    case 6:
      return {
        title: "Step 6 — Transmit Signed Document",
        subtitle: "Shahul sends the PKCS#7 envelope to Risho over the network",
        sections: [
          {
            heading: "What is transmitted?",
            color: "purple",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>A single Base64-encoded PKCS#7 CMS SignedData blob is sent via the tRPC API. It contains the document, signature, certificate, and signing time — all in one payload.</p>
                <p>In real systems this would be sent as an email attachment (.p7m), a multipart MIME message, or a REST API call. The format is identical.</p>
              </div>
            ),
          },
          {
            heading: "Transport security",
            color: "blue",
            content: (
              <div className="text-xs text-slate-400 space-y-1">
                <p>The PKCS#7 envelope itself is <strong className="text-slate-300">not encrypted</strong> — it is only signed. Anyone intercepting it can read the document. To add confidentiality you would wrap it in a CMS EnvelopedData (S/MIME encryption) or use TLS.</p>
                <p>In this playground, the transmission is over HTTPS (TLS 1.3), so the content is protected in transit.</p>
              </div>
            ),
          },
        ],
      };

    case 7:
      return {
        title: "Step 7 — Receive & Parse SignedData",
        subtitle: "Risho decodes the Base64 blob and unpacks the PKCS#7 envelope into its components",
        sections: [
          {
            heading: "What Risho extracts from the envelope",
            color: "emerald",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <div className="space-y-1.5 text-xs">
                  {[
                    ["Document text", "The original MSA content — Risho can read it"],
                    ["Signature bytes", "256-byte RSA signature — will be verified in step 9"],
                    ["Shahul's certificate", "Contains Shahul's public key + CA signature"],
                    ["Signed attributes", "messageDigest (hash), signingTime, contentType"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-2 bg-slate-800 rounded p-2">
                      <CheckCircle className="w-3 h-3 text-emerald-400 flex-shrink-0 mt-0.5" />
                      <div><span className="text-emerald-400 font-semibold">{k}:</span> <span className="text-slate-400">{v}</span></div>
                    </div>
                  ))}
                </div>
              </div>
            ),
          },
        ],
      };

    case 8:
      return {
        title: "Step 8 — Re-Hash Document (SHA-256)",
        subtitle: "Risho independently computes the SHA-256 of the received document and compares it to the hash embedded in the signature",
        sections: [
          {
            heading: "Why re-hash?",
            color: "yellow",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>The PKCS#7 envelope contains a <strong className="text-yellow-400">messageDigest</strong> attribute — the hash Shahul computed before signing. Risho re-computes the hash of the document he received and checks they match.</p>
                <p>If they differ, the document was <strong className="text-red-400">tampered with in transit</strong>. The signature would still be cryptographically valid (it was made over the original hash), but the document no longer matches — validation fails.</p>
              </div>
            ),
          },
        ],
      };

    case 9:
      return {
        title: "Step 9 — Verify Signature (Cryptographic Proof)",
        subtitle: "Risho uses Shahul's public key to decrypt the signature and confirm it matches the signed attributes hash",
        sections: [
          {
            heading: "The core cryptographic verification",
            color: "blue",
            content: (
              <div className="text-sm text-slate-300 space-y-3">
                <div className="bg-slate-800 rounded-lg p-3 font-mono text-xs space-y-1.5">
                  <div className="text-slate-500">// Risho decrypts the signature with Shahul's public key</div>
                  <div><span className="text-yellow-400">decryptedHash</span> = RSA_Decrypt(<span className="text-blue-400">signature</span>, <span className="text-emerald-400">shahulPublicKey</span>)</div>
                  <div className="text-slate-500 mt-2">// Risho re-computes the hash of the signed attributes</div>
                  <div><span className="text-orange-400">computedHash</span> = SHA256(<span className="text-slate-300">signedAttributes</span>)</div>
                  <div className="text-slate-500 mt-2">// They must match</div>
                  <div><span className="text-emerald-400">VALID</span> = (<span className="text-yellow-400">decryptedHash</span> === <span className="text-orange-400">computedHash</span>)</div>
                </div>
                <p className="text-xs text-slate-400">Only Shahul's private key could have produced a signature that decrypts to the correct hash with his public key. This is the mathematical proof of <strong className="text-white">non-repudiation</strong> — Shahul cannot deny signing.</p>
              </div>
            ),
          },
        ],
      };

    case 10:
      return {
        title: "Step 10 — Verify Certificate Chain",
        subtitle: "Risho walks the chain: Shahul's cert → Internal CA → Root CA, verifying each CA's signature",
        sections: [
          {
            heading: "Why verify the chain?",
            color: "yellow",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>A certificate is only trustworthy if the CA that issued it is trustworthy. The chain of trust works like this:</p>
                <div className="flex flex-col gap-1 text-xs">
                  {[
                    { label: "Root CA", desc: "Self-signed, pre-installed in Risho's trust store. Trusted by definition.", color: "text-purple-400" },
                    { label: "Internal CA", desc: "Signed by Root CA. Trusted because Root CA vouches for it.", color: "text-blue-400" },
                    { label: "Shahul's cert", desc: "Signed by Internal CA. Trusted because Internal CA vouches for it.", color: "text-emerald-400" },
                  ].map(({ label, desc, color }) => (
                    <div key={label} className="flex gap-2 bg-slate-800 rounded p-2">
                      <span className={`${color} font-semibold w-24 flex-shrink-0`}>{label}</span>
                      <span className="text-slate-400">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            ),
          },
        ],
      };

    case 11:
      return {
        title: "Step 11 — Check Expiry & Key Usage",
        subtitle: "Risho verifies the certificate was valid at the time of signing and is authorised for digital signatures",
        sections: [
          {
            heading: "Two checks performed",
            color: "blue",
            content: (
              <div className="text-xs space-y-2">
                <div className="bg-slate-800 rounded p-2">
                  <p className="text-blue-400 font-semibold">Expiry check</p>
                  <p className="text-slate-400">cert.notBefore ≤ signingTime ≤ cert.notAfter. The certificate must have been valid <em>at the moment of signing</em>, not just today.</p>
                </div>
                <div className="bg-slate-800 rounded p-2">
                  <p className="text-blue-400 font-semibold">Key Usage check</p>
                  <p className="text-slate-400">The <code>digitalSignature</code> bit must be set in the certificate's Key Usage extension. A certificate issued only for encryption cannot be used for signing.</p>
                </div>
              </div>
            ),
          },
        ],
      };

    case 12:
      return {
        title: "Step 12 — Final Verdict",
        subtitle: "All 8 validation checks are aggregated into a single VALID or INVALID result",
        sections: [
          {
            heading: "The 8 checks that must all pass",
            color: "emerald",
            content: (
              <div className="space-y-1 text-xs">
                {[
                  ["1. Parse", "PKCS#7 envelope is well-formed and parseable"],
                  ["2. Document hash", "SHA-256 of document matches messageDigest in envelope"],
                  ["3. Signature", "RSA_Decrypt(sig, pubKey) == SHA256(signedAttrs)"],
                  ["4. Certificate chain", "Every issuer signature in the chain is valid"],
                  ["5. Trust anchor", "Chain terminates at a trusted Root CA"],
                  ["6. Expiry", "cert.notBefore ≤ signingTime ≤ cert.notAfter"],
                  ["7. Revocation", "Certificate serial not in CRL / OCSP says good"],
                  ["8. Key usage", "digitalSignature bit set in Key Usage extension"],
                ].map(([k, v]) => (
                  <div key={k} className="flex gap-2 bg-slate-800 rounded p-1.5">
                    <span className="text-emerald-400 font-mono w-16 flex-shrink-0">{k}</span>
                    <span className="text-slate-400">{v}</span>
                  </div>
                ))}
              </div>
            ),
          },
        ],
      };

    default:
      return {
        title: "Signature Playground",
        subtitle: "Step-by-step PKI signing and validation between Shahul (signer) and Risho (verifier)",
        sections: [
          {
            heading: "Overview",
            color: "blue",
            content: (
              <div className="text-sm text-slate-300 space-y-2">
                <p>This playground demonstrates the complete lifecycle of a digital signature: key generation, certificate issuance, document signing, transmission, and 8-stage validation.</p>
                <p>Press <kbd className="bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded text-xs font-mono">Alt+F1</kbd> on any step to see deep technical details for that specific step.</p>
              </div>
            ),
          },
        ],
      };
  }
}

// ─── Config Panel ─────────────────────────────────────────────────────────────
function ConfigPanel({ stepId, onClose }: { stepId: number; onClose: () => void }) {
  const info = getStepInfo(stepId);
  const [expandedSections, setExpandedSections] = useState<Record<number, boolean>>(
    Object.fromEntries(info.sections.map((_, i) => [i, true]))
  );

  const colorMap: Record<string, string> = {
    blue: "text-blue-400 border-blue-500",
    yellow: "text-yellow-400 border-yellow-500",
    emerald: "text-emerald-400 border-emerald-500",
    purple: "text-purple-400 border-purple-500",
    slate: "text-slate-300 border-slate-600",
    red: "text-red-400 border-red-500",
  };

  const bgMap: Record<string, string> = {
    blue: "bg-blue-500/10",
    yellow: "bg-yellow-500/10",
    emerald: "bg-emerald-500/10",
    purple: "bg-purple-500/10",
    slate: "bg-slate-700/30",
    red: "bg-red-500/10",
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-3xl my-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-slate-700">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Info className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-white font-bold text-base">{info.title}</h2>
                {stepId > 0 && (
                  <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30 text-xs">
                    Step {stepId} of 12
                  </Badge>
                )}
              </div>
              <p className="text-slate-400 text-sm mt-0.5">{info.subtitle}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} className="text-slate-400 hover:text-white flex-shrink-0">✕</Button>
        </div>

        {/* Sections */}
        <div className="p-5 space-y-3">
          {info.sections.map((section, i) => {
            const colors = colorMap[section.color] || colorMap.slate;
            const bg = bgMap[section.color] || bgMap.slate;
            const isExpanded = expandedSections[i] !== false;
            return (
              <div key={i} className={`rounded-lg border ${colors.split(" ")[1]} overflow-hidden`}>
                <button
                  className={`w-full flex items-center justify-between px-4 py-3 ${bg} hover:brightness-110 transition-all`}
                  onClick={() => setExpandedSections(prev => ({ ...prev, [i]: !isExpanded }))}
                >
                  <span className={`font-semibold text-sm ${colors.split(" ")[0]}`}>{section.heading}</span>
                  {isExpanded
                    ? <ChevronUp className="w-4 h-4 text-slate-500" />
                    : <ChevronDown className="w-4 h-4 text-slate-500" />}
                </button>
                {isExpanded && (
                  <div className="px-4 py-3 bg-slate-900/50">
                    {section.content}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-700 flex items-center justify-between">
          <p className="text-xs text-slate-500">
            Press <kbd className="bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded text-xs font-mono">Alt+F1</kbd> on any step for context-specific details
          </p>
          <Button onClick={onClose} className="bg-blue-600 hover:bg-blue-700 text-white text-sm">Close</Button>
        </div>
      </div>
    </div>
  );
}

// ─── Agent Card ───────────────────────────────────────────────────────────────
function AgentCard({
  name, role, avatar, isActive, borderColor, children
}: {
  name: string; role: string; avatar: React.ReactNode;
  isActive: boolean; borderColor: string; children?: React.ReactNode;
}) {
  return (
    <div className={`rounded-xl border-2 transition-all duration-500 ${
      isActive ? `${borderColor} shadow-lg` : "border-slate-700 bg-slate-800/50"
    }`}>
      <div className="p-4 border-b border-slate-700/50">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full flex items-center justify-center text-2xl bg-slate-700">
            {avatar}
          </div>
          <div>
            <p className={`font-bold text-lg ${isActive ? "text-white" : "text-slate-300"}`}>{name}</p>
            <p className="text-slate-500 text-sm">{role}</p>
          </div>
          {isActive && (
            <div className="ml-auto flex items-center gap-1.5 text-xs text-slate-300">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Active
            </div>
          )}
        </div>
      </div>
      <div className="p-4 min-h-[120px]">{children}</div>
    </div>
  );
}

// ─── Step Row ─────────────────────────────────────────────────────────────────
function StepRow({
  step, isCurrent, onInfoClick
}: {
  step: Step; isCurrent: boolean; onInfoClick: () => void;
}) {
  const agentColors: Record<string, string> = {
    shahul: "text-blue-400",
    risho: "text-emerald-400",
    system: "text-purple-400",
  };

  return (
    <div className={`flex items-start gap-3 p-3 rounded-lg transition-all ${
      isCurrent ? "bg-slate-700/80 border border-slate-600" :
      step.status === "done" ? "bg-slate-800/50 opacity-80" :
      step.status === "error" ? "bg-red-900/20 border border-red-800/50" :
      "bg-slate-800/30 opacity-50"
    }`}>
      <div className={`mt-0.5 flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
        step.status === "done" ? "bg-emerald-500/20 text-emerald-400" :
        step.status === "error" ? "bg-red-500/20 text-red-400" :
        step.status === "running" ? "bg-blue-500/20 text-blue-400" :
        "bg-slate-700 text-slate-400"
      }`}>
        {step.status === "done" ? <CheckCircle className="w-4 h-4" /> :
         step.status === "error" ? <XCircle className="w-4 h-4" /> :
         step.status === "running" ? <Loader2 className="w-4 h-4 animate-spin" /> :
         step.id}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold uppercase tracking-wide ${agentColors[step.agent]}`}>
            {step.agent}
          </span>
          <span className="text-slate-300 text-sm font-medium">{step.title}</span>
        </div>
        <p className="text-slate-500 text-xs mt-0.5">{step.description}</p>
        {step.result && step.status === "done" && (
          <p className="text-emerald-400 text-xs mt-1 font-mono truncate">{step.result}</p>
        )}
      </div>
      <button
        onClick={onInfoClick}
        className="flex-shrink-0 w-6 h-6 rounded-full bg-slate-700 hover:bg-blue-600 flex items-center justify-center transition-colors mt-0.5"
        title="Alt+F1 — explain this step"
      >
        <Info className="w-3 h-3 text-slate-400 hover:text-white" />
      </button>
    </div>
  );
}

// ─── Validate .p7s Panel ────────────────────────────────────────────────────
type ValidationStepResult = {
  id: string;
  name: string;
  status: "pending" | "running" | "passed" | "failed" | "warning";
  detail: string;
  duration?: number;
};

function ValidateP7sPanel({ mutation }: { mutation: ReturnType<typeof trpc.playground.validateP7s.useMutation> }) {
  const [docFile, setDocFile] = useState<File | null>(null);
  const [p7sFile, setP7sFile] = useState<File | null>(null);
  const [validationSteps, setValidationSteps] = useState<ValidationStepResult[]>([]);
  const [verdict, setVerdict] = useState<"valid" | "invalid" | "warning" | null>(null);
  const [verdictMessage, setVerdictMessage] = useState("");
  const [certInfo, setCertInfo] = useState<string>("");
  const [docHash, setDocHash] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const docInputRef = useRef<HTMLInputElement>(null);
  const p7sInputRef = useRef<HTMLInputElement>(null);

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(",")[1] ?? result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleValidate = async () => {
    if (!docFile || !p7sFile) {
      toast.error("Please upload both the document and the .p7s signature file");
      return;
    }
    setIsValidating(true);
    setValidationSteps([]);
    setVerdict(null);
    setVerdictMessage("");
    setCertInfo("");
    setDocHash("");
    try {
      const [documentBase64, p7sBase64] = await Promise.all([
        readFileAsBase64(docFile),
        readFileAsBase64(p7sFile),
      ]);
      const result = await mutation.mutateAsync({
        documentBase64,
        p7sBase64,
        documentName: docFile.name,
      });
      // Animate steps one by one
      for (let i = 0; i < result.steps.length; i++) {
        await new Promise((r) => setTimeout(r, 350));
        setValidationSteps((prev) => [
          ...prev.slice(0, i),
          { ...result.steps[i], status: "running" },
          ...prev.slice(i + 1),
        ]);
        await new Promise((r) => setTimeout(r, 400));
        setValidationSteps((prev) => [
          ...prev.slice(0, i),
          result.steps[i],
          ...prev.slice(i + 1),
        ]);
      }
      setVerdict(result.result);
      setVerdictMessage(result.message);
      setCertInfo(result.certPem ?? "");
      setDocHash(result.documentHash ?? "");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Validation failed");
    } finally {
      setIsValidating(false);
    }
  };

  const stepStatusIcon = (status: ValidationStepResult["status"]) => {
    if (status === "passed") return <CheckCircle className="w-4 h-4 text-emerald-400" />;
    if (status === "failed") return <XCircle className="w-4 h-4 text-red-400" />;
    if (status === "warning") return <AlertCircle className="w-4 h-4 text-yellow-400" />;
    if (status === "running") return <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />;
    return <div className="w-4 h-4 rounded-full border border-slate-600" />;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-xl p-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center flex-shrink-0">
            <Search className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-white font-bold text-lg">Validate a Detached .p7s Signature</h2>
            <p className="text-slate-400 text-sm mt-1">
              Upload the <strong className="text-white">original document</strong> (.docx, .pdf, .txt) and its
              <strong className="text-emerald-400"> detached signature file</strong> (.p7s) to run a full
              7-stage cryptographic validation pipeline.
            </p>
          </div>
        </div>
      </div>

      {/* Upload Zone */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Document upload */}
        <div
          onClick={() => docInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-6 cursor-pointer transition-all ${
            docFile
              ? "border-blue-500/60 bg-blue-950/20"
              : "border-slate-700 hover:border-slate-500 bg-slate-900/50"
          }`}
        >
          <input
            ref={docInputRef}
            type="file"
            accept=".docx,.pdf,.txt,.xml,.html"
            className="hidden"
            onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
          />
          <div className="flex flex-col items-center gap-3 text-center">
            {docFile ? (
              <>
                <FileCheck className="w-10 h-10 text-blue-400" />
                <div>
                  <p className="text-white font-semibold text-sm">{docFile.name}</p>
                  <p className="text-slate-400 text-xs">{(docFile.size / 1024).toFixed(1)} KB</p>
                </div>
                <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30 text-xs">Document ready</Badge>
              </>
            ) : (
              <>
                <Upload className="w-10 h-10 text-muted-foreground" />
                <div>
                  <p className="text-slate-300 font-semibold text-sm">Upload Original Document</p>
                  <p className="text-slate-500 text-xs mt-1">.docx · .pdf · .txt · .xml</p>
                </div>
                <p className="text-muted-foreground text-xs">Click to browse</p>
              </>
            )}
          </div>
        </div>

        {/* .p7s upload */}
        <div
          onClick={() => p7sInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-6 cursor-pointer transition-all ${
            p7sFile
              ? "border-emerald-500/60 bg-emerald-950/20"
              : "border-slate-700 hover:border-slate-500 bg-slate-900/50"
          }`}
        >
          <input
            ref={p7sInputRef}
            type="file"
            accept=".p7s,.p7m,.der,.ber"
            className="hidden"
            onChange={(e) => setP7sFile(e.target.files?.[0] ?? null)}
          />
          <div className="flex flex-col items-center gap-3 text-center">
            {p7sFile ? (
              <>
                <FileCheck className="w-10 h-10 text-emerald-400" />
                <div>
                  <p className="text-white font-semibold text-sm">{p7sFile.name}</p>
                  <p className="text-slate-400 text-xs">{(p7sFile.size / 1024).toFixed(1)} KB</p>
                </div>
                <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-xs">Signature ready</Badge>
              </>
            ) : (
              <>
                <FileX className="w-10 h-10 text-muted-foreground" />
                <div>
                  <p className="text-slate-300 font-semibold text-sm">Upload .p7s Signature File</p>
                  <p className="text-slate-500 text-xs mt-1">.p7s · .p7m · .der · .ber</p>
                </div>
                <p className="text-muted-foreground text-xs">Click to browse</p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Validate Button */}
      <Button
        onClick={handleValidate}
        disabled={!docFile || !p7sFile || isValidating}
        className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 text-sm disabled:opacity-50"
      >
        {isValidating ? (
          <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Running 7-Stage Validation...</>
        ) : (
          <><Search className="w-4 h-4 mr-2" />Run Cryptographic Validation</>  
        )}
      </Button>

      {/* Validation Steps */}
      {validationSteps.length > 0 && (
        <Card className="bg-slate-900 border-slate-700">
          <CardHeader className="pb-3">
            <CardTitle className="text-slate-200 text-base flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              7-Stage Cryptographic Validation Pipeline
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {validationSteps.map((step, i) => (
              <div
                key={step.id}
                className={`flex items-start gap-3 p-3 rounded-lg border transition-all ${
                  step.status === "passed" ? "bg-emerald-950/20 border-emerald-800/40" :
                  step.status === "failed" ? "bg-red-950/20 border-red-800/40" :
                  step.status === "warning" ? "bg-yellow-950/20 border-yellow-800/40" :
                  step.status === "running" ? "bg-blue-950/20 border-blue-800/40 animate-pulse" :
                  "bg-slate-800/40 border-slate-700/40"
                }`}
              >
                <div className="flex-shrink-0 mt-0.5">{stepStatusIcon(step.status)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-200">
                      <span className="text-slate-500 mr-2 text-xs">#{i + 1}</span>
                      {step.name}
                    </p>
                    {step.duration !== undefined && (
                      <span className="text-slate-500 text-xs flex-shrink-0">{step.duration}ms</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{step.detail}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Verdict */}
      {verdict && (
        <div className={`rounded-xl p-6 border-2 text-center ${
          verdict === "valid" ? "bg-emerald-950/40 border-emerald-500/60" :
          verdict === "warning" ? "bg-yellow-950/40 border-yellow-500/60" :
          "bg-red-950/40 border-red-500/60"
        }`}>
          <div className="flex items-center justify-center gap-3 mb-3">
            {verdict === "valid" ? <ShieldCheck className="w-10 h-10 text-emerald-400" /> :
             verdict === "warning" ? <AlertCircle className="w-10 h-10 text-yellow-400" /> :
             <XCircle className="w-10 h-10 text-red-400" />}
            <div className="text-left">
              <p className={`text-2xl font-bold ${
                verdict === "valid" ? "text-emerald-400" :
                verdict === "warning" ? "text-yellow-400" : "text-red-400"
              }`}>
                {verdict === "valid" ? "SIGNATURE VALID" :
                 verdict === "warning" ? "SIGNATURE WARNING" : "SIGNATURE INVALID"}
              </p>
              <p className="text-slate-400 text-sm">{verdictMessage}</p>
            </div>
          </div>
          {docHash && (
            <div className="bg-slate-900/60 rounded-lg p-3 text-left mt-3">
              <p className="text-slate-500 text-xs mb-1">Document SHA-256 Hash</p>
              <p className="text-slate-300 font-mono text-xs break-all">{docHash}</p>
            </div>
          )}
          {certInfo && (
            <div className="bg-slate-900/60 rounded-lg p-3 text-left mt-2">
              <p className="text-slate-500 text-xs mb-1">Signer Certificate (extracted from .p7s)</p>
              <pre className="text-slate-400 font-mono text-xs overflow-x-auto max-h-32 overflow-y-auto">{certInfo.substring(0, 600)}...</pre>
            </div>
          )}
        </div>
      )}

      {/* How it works info box */}
      {!validationSteps.length && (
        <div className="bg-slate-800/40 border border-slate-700 rounded-xl p-5 space-y-3">
          <p className="text-slate-300 font-semibold text-sm flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-400" />
            How detached .p7s validation works
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-400">
            {[
              { step: "1", label: "Hash document", desc: "SHA-256 of the uploaded document bytes" },
              { step: "2", label: "Parse .p7s", desc: "Decode CMS SignedData ASN.1 DER structure" },
              { step: "3", label: "Extract cert", desc: "Pull signer X.509 certificate from envelope" },
              { step: "4", label: "Chain validation", desc: "Walk cert chain to trusted root CA" },
              { step: "5", label: "Expiry check", desc: "Verify notBefore ≤ signingTime ≤ notAfter" },
              { step: "6", label: "Key usage", desc: "Confirm digitalSignature bit is set" },
              { step: "7", label: "Crypto verify", desc: "RSA_Decrypt(sig, pubKey) == SHA256(signedAttrs)" },
            ].map(({ step, label, desc }) => (
              <div key={step} className="flex gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-700 text-slate-300 text-xs flex items-center justify-center flex-shrink-0 font-mono">{step}</span>
                <div>
                  <p className="text-slate-300 font-medium">{label}</p>
                  <p className="text-slate-500">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Playground Component ────────────────────────────────────────────────
export default function Playground() {
  const [showConfig, setShowConfig] = useState(false);
  const [configStepId, setConfigStepId] = useState(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [activeAgent, setActiveAgent] = useState<"shahul" | "risho" | "system" | null>(null);
  const [shahulContent, setShahulContent] = useState<React.ReactNode>(null);
  const [rishoContent, setRishoContent] = useState<React.ReactNode>(null);
  const [transmitting, setTransmitting] = useState(false);

  const [signingMode, setSigningMode] = useState<SigningMode>("embedded");

  const [state, setState] = useState<PlaygroundState>({
    privateKeyPem: "",
    certPem: "",
    certSerial: "",
    certSubject: "",
    certExpiry: "",
    signatureBase64: "",
    documentBase64: "",
    documentHash: "",
    signingTime: "",
    algorithm: "RSA-2048",
    hashAlgorithm: "SHA-256",
    finalVerdict: null,
  });

  const [steps, setSteps] = useState<Step[]>([
    { id: 1, agent: "shahul", icon: <Key />, status: "idle", title: "Generate RSA-2048 Key Pair", description: "Shahul generates a fresh private/public key pair using RSA-2048 with public exponent 65537" },
    { id: 2, agent: "shahul", icon: <Award />, status: "idle", title: "Issue X.509 Certificate", description: "Internal CA issues a certificate binding Shahul's email to his public key (SHA-256, 365 days)" },
    { id: 3, agent: "shahul", icon: <FileText />, status: "idle", title: "Load MSA Document", description: "Shahul loads the Master Services Agreement (MSA_Version_1.docx) for signing" },
    { id: 4, agent: "shahul", icon: <Hash />, status: "idle", title: "Hash Document (SHA-256)", description: "Compute SHA-256 digest of the document content — this is what gets signed" },
    { id: 5, agent: "shahul", icon: <Lock />, status: "idle", title: "Sign with Private Key", description: "RSA-PKCS1-v1.5 signature over the hash → PKCS#7 CMS SignedData envelope (document + sig + cert in one blob)" },
    { id: 6, agent: "system", icon: <Send />, status: "idle", title: "Transmit Signed Document", description: "Single PKCS#7 Base64 blob (containing document + signature + certificate) transmitted to Risho" },
    { id: 7, agent: "risho", icon: <Eye />, status: "idle", title: "Receive & Parse SignedData", description: "Risho decodes the Base64 envelope and extracts: document text, signature bytes, certificate, signed attributes" },
    { id: 8, agent: "risho", icon: <Hash />, status: "idle", title: "Re-Hash Document (SHA-256)", description: "Risho independently re-computes SHA-256 of the document — must match the embedded messageDigest" },
    { id: 9, agent: "risho", icon: <Fingerprint />, status: "idle", title: "Verify Signature", description: "RSA_Decrypt(signature, Shahul's publicKey) == SHA256(signedAttributes) — proves private key was used" },
    { id: 10, agent: "risho", icon: <Shield />, status: "idle", title: "Verify Certificate Chain", description: "Walk: leaf cert → Internal CA → Root CA. Every issuer signature must be valid" },
    { id: 11, agent: "risho", icon: <Clock />, status: "idle", title: "Check Expiry & Key Usage", description: "notBefore ≤ signingTime ≤ notAfter AND digitalSignature bit must be set in Key Usage" },
    { id: 12, agent: "risho", icon: <ShieldCheck />, status: "idle", title: "Final Verdict", description: "Risho returns the validation result — all 8 checks must pass for a VALID signature" },
  ]);

  // Alt+F1 keyboard shortcut — shows info for current step
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "F1") {
        e.preventDefault();
        setConfigStepId(currentStep);
        setShowConfig((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [currentStep]);

  const openStepInfo = (stepId: number) => {
    setConfigStepId(stepId);
    setShowConfig(true);
  };

  // tRPC mutations
  const generateKeyMutation = trpc.playground.generateKey.useMutation();
  const issueCertMutation = trpc.playground.issueCert.useMutation();
  const signDocumentMutation = trpc.playground.signDocument.useMutation();
  const [activeTab, setActiveTab] = useState<"simulation" | "validate">("simulation");
  const validateMutation = trpc.playground.validateSignature.useMutation();
  const validateP7sMutation = trpc.playground.validateP7s.useMutation();
  const saveSessionMutation = trpc.playground.saveSession.useMutation();
  const { data: docData } = trpc.playground.getDocument.useQuery();

  const updateStep = useCallback((id: number, status: StepStatus, result?: string) => {
    setSteps((prev) => prev.map((s) => s.id === id ? { ...s, status, result } : s));
  }, []);

  const executeStep = useCallback(async (stepId: number) => {
    if (isRunning) return;
    setIsRunning(true);
    updateStep(stepId, "running");

    try {
      switch (stepId) {
        case 1: {
          setActiveAgent("shahul");
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Generating RSA-2048 key pair...</span>
              </div>
              <div className="text-xs text-slate-500 font-mono">Algorithm: RSA-2048 | Exponent: 65537</div>
            </div>
          );
          const result = await generateKeyMutation.mutateAsync({ algorithm: "RSA-2048" });
          setState((s) => ({ ...s, privateKeyPem: result.privateKeyPem, algorithm: result.keyAlgorithm }));
          updateStep(1, "done", `Private key: ${result.privateKeyPem.substring(27, 47)}...`);
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle className="w-4 h-4" />
                <span className="text-sm font-semibold">Key pair generated</span>
              </div>
              <div className="bg-slate-900 rounded p-2 text-xs font-mono text-slate-400 break-all">
                {result.privateKeyPem.substring(0, 64)}...
              </div>
              <div className="text-xs text-slate-500">{result.keyAlgorithm} | PKCS#8 PEM | Exponent 65537</div>
            </div>
          );
          break;
        }

        case 2: {
          setActiveAgent("shahul");
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Internal CA issuing certificate...</span>
              </div>
              <div className="text-xs text-slate-500 font-mono">SHA-256 | 365 days | X.509 v3</div>
            </div>
          );
          const result = await issueCertMutation.mutateAsync({
            privateKeyPem: state.privateKeyPem,
            subjectName: "Shahul (Agent)",
            email: "shahul@playground.local",
          });
          setState((s) => ({
            ...s,
            certPem: result.certPem,
            certSerial: result.certSerial,
            certSubject: result.certSubject,
            certExpiry: result.certNotAfter,
          }));
          updateStep(2, "done", `Serial: ${result.certSerial.substring(0, 16)} | Expires: ${result.certNotAfter}`);
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400">
                <Award className="w-4 h-4" />
                <span className="text-sm font-semibold">Certificate issued by Internal CA</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-xs">
                <span className="text-slate-500">Subject:</span>
                <span className="text-slate-300 font-mono truncate">{result.certSubject}</span>
                <span className="text-slate-500">Serial:</span>
                <span className="text-emerald-400 font-mono">{result.certSerial.substring(0, 16)}...</span>
                <span className="text-slate-500">Expires:</span>
                <span className="text-slate-300 font-mono">{result.certNotAfter}</span>
                <span className="text-slate-500">Algorithm:</span>
                <span className="text-slate-300 font-mono">SHA-256 with RSA</span>
              </div>
            </div>
          );
          break;
        }

        case 3: {
          setActiveAgent("shahul");
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400">
                <FileText className="w-4 h-4" />
                <span className="text-sm font-semibold">MSA_Version_1.docx loaded</span>
              </div>
              <div className="bg-slate-900 rounded p-2 text-xs text-slate-400 max-h-20 overflow-y-auto">
                {docData?.title || "Master Services Agreement"}
              </div>
              <div className="text-xs text-slate-500">
                {docData?.wordCount || 0} words | {docData?.charCount || 0} characters
              </div>
            </div>
          );
          updateStep(3, "done", `${docData?.wordCount || 0} words loaded`);
          break;
        }

        case 4: {
          setActiveAgent("shahul");
          const encoder = new TextEncoder();
          const data = encoder.encode(docData?.content || "");
          const hashBuffer = await crypto.subtle.digest("SHA-256", data);
          const hashArray = Array.from(new Uint8Array(hashBuffer));
          const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
          setState((s) => ({ ...s, documentHash: hashHex }));
          updateStep(4, "done", `SHA-256: ${hashHex.substring(0, 32)}...`);
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-yellow-400">
                <Hash className="w-4 h-4" />
                <span className="text-sm font-semibold">SHA-256 digest computed</span>
              </div>
              <div className="bg-slate-900 rounded p-2 text-xs font-mono text-yellow-400 break-all">
                {hashHex}
              </div>
              <div className="text-xs text-slate-500">32 bytes | 256 bits | Collision-resistant</div>
            </div>
          );
          break;
        }

        case 5: {
          setActiveAgent("shahul");
          const isDetached = signingMode === "detached";
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Signing with RSA private key ({isDetached ? "detached" : "embedded"} mode)...</span>
              </div>
              <div className="text-xs text-slate-500 font-mono">RSA-PKCS1-v1.5 | PKCS#7 CMS SignedData</div>
            </div>
          );
          const result5 = await signDocumentMutation.mutateAsync({
            privateKeyPem: state.privateKeyPem,
            certPem: state.certPem,
            signerName: "Shahul (Agent)",
            signingMode,
          });
          const signedAtISO = new Date(result5.signedAt).toISOString();
          setState((s) => ({
            ...s,
            signatureBase64: result5.signatureBase64,
            documentBase64: result5.documentBase64 ?? "",
            signingTime: signedAtISO,
          }));
          updateStep(5, "done",
            isDetached
              ? `Detached .p7s: ${result5.signatureBase64.substring(0, 28)}... (doc stays separate)`
              : `Embedded .p7m: ${result5.signatureBase64.substring(0, 28)}... (doc inside envelope)`
          );
          setShahulContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400">
                <Lock className="w-4 h-4" />
                <span className="text-sm font-semibold">
                  {isDetached ? "Detached PKCS#7 signature (.p7s) created" : "Embedded PKCS#7 envelope (.p7m) created"}
                </span>
              </div>
              <div className="bg-slate-900 rounded p-2 text-xs font-mono text-slate-400 break-all max-h-16 overflow-hidden">
                {result5.signatureBase64.substring(0, 128)}...
              </div>
              <div className="grid grid-cols-2 gap-1 text-xs">
                <span className="text-slate-500">Mode:</span>
                <span className={isDetached ? "text-yellow-400" : "text-emerald-400"}>
                  {isDetached ? "Detached — doc stays as .docx" : "Embedded — doc inside envelope"}
                </span>
                <span className="text-slate-500">Files to send:</span>
                <span className="text-slate-300">{isDetached ? "2 files (.docx + .p7s)" : "1 file (.p7m)"}</span>
                <span className="text-slate-500">Format:</span>
                <span className="text-slate-300">{result5.signatureFormat}</span>
                <span className="text-slate-500">Signed at:</span>
                <span className="text-slate-300 font-mono">{signedAtISO}</span>
              </div>
              {isDetached ? (
                <div className="bg-yellow-950/40 border border-yellow-800/50 rounded p-2 text-xs text-yellow-300">
                  <strong>Detached:</strong> The .p7s contains only the signature + cert. Risho needs the original .docx separately to verify. Used in XML/XAdES, software releases, code signing.
                </div>
              ) : (
                <div className="bg-blue-950/40 border border-blue-800/50 rounded p-2 text-xs text-blue-300">
                  <strong>Embedded:</strong> The document text is inside this envelope — Risho receives one blob. Used in S/MIME email, PDF/PAdES.
                </div>
              )}
            </div>
          );
          break;
        }

        case 6: {
          setActiveAgent("system");
          setTransmitting(true);
          setShahulContent(
            <div className="flex items-center gap-2 text-purple-400">
              <Send className="w-4 h-4 animate-bounce" />
              <span className="text-sm">Transmitting PKCS#7 envelope to Risho...</span>
            </div>
          );
          await new Promise((r) => setTimeout(r, 1800));
          setTransmitting(false);
          updateStep(6, "done", "PKCS#7 envelope (doc + sig + cert) transmitted");
          setShahulContent(
            <div className="flex items-center gap-2 text-slate-400">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <span className="text-sm">Transmission complete</span>
            </div>
          );
          setRishoContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400">
                <Eye className="w-4 h-4" />
                <span className="text-sm font-semibold">PKCS#7 envelope received</span>
              </div>
              <div className="text-xs text-slate-500">One blob containing document + signature + certificate. Awaiting validation...</div>
            </div>
          );
          setActiveAgent("risho");
          break;
        }

        case 7: {
          setActiveAgent("risho");
          updateStep(7, "done", "Envelope parsed: document text + signature bytes + certificate extracted");
          setRishoContent(
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400">
                <Eye className="w-4 h-4" />
                <span className="text-sm font-semibold">PKCS#7 envelope unpacked</span>
              </div>
              <div className="text-xs space-y-1">
                <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Document text extracted from eContent</span></div>
                <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">256-byte RSA signature extracted</span></div>
                <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Shahul's X.509 certificate extracted</span></div>
                <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Signed attributes (hash, time) extracted</span></div>
              </div>
            </div>
          );
          break;
        }

        case 8: {
          setActiveAgent("risho");
          const encoder2 = new TextEncoder();
          const data2 = encoder2.encode(docData?.content || "");
          const hashBuffer2 = await crypto.subtle.digest("SHA-256", data2);
          const hashArray2 = Array.from(new Uint8Array(hashBuffer2));
          const hashHex2 = hashArray2.map((b) => b.toString(16).padStart(2, "0")).join("");
          const hashMatch = hashHex2 === state.documentHash;
          updateStep(8, hashMatch ? "done" : "error", `Hash ${hashMatch ? "MATCH" : "MISMATCH"}: ${hashHex2.substring(0, 32)}...`);
          setRishoContent(
            <div className="space-y-2">
              <div className={`flex items-center gap-2 ${hashMatch ? "text-emerald-400" : "text-red-400"}`}>
                {hashMatch ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                <span className="text-sm font-semibold">Hash {hashMatch ? "MATCH" : "MISMATCH"}</span>
              </div>
              <div className="bg-slate-900 rounded p-2 text-xs font-mono text-yellow-400 break-all">
                {hashHex2}
              </div>
              <div className="text-xs text-slate-500">
                {hashMatch ? "✓ Document integrity confirmed — not tampered in transit" : "✗ Document was modified after signing"}
              </div>
            </div>
          );
          break;
        }

        case 9:
        case 10:
        case 11:
        case 12: {
          setActiveAgent("risho");
          if (stepId === 9) {
            setRishoContent(
              <div className="flex items-center gap-2 text-blue-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Running full 8-check validation pipeline...</span>
              </div>
            );
            const result = await validateMutation.mutateAsync({
              signatureBase64: state.signatureBase64,
              certPem: state.certPem,
              documentHash: state.documentHash,
            });

            const isValid = result.result === "valid" || result.result === "warning";
            setState((s) => ({ ...s, finalVerdict: isValid }));

            const allStepsPassed = (st: typeof result.steps[0]) =>
              st.status === "passed" || st.status === "warning";

            const sigStep = result.steps.find(s => s.name.toLowerCase().includes("signature") || s.name.toLowerCase().includes("cryptographic"));
            const chainStep = result.steps.find(s => s.name.toLowerCase().includes("chain"));
            const expiryStep = result.steps.find(s => s.name.toLowerCase().includes("expiry") || s.name.toLowerCase().includes("key usage"));

            updateStep(9, sigStep ? (allStepsPassed(sigStep) ? "done" : "error") : (isValid ? "done" : "error"),
              sigStep?.detail || (isValid ? "Signature verified" : "Signature invalid"));
            updateStep(10, chainStep ? (allStepsPassed(chainStep) ? "done" : "error") : (isValid ? "done" : "error"),
              chainStep?.detail || (isValid ? "Chain valid" : "Chain invalid"));
            updateStep(11, expiryStep ? (allStepsPassed(expiryStep) ? "done" : "error") : (isValid ? "done" : "error"),
              expiryStep?.detail || (isValid ? "Expiry OK" : "Expiry failed"));
            updateStep(12, isValid ? "done" : "error",
              isValid ? "VALID — All 8 checks passed" : `INVALID — ${result.message}`);

            setIsComplete(true);
            setActiveAgent(isValid ? "risho" : null);

            setRishoContent(
              <div className="space-y-3">
                <div className={`flex items-center gap-2 ${isValid ? "text-emerald-400" : "text-red-400"}`}>
                  {isValid ? <ShieldCheck className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                  <span className="font-bold text-base">{isValid ? "SIGNATURE VALID" : "SIGNATURE INVALID"}</span>
                </div>
                <div className="space-y-1">
                  {result.steps.map((step, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs">
                      {(step.status === "passed" || step.status === "warning")
                        ? <CheckCircle className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                        : <XCircle className="w-3 h-3 text-red-400 flex-shrink-0" />}
                      <span className={(step.status === "passed" || step.status === "warning") ? "text-slate-300" : "text-red-300"}>{step.name}</span>
                      <span className="text-slate-500 truncate">{step.detail}</span>
                    </div>
                  ))}
                </div>
                {isValid && (
                  <div className="bg-emerald-900/30 border border-emerald-700/50 rounded p-2 text-xs text-emerald-300">
                    Risho confirms: This document was signed by Shahul using a valid certificate. Non-repudiation established.
                  </div>
                )}
              </div>
            );

            await saveSessionMutation.mutateAsync({
              session: {
                id: crypto.randomUUID(),
                createdAt: Date.now(),
                status: isValid ? "validated" : "failed",
                senderName: "Shahul (Agent)",
                receiverName: "Risho (Agent)",
                documentName: "MSA_Version_1.docx",
                certSerial: state.certSerial,
                certSubject: state.certSubject,
                documentHash: state.documentHash,
                signatureBase64: state.signatureBase64,
                signatureFormat: "CMS-SignedData (PKCS#7)",
                validationResult: result.result,
                validationMessage: result.message,
                validationSteps: result.steps,
                validatedAt: result.validatedAt,
              }
            });
          }
          break;
        }
      }

      if (stepId < 12 && stepId !== 9) {
        setCurrentStep(stepId);
      } else if (stepId === 9) {
        setCurrentStep(12);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Step failed";
      updateStep(stepId, "error", msg);
      toast.error(`Step ${stepId} failed: ${msg}`);
    } finally {
      setIsRunning(false);
    }
  }, [isRunning, state, docData, generateKeyMutation, issueCertMutation, signDocumentMutation, validateMutation, saveSessionMutation, updateStep]);

  const reset = useCallback(() => {
    setCurrentStep(0);
    setIsRunning(false);
    setIsComplete(false);
    setActiveAgent(null);
    setShahulContent(null);
    setRishoContent(null);
    setTransmitting(false);
    setState({
      privateKeyPem: "", certPem: "", certSerial: "", certSubject: "",
      certExpiry: "", signatureBase64: "", documentBase64: "", documentHash: "", signingTime: "",
      algorithm: "RSA-2048", hashAlgorithm: "SHA-256", finalVerdict: null,
    });
    setSteps((prev) => prev.map((s) => ({ ...s, status: "idle", result: undefined })));
  }, []);

  const nextStep = useCallback(() => {
    const nextId = currentStep + 1;
    if (nextId <= 12 && !isRunning) {
      executeStep(nextId);
    }
  }, [currentStep, isRunning, executeStep]);

  const canAdvance = !isRunning && currentStep < 12 && !isComplete;

  // ─── Download .p7m ─────────────────────────────────────────────────────────
  const downloadP7m = useCallback(() => {
    if (!state.signatureBase64) return;
    try {
      // Decode Base64 → binary bytes
      const binaryStr = atob(state.signatureBase64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: "application/pkcs7-mime" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "MSA_Version_1_signed.p7m";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Downloaded MSA_Version_1_signed.p7m", {
        description: "Inspect with: openssl cms -in MSA_Version_1_signed.p7m -inform DER -noout -print",
        duration: 6000,
      });
    } catch {
      toast.error("Download failed — signature not yet generated");
    }
  }, [state.signatureBase64]);

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {showConfig && <ConfigPanel stepId={configStepId} onClose={() => setShowConfig(false)} />}

      {/* Header */}
      <div className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
              <Play className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-white font-bold text-lg leading-none">Signature Playground</h1>
              <p className="text-slate-400 text-xs mt-0.5">Click the <Info className="w-3 h-3 inline text-blue-400" /> icon on any step, or press Alt+F1, for deep technical details</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Tab switcher */}
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
              <button
                onClick={() => setActiveTab("simulation")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  activeTab === "simulation"
                    ? "bg-blue-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Play className="w-3 h-3 inline mr-1" />
                Simulation
              </button>
              <button
                onClick={() => setActiveTab("validate")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  activeTab === "validate"
                    ? "bg-emerald-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Search className="w-3 h-3 inline mr-1" />
                Validate .p7s
              </button>
            </div>
            {activeTab === "simulation" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openStepInfo(currentStep)}
                  className="border-slate-700 text-slate-300 hover:text-white hover:border-blue-500 text-xs"
                >
                  <Info className="w-3.5 h-3.5 mr-1.5" />
                  Alt+F1
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={reset}
                  className="border-slate-700 text-slate-300 hover:text-white text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                  Reset
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {activeTab === "validate" && <ValidateP7sPanel mutation={validateP7sMutation} />}
        {activeTab === "simulation" && <>
        {/* Document Banner */}
        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
            <FileText className="w-5 h-5 text-blue-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold">MSA_Version_1.docx — Master Services Agreement</p>
            <p className="text-slate-400 text-sm truncate">
              {docData?.wordCount ?? "..."} words | {docData?.charCount ?? "..."} characters | Will be embedded inside the PKCS#7 envelope
            </p>
          </div>
          <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30 flex-shrink-0">
            Ready to Sign
          </Badge>
        </div>

        {/* Main Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left — Shahul */}
          <AgentCard name="Shahul" role="Signer · Agent 1" avatar="👤" borderColor="border-blue-500" isActive={activeAgent === "shahul"}>
            {shahulContent || (
              <div className="text-slate-500 text-sm text-center py-4">
                <User className="w-8 h-8 mx-auto mb-2 opacity-30" />
                Waiting to start...
              </div>
            )}
          </AgentCard>

          {/* Center — Transmission */}
          <div className="flex flex-col items-center justify-center gap-3">
            <div className={`transition-all duration-500 ${transmitting ? "opacity-100" : "opacity-30"}`}>
              <div className="flex items-center gap-2">
                <div className={`w-3 h-3 rounded-full bg-blue-500 ${transmitting ? "animate-ping" : ""}`} />
                <ArrowRight className={`w-6 h-6 text-purple-400 ${transmitting ? "animate-bounce" : ""}`} />
                <div className={`w-3 h-3 rounded-full bg-emerald-500 ${transmitting ? "animate-ping" : ""}`} />
              </div>
              {transmitting && (
                <p className="text-purple-400 text-xs text-center mt-2 animate-pulse">Transmitting PKCS#7 envelope...</p>
              )}
            </div>

            <div className="text-center">
              <div className="text-2xl font-bold text-white">{currentStep}</div>
              <div className="text-slate-500 text-xs">of 12 steps</div>
              <div className="w-24 h-1.5 bg-slate-700 rounded-full mt-2 mx-auto">
                <div className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full transition-all duration-500" style={{ width: `${(currentStep / 12) * 100}%` }} />
              </div>
            </div>

            <div className="flex flex-col gap-2 w-full">
              {!isComplete ? (
                <Button
                  onClick={nextStep}
                  disabled={!canAdvance}
                  className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white w-full"
                >
                  {isRunning ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Running...</>
                  ) : currentStep === 0 ? (
                    <><Play className="w-4 h-4 mr-2" />Start</>
                  ) : (
                    <><ChevronRight className="w-4 h-4 mr-2" />Next Step</>
                  )}
                </Button>
              ) : (
                <div className={`rounded-lg p-3 text-center border ${
                  state.finalVerdict === true
                    ? "bg-emerald-900/30 border-emerald-700/50 text-emerald-400"
                    : "bg-red-900/30 border-red-700/50 text-red-400"
                }`}>
                  {state.finalVerdict === true ? (
                    <><ShieldCheck className="w-5 h-5 mx-auto mb-1" /><p className="font-bold text-sm">VALID</p></>
                  ) : (
                    <><AlertCircle className="w-5 h-5 mx-auto mb-1" /><p className="font-bold text-sm">INVALID</p></>
                  )}
                </div>
              )}

              {/* Download .p7m — appears once Step 5 is done */}
              {state.signatureBase64 && (
                <Button
                  variant="outline"
                  onClick={downloadP7m}
                  className="border-purple-700 text-purple-300 hover:bg-purple-900/30 hover:text-purple-200 w-full text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-2" />
                  Download .p7m (PKCS#7 envelope)
                </Button>
              )}
            </div>
          </div>

          {/* Right — Risho */}
          <AgentCard name="Risho" role="Verifier · Agent 2" avatar="🤖" borderColor="border-emerald-500" isActive={activeAgent === "risho"}>
            {rishoContent || (
              <div className="text-slate-500 text-sm text-center py-4">
                <Bot className="w-8 h-8 mx-auto mb-2 opacity-30" />
                Awaiting document...
              </div>
            )}
          </AgentCard>
        </div>

        {/* Step Pipeline */}
        <Card className="bg-slate-900 border-slate-700">
          <CardHeader className="pb-3">
            <CardTitle className="text-slate-200 text-base flex items-center gap-2">
              <div className="w-5 h-5 rounded bg-slate-700 flex items-center justify-center">
                <ChevronRight className="w-3 h-3 text-slate-400" />
              </div>
              Step Pipeline — Click <Info className="w-3 h-3 text-blue-400 inline" /> on any step to understand what it does
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {steps.map((step) => (
                <StepRow
                  key={step.id}
                  step={step}
                  isCurrent={step.id === currentStep + 1 && step.status === "idle"}
                  onInfoClick={() => openStepInfo(step.id)}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Key insight banner */}
        <div className="bg-blue-950/30 border border-blue-800/50 rounded-lg p-4 text-sm text-slate-300">
          <p className="font-semibold text-blue-400 mb-1">What Shahul actually sends to Risho</p>
          <p>A single Base64-encoded <strong>PKCS#7 CMS SignedData</strong> blob — <em>not</em> a separate .docx file. The document text, the RSA signature, and Shahul's X.509 certificate are all packed inside this one envelope. Risho unpacks it and verifies all three components independently.</p>
        </div>
        </>}
      </div>
    </div>
  );
}
