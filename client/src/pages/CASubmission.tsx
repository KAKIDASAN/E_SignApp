/**
 * CA Submission Screen
 * ─────────────────────────────────────────────────────────────────────────────
 * Step 1 — Select CA (ZeroSSL, DigiCert, SSL.com, Internal)
 * Step 2 — Enter API credentials + pick CSR from vault or paste raw PEM
 * Step 3 — Submit CSR → receive domain validation challenge
 * Step 4 — Poll order status → auto-import signed cert into vault
 */

import AppLayout from "@/components/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import {
  Shield, CheckCircle2, Clock, AlertTriangle, Loader2, Copy,
  Globe, Key, ArrowRight, RefreshCw, Download, ExternalLink,
  Terminal, Info, ChevronRight, Award, Zap, Lock,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";

// ─── CA Definitions ───────────────────────────────────────────────────────────

type CAProvider = "entrust" | "globalsign" | "sectigo" | "comodo" | "letsencrypt" | "quovadis" | "selfsigned";
type CertType = "DV" | "OV" | "EV";
type ValidationMethod = "dns" | "http" | "email";

interface CADef {
  id: CAProvider;
  name: string;
  tagline: string;
  color: string;
  borderColor: string;
  bgColor: string;
  badge: string;
  badgeColor: string;
  certTypes: CertType[];
  validationMethods: ValidationMethod[];
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  apiSecretLabel?: string;
  apiSecretPlaceholder?: string;
  docsUrl: string;
  free: boolean;
}

const CA_DEFS: CADef[] = [
  {
    id: "entrust",
    name: "Entrust",
    tagline: "Enterprise document signing. eIDAS QTSP. PAdES/CAdES/XAdES. HSM-backed private keys.",
    color: "text-blue-400",
    borderColor: "border-blue-500",
    bgColor: "bg-blue-500/10",
    badge: "Enterprise",
    badgeColor: "text-blue-400 border-blue-500",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["dns", "email"],
    apiKeyLabel: "Entrust API Key",
    apiKeyPlaceholder: "Your Entrust Certificate Services API key",
    apiSecretLabel: "API Secret",
    apiSecretPlaceholder: "Optional: API secret or client certificate",
    docsUrl: "https://www.entrust.com/digital-security/certificate-solutions/",
    free: false,
  },
  {
    id: "globalsign",
    name: "GlobalSign",
    tagline: "Trusted since 1996. eIDAS QTSP. Atlas API for automated certificate lifecycle management.",
    color: "text-red-400",
    borderColor: "border-red-500",
    bgColor: "bg-red-500/10",
    badge: "Enterprise",
    badgeColor: "text-red-400 border-red-500",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["dns", "http", "email"],
    apiKeyLabel: "Atlas API Key",
    apiKeyPlaceholder: "Your GlobalSign Atlas API key",
    apiSecretLabel: "Atlas API Secret",
    apiSecretPlaceholder: "Your GlobalSign Atlas API secret",
    docsUrl: "https://www.globalsign.com/en/resources/apis/api-documentation/",
    free: false,
  },
  {
    id: "sectigo",
    name: "Sectigo",
    tagline: "World's largest CA by volume. Cost-effective OV/EV + document signing certificates.",
    color: "text-orange-400",
    borderColor: "border-orange-500",
    bgColor: "bg-orange-500/10",
    badge: "Enterprise",
    badgeColor: "text-orange-400 border-orange-500",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["dns", "http", "email"],
    apiKeyLabel: "SCM API Key",
    apiKeyPlaceholder: "Your Sectigo Certificate Manager API key",
    apiSecretLabel: "SCM API Secret",
    apiSecretPlaceholder: "Your Sectigo SCM API secret",
    docsUrl: "https://sectigo.com/resource-library/sectigo-certificate-manager-scm-api",
    free: false,
  },
  {
    id: "comodo",
    name: "Comodo CA",
    tagline: "Broad root store inclusion. Budget DV/OV + document signing certificates.",
    color: "text-rose-400",
    borderColor: "border-rose-500",
    bgColor: "bg-rose-500/10",
    badge: "Standard",
    badgeColor: "text-rose-400 border-rose-500",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["dns", "http", "email"],
    apiKeyLabel: "API Key",
    apiKeyPlaceholder: "Your Comodo CA API key",
    apiSecretLabel: "API Password",
    apiSecretPlaceholder: "Your Comodo CA API password",
    docsUrl: "https://comodoca.com/support/",
    free: false,
  },
  {
    id: "letsencrypt",
    name: "Let's Encrypt",
    tagline: "Free automated DV certificates via ACME (RFC 8555). No API key needed.",
    color: "text-emerald-400",
    borderColor: "border-emerald-500",
    bgColor: "bg-emerald-500/10",
    badge: "Free",
    badgeColor: "text-emerald-400 border-emerald-500",
    certTypes: ["DV"],
    validationMethods: ["dns", "http"],
    apiKeyLabel: "ACME Account Email",
    apiKeyPlaceholder: "admin@yourdomain.com",
    docsUrl: "https://letsencrypt.org/docs/",
    free: true,
  },
  {
    id: "quovadis",
    name: "QuoVadis",
    tagline: "Swiss eIDAS QTSP. Qualified Electronic Signatures (QES). Regulated industries.",
    color: "text-indigo-400",
    borderColor: "border-indigo-500",
    bgColor: "bg-indigo-500/10",
    badge: "Qualified",
    badgeColor: "text-indigo-400 border-indigo-500",
    certTypes: ["OV", "EV"],
    validationMethods: ["dns", "email"],
    apiKeyLabel: "API Key",
    apiKeyPlaceholder: "Your QuoVadis Certificate Services API key",
    apiSecretLabel: "API Secret",
    apiSecretPlaceholder: "Your QuoVadis API secret",
    docsUrl: "https://www.quovadisglobal.com/certificate-services/",
    free: false,
  },
  {
    id: "selfsigned",
    name: "Internal CA",
    tagline: "Sign immediately with your built-in Internal CA. No external API needed.",
    color: "text-amber-400",
    borderColor: "border-amber-500",
    bgColor: "bg-amber-500/10",
    badge: "Instant",
    badgeColor: "text-amber-400 border-amber-500",
    certTypes: ["DV"],
    validationMethods: ["dns"],
    apiKeyLabel: "",
    apiKeyPlaceholder: "",
    docsUrl: "",
    free: true,
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function copyText(text: string, label: string) {
  navigator.clipboard.writeText(text).then(() => toast.success(`${label} copied`));
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { color: string; icon: React.ReactNode }> = {
    pending:    { color: "text-amber-400 border-amber-500", icon: <Clock className="w-3 h-3" /> },
    processing: { color: "text-blue-400 border-blue-500",  icon: <Loader2 className="w-3 h-3 animate-spin" /> },
    issued:     { color: "text-emerald-400 border-emerald-500", icon: <CheckCircle2 className="w-3 h-3" /> },
    failed:     { color: "text-red-400 border-red-500",    icon: <AlertTriangle className="w-3 h-3" /> },
    cancelled:  { color: "text-muted-foreground border-border", icon: <AlertTriangle className="w-3 h-3" /> },
  };
  const s = map[status] ?? map.pending;
  return (
    <Badge variant="outline" className={`gap-1 ${s.color}`}>
      {s.icon}{status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  );
}

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepBar({ step }: { step: number }) {
  const steps = ["Select CA", "Configure", "Submit CSR", "Track Order"];
  return (
    <div className="flex items-center gap-0 mb-6">
      {steps.map((label, i) => (
        <div key={i} className="flex items-center flex-1">
          <div className={`flex items-center gap-2 ${i < step ? "text-emerald-400" : i === step ? "text-foreground" : "text-muted-foreground"}`}>
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border ${
              i < step ? "bg-emerald-500 border-emerald-500 text-white" :
              i === step ? "border-primary text-primary" :
              "border-muted-foreground/40 text-muted-foreground"
            }`}>
              {i < step ? <CheckCircle2 className="w-3.5 h-3.5" /> : i + 1}
            </div>
            <span className="text-xs font-medium hidden sm:block">{label}</span>
          </div>
          {i < steps.length - 1 && (
            <div className={`flex-1 h-px mx-2 ${i < step ? "bg-emerald-500" : "bg-border"}`} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CASubmission() {
  const [step, setStep] = useState(0);
  const [selectedCA, setSelectedCA] = useState<CADef | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [certType, setCertType] = useState<CertType>("DV");
  const [validationMethod, setValidationMethod] = useState<ValidationMethod>("dns");
  const [csrSource, setCsrSource] = useState<"vault" | "paste">("vault");
  const [selectedVaultKeyId, setSelectedVaultKeyId] = useState<number | null>(null);
  const [pastedCsr, setPastedCsr] = useState("");
  const [validityDays, setValidityDays] = useState(365);

  // Step 3 — order result
  const [orderResult, setOrderResult] = useState<any>(null);
  const [pollInterval, setPollInterval] = useState<ReturnType<typeof setInterval> | null>(null);
  const [pollStatus, setPollStatus] = useState<any>(null);
  const [importedCert, setImportedCert] = useState<any>(null);

  // Queries
  const vaultKeysQ = trpc.vault.list.useQuery(
    { keyType: "RSA_PRIVATE", limit: 100 },
    { staleTime: 30_000 }
  );
  const vaultCsrKeysQ = trpc.vault.list.useQuery(
    { keyType: "CSR", limit: 100 },
    { staleTime: 30_000 }
  );

  // Mutations
  const submitMut = trpc.csr.submit.useMutation();
  const issueInternalMut = trpc.csr.issueInternal.useMutation();
  const importCertMut = trpc.vault.importCert.useMutation();

  // Combine private keys + CSR keys for picker
  const allVaultKeys = [
    ...(vaultKeysQ.data?.entries ?? []),
    ...(vaultCsrKeysQ.data?.entries ?? []),
  ];

  // Selected vault key
  const selectedKey = allVaultKeys.find((k: any) => k.id === selectedVaultKeyId);

  // Derive CSR PEM to submit
  const csrPem = csrSource === "paste" ? pastedCsr : (selectedKey?.csrPem ?? selectedKey?.publicKeyPem ?? "");

  // Domains from CSR (parse SANs or CN)
  const domains = (() => {
    const cn = selectedKey?.subjectDn?.match(/CN=([^,]+)/)?.[1] ?? "";
    return cn ? [cn] : [];
  })();

  // ── Submit handler ────────────────────────────────────────────────────────

  async function handleSubmit() {
    if (!selectedCA) return;

    if ((selectedCA.id as string) === "selfsigned") {
      // Internal CA — immediate
      try {
        const pem = csrSource === "paste" ? pastedCsr : csrPem;
        if (!pem) { toast.error("No CSR PEM available"); return; }
        const res = await issueInternalMut.mutateAsync({ csrPem: pem, validityDays });
        setOrderResult({ ...res, caProvider: "selfsigned" });
        setStep(3);
        // Internal CA is instant — set as issued
        setPollStatus({ status: "issued", certificatePem: res.certificatePem });
      } catch (e: any) {
        toast.error(e.message ?? "Internal CA signing failed");
      }
      return;
    }

    const pem = csrSource === "paste" ? pastedCsr : csrPem;
    if (!pem) { toast.error("No CSR PEM available — select a vault key or paste a CSR"); return; }
      if (!apiKey && (selectedCA.id as string) !== "selfsigned") { toast.error("API key is required"); return; }

    try {
      const res = await submitMut.mutateAsync({
        csrPem: pem,
        caProvider: selectedCA.id,
        certificateType: certType,
        validationMethod,
        domains: domains.length ? domains : ["cerulean.com"],
        organization: "Cerulean",
        country: "QA",
        state: "Doha",
        locality: "Doha",
        validityDays,
        apiKey: apiKey || undefined,
        apiSecret: apiSecret || undefined,
      });
      setOrderResult(res);
      setStep(3);
      toast.success("CSR submitted to " + selectedCA.name);
    } catch (e: any) {
      toast.error(e.message ?? "Submission failed");
    }
  }

  // ── Polling ───────────────────────────────────────────────────────────────

  const pollMut = trpc.csr.pollOrder.useQuery(
    { orderId: orderResult?.orderId ?? "", caProvider: selectedCA?.id ?? "entrust", apiKey: apiKey || undefined },
    { enabled: !!orderResult?.orderId && pollStatus?.status !== "issued" && pollStatus?.status !== "failed", refetchInterval: 15_000 }
  );

  useEffect(() => {
    if (pollMut.data) {
      setPollStatus(pollMut.data);
    }
  }, [pollMut.data]);

  // ── Auto-import cert when issued ──────────────────────────────────────────

  async function handleImportCert() {
    const certPem = pollStatus?.certificatePem ?? orderResult?.certificatePem;
    if (!certPem) { toast.error("No certificate PEM available yet"); return; }
    if (!selectedVaultKeyId) { toast.error("No vault key selected to attach the cert to"); return; }
    try {
      const res = await importCertMut.mutateAsync({
        vaultKeyId: selectedVaultKeyId,
        certPem,
        caProvider: selectedCA?.id,
      });
      setImportedCert(res);
      toast.success("Certificate imported into vault — ID #" + res.id);
    } catch (e: any) {
      toast.error(e.message ?? "Import failed");
    }
  }

  // ─── Step 0 — CA Selector ─────────────────────────────────────────────────

  if (step === 0) {
    return (
      <AppLayout>
        <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Submit CSR to Certificate Authority</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Select a CA, provide your API credentials, and submit your CSR. The system will handle order tracking and automatically import the signed certificate into your vault.
            </p>
          </div>

          <StepBar step={0} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CA_DEFS.map(ca => (
              <button
                key={ca.id}
                onClick={() => { setSelectedCA(ca); setCertType(ca.certTypes[0]); setValidationMethod(ca.validationMethods[0]); setStep(1); }}
                className={`text-left p-5 rounded-xl border-2 transition-all hover:scale-[1.01] ${ca.borderColor} ${ca.bgColor} hover:shadow-lg hover:shadow-black/20`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Shield className={`w-5 h-5 ${ca.color}`} />
                    <span className={`font-bold text-lg ${ca.color}`}>{ca.name}</span>
                  </div>
                  <div className="flex gap-1">
                    <Badge variant="outline" className={`text-xs ${ca.badgeColor}`}>{ca.badge}</Badge>
                    {ca.free && <Badge variant="outline" className="text-xs text-emerald-400 border-emerald-500">Free</Badge>}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground mb-3">{ca.tagline}</p>
                <div className="flex flex-wrap gap-1">
                  {ca.certTypes.map(t => (
                    <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>
                  ))}
                  {ca.validationMethods.map(m => (
                    <Badge key={m} variant="secondary" className="text-xs">{m.toUpperCase()}</Badge>
                  ))}
                </div>
                {ca.docsUrl && (
                  <div className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
                    <ExternalLink className="w-3 h-3" />
                    <span>{ca.docsUrl.replace("https://", "")}</span>
                  </div>
                )}
              </button>
            ))}
          </div>

          {/* Info panel */}
          <Alert className="border-blue-500/30 bg-blue-500/5">
            <Info className="h-4 w-4 text-blue-400" />
            <AlertDescription className="text-sm text-muted-foreground">
              <strong className="text-foreground">How it works:</strong> Select a CA → enter your API key → pick a CSR from the vault or paste one → submit. The system will display the domain validation challenge (DNS TXT record or HTTP file), poll the CA every 15 seconds, and automatically import the signed certificate into your vault once issued.
            </AlertDescription>
          </Alert>
        </div>
      </AppLayout>
    );
  }

  // ─── Step 1 — Configure ───────────────────────────────────────────────────

  if (step === 1 && selectedCA) {
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setStep(0)} className="text-muted-foreground">
              ← Back
            </Button>
            <div>
              <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Shield className={`w-5 h-5 ${selectedCA.color}`} />{selectedCA.name} — Configuration
              </h1>
              <p className="text-muted-foreground text-xs mt-0.5">{selectedCA.tagline}</p>
            </div>
          </div>

          <StepBar step={1} />

          <div className="space-y-5">
            {/* API credentials */}
            {selectedCA.id !== "selfsigned" && (
              <Card className="border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2"><Key className="w-4 h-4" />API Credentials</CardTitle>
                  <CardDescription className="text-xs">
                    These are sent directly to {selectedCA.name}'s API. They are not stored on this server.{" "}
                    {selectedCA.docsUrl && (
                      <a href={selectedCA.docsUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-1">
                        Get your API key <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">{selectedCA.apiKeyLabel} *</Label>
                    <Input
                      type="password"
                      value={apiKey}
                      onChange={e => setApiKey(e.target.value)}
                      placeholder={selectedCA.apiKeyPlaceholder}
                      className="font-mono text-sm"
                    />
                  </div>
                  {selectedCA.apiSecretLabel && (
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{selectedCA.apiSecretLabel} *</Label>
                      <Input
                        type="password"
                        value={apiSecret}
                        onChange={e => setApiSecret(e.target.value)}
                        placeholder={selectedCA.apiSecretPlaceholder}
                        className="font-mono text-sm"
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Certificate options */}
            <Card className="border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2"><Award className="w-4 h-4" />Certificate Options</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Certificate Type</Label>
                    <Select value={certType} onValueChange={v => setCertType(v as CertType)}>
                      <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {selectedCA.certTypes.map(t => (
                          <SelectItem key={t} value={t}>{t} — {t === "DV" ? "Domain Validated" : t === "OV" ? "Organisation Validated" : "Extended Validated"}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Validation Method</Label>
                    <Select value={validationMethod} onValueChange={v => setValidationMethod(v as ValidationMethod)}>
                      <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {selectedCA.validationMethods.map(m => (
                          <SelectItem key={m} value={m}>{m.toUpperCase()} — {m === "dns" ? "DNS TXT record" : m === "http" ? "HTTP file upload" : "Email verification"}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Validity Period</Label>
                  <Select value={String(validityDays)} onValueChange={v => setValidityDays(Number(v))}>
                    <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="90">90 days</SelectItem>
                      <SelectItem value="365">1 year</SelectItem>
                      <SelectItem value="730">2 years</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* CSR source */}
            <Card className="border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2"><FileTextIcon className="w-4 h-4" />CSR Source</CardTitle>
                <CardDescription className="text-xs">Pick a key from your vault or paste a raw CSR PEM.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Button size="sm" variant={csrSource === "vault" ? "default" : "outline"} onClick={() => setCsrSource("vault")}>From Vault</Button>
                  <Button size="sm" variant={csrSource === "paste" ? "default" : "outline"} onClick={() => setCsrSource("paste")}>Paste PEM</Button>
                </div>

                {csrSource === "vault" ? (
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Select Vault Key</Label>
                    {vaultKeysQ.isLoading ? (
                      <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="w-4 h-4 animate-spin" />Loading vault…</div>
                    ) : (
                      <Select value={selectedVaultKeyId ? String(selectedVaultKeyId) : ""} onValueChange={v => setSelectedVaultKeyId(Number(v))}>
                        <SelectTrigger className="text-sm"><SelectValue placeholder="Select a key from vault…" /></SelectTrigger>
                        <SelectContent>
                          {allVaultKeys.map((k: any) => (
                            <SelectItem key={k.id} value={String(k.id)}>
                              #{k.id} — {k.keyName} ({k.keyType}) {k.subjectDn ? `· ${k.subjectDn.match(/CN=([^,]+)/)?.[1] ?? ""}` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {selectedKey && (
                      <div className="mt-2 p-2 rounded bg-muted/40 border border-border text-xs font-mono text-muted-foreground break-all">
                        {selectedKey.subjectDn ?? "No subject DN"}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">CSR PEM (PKCS#10)</Label>
                    <Textarea
                      value={pastedCsr}
                      onChange={e => setPastedCsr(e.target.value)}
                      placeholder="-----BEGIN CERTIFICATE REQUEST-----&#10;…&#10;-----END CERTIFICATE REQUEST-----"
                      className="font-mono text-xs h-40 resize-none"
                    />
                  </div>
                )}
              </CardContent>
            </Card>

            <Button
              className="w-full"
              size="lg"
              onClick={() => setStep(2)}
              disabled={
                (selectedCA.id !== "selfsigned" && !apiKey) ||
                (csrSource === "vault" && !selectedVaultKeyId) ||
                (csrSource === "paste" && !pastedCsr.trim())
              }
            >
              Continue to Review <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  // ─── Step 2 — Review & Submit ─────────────────────────────────────────────

  if (step === 2 && selectedCA) {
    const pem = csrSource === "paste" ? pastedCsr : csrPem;
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setStep(1)} className="text-muted-foreground">← Back</Button>
            <h1 className="text-xl font-bold text-foreground">Review & Submit</h1>
          </div>

          <StepBar step={2} />

          {/* Summary */}
          <Card className="border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Submission Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  { label: "CA Provider", value: selectedCA.name },
                  { label: "Certificate Type", value: certType },
                  { label: "Validation", value: validationMethod.toUpperCase() },
                  { label: "Validity", value: `${validityDays} days` },
                  { label: "CSR Source", value: csrSource === "vault" ? `Vault #${selectedVaultKeyId}` : "Pasted PEM" },
                  { label: "Domains", value: domains.length ? domains.join(", ") : "From CSR" },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-muted/40 rounded p-2 border border-border">
                    <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
                    <div className="font-medium text-foreground truncate">{value}</div>
                  </div>
                ))}
              </div>

              {pem && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-muted-foreground font-medium">CSR PEM Preview</span>
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => copyText(pem, "CSR PEM")}>
                      <Copy className="w-3 h-3 mr-1" />Copy
                    </Button>
                  </div>
                  <div className="bg-muted/60 rounded p-3 border border-border font-mono text-xs text-muted-foreground max-h-32 overflow-y-auto break-all">
                    {pem.slice(0, 300)}{pem.length > 300 ? "…" : ""}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {selectedCA.id !== "selfsigned" && (
            <Alert className="border-amber-500/30 bg-amber-500/5">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <AlertDescription className="text-sm text-muted-foreground">
                After submission, {selectedCA.name} will return a <strong className="text-foreground">domain validation challenge</strong>. You will need to add a DNS TXT record or upload an HTTP file to your domain to prove ownership before the certificate is issued.
              </AlertDescription>
            </Alert>
          )}

          <Button
            className="w-full"
            size="lg"
            onClick={handleSubmit}
            disabled={submitMut.isPending || issueInternalMut.isPending}
          >
            {(submitMut.isPending || issueInternalMut.isPending) ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Submitting…</>
            ) : (
              <><Zap className="w-4 h-4 mr-2" />Submit to {selectedCA.name}</>
            )}
          </Button>
        </div>
      </AppLayout>
    );
  }

  // ─── Step 3 — Order Tracking ──────────────────────────────────────────────

  if (step === 3 && selectedCA && orderResult) {
    const currentStatus = pollStatus?.status ?? orderResult.status ?? "pending";
    const certPem = pollStatus?.certificatePem ?? orderResult.certificatePem;
    const challenge = orderResult.validationDetails ?? orderResult.dnsChallenge ?? orderResult.httpChallenge;

    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              <Shield className={`w-5 h-5 ${selectedCA.color}`} />Order Tracking — {selectedCA.name}
            </h1>
            <StatusBadge status={currentStatus} />
          </div>

          <StepBar step={3} />

          {/* Order info */}
          <Card className="border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Order Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  { label: "Order ID", value: orderResult.orderId ?? "—" },
                  { label: "Status", value: currentStatus },
                  { label: "CA", value: selectedCA.name },
                  { label: "Cert Type", value: certType },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-muted/40 rounded p-2 border border-border">
                    <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
                    <div className="font-medium text-foreground font-mono text-xs">{value}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Domain validation challenge */}
          {challenge && currentStatus !== "issued" && (
            <Card className="border-amber-500/40 bg-amber-500/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2 text-amber-400">
                  <Terminal className="w-4 h-4" />Domain Validation Required
                </CardTitle>
                <CardDescription className="text-xs">
                  Add the following to your DNS or web server to prove domain ownership. The system will automatically detect completion and proceed.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {validationMethod === "dns" && (
                  <div className="space-y-2">
                    <div className="text-xs text-muted-foreground font-medium">DNS TXT Record</div>
                    {(Array.isArray(challenge) ? challenge : [challenge]).map((c: any, i: number) => (
                      <div key={i} className="bg-background rounded border border-border p-3 space-y-2">
                        <div className="grid grid-cols-1 gap-2 text-xs font-mono">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-muted-foreground shrink-0">Name:</span>
                            <span className="text-foreground break-all">{c.name ?? c.host ?? c.domain ?? "—"}</span>
                            <Button size="sm" variant="ghost" className="h-5 px-1 shrink-0" onClick={() => copyText(c.name ?? c.host ?? "", "DNS name")}>
                              <Copy className="w-3 h-3" />
                            </Button>
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-muted-foreground shrink-0">Type:</span>
                            <span className="text-foreground">TXT</span>
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-muted-foreground shrink-0">Value:</span>
                            <span className="text-foreground break-all">{c.value ?? c.token ?? c.content ?? "—"}</span>
                            <Button size="sm" variant="ghost" className="h-5 px-1 shrink-0" onClick={() => copyText(c.value ?? c.token ?? "", "DNS value")}>
                              <Copy className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {validationMethod === "http" && (
                  <div className="space-y-2">
                    <div className="text-xs text-muted-foreground font-medium">HTTP File Validation</div>
                    {(Array.isArray(challenge) ? challenge : [challenge]).map((c: any, i: number) => (
                      <div key={i} className="bg-background rounded border border-border p-3 text-xs font-mono space-y-1">
                        <div><span className="text-muted-foreground">URL: </span><span className="text-foreground break-all">{c.url ?? c.fileUrl ?? "—"}</span></div>
                        <div><span className="text-muted-foreground">Content: </span><span className="text-foreground break-all">{c.content ?? c.token ?? "—"}</span></div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Polling status */}
          {currentStatus !== "issued" && currentStatus !== "failed" && selectedCA.id !== "selfsigned" && (
            <Alert className="border-blue-500/30 bg-blue-500/5">
              <Loader2 className="h-4 w-4 text-blue-400 animate-spin" />
              <AlertDescription className="text-sm text-muted-foreground">
                Polling {selectedCA.name} every 15 seconds for order status. Complete the domain validation above to proceed.
              </AlertDescription>
            </Alert>
          )}

          {/* Certificate issued */}
          {currentStatus === "issued" && certPem && (
            <Card className="border-emerald-500/40 bg-emerald-500/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />Certificate Issued
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="bg-background rounded border border-border p-3 font-mono text-xs text-muted-foreground max-h-40 overflow-y-auto break-all">
                  {certPem.slice(0, 400)}{certPem.length > 400 ? "…" : ""}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => copyText(certPem, "Certificate PEM")}>
                    <Copy className="w-3.5 h-3.5 mr-1" />Copy PEM
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => {
                    const blob = new Blob([certPem], { type: "application/x-pem-file" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a"); a.href = url; a.download = `cert-${selectedCA.id}.pem`; a.click();
                  }}>
                    <Download className="w-3.5 h-3.5 mr-1" />Download PEM
                  </Button>
                  {selectedVaultKeyId && !importedCert && (
                    <Button size="sm" onClick={handleImportCert} disabled={importCertMut.isPending}>
                      {importCertMut.isPending ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Lock className="w-3.5 h-3.5 mr-1" />}
                      Import to Vault
                    </Button>
                  )}
                  {importedCert && (
                    <Badge variant="outline" className="text-emerald-400 border-emerald-500 gap-1">
                      <CheckCircle2 className="w-3 h-3" />Saved to Vault #{importedCert.id}
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {currentStatus === "failed" && (
            <Alert className="border-red-500/40 bg-red-500/5">
              <AlertTriangle className="h-4 w-4 text-red-400" />
              <AlertDescription className="text-sm text-muted-foreground">
                Order failed. Check your API key, domain ownership, and CA account status, then try again.
              </AlertDescription>
            </Alert>
          )}

          <Button variant="outline" className="w-full" onClick={() => { setStep(0); setOrderResult(null); setPollStatus(null); setImportedCert(null); setSelectedCA(null); }}>
            <RefreshCw className="w-4 h-4 mr-2" />Start New Submission
          </Button>
        </div>
      </AppLayout>
    );
  }

  return null;
}

// tiny icon shim
function FileTextIcon({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>;
}
