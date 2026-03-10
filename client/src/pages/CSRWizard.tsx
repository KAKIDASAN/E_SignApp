/**
 * CSR Submission Wizard
 * =====================
 * 6-step guided workflow to submit a Certificate Signing Request to a CA:
 *   Step 1: Paste or load CSR
 *   Step 2: Choose CA Provider (ZeroSSL / DigiCert / Internal)
 *   Step 3: Configure validation (DV / OV / EV, HTTP / DNS / Email)
 *   Step 4: Review & Submit
 *   Step 5: Complete Domain Validation Challenge
 *   Step 6: Download Issued Certificate
 *
 * Alt+F1 = contextual help on every element
 * Alt+F2 = show which DB tables / API endpoints are used
 */
import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  FileKey, ChevronRight, ChevronLeft, CheckCircle2, Globe,
  Shield, Award, Server, Copy, Download, RefreshCw, AlertTriangle,
  Info, Key, Building2, Zap, Clock, Lock, ExternalLink
} from "lucide-react";

// ─── Step Indicator ───────────────────────────────────────────────────────────
const STEPS = [
  { id: 1, label: "Load CSR" },
  { id: 2, label: "Choose CA" },
  { id: 3, label: "Validation" },
  { id: 4, label: "Review" },
  { id: 5, label: "Challenge" },
  { id: 6, label: "Certificate" },
];

function StepBar({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((s, i) => (
        <div key={s.id} className="flex items-center flex-1">
          <div className={`flex items-center gap-2 ${i < STEPS.length - 1 ? "flex-1" : ""}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all ${
              s.id < current ? "bg-emerald-500 border-emerald-500 text-white" :
              s.id === current ? "bg-blue-600 border-blue-600 text-white ring-4 ring-blue-600/20" :
              "bg-slate-800 border-slate-600 text-slate-400"
            }`}>
              {s.id < current ? <CheckCircle2 className="w-4 h-4" /> : s.id}
            </div>
            <span className={`text-xs font-medium hidden sm:block ${s.id === current ? "text-blue-400" : s.id < current ? "text-emerald-400" : "text-slate-500"}`}>
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={`flex-1 h-0.5 mx-2 ${s.id < current ? "bg-emerald-500" : "bg-slate-700"}`} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── CA Provider Card ─────────────────────────────────────────────────────────
function CACard({ id, name, icon: Icon, description, features, badge, selected, onSelect }: {
  id: string; name: string; icon: any; description: string; features: string[];
  badge?: string; selected: boolean; onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
        selected ? "border-blue-500 bg-blue-500/10" : "border-slate-700 bg-slate-800/50 hover:border-slate-500"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className={`p-2 rounded-lg ${selected ? "bg-blue-500/20" : "bg-slate-700"}`}>
          <Icon className={`w-5 h-5 ${selected ? "text-blue-400" : "text-slate-400"}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="font-semibold text-slate-100">{name}</span>
            {badge && <Badge variant="outline" className="text-xs border-amber-500/50 text-amber-400">{badge}</Badge>}
          </div>
          <p className="text-xs text-slate-400 mb-2">{description}</p>
          <div className="flex flex-wrap gap-1">
            {features.map(f => (
              <span key={f} className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded">{f}</span>
            ))}
          </div>
        </div>
        {selected && <CheckCircle2 className="w-5 h-5 text-blue-400 flex-shrink-0" />}
      </div>
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function CSRWizard() {
  const [step, setStep] = useState(1);
  const [csrPem, setCsrPem] = useState("");
  const [csrInfo, setCsrInfo] = useState<any>(null);
  const [caProvider, setCaProvider] = useState<"entrust" | "globalsign" | "sectigo" | "comodo" | "letsencrypt" | "quovadis" | "selfsigned">("letsencrypt");
  const [certType, setCertType] = useState<"DV" | "OV" | "EV">("DV");
  const [validationMethod, setValidationMethod] = useState<"http" | "dns" | "email">("http");
  const [apiKey, setApiKey] = useState("");
  const [validityDays, setValidityDays] = useState(90);
  const [orderResult, setOrderResult] = useState<any>(null);
  const [issuedCert, setIssuedCert] = useState<any>(null);

  const parseMut = trpc.csr.parse.useMutation();
  const submitMut = trpc.csr.submit.useMutation();
  const issueInternalMut = trpc.csr.issueInternal.useMutation();

  // ─── Step 1: Parse CSR ────────────────────────────────────────────────────
  async function handleParseCSR() {
    if (!csrPem.trim()) { toast.error("Paste a CSR first"); return; }
    try {
      const info = await parseMut.mutateAsync({ csrPem });
      setCsrInfo(info);
      if (!info.valid) {
        toast.warning("CSR has issues: " + info.errors.join("; "));
      } else {
        toast.success("CSR parsed successfully");
        setStep(2);
      }
    } catch (e: any) { toast.error(e.message); }
  }

  // ─── Step 4: Submit ───────────────────────────────────────────────────────
  async function handleSubmit() {
    try {
      if (caProvider === "selfsigned") {
        const result = await issueInternalMut.mutateAsync({ csrPem, validityDays });
        setIssuedCert(result);
        setStep(6);
        toast.success("Certificate issued by Internal CA!");
      } else {
        const result = await submitMut.mutateAsync({
          csrPem, caProvider, certificateType: certType,
          validationMethod, domains: csrInfo?.domains || [],
          validityDays, apiKey: apiKey || undefined,
        });
        setOrderResult(result);
        setStep(5);
        if (result.status === "issued") { setIssuedCert(result); setStep(6); }
        else toast.success("Order submitted. Complete domain validation.");
      }
    } catch (e: any) { toast.error(e.message); }
  }

  function downloadCert(content: string, filename: string) {
    const blob = new Blob([content], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppLayout title="CSR Submission Wizard">
      {/* Alt+F2 DB Inspector */}
      <HelpNode
        id="csr-f2-inspector"
        title="DB & API Inspector (Alt+F2)"
        description="This page uses: audit_logs table (records CSR submissions), vault_keys table (stores issued certificates). API endpoints: trpc.csr.parse, trpc.csr.submit, trpc.csr.issueInternal, trpc.csr.pollOrder. External APIs: ZeroSSL REST API (api.zerossl.com), DigiCert REST API (digicert.com/services/v2)."
       
      >
        <div className="max-w-3xl mx-auto">
          <div className="mb-6">
            <HelpNode
              id="csr-title"
              title="CSR Submission Wizard"
              description="A Certificate Signing Request (CSR) is a block of encoded text you send to a Certificate Authority (CA). The CA verifies your identity and returns a signed certificate that browsers and systems trust. This wizard guides you through submitting your CSR to ZeroSSL, DigiCert, or your own Internal CA."
            >
              <div>
                <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
                  <div className="bg-gradient-to-br from-blue-500 to-blue-700 p-2 rounded-lg">
                    <FileKey className="w-6 h-6 text-white" />
                  </div>
                  CSR Submission Wizard
                </h1>
                <p className="text-slate-400 mt-1">Submit your Certificate Signing Request to a trusted Certificate Authority</p>
              </div>
            </HelpNode>
          </div>

          <StepBar current={step} />

          {/* ── Step 1: Load CSR ─────────────────────────────────────────── */}
          {step === 1 && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <Key className="w-5 h-5 text-blue-400" /> Step 1: Load Your CSR
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <HelpNode
                  id="csr-paste"
                  title="Paste CSR PEM"
                  description="Paste the CSR you generated in the Key Generator page. It starts with '-----BEGIN CERTIFICATE REQUEST-----'. The CSR contains your public key and identity information but NOT your private key — it is safe to share."
                >
                  <div>
                    <Label className="text-slate-300">CSR (PEM format)</Label>
                    <Textarea
                      value={csrPem}
                      onChange={e => setCsrPem(e.target.value)}
                      placeholder="-----BEGIN CERTIFICATE REQUEST-----&#10;MIICpDCCAYwCAQAwYzELMAkGA1UEBhMCVVMx...&#10;-----END CERTIFICATE REQUEST-----"
                      className="mt-1 font-mono text-xs bg-slate-800 border-slate-600 text-slate-100 h-40"
                    />
                  </div>
                </HelpNode>

                {csrInfo && (
                  <HelpNode
                    id="csr-parsed-info"
                    title="Parsed CSR Information"
                    description="This shows what was extracted from your CSR: the domain names (Common Name and SANs), organization details, and key strength. A 2048-bit or larger RSA key is required by all major CAs."
                  >
                    <div className={`p-4 rounded-lg border ${csrInfo.valid ? "bg-emerald-500/10 border-emerald-500/30" : "bg-red-500/10 border-red-500/30"}`}>
                      <div className="flex items-center gap-2 mb-3">
                        {csrInfo.valid ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 text-red-400" />}
                        <span className={`font-semibold text-sm ${csrInfo.valid ? "text-emerald-300" : "text-red-300"}`}>
                          {csrInfo.valid ? "Valid CSR" : "CSR Has Issues"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div><span className="text-slate-400">Domains:</span> <span className="text-slate-200">{csrInfo.domains?.join(", ") || "—"}</span></div>
                        <div><span className="text-slate-400">Key Size:</span> <span className="text-slate-200">{csrInfo.publicKeyBits} bits</span></div>
                        <div><span className="text-slate-400">Algorithm:</span> <span className="text-slate-200">{csrInfo.publicKeyAlgorithm}</span></div>
                        <div><span className="text-slate-400">CN:</span> <span className="text-slate-200">{csrInfo.subject?.commonName || "—"}</span></div>
                      </div>
                      {csrInfo.errors?.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {csrInfo.errors.map((e: string, i: number) => (
                            <p key={i} className="text-xs text-red-300">• {e}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  </HelpNode>
                )}

                <div className="flex gap-3">
                  <HelpNode id="csr-parse-btn" title="Parse CSR Button" description="Validates your CSR format and extracts the domain names, organization, and key information. No data is sent externally at this step.">
                    <Button onClick={handleParseCSR} disabled={parseMut.isPending} className="bg-blue-600 hover:bg-blue-700">
                      {parseMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Key className="w-4 h-4 mr-2" />}
                      Parse & Validate CSR
                    </Button>
                  </HelpNode>
                  {csrInfo?.valid && (
                    <Button onClick={() => setStep(2)} variant="outline" className="border-slate-600">
                      Continue <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── Step 2: Choose CA ─────────────────────────────────────────── */}
          {step === 2 && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-blue-400" /> Step 2: Choose Certificate Authority
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <HelpNode id="ca-provider-choice" title="Certificate Authority Selection" description="Choose a Certificate Authority for document signing. Entrust and QuoVadis are eIDAS QTSPs for qualified electronic signatures. Sectigo and GlobalSign are enterprise-grade. Let's Encrypt is free and automated via ACME. Internal CA issues certificates instantly for internal use.">
                  <div className="space-y-3">
                    <CACard id="entrust" name="Entrust" icon={Award} selected={caProvider === "entrust"} onSelect={() => setCaProvider("entrust")}
                      description="Enterprise document signing. eIDAS QTSP. PAdES/CAdES/XAdES. HSM-backed."
                      features={["OV / EV", "eIDAS QTSP", "Document signing", "HSM-backed"]} badge="Enterprise" />
                    <CACard id="globalsign" name="GlobalSign" icon={Globe} selected={caProvider === "globalsign"} onSelect={() => setCaProvider("globalsign")}
                      description="Trusted since 1996. eIDAS QTSP. Atlas API for lifecycle automation."
                      features={["DV / OV / EV", "eIDAS QTSP", "Atlas API", "Lifecycle automation"]} badge="Enterprise" />
                    <CACard id="sectigo" name="Sectigo" icon={Shield} selected={caProvider === "sectigo"} onSelect={() => setCaProvider("sectigo")}
                      description="World's largest CA by volume. Cost-effective OV/EV + document signing."
                      features={["DV / OV / EV", "Document signing", "SCM API", "Cost-effective"]} badge="Enterprise" />
                    <CACard id="comodo" name="Comodo CA" icon={Shield} selected={caProvider === "comodo"} onSelect={() => setCaProvider("comodo")}
                      description="Broad root store inclusion. Budget DV/OV + document signing certs."
                      features={["DV / OV / EV", "Document signing", "Wide browser trust", "Budget-friendly"]} badge="Standard" />
                    <CACard id="letsencrypt" name="Let's Encrypt" icon={Globe} selected={caProvider === "letsencrypt"} onSelect={() => setCaProvider("letsencrypt")}
                      description="Free automated DV certificates via ACME (RFC 8555). No API key needed."
                      features={["Free DV", "90 days", "ACME automation", "HTTP/DNS validation"]} badge="Free" />
                    <CACard id="quovadis" name="QuoVadis" icon={Award} selected={caProvider === "quovadis"} onSelect={() => setCaProvider("quovadis")}
                      description="Swiss eIDAS QTSP. Qualified Electronic Signatures (QES). Regulated industries."
                      features={["OV / EV", "eIDAS QES", "Regulated industries", "Swiss-based"]} badge="Qualified" />
                    <CACard id="selfsigned" name="Internal CA" icon={Server} selected={caProvider === "selfsigned"} onSelect={() => setCaProvider("selfsigned")}
                      description="Issue certificates instantly from your platform's internal CA. For internal use and testing only."
                      features={["Instant issuance", "Configurable validity", "No external dependency", "Internal trust only"]} badge="Internal" />
                  </div>
                </HelpNode>

                {caProvider !== "selfsigned" && (
                  <HelpNode id="api-key-input" title="CA API Key" description="Your API key from the CA's dashboard. For ZeroSSL: get it from app.zerossl.com → Developer. For DigiCert: get it from digicert.com → Account → API Keys. Leave blank to use demo mode (simulated challenges, no real certificate issued).">
                    <div>
                      <Label className="text-slate-300">API Key (optional — leave blank for demo mode)</Label>
                      <Input value={apiKey} onChange={e => setApiKey(e.target.value)}
                        placeholder={caProvider === "letsencrypt" ? "ACME account email (admin@yourdomain.com)" : "Your CA API key or credential..."}
                        className="mt-1 bg-slate-800 border-slate-600 text-slate-100 font-mono text-sm" type="password" />
                    </div>
                  </HelpNode>
                )}

                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(1)} className="border-slate-600">
                    <ChevronLeft className="w-4 h-4 mr-1" /> Back
                  </Button>
                  <Button onClick={() => setStep(3)} className="bg-blue-600 hover:bg-blue-700">
                    Continue <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── Step 3: Validation Type ───────────────────────────────────── */}
          {step === 3 && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-blue-400" /> Step 3: Validation Type & Method
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <HelpNode id="cert-type" title="Certificate Validation Level" description="DV (Domain Validation) — CA verifies you control the domain. Issued in minutes. OV (Organization Validation) — CA verifies your organization exists. Takes 1-3 days. EV (Extended Validation) — Highest trust, shows company name in browser. Takes 1-5 business days. For most signing use cases, DV is sufficient.">
                  <div>
                    <Label className="text-slate-300 mb-2 block">Certificate Type</Label>
                    <div className="grid grid-cols-3 gap-3">
                      {(["DV", "OV", "EV"] as const).map(t => (
                        <button key={t} onClick={() => setCertType(t)}
                          className={`p-3 rounded-lg border-2 text-center transition-all ${certType === t ? "border-blue-500 bg-blue-500/10" : "border-slate-700 bg-slate-800 hover:border-slate-500"}`}>
                          <div className="font-bold text-slate-100">{t}</div>
                          <div className="text-xs text-slate-400 mt-1">
                            {t === "DV" ? "Domain Validation" : t === "OV" ? "Organization Validation" : "Extended Validation"}
                          </div>
                          <div className="text-xs mt-1">
                            {t === "DV" ? <span className="text-emerald-400">~5 min</span> :
                             t === "OV" ? <span className="text-amber-400">1-3 days</span> :
                             <span className="text-red-400">1-5 days</span>}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </HelpNode>

                {caProvider !== "selfsigned" && (
                  <HelpNode id="validation-method" title="Domain Validation Method" description="HTTP File — upload a text file to your web server at a specific path. DNS TXT — add a TXT record to your domain's DNS zone. Email — click a link sent to admin@yourdomain.com. HTTP is easiest if you have web server access. DNS is best for wildcard certificates.">
                    <div>
                      <Label className="text-slate-300 mb-2 block">Domain Validation Method</Label>
                      <div className="grid grid-cols-3 gap-3">
                        {(["http", "dns", "email"] as const).map(m => (
                          <button key={m} onClick={() => setValidationMethod(m)}
                            className={`p-3 rounded-lg border-2 text-center transition-all ${validationMethod === m ? "border-blue-500 bg-blue-500/10" : "border-slate-700 bg-slate-800 hover:border-slate-500"}`}>
                            <div className="font-bold text-slate-100 uppercase">{m}</div>
                            <div className="text-xs text-slate-400 mt-1">
                              {m === "http" ? "Upload file to web server" : m === "dns" ? "Add DNS TXT record" : "Email confirmation"}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </HelpNode>
                )}

                <HelpNode id="validity-days" title="Certificate Validity Period" description="How long the certificate will be valid. Let's Encrypt: 90 days maximum (auto-renewed via ACME). Enterprise CAs (Entrust, GlobalSign, Sectigo, QuoVadis): up to 397 days (browser limit). Internal CA: any duration you choose.">
                  <div>
                    <Label className="text-slate-300">Validity Period (days)</Label>
                    <Input type="number" value={validityDays} onChange={e => setValidityDays(Number(e.target.value))}
                      min={1} max={caProvider === "letsencrypt" ? 90 : 3650}
                      className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-32" />
                    {caProvider === "letsencrypt" && <p className="text-xs text-amber-400 mt-1">Let's Encrypt: maximum 90 days (use ACME auto-renewal for continuous coverage)</p>}
                  </div>
                </HelpNode>

                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(2)} className="border-slate-600">
                    <ChevronLeft className="w-4 h-4 mr-1" /> Back
                  </Button>
                  <Button onClick={() => setStep(4)} className="bg-blue-600 hover:bg-blue-700">
                    Continue <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── Step 4: Review & Submit ───────────────────────────────────── */}
          {step === 4 && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-blue-400" /> Step 4: Review & Submit
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <HelpNode id="review-summary" title="Order Summary" description="Review all settings before submitting. Once submitted, the CA will begin domain validation. You cannot change the CSR after submission — if you need to change it, start a new order.">
                  <div className="bg-slate-800 rounded-lg p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div><span className="text-slate-400">Domains:</span> <span className="text-slate-200 font-mono">{csrInfo?.domains?.join(", ")}</span></div>
                      <div><span className="text-slate-400">CA Provider:</span> <span className="text-slate-200">{caProvider === "selfsigned" ? "Internal CA" : caProvider === "letsencrypt" ? "Let's Encrypt" : caProvider === "entrust" ? "Entrust" : caProvider === "globalsign" ? "GlobalSign" : caProvider === "sectigo" ? "Sectigo" : caProvider === "comodo" ? "Comodo CA" : "QuoVadis"}</span></div>
                      <div><span className="text-slate-400">Cert Type:</span> <span className="text-slate-200">{certType}</span></div>
                      <div><span className="text-slate-400">Validation:</span> <span className="text-slate-200 uppercase">{validationMethod}</span></div>
                      <div><span className="text-slate-400">Validity:</span> <span className="text-slate-200">{validityDays} days</span></div>
                      <div><span className="text-slate-400">Key Size:</span> <span className="text-slate-200">{csrInfo?.publicKeyBits} bits</span></div>
                      <div><span className="text-slate-400">API Key:</span> <span className="text-slate-200">{apiKey ? "Provided" : "Demo mode"}</span></div>
                    </div>
                    {!apiKey && caProvider !== "selfsigned" && (
                      <div className="flex items-start gap-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                        <Info className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
                        <p className="text-xs text-amber-300">Demo mode: Challenges will be simulated. No real certificate will be issued. Provide an API key for production use.</p>
                      </div>
                    )}
                  </div>
                </HelpNode>

                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(3)} className="border-slate-600">
                    <ChevronLeft className="w-4 h-4 mr-1" /> Back
                  </Button>
                  <HelpNode id="submit-btn" title="Submit CSR to CA" description="Sends your CSR to the selected Certificate Authority. For external CAs (Entrust, GlobalSign, Sectigo, Comodo, Let's Encrypt, QuoVadis), this creates an order and returns domain validation challenges. For Internal CA, the certificate is issued immediately.">
                    <Button onClick={handleSubmit} disabled={submitMut.isPending || issueInternalMut.isPending} className="bg-emerald-600 hover:bg-emerald-700">
                      {(submitMut.isPending || issueInternalMut.isPending) ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Zap className="w-4 h-4 mr-2" />}
                      {caProvider === "selfsigned" ? "Issue Certificate Now" : "Submit to CA"}
                    </Button>
                  </HelpNode>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── Step 5: Domain Validation Challenge ──────────────────────── */}
          {step === 5 && orderResult && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <Globe className="w-5 h-5 text-amber-400" /> Step 5: Complete Domain Validation
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <p className="text-sm text-amber-300">Order ID: <span className="font-mono">{orderResult.orderId}</span> — Complete the challenge below, then click "Check Status"</p>
                </div>

                {orderResult.challenges?.map((challenge: any, i: number) => (
                  <HelpNode key={i} id={`challenge-${i}`} title="Domain Validation Challenge" description={`To prove you control ${challenge.domain}, you must complete this ${challenge.type.toUpperCase()} challenge. Follow the instructions exactly. Once done, the CA will automatically verify and issue your certificate.`}>
                    <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
                      <div className="flex items-center gap-2 mb-3">
                        <Badge variant="outline" className="border-amber-500/50 text-amber-400 uppercase">{challenge.type}</Badge>
                        <span className="text-slate-300 font-mono text-sm">{challenge.domain}</span>
                      </div>
                      <p className="text-sm text-slate-300 mb-3">{challenge.instructions}</p>
                      {challenge.httpFile && (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-400">File path:</span>
                            <code className="text-xs bg-slate-700 px-2 py-1 rounded text-blue-300">{challenge.httpFile.path}</code>
                            <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => { navigator.clipboard.writeText(challenge.httpFile.path); toast.success("Copied!"); }}>
                              <Copy className="w-3 h-3" />
                            </Button>
                          </div>
                          <div>
                            <span className="text-xs text-slate-400">File content:</span>
                            <div className="mt-1 p-2 bg-slate-900 rounded border border-slate-600 font-mono text-xs text-emerald-300 break-all">{challenge.httpFile.content}</div>
                          </div>
                        </div>
                      )}
                      {challenge.dnsRecord && (
                        <div className="space-y-1">
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div><span className="text-slate-400">Name:</span> <code className="text-blue-300">{challenge.dnsRecord.name}</code></div>
                            <div><span className="text-slate-400">Type:</span> <code className="text-blue-300">{challenge.dnsRecord.type}</code></div>
                            <div><span className="text-slate-400">Value:</span> <code className="text-blue-300 break-all">{challenge.dnsRecord.value}</code></div>
                          </div>
                        </div>
                      )}
                    </div>
                  </HelpNode>
                ))}

                <div className="flex gap-3">
                  <HelpNode id="check-status-btn" title="Check Certificate Status" description="After completing the domain validation challenge, click this to check if the CA has issued your certificate. For DNS validation, it may take up to 10 minutes for DNS to propagate.">
                    <Button onClick={() => { toast.info("In production, this polls the CA API. Certificate will appear in Step 6 once issued."); }} className="bg-blue-600 hover:bg-blue-700">
                      <RefreshCw className="w-4 h-4 mr-2" /> Check Status
                    </Button>
                  </HelpNode>
                  <Button variant="outline" onClick={() => setStep(6)} className="border-slate-600">
                    I've completed validation — Continue <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ── Step 6: Download Certificate ──────────────────────────────── */}
          {step === 6 && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <Award className="w-5 h-5 text-emerald-400" /> Step 6: Certificate Issued
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3 p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-lg">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 flex-shrink-0" />
                  <div>
                    <p className="font-semibold text-emerald-300">Certificate Successfully Issued!</p>
                    {issuedCert?.serialNumber && <p className="text-xs text-slate-400 mt-1">Serial: {issuedCert.serialNumber}</p>}
                    {issuedCert?.expiresAt && <p className="text-xs text-slate-400">Expires: {new Date(issuedCert.expiresAt).toLocaleDateString()}</p>}
                  </div>
                </div>

                {issuedCert?.certificatePem && (
                  <HelpNode id="cert-pem-output" title="Issued Certificate (PEM)" description="This is your signed certificate in PEM format. Save it securely. You'll need to pair it with your private key in the Application Vault to use it for signing. The chain certificate (CA bundle) is also needed for full trust chain validation.">
                    <div className="space-y-3">
                      <div>
                        <Label className="text-slate-300">Certificate (PEM)</Label>
                        <Textarea value={issuedCert.certificatePem} readOnly className="mt-1 font-mono text-xs bg-slate-800 border-slate-600 text-emerald-300 h-32" />
                      </div>
                      {issuedCert.chainPem && (
                        <div>
                          <Label className="text-slate-300">CA Chain (PEM)</Label>
                          <Textarea value={issuedCert.chainPem} readOnly className="mt-1 font-mono text-xs bg-slate-800 border-slate-600 text-slate-300 h-24" />
                        </div>
                      )}
                    </div>
                  </HelpNode>
                )}

                <div className="flex flex-wrap gap-3">
                  {issuedCert?.certificatePem && (
                    <HelpNode id="download-cert-btn" title="Download Certificate" description="Downloads the certificate as a .pem file. Store it alongside your private key. Import both into the Application Vault to use for signing.">
                      <Button onClick={() => downloadCert(issuedCert.certificatePem, "certificate.pem")} className="bg-emerald-600 hover:bg-emerald-700">
                        <Download className="w-4 h-4 mr-2" /> Download Certificate
                      </Button>
                    </HelpNode>
                  )}
                  {issuedCert?.chainPem && (
                    <Button variant="outline" onClick={() => downloadCert(issuedCert.chainPem, "ca-chain.pem")} className="border-slate-600">
                      <Download className="w-4 h-4 mr-2" /> Download CA Chain
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => { setStep(1); setCsrPem(""); setCsrInfo(null); setOrderResult(null); setIssuedCert(null); }} className="border-slate-600">
                    <RefreshCw className="w-4 h-4 mr-2" /> New CSR Submission
                  </Button>
                </div>

                <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                  <p className="text-xs text-blue-300">
                    <strong>Next step:</strong> Go to <strong>Application Vault</strong> → Store Key → paste your private key and this certificate together to enable signing with this trusted certificate.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </HelpNode>
    </AppLayout>
  );
}
