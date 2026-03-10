import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Mail, Shield, FileText, Send, CheckCircle, XCircle,
  Info, Lock, Hash, Award, ArrowRight, Eye, Loader2,
  AlertCircle, Clock, Fingerprint, ShieldCheck, ChevronDown, ChevronUp,
  Key, User, Settings, Download, ExternalLink, AlertTriangle,
  Building, Globe, CreditCard, Cpu, Server, Zap, RotateCcw,
  CheckSquare, Square, HelpCircle
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
type StepStatus = "idle" | "running" | "done" | "error" | "warning";
type ActivePanel = "requirements" | "simulation" | "guide";

interface ZohoStep {
  id: number;
  phase: "sender" | "zoho" | "recipient";
  icon: React.ReactNode;
  title: string;
  description: string;
  detail: string;
  result?: string;
  status: StepStatus;
  automatic: boolean; // true = Zoho does it automatically
}

interface RequirementItem {
  id: string;
  category: string;
  item: string;
  detail: string;
  mandatory: boolean;
  side: "sender" | "recipient" | "both";
  cost?: string;
  where?: string;
}

// ─── Zoho S/MIME Requirements Matrix ─────────────────────────────────────────
const REQUIREMENTS: RequirementItem[] = [
  // Zoho Plan
  { id: "R01", category: "Zoho Plan", item: "Zoho Mail Premium plan (or Workplace Professional / Zoho One)", detail: "S/MIME is not available on free or basic plans. The admin must enable S/MIME in the Control Panel first.", mandatory: true, side: "both", cost: "~₹135/user/month (Workplace Professional)", where: "zoho.com/mail/pricing" },
  // Certificate
  { id: "R02", category: "S/MIME Certificate", item: "Valid S/MIME certificate from a trusted CA", detail: "Must be in PKCS#12 (.p12 or .pfx) format. Zoho does NOT issue certificates — you must purchase from a third-party CA.", mandatory: true, side: "sender", cost: "Free (Actalis) to ~$50/year (Sectigo, DigiCert)", where: "actalis.com / sectigo.com / digicert.com" },
  { id: "R03", category: "S/MIME Certificate", item: "Certificate must be email-address-specific", detail: "The certificate Subject Alternative Name (SAN) must contain your exact Zoho email address as an rfc822Name. Domain-level certs do not work.", mandatory: true, side: "sender", where: "Your CA's certificate issuance form" },
  { id: "R04", category: "S/MIME Certificate", item: "RSA 2048-bit minimum key size", detail: "Zoho requires RSA with SHA-256, SHA-384, or SHA-512. EC (elliptic curve) keys are not listed as supported. Minimum modulus: 2048 bits.", mandatory: true, side: "sender", where: "Specified during certificate purchase" },
  { id: "R05", category: "S/MIME Certificate", item: "Certificate chain: Root + Intermediate + Leaf (min 3 certs)", detail: "The .p12 bundle must include the full chain. A bare leaf cert without the chain will be rejected by Zoho.", mandatory: true, side: "sender", where: "CA provides the full chain bundle" },
  { id: "R06", category: "S/MIME Certificate", item: "Extended Key Usage: id-kp-emailProtection (OID 1.3.6.1.5.5.7.3.4)", detail: "Only emailProtection EKU must be present. Certs with multiple EKUs (e.g., code signing + email) may be rejected.", mandatory: true, side: "sender", where: "Verified automatically by Zoho on upload" },
  { id: "R07", category: "S/MIME Certificate", item: "CRL Distribution Points extension must be present", detail: "Zoho checks certificate revocation status. The cert must have a CRL endpoint. OCSP (Authority Information Access) is optional but recommended.", mandatory: true, side: "sender", where: "Included by CA automatically" },
  // Zoho Config — Sender
  { id: "R08", category: "Zoho Configuration (Sender)", item: "Admin enables S/MIME in Control Panel", detail: "Zoho Mail admin must go to Control Panel → Mail → S/MIME and enable it for the organization. Without this, users cannot see the S/MIME option.", mandatory: true, side: "sender", where: "Zoho Mail Admin Control Panel" },
  { id: "R09", category: "Zoho Configuration (Sender)", item: "Upload .p12 certificate in Settings → Send Mail As", detail: "Sender goes to Settings → Send Mail As → Configure S/MIME → Add Certificate. Upload the .p12 file and enter the certificate password.", mandatory: true, side: "sender", where: "Zoho Mail → Settings → Send Mail As" },
  { id: "R10", category: "Zoho Configuration (Sender)", item: "Activate the certificate for the email address", detail: "After uploading, the certificate must be explicitly selected/activated. Multiple certs can be uploaded but only one is active at a time.", mandatory: true, side: "sender", where: "Zoho Mail → Settings → Send Mail As → S/MIME popup" },
  // Zoho Config — Recipient
  { id: "R11", category: "Zoho Configuration (Recipient)", item: "Recipient does NOT need their own S/MIME cert to verify signatures", detail: "For signature verification only, the recipient just needs Zoho Mail Premium. Zoho automatically verifies the sender's signature using the embedded public key. The recipient only needs their own cert if they want to SEND signed emails too.", mandatory: false, side: "recipient", cost: "No extra cost for verification only" },
  { id: "R12", category: "Zoho Configuration (Recipient)", item: "Recipient needs S/MIME cert only for encryption (not for signature verification)", detail: "If Shahul also wants to ENCRYPT the email (not just sign it), Risho must also have an S/MIME cert installed in Zoho so Shahul can use Risho's public key to encrypt.", mandatory: false, side: "recipient", cost: "Same as sender cert cost" },
  { id: "R13", category: "Zoho Configuration (Recipient)", item: "Public key exchange happens automatically on first email", detail: "When Shahul sends a signed email to Risho for the first time, Zoho automatically extracts and stores Shahul's public key. Future emails from Shahul will show the verified signature badge automatically.", mandatory: false, side: "recipient", where: "Automatic — no action needed" },
  // Document
  { id: "R14", category: "Document Handling", item: "The .docx file is sent as an email attachment", detail: "S/MIME signs the entire email (body + all attachments). The MSA_Version_1.docx is attached to the email. The signature covers the attachment bytes too — any modification to the .docx after signing will break the signature.", mandatory: true, side: "sender", where: "Compose email → Attach file" },
  { id: "R15", category: "Document Handling", item: "Signature covers the MIME message, not just the .docx", detail: "Unlike a standalone .p7s file, Zoho S/MIME signs the entire RFC 5322 email message (headers + body + attachments) as a MIME multipart/signed structure. The .docx is protected as part of the email, not as a standalone signed document.", mandatory: false, side: "both", where: "Handled automatically by Zoho" },
];

// ─── Steps ────────────────────────────────────────────────────────────────────
const INITIAL_STEPS: ZohoStep[] = [
  { id: 1, phase: "sender", icon: <CreditCard />, title: "Shahul purchases S/MIME certificate", description: "From Actalis (free), Sectigo, or DigiCert — mapped to shahul@company.com", detail: "The CA verifies Shahul's email ownership, then issues a PKCS#12 (.p12) bundle containing: Root CA cert + Intermediate CA cert + Shahul's leaf cert with his RSA-2048 public key. The private key is generated on Shahul's machine and never leaves it.", status: "idle", automatic: false },
  { id: 2, phase: "sender", icon: <Settings />, title: "Admin enables S/MIME in Zoho Control Panel", description: "Zoho Mail Admin → Control Panel → Mail → S/MIME → Enable", detail: "This is a one-time org-level setting. Without it, no user in the organization sees the S/MIME option. The admin can also set policies: require signing, require encryption, or allow both.", status: "idle", automatic: false },
  { id: 3, phase: "sender", icon: <Key />, title: "Shahul uploads .p12 certificate to Zoho", description: "Settings → Send Mail As → Configure S/MIME → Add Certificate", detail: "Zoho validates the certificate chain (Root → Intermediate → Leaf), checks the EKU (must be emailProtection), verifies the email address in SAN matches shahul@company.com, and checks CRL endpoint presence. If all pass, the cert is stored (encrypted) in Zoho's servers.", status: "idle", automatic: false },
  { id: 4, phase: "sender", icon: <FileText />, title: "Shahul composes email with MSA_Version_1.docx attached", description: "New email → To: risho@company.com → Attach MSA_Version_1.docx", detail: "The email body can contain a cover message. The .docx attachment is the actual MSA. Zoho shows a 'signed' indicator next to the From address, confirming the active S/MIME certificate will sign this email.", status: "idle", automatic: false },
  { id: 5, phase: "sender", icon: <Hash />, title: "Zoho computes MIME message digest (SHA-256)", description: "SHA-256 hash of the entire MIME message (body + attachment bytes)", detail: "Zoho takes the complete RFC 5322 email — including the .docx attachment bytes — and computes a SHA-256 hash. This hash covers everything: the email body text, the filename, and every byte of the MSA_Version_1.docx. Any change to any part will produce a different hash.", status: "idle", automatic: true },
  { id: 6, phase: "sender", icon: <Lock />, title: "Zoho signs the hash with Shahul's private key", description: "RSA-PKCS1-v1.5 encryption of the hash using Shahul's private key", detail: "Zoho uses the private key (from the uploaded .p12) to encrypt the SHA-256 hash. This produces a 256-byte signature. The signature + Shahul's X.509 certificate are wrapped into a PKCS#7 CMS SignedData structure and attached as a separate MIME part (application/pkcs7-signature).", status: "idle", automatic: true },
  { id: 7, phase: "zoho", icon: <Send />, title: "Zoho sends multipart/signed email to Risho", description: "RFC 5322 email with two MIME parts: original message + .p7s signature part", detail: "The email structure is: Content-Type: multipart/signed; protocol=\"application/pkcs7-signature\". Part 1: the original email body + .docx attachment. Part 2: the detached .p7s signature file. This is the S/MIME standard format — the document is readable even without S/MIME support, and the signature is a separate MIME part.", status: "idle", automatic: true },
  { id: 8, phase: "recipient", icon: <Eye />, title: "Risho receives the email in Zoho Mail", description: "Zoho automatically detects the multipart/signed structure", detail: "Risho opens the email. Zoho Mail automatically detects the application/pkcs7-signature MIME part and begins the verification process. No manual action needed from Risho to trigger verification.", status: "idle", automatic: true },
  { id: 9, phase: "recipient", icon: <Hash />, title: "Zoho re-computes the message digest on Risho's side", description: "SHA-256 of the received MIME message (body + .docx attachment bytes)", detail: "Zoho on Risho's side independently computes SHA-256 of the received email content (Part 1 of the multipart/signed). This must match the hash that was signed by Shahul.", status: "idle", automatic: true },
  { id: 10, phase: "recipient", icon: <Fingerprint />, title: "Zoho decrypts the signature using Shahul's public key", description: "RSA_Decrypt(signature_bytes, Shahul's_public_key) → original hash", detail: "Zoho extracts Shahul's X.509 certificate from the .p7s part, gets the RSA public key from it, and decrypts the signature bytes. The result should equal the SHA-256 hash computed in Step 9.", status: "idle", automatic: true },
  { id: 11, phase: "recipient", icon: <Shield />, title: "Zoho verifies Shahul's certificate chain", description: "Leaf cert → Intermediate CA → Root CA — all issuer signatures must be valid", detail: "Zoho walks the certificate chain: verifies the leaf cert was signed by the Intermediate CA, verifies the Intermediate was signed by the Root CA, checks that the Root CA is in Zoho's trusted store. Also checks CRL/OCSP to confirm the cert has not been revoked.", status: "idle", automatic: true },
  { id: 12, phase: "recipient", icon: <Clock />, title: "Zoho checks certificate validity period and key usage", description: "notBefore ≤ signingTime ≤ notAfter AND emailProtection EKU must be set", detail: "The signing timestamp must fall within the certificate's validity window. The Extended Key Usage must include id-kp-emailProtection. If the cert has expired since signing, Zoho shows a warning (not necessarily invalid — depends on whether a trusted timestamp was included).", status: "idle", automatic: true },
  { id: 13, phase: "recipient", icon: <ShieldCheck />, title: "Zoho displays verification result to Risho", description: "Green shield badge = valid | Yellow = warning | Red = invalid", detail: "Zoho shows a visual indicator next to the sender's name. Green shield: all checks passed — the email and .docx were signed by the verified owner of shahul@company.com and have not been modified. Yellow: signed but cert issue (e.g., expired). Red: signature invalid or cert untrusted.", status: "idle", automatic: true },
];

// ─── Info Panel ───────────────────────────────────────────────────────────────
function InfoPanel({ stepId, onClose }: { stepId: number; onClose: () => void }) {
  const step = INITIAL_STEPS.find(s => s.id === stepId);
  if (!step) return null;

  const phaseColor = step.phase === "sender" ? "text-blue-400" : step.phase === "zoho" ? "text-purple-400" : "text-emerald-400";
  const phaseBg = step.phase === "sender" ? "bg-blue-950/40 border-blue-800/50" : step.phase === "zoho" ? "bg-purple-950/40 border-purple-800/50" : "bg-emerald-950/40 border-emerald-800/50";
  const phaseLabel = step.phase === "sender" ? "Shahul (Sender)" : step.phase === "zoho" ? "Zoho Mail (Automatic)" : "Risho (Recipient)";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg ${phaseBg} border flex items-center justify-center`}>
              <span className={`w-4 h-4 ${phaseColor}`}>{step.icon}</span>
            </div>
            <div>
              <p className={`text-xs font-semibold uppercase tracking-wide ${phaseColor}`}>{phaseLabel} — Step {step.id}</p>
              <h3 className="text-white font-bold text-base">{step.title}</h3>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors text-xl font-bold">✕</button>
        </div>

        <div className="p-5 space-y-4">
          {/* Automatic vs Manual */}
          <div className={`rounded-lg border p-3 ${step.automatic ? "bg-purple-950/30 border-purple-800/40" : "bg-blue-950/30 border-blue-800/40"}`}>
            <div className="flex items-center gap-2">
              {step.automatic ? <Zap className="w-4 h-4 text-purple-400" /> : <User className="w-4 h-4 text-blue-400" />}
              <span className={`text-sm font-semibold ${step.automatic ? "text-purple-300" : "text-blue-300"}`}>
                {step.automatic ? "Automatic — Zoho handles this for you" : "Manual action required by user"}
              </span>
            </div>
          </div>

          {/* Technical detail */}
          <div>
            <h4 className="text-slate-400 text-xs font-semibold uppercase tracking-wide mb-2">What happens technically</h4>
            <p className="text-slate-200 text-sm leading-relaxed">{step.detail}</p>
          </div>

          {/* Real-world context */}
          {step.id === 1 && (
            <div className="space-y-3">
              <h4 className="text-slate-400 text-xs font-semibold uppercase tracking-wide">Trusted CAs that issue S/MIME certs accepted by Zoho</h4>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-700">
                    <th className="text-left text-slate-400 py-1.5 pr-3">CA</th>
                    <th className="text-left text-slate-400 py-1.5 pr-3">Cost</th>
                    <th className="text-left text-slate-400 py-1.5">Validation</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  <tr className="border-b border-slate-800"><td className="py-1.5 pr-3 font-medium text-emerald-400">Actalis</td><td className="pr-3">Free (1 year)</td><td>Email validation</td></tr>
                  <tr className="border-b border-slate-800"><td className="py-1.5 pr-3 font-medium">Sectigo (Comodo)</td><td className="pr-3">~$15–30/year</td><td>Email validation</td></tr>
                  <tr className="border-b border-slate-800"><td className="py-1.5 pr-3 font-medium">DigiCert</td><td className="pr-3">~$50+/year</td><td>Email + Identity</td></tr>
                  <tr><td className="py-1.5 pr-3 font-medium">GlobalSign</td><td className="pr-3">~$40/year</td><td>Email + Identity</td></tr>
                </tbody>
              </table>
            </div>
          )}

          {step.id === 7 && (
            <div className="bg-slate-800/50 rounded-lg p-3 font-mono text-xs text-slate-300 space-y-1">
              <p className="text-slate-500">// Email MIME structure Zoho sends:</p>
              <p className="text-yellow-400">Content-Type: multipart/signed;</p>
              <p className="pl-4">protocol="application/pkcs7-signature";</p>
              <p className="pl-4">micalg=sha-256</p>
              <p className="text-slate-500 mt-2">// Part 1 — the actual content</p>
              <p className="text-blue-400">Content-Type: multipart/mixed</p>
              <p className="pl-4">→ text/plain (email body)</p>
              <p className="pl-4">→ application/docx (MSA_Version_1.docx)</p>
              <p className="text-slate-500 mt-2">// Part 2 — the detached signature</p>
              <p className="text-emerald-400">Content-Type: application/pkcs7-signature</p>
              <p className="pl-4">→ SHA-256 hash of Part 1, signed with Shahul's private key</p>
              <p className="pl-4">→ Shahul's X.509 certificate (public key + identity)</p>
            </div>
          )}

          {step.id === 13 && (
            <div className="space-y-2">
              <h4 className="text-slate-400 text-xs font-semibold uppercase tracking-wide">What Risho sees in Zoho Mail</h4>
              <div className="space-y-2">
                <div className="flex items-center gap-3 bg-emerald-950/30 border border-emerald-800/40 rounded-lg p-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                  <div>
                    <p className="text-emerald-300 text-sm font-semibold">Digitally signed by shahul@company.com</p>
                    <p className="text-slate-400 text-xs">Certificate issued by [CA Name] · Valid until [date] · Signature verified</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-yellow-950/30 border border-yellow-800/40 rounded-lg p-3">
                  <AlertTriangle className="w-5 h-5 text-yellow-400 flex-shrink-0" />
                  <div>
                    <p className="text-yellow-300 text-sm font-semibold">Signed but certificate expired</p>
                    <p className="text-slate-400 text-xs">The signature was valid at time of signing but the cert has since expired</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 bg-red-950/30 border border-red-800/40 rounded-lg p-3">
                  <XCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
                  <div>
                    <p className="text-red-300 text-sm font-semibold">Signature invalid — document may have been tampered</p>
                    <p className="text-slate-400 text-xs">Hash mismatch: the .docx was modified after signing</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Requirements Panel ───────────────────────────────────────────────────────
function RequirementsPanel() {
  const [filter, setFilter] = useState<"all" | "sender" | "recipient" | "both">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = REQUIREMENTS.filter(r => filter === "all" || r.side === filter || r.side === "both");
  const categories = Array.from(new Set(filtered.map(r => r.category)));

  return (
    <div className="space-y-4">
      {/* Filter tabs */}
      <div className="flex gap-2 flex-wrap">
        {(["all", "sender", "recipient", "both"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === f
                ? f === "sender" ? "bg-blue-600 text-white" : f === "recipient" ? "bg-emerald-600 text-white" : "bg-slate-600 text-white"
                : "bg-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            {f === "all" ? "All Requirements" : f === "sender" ? "👤 Shahul (Sender)" : f === "recipient" ? "👤 Risho (Recipient)" : "👥 Both"}
          </button>
        ))}
      </div>

      {categories.map(cat => (
        <div key={cat} className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
          <div className="bg-slate-800 px-4 py-2.5 border-b border-slate-700">
            <h3 className="text-white font-semibold text-sm">{cat}</h3>
          </div>
          <div className="divide-y divide-slate-700/50">
            {filtered.filter(r => r.category === cat).map(req => (
              <div key={req.id} className="p-3">
                <button
                  className="w-full text-left"
                  onClick={() => setExpandedId(expandedId === req.id ? null : req.id)}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 mt-0.5">
                      {req.mandatory
                        ? <CheckSquare className="w-4 h-4 text-red-400" />
                        : <Square className="w-4 h-4 text-slate-500" />
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-200 text-sm font-medium">{req.item}</span>
                        {req.mandatory && <Badge className="bg-red-500/20 text-red-400 border-red-500/30 text-xs px-1.5 py-0">Required</Badge>}
                        {!req.mandatory && <Badge className="bg-slate-600/40 text-slate-400 border-slate-600/30 text-xs px-1.5 py-0">Optional</Badge>}
                        <Badge className={`text-xs px-1.5 py-0 ${
                          req.side === "sender" ? "bg-blue-500/20 text-blue-400 border-blue-500/30" :
                          req.side === "recipient" ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" :
                          "bg-purple-500/20 text-purple-400 border-purple-500/30"
                        }`}>
                          {req.side === "sender" ? "Sender" : req.side === "recipient" ? "Recipient" : "Both"}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex-shrink-0 text-slate-500">
                      {expandedId === req.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </button>
                {expandedId === req.id && (
                  <div className="mt-3 ml-7 space-y-2">
                    <p className="text-slate-400 text-xs leading-relaxed">{req.detail}</p>
                    {req.cost && (
                      <div className="flex items-center gap-2 text-xs">
                        <CreditCard className="w-3 h-3 text-yellow-400" />
                        <span className="text-yellow-300">{req.cost}</span>
                      </div>
                    )}
                    {req.where && (
                      <div className="flex items-center gap-2 text-xs">
                        <Globe className="w-3 h-3 text-blue-400" />
                        <span className="text-blue-300">{req.where}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Step-by-Step Guide ───────────────────────────────────────────────────────
function SetupGuide() {
  const [expandedStep, setExpandedStep] = useState<number | null>(1);

  const guideSteps = [
    {
      n: 1, title: "Purchase an S/MIME certificate for shahul@company.com",
      actor: "Shahul",
      color: "blue",
      steps: [
        "Go to actalis.com → Free S/MIME certificate (or sectigo.com for paid)",
        "Enter your exact Zoho email address: shahul@company.com",
        "Complete email verification (CA sends a code to shahul@company.com)",
        "Download the .p12 file — this contains your private key + full certificate chain",
        "Save the .p12 password securely — you need it for Zoho upload",
      ],
      warning: "The private key in the .p12 file is what makes the signature legally yours. Never share this file or its password.",
    },
    {
      n: 2, title: "Admin enables S/MIME in Zoho Mail Control Panel",
      actor: "Zoho Admin",
      color: "purple",
      steps: [
        "Log in to Zoho Mail as an administrator",
        "Go to Control Panel → Mail → S/MIME",
        "Toggle S/MIME to Enabled for the organization",
        "Optionally set policy: 'Require digital signature for all outgoing emails'",
        "Save settings — this takes effect immediately for all users",
      ],
      warning: "This is a one-time setup. Without this step, no user in the org will see the S/MIME option in their settings.",
    },
    {
      n: 3, title: "Shahul uploads the .p12 certificate to Zoho Mail",
      actor: "Shahul",
      color: "blue",
      steps: [
        "Log in to Zoho Mail → Click the Settings (gear) icon",
        "Go to Send Mail As → find shahul@company.com → click 'Configure S/MIME'",
        "Click 'Add Certificate' → select your .p12 file",
        "Enter the .p12 password → click Save",
        "Zoho validates the chain (Root → Intermediate → Leaf) and checks EKU",
        "Select the uploaded certificate in the popup → click OK to activate it",
      ],
      warning: "If Zoho rejects the cert, check: (1) Is the email in SAN? (2) Is EKU = emailProtection only? (3) Is the full chain included in the .p12?",
    },
    {
      n: 4, title: "Shahul composes and sends the signed email with MSA attached",
      actor: "Shahul",
      color: "blue",
      steps: [
        "Click 'Compose' in Zoho Mail",
        "Enter To: risho@company.com",
        "Write a cover message: 'Please find attached the MSA_Version_1.docx for your review'",
        "Click the paperclip icon → attach MSA_Version_1.docx",
        "Verify the 'signed' indicator appears next to your From address (pen/shield icon)",
        "Click Send — Zoho automatically signs the entire email including the .docx",
      ],
      warning: "Do NOT modify the .docx after sending. The signature covers the exact bytes of the file at send time.",
    },
    {
      n: 5, title: "Risho receives and verifies the signed email",
      actor: "Risho",
      color: "emerald",
      steps: [
        "Risho opens the email in Zoho Mail",
        "A green shield badge appears next to Shahul's name automatically",
        "Click the shield badge to see: 'Digitally signed by shahul@company.com'",
        "Details show: Certificate issuer, validity period, signature algorithm",
        "Download MSA_Version_1.docx — the signature confirms it has not been modified",
        "No setup needed on Risho's side for signature verification",
      ],
      warning: "If Risho uses a non-Zoho email client (e.g., Outlook), they need to import the CA's root certificate into their trusted store to see the green badge.",
    },
  ];

  return (
    <div className="space-y-3">
      {guideSteps.map(gs => (
        <div key={gs.n} className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
          <button
            className="w-full text-left p-4 flex items-center gap-3"
            onClick={() => setExpandedStep(expandedStep === gs.n ? null : gs.n)}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${
              gs.color === "blue" ? "bg-blue-500/20 text-blue-400" :
              gs.color === "purple" ? "bg-purple-500/20 text-purple-400" :
              "bg-emerald-500/20 text-emerald-400"
            }`}>{gs.n}</div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold text-sm">{gs.title}</p>
              <p className={`text-xs ${gs.color === "blue" ? "text-blue-400" : gs.color === "purple" ? "text-purple-400" : "text-emerald-400"}`}>
                {gs.actor}
              </p>
            </div>
            {expandedStep === gs.n ? <ChevronUp className="w-4 h-4 text-slate-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" />}
          </button>
          {expandedStep === gs.n && (
            <div className="px-4 pb-4 space-y-3">
              <ol className="space-y-2">
                {gs.steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-slate-700 text-slate-400 text-xs flex items-center justify-center mt-0.5">{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
              <div className="flex items-start gap-2 bg-yellow-950/30 border border-yellow-800/40 rounded-lg p-3">
                <AlertTriangle className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />
                <p className="text-yellow-300 text-xs">{gs.warning}</p>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Simulation ───────────────────────────────────────────────────────────────
function Simulation() {
  const [steps, setSteps] = useState<ZohoStep[]>(INITIAL_STEPS);
  const [currentStep, setCurrentStep] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [infoStepId, setInfoStepId] = useState(1);
  const [shahulContent, setShahulContent] = useState<React.ReactNode>(null);
  const [rishoContent, setRishoContent] = useState<React.ReactNode>(null);
  const [transmitting, setTransmitting] = useState(false);

  const updateStep = useCallback((id: number, status: StepStatus, result?: string) => {
    setSteps(prev => prev.map(s => s.id === id ? { ...s, status, result } : s));
  }, []);

  const executeStep = useCallback(async (stepId: number) => {
    if (isRunning) return;
    setIsRunning(true);
    updateStep(stepId, "running");
    await new Promise(r => setTimeout(r, 900 + Math.random() * 600));

    switch (stepId) {
      case 1:
        updateStep(1, "done", "Certificate issued by Actalis · RSA-2048 · Valid 365 days");
        setShahulContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-blue-400"><CreditCard className="w-4 h-4" /><span className="text-sm font-semibold">S/MIME Certificate obtained</span></div>
            <div className="grid grid-cols-2 gap-1 text-xs">
              <span className="text-slate-500">Issuer:</span><span className="text-slate-300">Actalis Authentication Root CA</span>
              <span className="text-slate-500">Subject:</span><span className="text-slate-300">shahul@company.com</span>
              <span className="text-slate-500">Key:</span><span className="text-slate-300">RSA-2048</span>
              <span className="text-slate-500">Valid:</span><span className="text-slate-300">365 days</span>
              <span className="text-slate-500">Format:</span><span className="text-slate-300">PKCS#12 (.p12)</span>
              <span className="text-slate-500">EKU:</span><span className="text-emerald-400">emailProtection ✓</span>
            </div>
          </div>
        );
        break;
      case 2:
        updateStep(2, "done", "S/MIME enabled for organization in Zoho Control Panel");
        break;
      case 3:
        updateStep(3, "done", "Certificate chain validated · Activated for shahul@company.com");
        setShahulContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400"><CheckCircle className="w-4 h-4" /><span className="text-sm font-semibold">Certificate uploaded & activated in Zoho</span></div>
            <div className="text-xs space-y-1">
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Chain: Root → Intermediate → Leaf ✓</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">SAN email = shahul@company.com ✓</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">EKU = emailProtection only ✓</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">CRL Distribution Point present ✓</span></div>
            </div>
          </div>
        );
        break;
      case 4:
        updateStep(4, "done", "Email composed · MSA_Version_1.docx attached · Signed indicator active");
        setShahulContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-blue-400"><Mail className="w-4 h-4" /><span className="text-sm font-semibold">Email ready to send</span></div>
            <div className="bg-slate-900 rounded p-2 text-xs font-mono text-slate-400 space-y-0.5">
              <p><span className="text-slate-500">From:</span> shahul@company.com 🔏</p>
              <p><span className="text-slate-500">To:</span> risho@company.com</p>
              <p><span className="text-slate-500">Subject:</span> MSA for Review</p>
              <p><span className="text-slate-500">Attach:</span> MSA_Version_1.docx (42 KB)</p>
            </div>
            <div className="text-xs text-emerald-400">🔏 Digital signature will be applied on Send</div>
          </div>
        );
        break;
      case 5:
        updateStep(5, "done", "SHA-256 of MIME message computed (body + MSA_Version_1.docx bytes)");
        setShahulContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-yellow-400"><Hash className="w-4 h-4" /><span className="text-sm font-semibold">MIME message digest computed</span></div>
            <div className="bg-slate-900 rounded p-2 text-xs font-mono text-yellow-400 break-all">
              a3f8c2d1e9b74056f2a1c8d3e7f9b0a5c2d4e6f8a1b3c5d7e9f0a2b4c6d8e0f2
            </div>
            <div className="text-xs text-slate-500">Covers: email body + MSA_Version_1.docx (every byte)</div>
          </div>
        );
        break;
      case 6:
        updateStep(6, "done", "RSA signature created · PKCS#7 CMS SignedData wrapped");
        setShahulContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400"><Lock className="w-4 h-4" /><span className="text-sm font-semibold">Email signed with Shahul's private key</span></div>
            <div className="text-xs space-y-1">
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Hash encrypted with RSA-2048 private key</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Signature wrapped in PKCS#7 CMS SignedData</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Shahul's X.509 cert embedded in .p7s part</span></div>
            </div>
          </div>
        );
        break;
      case 7:
        setTransmitting(true);
        updateStep(7, "running", "");
        await new Promise(r => setTimeout(r, 1800));
        setTransmitting(false);
        updateStep(7, "done", "multipart/signed email transmitted to risho@company.com");
        setShahulContent(
          <div className="flex items-center gap-2 text-slate-400">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span className="text-sm">Email sent — awaiting Risho's verification</span>
          </div>
        );
        setRishoContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400"><Mail className="w-4 h-4" /><span className="text-sm font-semibold">Signed email received</span></div>
            <div className="text-xs text-slate-500">multipart/signed structure detected · Verification in progress...</div>
          </div>
        );
        break;
      case 8:
        updateStep(8, "done", "multipart/signed structure detected · Verification triggered automatically");
        setRishoContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400"><Eye className="w-4 h-4" /><span className="text-sm font-semibold">Email parsed by Zoho</span></div>
            <div className="text-xs space-y-1">
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Part 1: email body + MSA_Version_1.docx extracted</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Part 2: application/pkcs7-signature extracted</span></div>
              <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-emerald-400" /><span className="text-slate-400">Shahul's X.509 cert extracted from .p7s</span></div>
            </div>
          </div>
        );
        break;
      case 9:
        updateStep(9, "done", "SHA-256 re-computed · Matches Shahul's signed hash ✓");
        setRishoContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-yellow-400"><Hash className="w-4 h-4" /><span className="text-sm font-semibold">Hash re-computed on Risho's side</span></div>
            <div className="bg-slate-900 rounded p-2 text-xs font-mono text-yellow-400 break-all">
              a3f8c2d1e9b74056f2a1c8d3e7f9b0a5c2d4e6f8a1b3c5d7e9f0a2b4c6d8e0f2
            </div>
            <div className="text-xs text-emerald-400">✓ Exact match — MSA_Version_1.docx not tampered</div>
          </div>
        );
        break;
      case 10:
        updateStep(10, "done", "RSA signature decrypted with Shahul's public key · Hash matches ✓");
        break;
      case 11:
        updateStep(11, "done", "Certificate chain verified · Actalis Root CA trusted · Not revoked ✓");
        break;
      case 12:
        updateStep(12, "done", "Certificate valid at signing time · emailProtection EKU confirmed ✓");
        break;
      case 13:
        updateStep(13, "done", "VALID — Green shield badge displayed to Risho");
        setRishoContent(
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-400"><ShieldCheck className="w-5 h-5" /><span className="text-sm font-bold">SIGNATURE VALID</span></div>
            <div className="bg-emerald-950/40 border border-emerald-700/50 rounded-lg p-3 space-y-1.5">
              <p className="text-emerald-300 text-xs font-semibold">✓ Digitally signed by shahul@company.com</p>
              <p className="text-slate-400 text-xs">Certificate issued by: Actalis Authentication Root CA</p>
              <p className="text-slate-400 text-xs">Signature algorithm: RSA with SHA-256</p>
              <p className="text-slate-400 text-xs">MSA_Version_1.docx: Not modified after signing</p>
              <p className="text-slate-400 text-xs">Non-repudiation: Established</p>
            </div>
            <div className="text-xs text-slate-500">Risho can now legally rely on this document as genuinely from Shahul.</div>
          </div>
        );
        break;
    }

    setCurrentStep(stepId);
    setIsRunning(false);
  }, [isRunning, updateStep]);

  const reset = useCallback(() => {
    setCurrentStep(0);
    setIsRunning(false);
    setShahulContent(null);
    setRishoContent(null);
    setTransmitting(false);
    setSteps(INITIAL_STEPS.map(s => ({ ...s, status: "idle", result: undefined })));
  }, []);

  const nextStep = () => {
    const next = currentStep + 1;
    if (next <= 13 && !isRunning) executeStep(next);
  };

  const phaseColor = (phase: string) =>
    phase === "sender" ? "text-blue-400" : phase === "zoho" ? "text-purple-400" : "text-emerald-400";
  const phaseBg = (phase: string) =>
    phase === "sender" ? "bg-blue-500/10 border-blue-500/20" : phase === "zoho" ? "bg-purple-500/10 border-purple-500/20" : "bg-emerald-500/10 border-emerald-500/20";

  const senderSteps = steps.filter(s => s.phase === "sender");
  const zohoSteps = steps.filter(s => s.phase === "zoho");
  const recipientSteps = steps.filter(s => s.phase === "recipient");

  return (
    <div className="space-y-4">
      {showInfo && <InfoPanel stepId={infoStepId} onClose={() => setShowInfo(false)} />}

      {/* Agent cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Shahul */}
        <div className="bg-slate-800/60 border border-blue-500/30 rounded-xl overflow-hidden">
          <div className="bg-blue-950/40 border-b border-blue-500/20 px-4 py-2.5 flex items-center gap-2">
            <User className="w-4 h-4 text-blue-400" />
            <span className="text-blue-300 font-semibold text-sm">Shahul — Sender</span>
            <span className="text-blue-500 text-xs ml-auto">shahul@company.com</span>
          </div>
          <div className="p-4 min-h-[120px]">
            {shahulContent || <div className="text-slate-500 text-sm text-center py-4"><User className="w-8 h-8 mx-auto mb-2 opacity-30" />Waiting to start...</div>}
          </div>
        </div>

        {/* Transmission */}
        <div className="flex flex-col items-center justify-center gap-3">
          <div className={`transition-all duration-500 ${transmitting ? "opacity-100" : "opacity-20"}`}>
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full bg-blue-500 ${transmitting ? "animate-ping" : ""}`} />
              <ArrowRight className={`w-6 h-6 text-purple-400 ${transmitting ? "animate-bounce" : ""}`} />
              <div className={`w-3 h-3 rounded-full bg-emerald-500 ${transmitting ? "animate-ping" : ""}`} />
            </div>
            {transmitting && <p className="text-purple-400 text-xs text-center mt-2 animate-pulse">Sending via Zoho SMTP...</p>}
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-white">{currentStep}</div>
            <div className="text-slate-500 text-xs">of 13 steps</div>
          </div>
          <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div className="bg-gradient-to-r from-blue-500 to-emerald-500 h-full transition-all duration-500" style={{ width: `${(currentStep / 13) * 100}%` }} />
          </div>
          <Button
            onClick={nextStep}
            disabled={isRunning || currentStep >= 13}
            size="sm"
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs w-full"
          >
            {isRunning ? <><Loader2 className="w-3 h-3 mr-1.5 animate-spin" />Running...</> :
             currentStep >= 13 ? <><CheckCircle className="w-3 h-3 mr-1.5" />Complete</> :
             <><Zap className="w-3 h-3 mr-1.5" />Next Step</>}
          </Button>
          <Button onClick={reset} variant="outline" size="sm" className="border-slate-700 text-slate-400 text-xs w-full">
            <RotateCcw className="w-3 h-3 mr-1.5" />Reset
          </Button>
        </div>

        {/* Risho */}
        <div className="bg-slate-800/60 border border-emerald-500/30 rounded-xl overflow-hidden">
          <div className="bg-emerald-950/40 border-b border-emerald-500/20 px-4 py-2.5 flex items-center gap-2">
            <User className="w-4 h-4 text-emerald-400" />
            <span className="text-emerald-300 font-semibold text-sm">Risho — Recipient</span>
            <span className="text-emerald-500 text-xs ml-auto">risho@company.com</span>
          </div>
          <div className="p-4 min-h-[120px]">
            {rishoContent || <div className="text-slate-500 text-sm text-center py-4"><User className="w-8 h-8 mx-auto mb-2 opacity-30" />Waiting for email...</div>}
          </div>
        </div>
      </div>

      {/* Step columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[
          { label: "Shahul (Sender)", phase: "sender", stepsArr: senderSteps },
          { label: "Zoho Mail (Automatic)", phase: "zoho", stepsArr: zohoSteps },
          { label: "Risho (Recipient)", phase: "recipient", stepsArr: recipientSteps },
        ].map(col => (
          <div key={col.phase} className={`bg-slate-800/40 border rounded-xl overflow-hidden ${phaseBg(col.phase)}`}>
            <div className="px-3 py-2 border-b border-slate-700/50">
              <p className={`text-xs font-semibold uppercase tracking-wide ${phaseColor(col.phase)}`}>{col.label}</p>
            </div>
            <div className="p-2 space-y-1.5">
              {col.stepsArr.map(step => (
                <div
                  key={step.id}
                  className={`flex items-start gap-2 p-2 rounded-lg transition-all ${
                    step.status === "done" ? "bg-slate-700/60" :
                    step.status === "running" ? "bg-blue-900/30 border border-blue-700/50" :
                    step.status === "error" ? "bg-red-900/20 border border-red-800/50" :
                    "bg-slate-800/30 opacity-50"
                  }`}
                >
                  <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5 ${
                    step.status === "done" ? "bg-emerald-500/20 text-emerald-400" :
                    step.status === "running" ? "bg-blue-500/20 text-blue-400" :
                    step.status === "error" ? "bg-red-500/20 text-red-400" :
                    "bg-slate-700 text-slate-400"
                  }`}>
                    {step.status === "done" ? <CheckCircle className="w-3 h-3" /> :
                     step.status === "running" ? <Loader2 className="w-3 h-3 animate-spin" /> :
                     step.id}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <p className="text-slate-200 text-xs font-medium leading-tight">{step.title}</p>
                      {step.automatic && <span title="Automatic"><Zap className="w-2.5 h-2.5 text-purple-400 flex-shrink-0" /></span>}
                    </div>
                    {step.result && step.status === "done" && (
                      <p className="text-emerald-400 text-xs mt-0.5 truncate font-mono">{step.result}</p>
                    )}
                  </div>
                  <button
                    onClick={() => { setInfoStepId(step.id); setShowInfo(true); }}
                    className="flex-shrink-0 w-5 h-5 rounded-full bg-slate-700 hover:bg-blue-600 flex items-center justify-center transition-colors"
                    aria-label="Alt+F1 — explain this step"
                  >
                    <Info className="w-2.5 h-2.5 text-slate-400" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-slate-500">
        <div className="flex items-center gap-1"><Zap className="w-3 h-3 text-purple-400" /><span>Automatic (Zoho handles)</span></div>
        <div className="flex items-center gap-1"><User className="w-3 h-3 text-blue-400" /><span>Manual action required</span></div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ZohoPlayground() {
  const [activePanel, setActivePanel] = useState<ActivePanel>("requirements");
  const [showAltF1, setShowAltF1] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "F1") { e.preventDefault(); setShowAltF1(v => !v); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Alt+F1 overlay */}
      {showAltF1 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-white font-bold text-lg">Zoho Mail Playground — Help</h3>
              <button onClick={() => setShowAltF1(false)} className="text-slate-400 hover:text-white text-xl font-bold">✕</button>
            </div>
            <div className="space-y-3 text-sm text-slate-300">
              <div className="bg-slate-800 rounded-lg p-3 space-y-2">
                <p className="font-semibold text-white">What this page demonstrates</p>
                <p>This playground shows exactly what happens when Shahul (sender) signs an email with the MSA_Version_1.docx attachment using S/MIME in Zoho Mail, and Risho (recipient, also on Zoho Mail) verifies the signature.</p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-white">Three panels:</p>
                <p><span className="text-blue-400 font-medium">Requirements</span> — Full checklist of what both Shahul and Risho need (plan, cert, config)</p>
                <p><span className="text-purple-400 font-medium">Simulation</span> — Step-by-step animation of the 13-step signing + verification pipeline</p>
                <p><span className="text-emerald-400 font-medium">Setup Guide</span> — Exact numbered steps to configure S/MIME in Zoho Mail</p>
              </div>
              <div className="bg-yellow-950/40 border border-yellow-800/40 rounded-lg p-3 text-xs text-yellow-300">
                Click the <Info className="w-3 h-3 inline" /> icon on any step in the Simulation panel for deep technical details about that specific step.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center">
              <Mail className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-white font-bold text-lg leading-none">Zoho Mail S/MIME Playground</h1>
              <p className="text-slate-400 text-xs mt-0.5">Real-world: Shahul signs MSA_Version_1.docx → sends via Zoho Mail → Risho validates</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="bg-red-500/20 text-red-400 border-red-500/30 text-xs">Zoho Premium Required</Badge>
            <Button variant="outline" size="sm" onClick={() => setShowAltF1(true)} className="border-slate-700 text-slate-300 hover:text-white text-xs">
              <Info className="w-3.5 h-3.5 mr-1.5" />Alt+F1
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Document banner */}
        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
            <FileText className="w-5 h-5 text-blue-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold">MSA_Version_1.docx — Master Services Agreement</p>
            <p className="text-slate-400 text-sm">Shahul attaches this to the email. S/MIME signs the entire email including this file — any byte change after signing breaks the signature.</p>
          </div>
          <div className="flex flex-col gap-1 flex-shrink-0 text-right">
            <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30">Uploaded ✓</Badge>
            <span className="text-slate-500 text-xs">42 KB · .docx</span>
          </div>
        </div>

        {/* Key insight banner */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-blue-950/40 border border-blue-800/40 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2"><User className="w-4 h-4 text-blue-400" /><span className="text-blue-300 font-semibold text-sm">Shahul needs</span></div>
            <ul className="text-xs text-slate-300 space-y-1">
              <li>• Zoho Mail Premium plan</li>
              <li>• S/MIME cert (RSA-2048, emailProtection)</li>
              <li>• Upload .p12 to Zoho Settings</li>
              <li>• Admin must enable S/MIME first</li>
            </ul>
          </div>
          <div className="bg-purple-950/40 border border-purple-800/40 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2"><Zap className="w-4 h-4 text-purple-400" /><span className="text-purple-300 font-semibold text-sm">Zoho does automatically</span></div>
            <ul className="text-xs text-slate-300 space-y-1">
              <li>• Hash the email + attachment</li>
              <li>• Sign with Shahul's private key</li>
              <li>• Transmit multipart/signed email</li>
              <li>• Verify signature on Risho's side</li>
            </ul>
          </div>
          <div className="bg-emerald-950/40 border border-emerald-800/40 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2"><User className="w-4 h-4 text-emerald-400" /><span className="text-emerald-300 font-semibold text-sm">Risho needs</span></div>
            <ul className="text-xs text-slate-300 space-y-1">
              <li>• Zoho Mail Premium plan</li>
              <li>• <span className="text-emerald-400 font-medium">No S/MIME cert needed</span> for verification</li>
              <li>• Just open the email — Zoho shows badge</li>
              <li>• Cert only needed if Risho also signs</li>
            </ul>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="flex gap-1 bg-slate-800/60 border border-slate-700 rounded-xl p-1">
          {([
            { id: "requirements", label: "Requirements Matrix", icon: <CheckSquare className="w-4 h-4" /> },
            { id: "simulation", label: "Live Simulation", icon: <Zap className="w-4 h-4" /> },
            { id: "guide", label: "Setup Guide", icon: <Settings className="w-4 h-4" /> },
          ] as const).map(tab => (
            <button
              key={tab.id}
              onClick={() => setActivePanel(tab.id)}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                activePanel === tab.id
                  ? "bg-slate-700 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Panel content */}
        {activePanel === "requirements" && <RequirementsPanel />}
        {activePanel === "simulation" && <Simulation />}
        {activePanel === "guide" && <SetupGuide />}
      </div>
    </div>
  );
}
