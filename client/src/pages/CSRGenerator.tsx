/**
 * CSR Generator Page — Integrated Key Generation + CSR + Internal CA Signing
 * ─────────────────────────────────────────────────────────────────────────────
 * Tab 1 — Generate New Key:
 *   1. Choose algorithm (RSA-2048/4096, ECDSA-P256/P384)
 *   2. Enter context hint → AI auto-fills all blank X.509 subject fields
 *   3. One click: generate key pair → build CSR → sign with Internal CA → store 3 vault entries
 *   4. Download certificate PEM, CSR, CA chain
 *
 * Tab 2 — Use Existing Vault Key:
 *   1. Select existing private key from vault
 *   2. Fill CSR fields (AI-assisted)
 *   3. Generate PKCS#10 CSR → download → submit to external CA → import cert
 */

import AppLayout from "@/components/AppLayout";
import { ConfidentialField, ConfidentialInline } from "@/components/ConfidentialField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { trpc } from "@/lib/trpc";
import {
  FileText, Download, Sparkles, CheckCircle2, RefreshCw, Globe,
  Shield, Key, Building2, MapPin, Mail, Plus, X, Info, Lock,
  Copy, Vault, Award, Fingerprint, Calendar, Hash, Cpu, Loader2,
  Eye, EyeOff, AlertTriangle, ChevronRight, Unlock, Send, ExternalLink,
  ClipboardCopy, Wifi, WifiOff, ArrowRight,
} from "lucide-react";
import { useState, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

// ─── CA Definitions ───────────────────────────────────────────────────────────

const CA_PROVIDERS = [
  {
    id: "entrust",
    name: "Entrust",
    description: "Enterprise document signing. eIDAS QTSP. PAdES/CAdES/XAdES. HSM-backed.",
    color: "text-blue-400",
    borderColor: "border-blue-500",
    bgColor: "bg-blue-500/10",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["DNS", "Email"],
    apiKeyLabel: "Entrust API Key",
    apiKeyPlaceholder: "Your Entrust Certificate Services API key",
    docUrl: "https://www.entrust.com/digital-security/certificate-solutions/",
    free: false,
  },
  {
    id: "globalsign",
    name: "GlobalSign",
    description: "Trusted since 1996. eIDAS QTSP. Atlas API for lifecycle automation.",
    color: "text-red-400",
    borderColor: "border-red-500",
    bgColor: "bg-red-500/10",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["HTTP", "DNS", "Email"],
    apiKeyLabel: "GlobalSign Atlas API Key",
    apiKeyPlaceholder: "Your GlobalSign Atlas API key",
    docUrl: "https://www.globalsign.com/en/resources/apis/api-documentation/",
    free: false,
  },
  {
    id: "sectigo",
    name: "Sectigo",
    description: "World's largest CA by volume. Cost-effective OV/EV + document signing.",
    color: "text-orange-400",
    borderColor: "border-orange-500",
    bgColor: "bg-orange-500/10",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["HTTP", "DNS", "Email"],
    apiKeyLabel: "Sectigo Certificate Manager API Key",
    apiKeyPlaceholder: "Your Sectigo SCM API key",
    docUrl: "https://sectigo.com/resource-library/sectigo-certificate-manager-scm-api",
    free: false,
  },
  {
    id: "comodo",
    name: "Comodo CA",
    description: "Broad root store inclusion. Budget DV/OV + document signing certs.",
    color: "text-rose-400",
    borderColor: "border-rose-500",
    bgColor: "bg-rose-500/10",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["HTTP", "DNS", "Email"],
    apiKeyLabel: "Comodo CA API Key",
    apiKeyPlaceholder: "Your Comodo CA API key",
    docUrl: "https://comodoca.com/support/",
    free: false,
  },
  {
    id: "letsencrypt",
    name: "Let's Encrypt",
    description: "Free automated DV certificates via ACME (RFC 8555). No API key needed.",
    color: "text-emerald-400",
    borderColor: "border-emerald-500",
    bgColor: "bg-emerald-500/10",
    certTypes: ["DV"],
    validationMethods: ["HTTP", "DNS"],
    apiKeyLabel: "ACME Account Email",
    apiKeyPlaceholder: "admin@yourdomain.com (for ACME account registration)",
    docUrl: "https://letsencrypt.org/docs/",
    free: true,
  },
  {
    id: "quovadis",
    name: "QuoVadis",
    description: "Swiss eIDAS QTSP. Qualified Electronic Signatures (QES). Regulated industries.",
    color: "text-indigo-400",
    borderColor: "border-indigo-500",
    bgColor: "bg-indigo-500/10",
    certTypes: ["OV", "EV"],
    validationMethods: ["DNS", "Email"],
    apiKeyLabel: "QuoVadis API Key",
    apiKeyPlaceholder: "Your QuoVadis Certificate Services API key",
    docUrl: "https://www.quovadisglobal.com/certificate-services/",
    free: false,
  },
  {
    id: "selfsigned",
    name: "Internal CA",
    description: "Instant signing by built-in Internal CA. No external API needed.",
    color: "text-amber-400",
    borderColor: "border-amber-500",
    bgColor: "bg-amber-500/10",
    certTypes: ["DV"],
    validationMethods: ["None"],
    apiKeyLabel: "",
    apiKeyPlaceholder: "",
    docUrl: "",
    free: true,
  },
] as const;

type CAProviderId = typeof CA_PROVIDERS[number]["id"];

// STP status steps
type STPStatus = "idle" | "submitting" | "awaiting_validation" | "polling" | "issued" | "imported" | "error";

// ─── STP CA Panel ─────────────────────────────────────────────────────────────

function STPCAPanel({ csrPem, vaultKeyId }: { csrPem: string; vaultKeyId?: number }) {
  const [selectedCA, setSelectedCA] = useState<CAProviderId | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [certType, setCertType] = useState<"DV" | "OV" | "EV">("DV");
  const [validationMethod, setValidationMethod] = useState<"DNS" | "HTTP" | "Email">("DNS");
  const [status, setStatus] = useState<STPStatus>("idle");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<any>(null);
  const [issuedCert, setIssuedCert] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pollCount, setPollCount] = useState(0);
  const [log, setLog] = useState<{ time: string; msg: string; type: "info" | "success" | "warn" | "error" }[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  const addLog = (msg: string, type: "info" | "success" | "warn" | "error" = "info") => {
    const time = new Date().toLocaleTimeString();
    setLog(prev => [...prev, { time, msg, type }]);
  };

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [log]);

  const submitMut = trpc.csr.submit.useMutation();
  const importMut = trpc.vault.importCert.useMutation();
  const utils = trpc.useUtils();

  const caInfo = CA_PROVIDERS.find(c => c.id === selectedCA);

  const stopPolling = () => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  };

  useEffect(() => () => stopPolling(), []);

  const handleSubmit = async () => {
    if (!selectedCA || !caInfo) return;
    setStatus("submitting");
    setErrorMsg(null);
    setLog([]);
    addLog(`Initiating STP submission to ${caInfo.name}…`, "info");

    if (selectedCA === "selfsigned") {
      addLog("Internal CA: certificate already signed during key generation.", "success");
      setStatus("issued");
      setIssuedCert(csrPem); // already have cert
      return;
    }

    try {
      addLog(`Connecting to ${caInfo.name} API…`, "info");
      const res = await submitMut.mutateAsync({
        caProvider: selectedCA as any,
        csrPem,
        apiKey,
        apiSecret: apiSecret || undefined,
        certificateType: certType,
        validationMethod: validationMethod.toLowerCase() as "dns" | "http" | "email",
        domains: [],
      });
      setOrderId(res.orderId ?? null);
      const firstChallenge = res.challenges?.[0] ?? null;
      setChallenge(firstChallenge);
      addLog(`Order created: ${res.orderId}`, "success");
      if (firstChallenge) {
        addLog(`Domain validation required — ${validationMethod} challenge issued.`, "warn");
        setStatus("awaiting_validation");
      } else if (res.status === "issued") {
        addLog("Certificate issued immediately (no validation needed).", "success");
        setStatus("polling");
        startPolling(res.orderId!, apiKey);
      } else {
        addLog("Order submitted. Starting automatic polling every 15s…", "info");
        setStatus("polling");
        startPolling(res.orderId!, apiKey);
      }
    } catch (e: any) {
      setErrorMsg(e.message);
      addLog(`Submission failed: ${e.message}`, "error");
      setStatus("error");
    }
  };

  const startPolling = (oid: string, key: string) => {
    stopPolling();
    setPollCount(0);
    pollRef.current = setInterval(async () => {
      setPollCount(c => c + 1);
      addLog(`Polling CA for order status… (attempt ${pollCount + 1})`, "info");
      try {
        const res = await utils.csr.pollOrder.fetch({ caProvider: selectedCA as any, orderId: oid, apiKey: key });
        if (res.status === "issued" && res.certificatePem) {
          stopPolling();
          setIssuedCert(res.certificatePem);
          addLog("Certificate issued by CA!", "success");
          setStatus("issued");
        } else if (res.status === "cancelled" || res.status === "error") {
          stopPolling();
          setErrorMsg("CA rejected or cancelled the order.");
          addLog("CA rejected or cancelled the order.", "error");
          setStatus("error");
        } else {
          addLog(`Order status: ${res.status} — still waiting…`, "info");
        }
      } catch (e: any) {
        addLog(`Poll error: ${e.message}`, "warn");
      }
    }, 15000);
  };

  const handleStartPolling = () => {
    if (!orderId) return;
    setStatus("polling");
    addLog("Validation confirmed. Resuming automatic polling…", "info");
    startPolling(orderId, apiKey);
  };

  const handleImport = async () => {
    if (!issuedCert) return;
    addLog("Importing signed certificate into vault…", "info");
    try {
      if (vaultKeyId) {
        await importMut.mutateAsync({ vaultKeyId, certPem: issuedCert });
      }
      addLog("Certificate imported into vault successfully!", "success");
      setStatus("imported");
      toast.success("Certificate imported into vault!");
    } catch (e: any) {
      addLog(`Import failed: ${e.message}`, "error");
      toast.error("Import failed: " + e.message);
    }
  };

  const logColor = { info: "text-slate-400", success: "text-emerald-400", warn: "text-amber-400", error: "text-red-400" };

  return (
    <div className="space-y-4 border-t border-border pt-6 mt-2">
      <div className="flex items-center gap-2">
        <Send className="w-5 h-5 text-blue-500" />
        <h3 className="text-base font-semibold text-foreground">Submit to External CA</h3>
        <Badge variant="outline" className="text-xs border-blue-500/50 text-blue-400 ml-auto">Straight Through Processing</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Select a Certificate Authority, enter your API credentials, and the system will submit your CSR, display the validation challenge, poll for the signed certificate, and import it into your vault — automatically.
      </p>

      {/* Step 1: CA Selector */}
      {status === "idle" && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CA_PROVIDERS.map(ca => (
              <button
                key={ca.id}
                onClick={() => { setSelectedCA(ca.id); setCertType("DV"); setValidationMethod("DNS"); }}
                className={`p-3 rounded-lg border text-left transition-all ${
                  selectedCA === ca.id
                    ? `${ca.borderColor} ${ca.bgColor} ring-1 ${ca.borderColor.replace("border", "ring")}`
                    : "border-border bg-muted/30 hover:border-muted-foreground/40"
                }`}
              >
                <div className={`font-semibold text-sm ${ca.color}`}>{ca.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5 leading-tight">{ca.description}</div>
                {ca.free && <Badge variant="outline" className="mt-1 text-xs border-emerald-500/50 text-emerald-400">Free</Badge>}
              </button>
            ))}
          </div>

          {selectedCA && caInfo && selectedCA !== "selfsigned" && (
            <div className="space-y-3 p-4 rounded-lg border border-border bg-muted/20">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Certificate Type</Label>
                  <Select value={certType} onValueChange={v => setCertType(v as any)}>
                    <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {caInfo.certTypes.map(t => <SelectItem key={t} value={t}>{t} — {t === "DV" ? "Domain Validated" : t === "OV" ? "Organisation Validated" : "Extended Validation"}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Validation Method</Label>
                  <Select value={validationMethod} onValueChange={v => setValidationMethod(v as any)}>
                    <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {caInfo.validationMethods.filter(m => m !== "None").map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">{caInfo.apiKeyLabel}</Label>
                <div className="flex gap-2">
                  <Input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={e => setApiKey(e.target.value)}
                    placeholder={caInfo.apiKeyPlaceholder}
                    className="text-sm font-mono"
                  />
                  <Button size="sm" variant="ghost" onClick={() => setShowKey(v => !v)} className="shrink-0">
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
              {(selectedCA === "sectigo" || selectedCA === "comodo") && (
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">API Secret / Password (if required)</Label>
                  <Input type="password" value={apiSecret} onChange={e => setApiSecret(e.target.value)} placeholder="Secondary credential or password" className="text-sm" />
                </div>
              )}
              {caInfo.docUrl && (
                <a href={caInfo.docUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-400 hover:underline flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" />How to get your {caInfo.name} API key
                </a>
              )}
            </div>
          )}

          {selectedCA && (
            <Button
              onClick={handleSubmit}
              disabled={submitMut.isPending || (selectedCA !== "selfsigned" && !apiKey)}
              className="w-full"
              size="lg"
            >
              {submitMut.isPending ? (
                <><Loader2 className="w-5 h-5 mr-2 animate-spin" />Submitting to {caInfo?.name}…</>
              ) : (
                <><Send className="w-5 h-5 mr-2" />Submit CSR to {caInfo?.name} <ArrowRight className="w-4 h-4 ml-1" /></>
              )}
            </Button>
          )}
        </>
      )}

      {/* STP Activity Log */}
      {log.length > 0 && (
        <div className="bg-slate-950 rounded-lg border border-border p-3 font-mono text-xs space-y-1 max-h-40 overflow-y-auto">
          {log.map((entry, i) => (
            <div key={i} className={`flex gap-2 ${logColor[entry.type]}`}>
              <span className="text-slate-600 shrink-0">{entry.time}</span>
              <span>{entry.msg}</span>
            </div>
          ))}
          <div ref={logEndRef} />
        </div>
      )}

      {/* Challenge display */}
      {status === "awaiting_validation" && challenge && (
        <div className="space-y-3">
          <Alert className="border-amber-500/50 bg-amber-500/10">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <AlertDescription className="text-amber-700 dark:text-amber-300">
              <strong>Human-in-loop: Domain validation required.</strong> Complete the challenge below, then click "I've completed validation".
            </AlertDescription>
          </Alert>
          <div className="p-4 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-400">
              <Globe className="w-4 h-4" />
              {validationMethod} Validation Challenge
            </div>
            {validationMethod === "DNS" && (challenge?.dnsRecord || challenge?.token) && (
              <div className="space-y-2">
                <div className="text-xs text-muted-foreground">Add this TXT record to your DNS:</div>
                  <div className="bg-slate-950 rounded p-3 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-16 shrink-0">Name:</span>
                      <code className="text-xs text-emerald-400 break-all">{challenge?.dnsRecord?.name ?? challenge?.domain ?? "—"}</code>
                      <Button size="sm" variant="ghost" className="h-5 px-1 ml-auto" onClick={() => copyText(challenge?.dnsRecord?.name ?? challenge?.domain ?? "", "DNS name")}><ClipboardCopy className="w-3 h-3" /></Button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-16 shrink-0">Type:</span>
                      <code className="text-xs text-blue-400">TXT</code>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-16 shrink-0">Value:</span>
                      <code className="text-xs text-violet-400 break-all">{challenge?.dnsRecord?.value ?? challenge?.token ?? "—"}</code>
                      <Button size="sm" variant="ghost" className="h-5 px-1 ml-auto" onClick={() => copyText(challenge?.dnsRecord?.value ?? challenge?.token ?? "", "DNS value")}><ClipboardCopy className="w-3 h-3" /></Button>
                    </div>
                  </div>
              </div>
            )}
            {validationMethod === "HTTP" && (challenge?.httpFile || challenge?.fileContent) && (
              <div className="space-y-2">
                <div className="text-xs text-muted-foreground">Upload this file to your web server:</div>
                  <div className="bg-slate-950 rounded p-3 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-16 shrink-0">URL:</span>
                      <code className="text-xs text-emerald-400 break-all">{challenge?.httpFile?.url ?? challenge?.fileUrl ?? "—"}</code>
                      <Button size="sm" variant="ghost" className="h-5 px-1 ml-auto" onClick={() => copyText(challenge?.httpFile?.url ?? challenge?.fileUrl ?? "", "URL")}><ClipboardCopy className="w-3 h-3" /></Button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-16 shrink-0">Content:</span>
                      <code className="text-xs text-violet-400 break-all">{challenge?.httpFile?.content ?? challenge?.fileContent ?? "—"}</code>
                      <Button size="sm" variant="ghost" className="h-5 px-1 ml-auto" onClick={() => copyText(challenge?.httpFile?.content ?? challenge?.fileContent ?? "", "Content")}><ClipboardCopy className="w-3 h-3" /></Button>
                    </div>
                  </div>
              </div>
            )}
          </div>
          <Button onClick={handleStartPolling} className="w-full" variant="outline">
            <Wifi className="w-4 h-4 mr-2" />I&apos;ve completed validation — start polling
          </Button>
        </div>
      )}

      {/* Polling status */}
      {status === "polling" && (
        <Alert className="border-blue-500/50 bg-blue-500/10">
          <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />
          <AlertDescription className="text-blue-700 dark:text-blue-300">
            Polling {caInfo?.name} every 15 seconds for certificate issuance… (attempt {pollCount})
          </AlertDescription>
        </Alert>
      )}

      {/* Issued — import button */}
      {status === "issued" && issuedCert && selectedCA !== "selfsigned" && (
        <div className="space-y-3">
          <Alert className="border-emerald-500/50 bg-emerald-500/10">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <AlertDescription className="text-emerald-700 dark:text-emerald-300">
              <strong>Certificate issued by {caInfo?.name}!</strong> Click below to import it into your vault.
            </AlertDescription>
          </Alert>
          <div className="border border-border rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 bg-muted/40">
              <span className="text-xs text-muted-foreground">Signed Certificate PEM</span>
              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => copyText(issuedCert, "Certificate")}><Copy className="w-3 h-3 mr-1" />Copy</Button>
            </div>
            <Textarea readOnly value={issuedCert} className="font-mono text-xs bg-background border-0 rounded-none min-h-[80px] resize-none" />
          </div>
          {vaultKeyId && (
            <Button onClick={handleImport} disabled={importMut.isPending} className="w-full">
              {importMut.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Importing…</> : <><Award className="w-4 h-4 mr-2" />Import Certificate into Vault</>}
            </Button>
          )}
        </div>
      )}

      {/* Imported success */}
      {status === "imported" && (
        <Alert className="border-emerald-500/50 bg-emerald-500/10">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <AlertDescription className="text-emerald-700 dark:text-emerald-300">
            <strong>STP complete.</strong> Certificate issued by {caInfo?.name} and imported into vault.
          </AlertDescription>
        </Alert>
      )}

      {/* Error */}
      {status === "error" && errorMsg && (
        <div className="space-y-2">
          <Alert className="border-red-500/50 bg-red-500/10">
            <AlertTriangle className="h-4 w-4 text-red-500" />
            <AlertDescription className="text-red-700 dark:text-red-300">{errorMsg}</AlertDescription>
          </Alert>
          <Button variant="outline" onClick={() => { setStatus("idle"); setErrorMsg(null); setLog([]); }} className="w-full">Try Again</Button>
        </div>
      )}
    </div>
  );
}

// ─── Constants ────────────────────────────────────────────────────────────────

type Algorithm = "RSA-2048" | "RSA-4096" | "ECDSA-P256" | "ECDSA-P384";

const ALGORITHMS: { value: Algorithm; label: string; bits: string; use: string; badge: string; color: string }[] = [
  { value: "RSA-2048", label: "RSA-2048", bits: "112-bit", use: "Standard — TLS, email, document signing", badge: "NIST Approved", color: "text-blue-400" },
  { value: "RSA-4096", label: "RSA-4096", bits: "140-bit", use: "High-assurance — long-term archival, root CA", badge: "Recommended", color: "text-emerald-400" },
  { value: "ECDSA-P256", label: "ECDSA P-256", bits: "128-bit", use: "Modern — TLS, mobile, IoT. Smaller key size", badge: "FIPS 186-5", color: "text-violet-400" },
  { value: "ECDSA-P384", label: "ECDSA P-384", bits: "192-bit", use: "Government/finance — Suite B compliant", badge: "NSA Suite B", color: "text-amber-400" },
];

const VALIDITY_OPTIONS = [
  { label: "90 days", days: 90 },
  { label: "1 year", days: 365 },
  { label: "2 years", days: 730 },
  { label: "3 years", days: 1095 },
];

interface SubjectFields {
  commonName: string;
  organization: string;
  organizationalUnit: string;
  country: string;
  stateOrProvince: string;
  locality: string;
  email: string;
  sans: string[];
}

const EMPTY_SUBJECT: SubjectFields = {
  commonName: "", organization: "", organizationalUnit: "",
  country: "", stateOrProvince: "", locality: "", email: "", sans: [],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function copyText(text: string, label: string) {
  navigator.clipboard.writeText(text).then(() => toast.success(`${label} copied`));
}

function downloadPem(content: string, filename: string) {
  const blob = new Blob([content], { type: "application/x-pem-file" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── Algorithm Card ───────────────────────────────────────────────────────────

function AlgorithmCard({ algo, selected, onClick }: {
  algo: typeof ALGORITHMS[0]; selected: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left p-3 rounded-lg border transition-all ${
        selected
          ? "border-blue-500 bg-blue-500/10 ring-1 ring-blue-500"
          : "border-border bg-muted/30 hover:border-muted-foreground/50"
      }`}
    >
      <div className="flex items-center justify-between mb-1">
        <span className={`font-mono font-semibold text-sm ${selected ? "text-foreground" : "text-foreground/80"}`}>{algo.label}</span>
        <Badge variant="outline" className={`text-xs ${algo.color} border-current`}>{algo.badge}</Badge>
      </div>
      <div className="text-xs text-muted-foreground">{algo.bits} security · {algo.use}</div>
    </button>
  );
}

// ─── Subject Form ─────────────────────────────────────────────────────────────

function SubjectForm({ subject, onChange }: {
  subject: SubjectFields;
  onChange: (field: keyof SubjectFields, value: string | string[]) => void;
}) {
  const [newSan, setNewSan] = useState("");

  const addSan = () => {
    const v = newSan.trim();
    if (!v) return;
    onChange("sans", [...subject.sans, v]);
    setNewSan("");
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground flex items-center gap-1"><Globe className="w-3 h-3" />Common Name *</Label>
          <Input value={subject.commonName} onChange={e => onChange("commonName", e.target.value)}
            placeholder="e.g. api.acme.com or John Smith" className="text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground flex items-center gap-1"><Building2 className="w-3 h-3" />Organization</Label>
          <Input value={subject.organization} onChange={e => onChange("organization", e.target.value)}
            placeholder="e.g. Acme Corporation" className="text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Organizational Unit</Label>
          <Input value={subject.organizationalUnit} onChange={e => onChange("organizationalUnit", e.target.value)}
            placeholder="e.g. IT Department" className="text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground flex items-center gap-1"><Mail className="w-3 h-3" />Email</Label>
          <Input value={subject.email} onChange={e => onChange("email", e.target.value)}
            placeholder="e.g. admin@acme.com" className="text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground flex items-center gap-1"><MapPin className="w-3 h-3" />Country (ISO 2)</Label>
          <Input value={subject.country} onChange={e => onChange("country", e.target.value.toUpperCase().slice(0, 2))}
            placeholder="e.g. US" maxLength={2} className="text-sm uppercase" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">State / Province</Label>
          <Input value={subject.stateOrProvince} onChange={e => onChange("stateOrProvince", e.target.value)}
            placeholder="e.g. California" className="text-sm" />
        </div>
        <div className="space-y-1 md:col-span-2">
          <Label className="text-xs text-muted-foreground">Locality / City</Label>
          <Input value={subject.locality} onChange={e => onChange("locality", e.target.value)}
            placeholder="e.g. San Francisco" className="text-sm" />
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Subject Alternative Names (SANs)</Label>
        <div className="flex gap-2">
          <Input value={newSan} onChange={e => setNewSan(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") addSan(); }}
            placeholder="dns:www.acme.com  or  ip:10.0.0.1  or  email:user@acme.com"
            className="text-sm" />
          <Button size="sm" variant="outline" onClick={addSan} className="shrink-0">
            <Plus className="w-4 h-4" />
          </Button>
        </div>
        {subject.sans.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {subject.sans.map((san, i) => (
              <Badge key={i} variant="secondary" className="gap-1 pr-1">
                {san}
                <button onClick={() => onChange("sans", subject.sans.filter((_, idx) => idx !== i))} className="hover:text-destructive ml-1">
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Results Panel ────────────────────────────────────────────────────────────

function ResultsPanel({ result, onReset }: { result: any; onReset: () => void; vaultKeyId?: number }) {
  return (
    <div className="space-y-4">
      <Alert className="border-emerald-500/50 bg-emerald-500/10">
        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
        <AlertDescription className="text-emerald-700 dark:text-emerald-300">
          <strong>Key pair generated, CSR signed by Internal CA, and all 3 entries stored in vault.</strong>
          {result.aiAutoFilled && (
            <span className="ml-2 text-xs opacity-80">(Subject fields were auto-filled by AI)</span>
          )}
        </AlertDescription>
      </Alert>

      {result.passphraseSystemGenerated && result.passphrase && (
        <Alert className="border-amber-500/50 bg-amber-500/10">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          <AlertDescription className="text-amber-700 dark:text-amber-300">
            <strong>Save this passphrase now — it will never be shown again.</strong>
            <div className="mt-2">
              <ConfidentialInline
                value={result.passphrase}
                label="Private Key Passphrase"
                level="CONFIDENTIAL"
              />
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Metadata grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {[
          { icon: <Cpu className="w-3.5 h-3.5" />, label: "Algorithm", value: result.algorithm },
          { icon: <Shield className="w-3.5 h-3.5" />, label: "Key Size", value: `${result.keySize} bits` },
          { icon: <Hash className="w-3.5 h-3.5" />, label: "Serial", value: (result.serialNumber ?? "").slice(0, 16) + "…" },
          { icon: <Calendar className="w-3.5 h-3.5" />, label: "Issued", value: result.issuedAt ? new Date(result.issuedAt).toLocaleDateString() : "—" },
          { icon: <Calendar className="w-3.5 h-3.5" />, label: "Expires", value: result.expiresAt ? new Date(result.expiresAt).toLocaleDateString() : "—" },
          { icon: <Award className="w-3.5 h-3.5" />, label: "CA", value: "Internal CA" },
        ].map(({ icon, label, value }) => (
          <div key={label} className="bg-muted/40 rounded-lg p-3 border border-border">
            <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">{icon}{label}</div>
            <div className="text-foreground text-sm font-mono truncate">{value}</div>
          </div>
        ))}
      </div>

      {/* Fingerprint */}
      <div className="bg-muted/40 rounded-lg p-3 border border-border">
        <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1"><Fingerprint className="w-3.5 h-3.5" />SHA-256 Fingerprint</div>
        <div className="flex items-center gap-2">
          <code className="text-foreground text-xs font-mono break-all flex-1">{result.fingerprint}</code>
          <Button size="sm" variant="ghost" onClick={() => copyText(result.fingerprint, "Fingerprint")} className="shrink-0">
            <Copy className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Vault entries */}
      <div className="bg-muted/40 rounded-lg p-3 border border-border">
        <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-2"><Vault className="w-3.5 h-3.5" />Vault Entries Stored</div>
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Private Key", id: result.vault?.privateKeyId, color: "text-red-500", icon: <Lock className="w-3 h-3" /> },
            { label: "Public Key", id: result.vault?.publicKeyId, color: "text-blue-500", icon: <Unlock className="w-3 h-3" /> },
            { label: "Certificate", id: result.vault?.certificateId, color: "text-emerald-500", icon: <Award className="w-3 h-3" /> },
          ].map(({ label, id, color, icon }) => (
            <div key={label} className="text-center p-2 rounded bg-background border border-border">
              <div className={`flex items-center justify-center gap-1 ${color} text-xs mb-1`}>{icon}{label}</div>
              <div className="text-muted-foreground text-xs font-mono">ID #{id}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Download buttons */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => downloadPem(result.certificatePem, `cert-${(result.fingerprint ?? "").slice(0, 8)}.pem`)} className="border-emerald-500/50 text-emerald-600 dark:text-emerald-400">
          <Download className="w-3.5 h-3.5 mr-1" />Certificate PEM
        </Button>
        <Button size="sm" variant="outline" onClick={() => downloadPem(result.csrPem, `csr-${(result.fingerprint ?? "").slice(0, 8)}.csr`)} className="border-blue-500/50 text-blue-600 dark:text-blue-400">
          <Download className="w-3.5 h-3.5 mr-1" />CSR PEM
        </Button>
        {result.chainPem && (
          <Button size="sm" variant="outline" onClick={() => downloadPem(result.chainPem, `chain-${(result.fingerprint ?? "").slice(0, 8)}.pem`)}>
            <Download className="w-3.5 h-3.5 mr-1" />CA Chain
          </Button>
        )}
      </div>

      {/* PEM blocks with confidentiality classification */}
      {result.csrPem && (
        <ConfidentialField
          value={result.csrPem}
          label="CSR PEM (PKCS#10)"
          description="Certificate Signing Request — safe to share with your CA. Contains your public key and subject identity."
          level="RESTRICTED"
          multiline
          showCopy
          showDownload
          downloadFilename={`csr-${(result.fingerprint ?? "").slice(0, 8)}.csr`}
          defaultVisible
        />
      )}
      {result.certificatePem && (
        <ConfidentialField
          value={result.certificatePem + (result.chainPem ? "\n" + result.chainPem : "")}
          label="Certificate PEM (X.509 + CA Chain)"
          description="Signed X.509 certificate from Internal CA. Safe to distribute. Install on servers or import into Outlook/Thunderbird."
          level="RESTRICTED"
          multiline
          showCopy
          showDownload
          downloadFilename={`cert-${(result.fingerprint ?? "").slice(0, 8)}.pem`}
          defaultVisible
        />
      )}

      {/* STP CA Submission */}
      <STPCAPanel csrPem={result.csrPem ?? ""} vaultKeyId={result.vault?.privateKeyId} />

      <Button variant="outline" onClick={onReset} className="w-full">
        <RefreshCw className="w-4 h-4 mr-2" />Generate Another Key
      </Button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CSRGenerator() {
  // ── Generate New Key state ──────────────────────────────────────────────────
  const [algorithm, setAlgorithm] = useState<Algorithm>("RSA-2048");
  const [validityDays, setValidityDays] = useState(365);
  const [passphrase, setPassphrase] = useState("");
  const [showPassphraseInput, setShowPassphraseInput] = useState(false);
  const [context, setContext] = useState("");
  const [subject, setSubject] = useState<SubjectFields>({ ...EMPTY_SUBJECT });
  const [generateResult, setGenerateResult] = useState<any>(null);
  const [isAiFilling, setIsAiFilling] = useState(false);

  // ── Use Existing Key state ──────────────────────────────────────────────────
  const [selectedKeyId, setSelectedKeyId] = useState<number | null>(null);
  const [existingSubject, setExistingSubject] = useState<SubjectFields>({ ...EMPTY_SUBJECT });
  const [existingContext, setExistingContext] = useState("");
  const [csrResult, setCsrResult] = useState<any>(null);
  const [certPem, setCertPem] = useState("");
  const [importedCert, setImportedCert] = useState<any>(null);
  const [step, setStep] = useState<"csr" | "import">("csr");

  // ── Queries ─────────────────────────────────────────────────────────────────
  const vaultList = trpc.vault.list.useQuery({ limit: 100, status: "active" });

  // ── Mutations ───────────────────────────────────────────────────────────────
  const generateAndSign = trpc.vault.generateAndSign.useMutation({
    onSuccess: (data) => {
      setGenerateResult(data);
      toast.success("Key pair generated, signed, and stored in vault!");
    },
    onError: (err) => toast.error(err.message),
  });

  const aiFill = trpc.ai.fillCsrFields.useMutation({
    onSuccess: (data) => {
      const f = data.fields as Record<string, any>;
      setSubject(prev => ({
        commonName: f.commonName || prev.commonName || "",
        organization: f.organization || prev.organization || "",
        organizationalUnit: f.organizationalUnit || prev.organizationalUnit || "",
        country: f.country || prev.country || "",
        stateOrProvince: f.stateOrProvince || prev.stateOrProvince || "",
        locality: f.locality || prev.locality || "",
        email: f.email || prev.email || "",
        sans: (f.sans && f.sans.length > 0) ? f.sans : prev.sans,
      }));
      const msg = data.success
        ? (f.reasoning ? `AI: ${f.reasoning}` : "AI filled subject fields")
        : "Used fallback defaults — AI unavailable";
      toast.success(msg);
      setIsAiFilling(false);
    },
    onError: (err) => {
      toast.error("AI fill failed: " + err.message);
      setIsAiFilling(false);
    },
  });

  const aiFillExisting = trpc.ai.fillCsrFields.useMutation({
    onSuccess: (data) => {
      const f = data.fields as Record<string, any>;
      setExistingSubject(prev => ({
        commonName: f.commonName || prev.commonName || "",
        organization: f.organization || prev.organization || "",
        organizationalUnit: f.organizationalUnit || prev.organizationalUnit || "",
        country: f.country || prev.country || "",
        stateOrProvince: f.stateOrProvince || prev.stateOrProvince || "",
        locality: f.locality || prev.locality || "",
        email: f.email || prev.email || "",
        sans: (f.sans && f.sans.length > 0) ? f.sans : prev.sans,
      }));
      const msg = data.success
        ? (f.reasoning ? `AI: ${f.reasoning}` : "AI filled subject fields")
        : "Used fallback defaults — AI unavailable";
      toast.success(msg);
      setIsAiFilling(false);
    },
    onError: (err) => {
      toast.error("AI fill failed: " + err.message);
      setIsAiFilling(false);
    },
  });

  const generateCsr = trpc.vault.generateCsr.useMutation({
    onSuccess: (data) => {
      setCsrResult(data);
      setStep("import");
      toast.success("CSR generated from vault key!");
    },
    onError: (err) => toast.error(err.message),
  });

  const importCert = trpc.vault.importCert.useMutation({
    onSuccess: (data) => {
      setImportedCert(data);
      toast.success("Certificate imported into vault!");
    },
    onError: (err) => toast.error(err.message),
  });

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleSubjectChange = useCallback((field: keyof SubjectFields, value: string | string[]) => {
    setSubject(prev => ({ ...prev, [field]: value }));
  }, []);

  const handleExistingSubjectChange = useCallback((field: keyof SubjectFields, value: string | string[]) => {
    setExistingSubject(prev => ({ ...prev, [field]: value }));
  }, []);

  const handleAiFill = () => {
    setIsAiFilling(true);
    aiFill.mutate({
      context,
      algorithm,
      keyName: subject.commonName,
      existingOrg: subject.organization || undefined,
      existingOU: subject.organizationalUnit || undefined,
      existingCountry: subject.country || undefined,
    });
  };

  const handleGenerateAndSign = () => {
    generateAndSign.mutate({
      algorithm,
      passphrase: passphrase || undefined,
      validityDays,
      context: context || undefined,
      subject: {
        commonName: subject.commonName || undefined,
        organization: subject.organization || undefined,
        organizationalUnit: subject.organizationalUnit || undefined,
        country: subject.country || undefined,
        stateOrProvince: subject.stateOrProvince || undefined,
        locality: subject.locality || undefined,
        email: subject.email || undefined,
        sans: subject.sans.length ? subject.sans : undefined,
      },
    });
  };

  const handleGenerateCsr = () => {
    if (!selectedKeyId) return toast.error("Please select a vault key");
    generateCsr.mutate({
      vaultKeyId: selectedKeyId,
      fields: {
        commonName: existingSubject.commonName || "example.com",
        organization: existingSubject.organization || undefined,
        organizationalUnit: existingSubject.organizationalUnit || undefined,
        country: existingSubject.country || undefined,
        stateOrProvince: existingSubject.stateOrProvince || undefined,
        locality: existingSubject.locality || undefined,
        email: existingSubject.email || undefined,
        sans: existingSubject.sans.length ? existingSubject.sans : undefined,
      },
    });
  };

  const activePrivateKeys = (vaultList.data?.entries ?? []).filter(
    (k: any) => k.status === "active" && (k.keyType === "RSA_PRIVATE" || k.keyType === "EC_PRIVATE")
  );

  return (
    <AppLayout title="CSR Generator">
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <FileText className="w-6 h-6 text-blue-500" />
              CSR Generator
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Generate a key pair, build a CSR, sign with Internal CA, and store everything in the vault — in one step.
            </p>
          </div>
          <Badge variant="outline" className="text-xs border-blue-500/50 text-blue-500">
            <Shield className="w-3 h-3 mr-1" />PKCS#10 / X.509 v3
          </Badge>
        </div>

        <Tabs defaultValue="generate" className="space-y-6">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="generate" className="flex items-center gap-2">
              <Key className="w-4 h-4" />Generate New Key
            </TabsTrigger>
            {/* Use Existing Vault Key — soft-hidden, logic preserved */}
            <TabsTrigger value="existing" className="hidden" aria-hidden="true">
              <Vault className="w-4 h-4" />Use Existing Vault Key
            </TabsTrigger>
          </TabsList>

          {/* ══════════════════════════════════════════════════════════════════
              TAB 1: Generate New Key
          ══════════════════════════════════════════════════════════════════ */}
          <TabsContent value="generate" className="space-y-5">
            {!generateResult ? (
              <>
                {/* AI Context Hint */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-violet-500" />AI Context Hint
                      <Badge variant="secondary" className="text-xs ml-auto">Optional</Badge>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Describe what this certificate is for. AI will auto-fill all blank subject fields before generating.
                      If you leave everything blank, AI fills all fields automatically.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex gap-2">
                      <Input
                        value={context}
                        onChange={e => setContext(e.target.value)}
                        placeholder='"web server for api.acme.com" or "email signing for finance team"'
                      />
                      <Button onClick={handleAiFill} disabled={isAiFilling} variant="outline" className="shrink-0 border-violet-500/50 text-violet-600 dark:text-violet-400">
                        {isAiFilling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        <span className="ml-1.5 hidden sm:inline">AI Fill</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Algorithm */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-blue-500" />Key Algorithm
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ALGORITHMS.map(algo => (
                        <AlgorithmCard key={algo.value} algo={algo} selected={algorithm === algo.value} onClick={() => setAlgorithm(algo.value)} />
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Subject Fields */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-500" />X.509 Subject Fields
                      <Badge variant="secondary" className="text-xs ml-auto">AI auto-fills blanks</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SubjectForm subject={subject} onChange={handleSubjectChange} />
                  </CardContent>
                </Card>

                {/* Validity & Passphrase */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-500" />Validity &amp; Private Key Protection
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-sm">Certificate Validity</Label>
                      <div className="flex gap-2 flex-wrap">
                        {VALIDITY_OPTIONS.map(opt => (
                          <button
                            key={opt.days}
                            onClick={() => setValidityDays(opt.days)}
                            className={`px-3 py-1.5 rounded-md text-sm border transition-colors ${
                              validityDays === opt.days
                                ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                                : "border-border text-muted-foreground hover:border-muted-foreground/50"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <Separator />

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-500" />Private Key Passphrase
                        </Label>
                        <button onClick={() => setShowPassphraseInput(v => !v)} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                          {showPassphraseInput ? "Use system-generated" : "Set custom passphrase"}
                        </button>
                      </div>
                      {showPassphraseInput ? (
                        <Input type="password" value={passphrase} onChange={e => setPassphrase(e.target.value)}
                          placeholder="Enter passphrase to encrypt private key" />
                      ) : (
                        <Alert>
                          <Info className="h-4 w-4" />
                          <AlertDescription className="text-xs">
                            A strong 16-character passphrase will be auto-generated and shown once after generation. Store it securely — it is never saved in the database.
                          </AlertDescription>
                        </Alert>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Generate button */}
                <Button
                  onClick={handleGenerateAndSign}
                  disabled={generateAndSign.isPending}
                  size="lg"
                  className="w-full"
                >
                  {generateAndSign.isPending ? (
                    <><Loader2 className="w-5 h-5 mr-2 animate-spin" />Generating key pair, signing CSR, storing in vault…</>
                  ) : (
                    <><Sparkles className="w-5 h-5 mr-2" />Generate, Sign &amp; Store in Vault</>
                  )}
                </Button>

                {generateAndSign.isPending && (
                  <div className="space-y-2">
                    {[
                      "Step 1/4 — AI filling missing subject fields…",
                      `Step 2/4 — Generating ${algorithm} key pair…`,
                      "Step 3/4 — Building PKCS#10 CSR and signing with Internal CA…",
                      "Step 4/4 — Storing private key, public key, and certificate in vault…",
                    ].map((s, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500 shrink-0" />{s}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <ResultsPanel result={generateResult} onReset={() => { setGenerateResult(null); setSubject({ ...EMPTY_SUBJECT }); setContext(""); setPassphrase(""); }} />
            )}
          </TabsContent>

          {/* ══════════════════════════════════════════════════════════════════
              TAB 2: Use Existing Vault Key
          ══════════════════════════════════════════════════════════════════ */}
          <TabsContent value="existing" className="space-y-5">
            {/* Key selector */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Vault className="w-4 h-4 text-blue-500" />Select Vault Key
                </CardTitle>
                <CardDescription className="text-xs">Choose an existing private key from the vault to generate a new CSR.</CardDescription>
              </CardHeader>
              <CardContent>
                {vaultList.isLoading ? (
                  <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="w-4 h-4 animate-spin" />Loading vault keys…</div>
                ) : activePrivateKeys.length === 0 ? (
                  <Alert>
                    <Info className="h-4 w-4" />
                    <AlertDescription className="text-sm">No active private keys in vault. Use the "Generate New Key" tab to create one.</AlertDescription>
                  </Alert>
                ) : (
                  <Select onValueChange={v => { setSelectedKeyId(Number(v)); setStep("csr"); setCsrResult(null); setImportedCert(null); }}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a vault key…" />
                    </SelectTrigger>
                    <SelectContent>
                      {activePrivateKeys.map((k: any) => (
                        <SelectItem key={k.id} value={String(k.id)}>
                          <span className="font-mono text-xs text-muted-foreground mr-2">#{k.id}</span>
                          {k.keyName}
                          <Badge variant="outline" className="ml-2 text-xs">{k.algorithm}</Badge>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </CardContent>
            </Card>

            {selectedKeyId && step === "csr" && (
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-500" />CSR Subject Fields
                    </CardTitle>
                    <CardDescription className="text-xs">Leave blank to use AI auto-fill.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex gap-2">
                      <Input value={existingContext} onChange={e => setExistingContext(e.target.value)}
                        placeholder='Context hint for AI, e.g. "TLS cert for api.acme.com"' />
                      <Button onClick={() => aiFillExisting.mutate({ context: existingContext, keyName: existingSubject.commonName })}
                        disabled={aiFillExisting.isPending} variant="outline" className="shrink-0 border-violet-500/50 text-violet-600 dark:text-violet-400">
                        {aiFillExisting.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        <span className="ml-1.5 hidden sm:inline">AI Fill</span>
                      </Button>
                    </div>
                    <SubjectForm subject={existingSubject} onChange={handleExistingSubjectChange} />
                  </CardContent>
                </Card>

                <Button onClick={handleGenerateCsr} disabled={generateCsr.isPending} size="lg" className="w-full">
                  {generateCsr.isPending ? <><Loader2 className="w-5 h-5 mr-2 animate-spin" />Generating CSR…</> : <><FileText className="w-5 h-5 mr-2" />Generate CSR from Vault Key</>}
                </Button>
              </>
            )}

            {csrResult && step === "import" && (
              <div className="space-y-4">
                <Alert className="border-emerald-500/50 bg-emerald-500/10">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <AlertDescription className="text-emerald-700 dark:text-emerald-300">
                    CSR generated. Download or copy it, submit to your CA, then paste the signed certificate below.
                  </AlertDescription>
                </Alert>

                <div className="border border-border rounded-lg overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-muted/40">
                    <span className="text-sm flex items-center gap-2"><FileText className="w-4 h-4 text-blue-500" />CSR PEM</span>
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => copyText(csrResult.csrPem, "CSR")}>
                        <Copy className="w-3 h-3 mr-1" />Copy
                      </Button>
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => downloadPem(csrResult.csrPem, "csr.pem")}>
                        <Download className="w-3 h-3 mr-1" />Download
                      </Button>
                    </div>
                  </div>
                  <Textarea readOnly value={csrResult.csrPem} className="font-mono text-xs bg-background border-0 rounded-none min-h-[100px] resize-none" />
                </div>

                <Separator />

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Award className="w-4 h-4 text-emerald-500" />Import Signed Certificate
                    </CardTitle>
                    <CardDescription className="text-xs">Paste the certificate PEM returned by your CA to store it in the vault.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Textarea
                      value={certPem}
                      onChange={e => setCertPem(e.target.value)}
                      placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                      className="font-mono text-xs min-h-[120px]"
                    />
                    <Button onClick={() => importCert.mutate({ vaultKeyId: selectedKeyId!, certPem: certPem.trim() })}
                      disabled={importCert.isPending || !certPem.trim()} className="w-full">
                      {importCert.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Importing…</> : <><Award className="w-4 h-4 mr-2" />Import Certificate into Vault</>}
                    </Button>
                    {importedCert && (
                      <Alert className="border-emerald-500/50 bg-emerald-500/10">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        <AlertDescription className="text-emerald-700 dark:text-emerald-300 text-xs">
                          Certificate imported. Subject: <code className="font-mono">{importedCert.subjectDn}</code> · Serial: <code className="font-mono">{importedCert.serialNumber}</code>
                        </AlertDescription>
                      </Alert>
                    )}
                  </CardContent>
                </Card>

                <Button variant="outline" onClick={() => { setStep("csr"); setCsrResult(null); setImportedCert(null); setCertPem(""); }} className="w-full">
                  <RefreshCw className="w-4 h-4 mr-2" />Generate Another CSR
                </Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
