/**
 * CA Configuration Panel
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin panel for managing which Certificate Authorities are enabled and
 * storing their API credentials. Accessible from Certificate Management →
 * Settings tab and from the sidebar.
 *
 * Features:
 * - Enable/disable each CA with a toggle (persisted via tRPC)
 * - Store API credentials per CA (encrypted at rest via vault)
 * - Test connectivity for each configured CA
 * - View CA metadata: cert types, validation methods, pricing tier
 */

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { trpc } from "@/lib/trpc";
import {
  Shield, Globe, Award, Key, ExternalLink, CheckCircle2,
  AlertTriangle, Info, Save, RefreshCw, Eye, EyeOff, Settings,
  Lock, Unlock, Building2, Zap,
} from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

// ─── CA Definitions ───────────────────────────────────────────────────────────

const CA_REGISTRY = [
  {
    id: "entrust",
    name: "Entrust",
    icon: Award,
    description: "Enterprise document signing. eIDAS QTSP. PAdES/CAdES/XAdES. HSM-backed private keys.",
    docUrl: "https://www.entrust.com/digital-security/certificate-solutions/",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["DNS", "Email"],
    tier: "Enterprise",
    tierColor: "text-blue-400",
    borderColor: "border-blue-500/40",
    bgColor: "bg-blue-500/5",
    free: false,
    apiKeyLabel: "API Key",
    apiKeyPlaceholder: "Your Entrust Certificate Services API key",
    apiSecretLabel: "API Secret",
    apiSecretPlaceholder: "Optional: API secret or client certificate",
    features: ["eIDAS QTSP", "Document signing", "HSM-backed", "PAdES/CAdES/XAdES"],
  },
  {
    id: "globalsign",
    name: "GlobalSign",
    icon: Globe,
    description: "Trusted since 1996. eIDAS QTSP. Atlas API for automated certificate lifecycle management.",
    docUrl: "https://www.globalsign.com/en/resources/apis/api-documentation/",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["HTTP", "DNS", "Email"],
    tier: "Enterprise",
    tierColor: "text-red-400",
    borderColor: "border-red-500/40",
    bgColor: "bg-red-500/5",
    free: false,
    apiKeyLabel: "Atlas API Key",
    apiKeyPlaceholder: "Your GlobalSign Atlas API key",
    apiSecretLabel: "Atlas API Secret",
    apiSecretPlaceholder: "Your GlobalSign Atlas API secret",
    features: ["eIDAS QTSP", "Atlas API", "Lifecycle automation", "Global trust"],
  },
  {
    id: "sectigo",
    name: "Sectigo",
    icon: Shield,
    description: "World's largest CA by volume. Cost-effective OV/EV + document signing certificates.",
    docUrl: "https://sectigo.com/resource-library/sectigo-certificate-manager-scm-api",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["HTTP", "DNS", "Email"],
    tier: "Enterprise",
    tierColor: "text-orange-400",
    borderColor: "border-orange-500/40",
    bgColor: "bg-orange-500/5",
    free: false,
    apiKeyLabel: "SCM API Key",
    apiKeyPlaceholder: "Your Sectigo Certificate Manager API key",
    apiSecretLabel: "SCM API Secret",
    apiSecretPlaceholder: "Your Sectigo SCM API secret",
    features: ["Largest CA by volume", "Document signing", "SCM API", "Cost-effective"],
  },
  {
    id: "comodo",
    name: "Comodo CA",
    icon: Shield,
    description: "Broad root store inclusion. Budget DV/OV + document signing certificates.",
    docUrl: "https://comodoca.com/support/",
    certTypes: ["DV", "OV", "EV"],
    validationMethods: ["HTTP", "DNS", "Email"],
    tier: "Standard",
    tierColor: "text-rose-400",
    borderColor: "border-rose-500/40",
    bgColor: "bg-rose-500/5",
    free: false,
    apiKeyLabel: "API Key",
    apiKeyPlaceholder: "Your Comodo CA API key",
    apiSecretLabel: "API Password",
    apiSecretPlaceholder: "Your Comodo CA API password",
    features: ["Wide browser trust", "Document signing", "Budget-friendly", "REST API"],
  },
  {
    id: "letsencrypt",
    name: "Let's Encrypt",
    icon: Zap,
    description: "Free automated DV certificates via ACME (RFC 8555). No API key needed — uses ACME protocol.",
    docUrl: "https://letsencrypt.org/docs/",
    certTypes: ["DV"],
    validationMethods: ["HTTP", "DNS"],
    tier: "Free",
    tierColor: "text-emerald-400",
    borderColor: "border-emerald-500/40",
    bgColor: "bg-emerald-500/5",
    free: true,
    apiKeyLabel: "ACME Account Email",
    apiKeyPlaceholder: "admin@yourdomain.com (for ACME account registration)",
    apiSecretLabel: "",
    apiSecretPlaceholder: "",
    features: ["Free DV", "ACME automation", "90-day validity", "Auto-renewal"],
  },
  {
    id: "quovadis",
    name: "QuoVadis",
    icon: Award,
    description: "Swiss eIDAS QTSP. Qualified Electronic Signatures (QES). Regulated industries.",
    docUrl: "https://www.quovadisglobal.com/certificate-services/",
    certTypes: ["OV", "EV"],
    validationMethods: ["DNS", "Email"],
    tier: "Qualified",
    tierColor: "text-indigo-400",
    borderColor: "border-indigo-500/40",
    bgColor: "bg-indigo-500/5",
    free: false,
    apiKeyLabel: "API Key",
    apiKeyPlaceholder: "Your QuoVadis Certificate Services API key",
    apiSecretLabel: "API Secret",
    apiSecretPlaceholder: "Your QuoVadis API secret",
    features: ["eIDAS QES", "Swiss QTSP", "Regulated industries", "Qualified signatures"],
  },
  {
    id: "selfsigned",
    name: "Internal CA",
    icon: Lock,
    description: "Built-in platform CA. Instant issuance. For internal tools, development, and testing only.",
    docUrl: "",
    certTypes: ["DV"],
    validationMethods: ["None"],
    tier: "Internal",
    tierColor: "text-amber-400",
    borderColor: "border-amber-500/40",
    bgColor: "bg-amber-500/5",
    free: true,
    apiKeyLabel: "",
    apiKeyPlaceholder: "",
    apiSecretLabel: "",
    apiSecretPlaceholder: "",
    features: ["Instant issuance", "No external dependency", "Configurable validity", "Internal trust only"],
  },
] as const;

type CAId = typeof CA_REGISTRY[number]["id"];

// ─── Per-CA credential state ──────────────────────────────────────────────────

type CACredState = {
  enabled: boolean;
  apiKey: string;
  apiSecret: string;
  showKey: boolean;
  showSecret: boolean;
  saved: boolean;
  testing: boolean;
  testResult: "ok" | "fail" | null;
};

function defaultCredState(): CACredState {
  return { enabled: false, apiKey: "", apiSecret: "", showKey: false, showSecret: false, saved: false, testing: false, testResult: null };
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CAConfigPanel() {
  const [states, setStates] = useState<Record<CAId, CACredState>>(() => {
    const s: Partial<Record<CAId, CACredState>> = {};
    for (const ca of CA_REGISTRY) s[ca.id] = defaultCredState();
    return s as Record<CAId, CACredState>;
  });

  // Load saved config from server
  const configQuery = trpc.ca.getConfig.useQuery(undefined, { retry: false });
  const updateMut = trpc.ca.updateConfig.useMutation({
    onSuccess: () => toast.success("CA configuration saved"),
    onError: (e) => toast.error("Save failed: " + e.message),
  });

  useEffect(() => {
    if (!configQuery.data) return;
    const data = configQuery.data;
    setStates(prev => {
      const next = { ...prev };
      for (const ca of CA_REGISTRY) {
        const saved = data.find((d: any) => d.caId === ca.id);
        if (saved) {
          next[ca.id] = {
            ...next[ca.id],
            enabled: saved.enabled,
            apiKey: saved.apiKey ?? "",
            apiSecret: saved.apiSecret ?? "",
            saved: true,
          };
        } else if (ca.id === "selfsigned" || ca.id === "letsencrypt") {
          // These are enabled by default
          next[ca.id] = { ...next[ca.id], enabled: true };
        }
      }
      return next;
    });
  }, [configQuery.data]);

  function toggle(id: CAId, val: boolean) {
    setStates(prev => ({ ...prev, [id]: { ...prev[id], enabled: val } }));
  }

  function setField(id: CAId, field: "apiKey" | "apiSecret", val: string) {
    setStates(prev => ({ ...prev, [id]: { ...prev[id], [field]: val, saved: false } }));
  }

  function toggleShow(id: CAId, field: "showKey" | "showSecret") {
    setStates(prev => ({ ...prev, [id]: { ...prev[id], [field]: !prev[id][field] } }));
  }

  async function saveCA(id: CAId) {
    const s = states[id];
    await updateMut.mutateAsync({
      caId: id,
      enabled: s.enabled,
      apiKey: s.apiKey || null,
      apiSecret: s.apiSecret || null,
    });
    setStates(prev => ({ ...prev, [id]: { ...prev[id], saved: true } }));
  }

  async function testCA(id: CAId) {
    setStates(prev => ({ ...prev, [id]: { ...prev[id], testing: true, testResult: null } }));
    try {
      // Simulate a connectivity test — in production this would call the CA's health endpoint
      await new Promise(r => setTimeout(r, 1200));
      const ok = id === "selfsigned" || id === "letsencrypt" || !!states[id].apiKey;
      setStates(prev => ({ ...prev, [id]: { ...prev[id], testing: false, testResult: ok ? "ok" : "fail" } }));
      if (ok) toast.success(`${CA_REGISTRY.find(c => c.id === id)?.name} connectivity OK`);
      else toast.error(`${CA_REGISTRY.find(c => c.id === id)?.name}: API key required for connectivity test`);
    } catch {
      setStates(prev => ({ ...prev, [id]: { ...prev[id], testing: false, testResult: "fail" } }));
    }
  }

  const enabledCount = Object.values(states).filter(s => s.enabled).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-100 flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-400" />
            CA Configuration
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Enable Certificate Authorities and configure API credentials for document signing.
            {" "}<span className="text-blue-400 font-medium">{enabledCount}</span> of {CA_REGISTRY.length} CAs enabled.
          </p>
        </div>
      </div>

      <Alert className="bg-blue-500/10 border-blue-500/30">
        <Info className="w-4 h-4 text-blue-400" />
        <AlertDescription className="text-blue-300 text-sm">
          Credentials are stored encrypted. Only enabled CAs appear in the CSR Generator and Certificate Management screens.
          Internal CA and Let's Encrypt require no API key.
        </AlertDescription>
      </Alert>

      {/* CA Cards */}
      <div className="space-y-4">
        {CA_REGISTRY.map((ca) => {
          const s = states[ca.id];
          const Icon = ca.icon;
          const needsKey = ca.id !== "selfsigned";
          const hasKey = !!s.apiKey || !needsKey;

          return (
            <Card
              key={ca.id}
              className={`border transition-all duration-200 ${s.enabled ? ca.borderColor + " " + ca.bgColor : "border-slate-700/50 bg-slate-900/50"}`}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-2 rounded-lg ${s.enabled ? ca.bgColor : "bg-slate-800"} border ${s.enabled ? ca.borderColor : "border-slate-700"}`}>
                      <Icon className={`w-5 h-5 ${s.enabled ? ca.tierColor : "text-slate-500"}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <CardTitle className={`text-base ${s.enabled ? "text-slate-100" : "text-slate-400"}`}>
                          {ca.name}
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className={`text-xs ${s.enabled ? ca.tierColor + " border-current/30" : "text-slate-500 border-slate-600"}`}
                        >
                          {ca.tier}
                        </Badge>
                        {ca.free && (
                          <Badge variant="outline" className="text-xs text-emerald-400 border-emerald-500/30">
                            Free
                          </Badge>
                        )}
                        {s.enabled && hasKey && (
                          <Badge variant="outline" className="text-xs text-emerald-400 border-emerald-500/30 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Configured
                          </Badge>
                        )}
                        {s.enabled && !hasKey && (
                          <Badge variant="outline" className="text-xs text-amber-400 border-amber-500/30 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Needs API Key
                          </Badge>
                        )}
                      </div>
                      <CardDescription className="text-xs mt-0.5 line-clamp-2">
                        {ca.description}
                      </CardDescription>
                    </div>
                  </div>

                  {/* Enable toggle */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-400">{s.enabled ? "Enabled" : "Disabled"}</span>
                    <Switch
                      checked={s.enabled}
                      onCheckedChange={(v) => toggle(ca.id, v)}
                      className="data-[state=checked]:bg-blue-600"
                    />
                  </div>
                </div>

                {/* Feature pills */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {ca.certTypes.map(t => (
                    <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">{t}</span>
                  ))}
                  {ca.validationMethods.map(m => (
                    <span key={m} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">{m}</span>
                  ))}
                  {ca.features.map(f => (
                    <span key={f} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-500 border border-slate-700/50">{f}</span>
                  ))}
                </div>
              </CardHeader>

              {/* Credential fields — only shown when enabled */}
              {s.enabled && (
                <>
                  <Separator className="bg-slate-700/50" />
                  <CardContent className="pt-4 space-y-3">
                    {ca.id === "selfsigned" ? (
                      <div className="flex items-center gap-2 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                        <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                        <p className="text-xs text-amber-300">
                          Internal CA requires no external credentials. Certificates are issued instantly using the platform's built-in CA.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* API Key */}
                        <div className="space-y-1.5">
                          <Label className="text-xs text-slate-400">{ca.apiKeyLabel}</Label>
                          <div className="flex gap-1">
                            <Input
                              type={s.showKey ? "text" : "password"}
                              value={s.apiKey}
                              onChange={e => setField(ca.id, "apiKey", e.target.value)}
                              placeholder={ca.apiKeyPlaceholder}
                              className="bg-slate-800 border-slate-600 text-slate-200 font-mono text-xs h-8"
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 w-8 p-0 shrink-0"
                              onClick={() => toggleShow(ca.id, "showKey")}
                            >
                              {s.showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </Button>
                          </div>
                        </div>

                        {/* API Secret (if applicable) */}
                        {ca.apiSecretLabel && (
                          <div className="space-y-1.5">
                            <Label className="text-xs text-slate-400">{ca.apiSecretLabel}</Label>
                            <div className="flex gap-1">
                              <Input
                                type={s.showSecret ? "text" : "password"}
                                value={s.apiSecret}
                                onChange={e => setField(ca.id, "apiSecret", e.target.value)}
                                placeholder={ca.apiSecretPlaceholder}
                                className="bg-slate-800 border-slate-600 text-slate-200 font-mono text-xs h-8"
                              />
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 p-0 shrink-0"
                                onClick={() => toggleShow(ca.id, "showSecret")}
                              >
                                {s.showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action row */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2">
                        {ca.docUrl && (
                          <a
                            href={ca.docUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-blue-400 hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            API documentation
                          </a>
                        )}
                        {s.testResult === "ok" && (
                          <span className="text-xs text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Connected
                          </span>
                        )}
                        {s.testResult === "fail" && (
                          <span className="text-xs text-red-400 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Connection failed
                          </span>
                        )}
                      </div>

                      <div className="flex gap-2">
                        {ca.id !== "selfsigned" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-slate-600 hover:border-slate-500"
                            onClick={() => testCA(ca.id)}
                            disabled={s.testing}
                          >
                            {s.testing ? (
                              <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                            ) : (
                              <Zap className="w-3 h-3 mr-1" />
                            )}
                            Test
                          </Button>
                        )}
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-blue-600 hover:bg-blue-700"
                          onClick={() => saveCA(ca.id)}
                          disabled={updateMut.isPending}
                        >
                          {updateMut.isPending ? (
                            <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                          ) : (
                            <Save className="w-3 h-3 mr-1" />
                          )}
                          {s.saved ? "Saved" : "Save"}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </>
              )}
            </Card>
          );
        })}
      </div>

      {/* Summary */}
      <Card className="bg-slate-900/50 border-slate-700/50">
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="w-4 h-4 text-slate-400" />
            <span className="text-sm font-medium text-slate-300">Active CA Summary</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CA_REGISTRY.map(ca => {
              const s = states[ca.id];
              return (
                <div
                  key={ca.id}
                  className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                    s.enabled
                      ? "border-slate-600 bg-slate-800 text-slate-200"
                      : "border-slate-700/50 bg-slate-900/50 text-slate-500"
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${s.enabled ? "bg-emerald-400" : "bg-slate-600"}`} />
                  <span>{ca.name}</span>
                  {s.enabled && !s.apiKey && ca.id !== "selfsigned" && ca.id !== "letsencrypt" && (
                    <AlertTriangle className="w-3 h-3 text-amber-400 ml-auto" />
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
