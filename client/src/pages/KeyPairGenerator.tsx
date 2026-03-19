import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  Key, Shield, Download, Copy, CheckCircle2, XCircle,
  AlertTriangle, Lock, Unlock, ChevronRight, RefreshCw,
  FileKey, FileText, Globe, Cpu, Eye, EyeOff, Info,
  ShieldCheck, ShieldAlert, ShieldX, Zap, Clock, Sparkles,
  Brain, Wand2, ChevronDown, ChevronUp,
} from "lucide-react";
import { useState, useCallback, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

// ─── Types ────────────────────────────────────────────────────────────────────

type KeyAlgorithm = "RSA-2048" | "RSA-4096" | "ECDSA-P256" | "ECDSA-P384" | "ECDSA-P521" | "Ed25519";

interface AlgoInfo {
  label: string;
  category: string;
  keyBits: number;
  securityBits: number;
  speed: "Fast" | "Medium" | "Slow";
  recommended: boolean;
  postQuantum: boolean;
  description: string;
  useCases: string[];
  color: string;
}

const ALGO_INFO: Record<KeyAlgorithm, AlgoInfo> = {
  "RSA-2048": {
    label: "RSA-2048", category: "RSA", keyBits: 2048, securityBits: 112,
    speed: "Medium", recommended: false, postQuantum: false,
    color: "text-yellow-400",
    description: "112-bit security. Minimum acceptable per NIST SP 800-131A Rev 2 through 2030. Not recommended for new deployments.",
    useCases: ["Legacy system compatibility", "Short-term certificates", "Testing"],
  },
  "RSA-4096": {
    label: "RSA-4096", category: "RSA", keyBits: 4096, securityBits: 140,
    speed: "Slow", recommended: true, postQuantum: false,
    color: "text-blue-400",
    description: "140-bit security. Preferred RSA key size for enterprise document signing, root CA keys, and long-term archival.",
    useCases: ["Document signing", "Root CA keys", "Long-term archival", "Code signing"],
  },
  "ECDSA-P256": {
    label: "ECDSA P-256", category: "ECDSA", keyBits: 256, securityBits: 128,
    speed: "Fast", recommended: true, postQuantum: false,
    color: "text-green-400",
    description: "128-bit security. Equivalent to RSA-3072 with 10× smaller key. NIST FIPS 186-5 approved. Best balance of security and performance.",
    useCases: ["TLS certificates", "Mobile signing", "IoT devices", "API authentication"],
  },
  "ECDSA-P384": {
    label: "ECDSA P-384", category: "ECDSA", keyBits: 384, securityBits: 192,
    speed: "Fast", recommended: true, postQuantum: false,
    color: "text-cyan-400",
    description: "192-bit security. NSA Suite B compliant. Approved for classified information up to SECRET level. Preferred for government and financial signing.",
    useCases: ["Government signing", "Financial transactions", "Healthcare records", "NSA Suite B"],
  },
  "ECDSA-P521": {
    label: "ECDSA P-521", category: "ECDSA", keyBits: 521, securityBits: 260,
    speed: "Medium", recommended: false, postQuantum: false,
    color: "text-purple-400",
    description: "260-bit security. NSA Suite B TOP SECRET level. Highest classical security available. Overkill for most use cases.",
    useCases: ["Top-secret government", "Long-term archival (100+ years)", "Root of trust"],
  },
  "Ed25519": {
    label: "Ed25519", category: "EdDSA", keyBits: 256, securityBits: 128,
    speed: "Fast", recommended: false, postQuantum: false,
    color: "text-orange-400",
    description: "128-bit security. Fastest signing/verification. NIST FIPS 186-5 approved (2023). Limited CA support — not suitable for CA-signed PKI certificates yet.",
    useCases: ["SSH keys", "Software signing (sigstore)", "Blockchain", "Internal systems"],
  },
};

const STEPS = [
  { id: 1, label: "Algorithm", icon: Cpu },
  { id: 2, label: "Subject", icon: FileText },
  { id: 3, label: "Security", icon: Lock },
  { id: 4, label: "Generate", icon: Key },
  { id: 5, label: "Results", icon: ShieldCheck },
];

// ─── AI Fill Context Dialog ───────────────────────────────────────────────────

interface AIFillDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (ctx: AIFillContext) => void;
  tab: "algorithm" | "subject" | "security" | "hsm";
  isLoading: boolean;
}

interface AIFillContext {
  context: string;
  keyPurpose: string;
  environment: string;
  organization: string;
  department: string;
  country: string;
}

const TAB_LABELS: Record<string, string> = {
  algorithm: "Algorithm Selection",
  subject: "Certificate Subject / Identity",
  security: "Security Options",
  hsm: "Azure Key Vault / HSM",
};

const PURPOSE_OPTIONS = [
  "Document signing (procurement / contracts)",
  "Email signing (S/MIME)",
  "TLS / HTTPS certificate",
  "Code signing",
  "Root CA key",
  "Intermediate CA key",
  "Staff identity certificate",
  "API authentication",
  "IoT device identity",
  "Long-term archival",
];

const ENV_OPTIONS = ["Production", "Staging", "Development", "Testing", "Lab / Research"];

function AIFillDialog({ open, onClose, onSubmit, tab, isLoading }: AIFillDialogProps) {
  const [ctx, setCtx] = useState<AIFillContext>({
    context: "",
    keyPurpose: "Document signing (procurement / contracts)",
    environment: "Production",
    organization: "Cerulean",
    department: "Information Security",
    country: "QA",
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-white flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-purple-400" />
            AI Fill — {TAB_LABELS[tab]}
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            Provide context so the AI can generate accurate, production-ready values for this tab.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          {/* Key Purpose */}
          <div>
            <Label className="text-slate-300 text-sm">Key Purpose</Label>
            <Select value={ctx.keyPurpose} onValueChange={(v) => setCtx(c => ({ ...c, keyPurpose: v }))}>
              <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-700">
                {PURPOSE_OPTIONS.map(p => (
                  <SelectItem key={p} value={p} className="text-slate-200">{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Environment */}
          <div>
            <Label className="text-slate-300 text-sm">Environment</Label>
            <Select value={ctx.environment} onValueChange={(v) => setCtx(c => ({ ...c, environment: v }))}>
              <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-700">
                {ENV_OPTIONS.map(e => (
                  <SelectItem key={e} value={e} className="text-slate-200">{e}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Organisation + Department */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-slate-300 text-sm">Organisation</Label>
              <Input
                value={ctx.organization}
                onChange={(e) => setCtx(c => ({ ...c, organization: e.target.value }))}
                placeholder="Cerulean"
                className="mt-1 bg-slate-800 border-slate-700 text-slate-200"
              />
            </div>
            <div>
              <Label className="text-slate-300 text-sm">Department</Label>
              <Input
                value={ctx.department}
                onChange={(e) => setCtx(c => ({ ...c, department: e.target.value }))}
                placeholder="Information Security"
                className="mt-1 bg-slate-800 border-slate-700 text-slate-200"
              />
            </div>
          </div>

          {/* Country */}
          <div>
            <Label className="text-slate-300 text-sm">Country (ISO 3166-1 alpha-2)</Label>
            <Input
              value={ctx.country}
              onChange={(e) => setCtx(c => ({ ...c, country: e.target.value.toUpperCase().slice(0, 2) }))}
              placeholder="QA"
              maxLength={2}
              className="mt-1 bg-slate-800 border-slate-700 text-slate-200 w-24 font-mono"
            />
          </div>

          {/* Free-text context */}
          <div>
            <Label className="text-slate-300 text-sm">Additional Context (optional)</Label>
            <Textarea
              value={ctx.context}
              onChange={(e) => setCtx(c => ({ ...c, context: e.target.value }))}
              placeholder="e.g. This key will be used to sign procurement documents above QAR 500,000 in our ERP system…"
              className="mt-1 bg-slate-800 border-slate-700 text-slate-200 resize-none"
              rows={3}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="border-slate-700 text-slate-300" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button
              className="flex-1 bg-purple-600 hover:bg-purple-700"
              onClick={() => onSubmit(ctx)}
              disabled={isLoading}
            >
              {isLoading ? (
                <><RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Generating…</>
              ) : (
                <><Wand2 className="h-4 w-4 mr-2" /> Generate AI Suggestions</>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── AI Suggestion Banner ─────────────────────────────────────────────────────

interface AISuggestionBannerProps {
  reasoning: string;
  warnings?: string[];
  model: string;
  onDismiss: () => void;
  expanded: boolean;
  onToggle: () => void;
}

function AISuggestionBanner({ reasoning, warnings, model, onDismiss, expanded, onToggle }: AISuggestionBannerProps) {
  return (
    <div className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
          <span className="text-xs font-medium text-purple-300">AI Suggestion Applied</span>
          <Badge className="bg-purple-500/20 text-purple-400 border-purple-500/30 text-xs">
            {model === "fallback" ? "Fallback" : "GPT-4o"}
          </Badge>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={onToggle} className="text-slate-500 hover:text-slate-300 p-0.5">
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button onClick={onDismiss} className="text-slate-500 hover:text-slate-300 p-0.5">
            <XCircle className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {expanded && (
        <>
          <p className="text-xs text-slate-300 leading-relaxed">{reasoning}</p>
          {warnings && warnings.length > 0 && (
            <div className="space-y-1">
              {warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs text-yellow-300">
                  <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5 text-yellow-400" />
                  {w}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function KeyPairGenerator() {
  const normalizeCountry = (value: string) =>
    value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);

  const [step, setStep] = useState(1);
  const [algorithm, setAlgorithm] = useState<KeyAlgorithm>("ECDSA-P256");
  const [generateForUserId, setGenerateForUserId] = useState<number | null>(null);
  const [generateForUserLabel, setGenerateForUserLabel] = useState<string>("");
  const [generateForDepartment, setGenerateForDepartment] = useState<string>("");
  const [relatedDocumentId, setRelatedDocumentId] = useState<number | null>(null);
  const [relatedDocumentLabel, setRelatedDocumentLabel] = useState<string>("");
  const [subject, setSubject] = useState({
    commonName: "", organization: "", organizationalUnit: "",
    country: "", state: "", locality: "", email: "",
  });
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [generateCert, setGenerateCert] = useState(true);
  const [generateCsr, setGenerateCsr] = useState(true);
  const [validityDays, setValidityDays] = useState(365);
  const [activeTab, setActiveTab] = useState("private");
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const { data: directoryUsers } = trpc.directory.users.useQuery();
  const { data: documents } = trpc.documents.list.useQuery({ limit: 200, offset: 0 });

  const groupedDirectoryUsers = useMemo(() => {
    const groups = new Map<string, typeof directoryUsers>();
    (directoryUsers ?? []).forEach((u) => {
      const dept = (u.department ?? "Unassigned").trim() || "Unassigned";
      if (!groups.has(dept)) groups.set(dept, []);
      groups.get(dept)!.push(u);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [directoryUsers]);

  const handleGenerateForSelect = (value: string) => {
    const id = Number(value);
    const user = (directoryUsers ?? []).find((u) => u.id === id);
    setGenerateForUserId(Number.isNaN(id) ? null : id);
    setGenerateForUserLabel(user?.name ?? user?.email ?? "Selected User");
    setGenerateForDepartment((user?.department ?? "Unassigned").trim() || "Unassigned");
    setRelatedDocumentId(null);
    setRelatedDocumentLabel("");
  };

  const assignableDocuments = useMemo(() => {
    if (!documents || !generateForUserId) return [];
    return documents.filter((d: any) =>
      d.userId === generateForUserId && !["pending_access", "accessed"].includes(d.status)
    );
  }, [documents, generateForUserId]);

  const handleRelatedDocumentSelect = (value: string) => {
    const id = Number(value);
    const doc = (assignableDocuments ?? []).find((d: any) => d.id === id);
    setRelatedDocumentId(Number.isNaN(id) ? null : id);
    setRelatedDocumentLabel(doc?.originalName ?? doc?.filename ?? "Selected Document");
  };

  // ── AI Fill State ──────────────────────────────────────────────────────────
  const [aiFillDialog, setAiFillDialog] = useState<{ open: boolean; tab: "algorithm" | "subject" | "security" | "hsm" }>({ open: false, tab: "subject" });
  const [aiSuggestions, setAiSuggestions] = useState<Record<string, { reasoning: string; warnings?: string[]; model: string; expanded: boolean } | null>>({
    algorithm: null, subject: null, security: null, hsm: null,
  });

  const fillKeyGenMutation = trpc.ai.fillKeyGenFields.useMutation({
    onSuccess: (data) => {
      const f = data.fields as Record<string, unknown>;
      const tab = data.tab;

      if (tab === "algorithm" && typeof f.algorithm === "string" && ALGO_INFO[f.algorithm as KeyAlgorithm]) {
        setAlgorithm(f.algorithm as KeyAlgorithm);
        if (typeof f.validityDays === "number") setValidityDays(f.validityDays);
        setAiSuggestions(prev => ({
          ...prev,
          algorithm: {
            reasoning: (f.reasoning as string) || "",
            warnings: (f.warnings as string[]) || [],
            model: data.model,
            expanded: true,
          },
        }));
        toast.success("AI selected algorithm: " + f.algorithm);
      }

      if (tab === "subject") {
        setSubject({
          commonName: (f.commonName as string) || "",
          organization: (f.organization as string) || "",
          organizationalUnit: (f.organizationalUnit as string) || "",
          country: (f.country as string) ? normalizeCountry(f.country as string) : "",
          state: (f.state as string) || "",
          locality: (f.locality as string) || "",
          email: (f.email as string) || "",
        });
        if (typeof f.validityDays === "number") setValidityDays(f.validityDays);
        setAiSuggestions(prev => ({
          ...prev,
          subject: {
            reasoning: (f.reasoning as string) || "",
            model: data.model,
            expanded: true,
          },
        }));
        toast.success("AI filled Subject DN fields");
      }

      if (tab === "security") {
        // Apply validity days
        if (typeof f.validityDays === "number") setValidityDays(f.validityDays);
        if (typeof f.generateCert === "boolean") setGenerateCert(f.generateCert);
        if (typeof f.generateCsr === "boolean") setGenerateCsr(f.generateCsr);
        setAiSuggestions(prev => ({
          ...prev,
          security: {
            reasoning: (f.reasoning as string) || "",
            warnings: [
              ...(f.hsmRecommended ? ["HSM recommended for this use-case — consider Azure Key Vault Premium or Managed HSM"] : []),
              `Passphrase strength: ${f.passphraseStrength} — Template: ${f.passphraseTemplate}`,
            ],
            model: data.model,
            expanded: true,
          },
        }));
        toast.success("AI configured security settings");
      }

      if (tab === "hsm") {
        setHsmConfig(prev => ({
          ...prev,
          tier: (f.tier as typeof prev.tier) || prev.tier,
          keyName: (f.keyName as string) || prev.keyName,
          keyPolicy: (f.keyPolicy as typeof prev.keyPolicy) || prev.keyPolicy,
          expiryDays: (f.expiryDays as number) || prev.expiryDays,
          hsmProtected: (f.hsmProtected as boolean) ?? prev.hsmProtected,
        }));
        setAiSuggestions(prev => ({
          ...prev,
          hsm: {
            reasoning: [(f.tierReasoning as string) || "", (f.namingConvention as string) || ""].filter(Boolean).join(" "),
            model: data.model,
            expanded: true,
          },
        }));
        toast.success("AI configured Azure Key Vault settings");
      }

      setAiFillDialog({ open: false, tab: "subject" });
    },
    onError: (err) => {
      toast.error(`AI fill failed: ${err.message}`);
      setAiFillDialog({ open: false, tab: "subject" });
    },
  });

  const handleAIFill = (ctx: AIFillContext) => {
    fillKeyGenMutation.mutate({
      tab: aiFillDialog.tab,
      context: ctx.context,
      keyPurpose: ctx.keyPurpose,
      environment: ctx.environment,
      organization: ctx.organization,
      department: ctx.department,
      country: ctx.country,
      algorithm,
    });
  };

  const openAIFill = (tab: "algorithm" | "subject" | "security" | "hsm") => {
    setAiFillDialog({ open: true, tab });
  };

  const dismissSuggestion = (tab: string) => {
    setAiSuggestions(prev => ({ ...prev, [tab]: null }));
  };

  const toggleSuggestion = (tab: string) => {
    setAiSuggestions(prev => ({
      ...prev,
      [tab]: prev[tab] ? { ...prev[tab]!, expanded: !prev[tab]!.expanded } : null,
    }));
  };

  // ── HSM State ──────────────────────────────────────────────────────────────
  const [hsmModalOpen, setHsmModalOpen] = useState(false);
  const [selectedHsmVendor, setSelectedHsmVendor] = useState<string | null>(null);

  // ── Simulated HSM ─────────────────────────────────────────────────────────
  const [simHsmTab, setSimHsmTab] = useState<"dashboard" | "create" | "keys" | "sign" | "encrypt">("dashboard");
  const [simHsmKeyName, setSimHsmKeyName] = useState("");
  const [simHsmKeyType, setSimHsmKeyType] = useState<"RSA" | "RSA-HSM" | "EC" | "EC-HSM">("RSA-HSM");
  const [simHsmKeySize, setSimHsmKeySize] = useState<2048 | 3072 | 4096>(2048);
  const [simHsmCurve, setSimHsmCurve] = useState<"P-256" | "P-384" | "P-521">("P-256");
  const [simHsmKeyPolicy, setSimHsmKeyPolicy] = useState<"sign-verify" | "encrypt-decrypt" | "all">("sign-verify");
  const [simHsmExpiryDays, setSimHsmExpiryDays] = useState(365);
  const [simHsmExportable, setSimHsmExportable] = useState(false);
  const [simHsmSignKeyName, setSimHsmSignKeyName] = useState("");
  const [simHsmSignAlgo, setSimHsmSignAlgo] = useState<"RS256" | "RS384" | "RS512" | "PS256" | "PS384" | "PS512" | "ES256" | "ES384" | "ES512">("RS256");
  const [simHsmSignData, setSimHsmSignData] = useState("");
  const [simHsmSignResult, setSimHsmSignResult] = useState<{ signatureBase64: string; keyId: string; algorithm: string } | null>(null);
  const [simHsmEncKeyName, setSimHsmEncKeyName] = useState("");
  const [simHsmPlaintext, setSimHsmPlaintext] = useState("");
  const [simHsmEncResult, setSimHsmEncResult] = useState<{ ciphertextBase64: string } | null>(null);
  const [simHsmCreatedKey, setSimHsmCreatedKey] = useState<{ id: string; name: string; version: string; fingerprint: string } | null>(null);

  const simHsmVaultInfo = trpc.simHsm.vaultInfo.useQuery(undefined, { enabled: selectedHsmVendor === "Simulated HSM (Local)" });
  const simHsmKeys = trpc.simHsm.listKeys.useQuery(undefined, { enabled: selectedHsmVendor === "Simulated HSM (Local)" && simHsmTab === "keys" });
  const simHsmCreateKeyMutation = trpc.simHsm.createKey.useMutation({
    onSuccess: (data) => {
      setSimHsmCreatedKey({ id: data.id, name: data.name, version: data.version, fingerprint: data.fingerprint });
      toast.success(`Key "${data.name}" created in Simulated HSM!`);
      simHsmVaultInfo.refetch();
    },
    onError: (err) => toast.error(`SimHSM key creation failed: ${err.message}`),
  });
  const simHsmSignMutation = trpc.simHsm.sign.useMutation({
    onSuccess: (data) => {
      setSimHsmSignResult({ signatureBase64: data.signatureBase64, keyId: data.keyId, algorithm: data.algorithm });
      toast.success("Data signed successfully");
    },
    onError: (err) => toast.error(`Sign failed: ${err.message}`),
  });
  const simHsmEncryptMutation = trpc.simHsm.encrypt.useMutation({
    onSuccess: (data) => {
      setSimHsmEncResult({ ciphertextBase64: data.ciphertextBase64 });
      toast.success("Data encrypted successfully");
    },
    onError: (err) => toast.error(`Encrypt failed: ${err.message}`),
  });
  const simHsmDeleteMutation = trpc.simHsm.deleteKey.useMutation({
    onSuccess: () => { toast.success("Key deleted"); simHsmKeys.refetch(); simHsmVaultInfo.refetch(); },
    onError: (err) => toast.error(`Delete failed: ${err.message}`),
  });

  const handleSimHsmCreateKey = () => {
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + simHsmExpiryDays);
    const keyOps = simHsmKeyPolicy === "sign-verify"
      ? ["sign", "verify"] as ("sign" | "verify" | "encrypt" | "decrypt" | "wrapKey" | "unwrapKey" | "import" | "export")[]
      : simHsmKeyPolicy === "encrypt-decrypt"
      ? ["encrypt", "decrypt", "wrapKey", "unwrapKey"] as ("sign" | "verify" | "encrypt" | "decrypt" | "wrapKey" | "unwrapKey" | "import" | "export")[]
      : ["sign", "verify", "encrypt", "decrypt", "wrapKey", "unwrapKey"] as ("sign" | "verify" | "encrypt" | "decrypt" | "wrapKey" | "unwrapKey" | "import" | "export")[];
    simHsmCreateKeyMutation.mutate({
      keyName: simHsmKeyName || `sig-key-${Date.now()}`,
      keyType: simHsmKeyType,
      keySize: simHsmKeyType.startsWith("EC") ? undefined : simHsmKeySize,
      curve: simHsmKeyType.startsWith("EC") ? simHsmCurve : undefined,
      policy: { exportable: simHsmExportable, keyOperations: keyOps, enabled: true, expiryDate },
    });
  };

  const handleSimHsmSign = () => {
    if (!simHsmSignData.trim()) return toast.error("Enter data to sign");
    const dataBase64 = btoa(simHsmSignData);
    simHsmSignMutation.mutate({ keyName: simHsmSignKeyName, algorithm: simHsmSignAlgo, dataBase64 });
  };

  const handleSimHsmEncrypt = () => {
    if (!simHsmPlaintext.trim()) return toast.error("Enter plaintext to encrypt");
    const plaintextBase64 = btoa(simHsmPlaintext);
    simHsmEncryptMutation.mutate({ keyName: simHsmEncKeyName, plaintextBase64 });
  };
  const [hsmConfig, setHsmConfig] = useState({
    vaultUrl: "",
    tenantId: "",
    clientId: "",
    clientSecret: "",
    tier: "key_vault_premium" as "software" | "key_vault_standard" | "key_vault_premium" | "managed_hsm" | "dedicated_hsm",
    keyName: "",
    keyPolicy: "sign-verify" as "sign-verify" | "encrypt-decrypt" | "all",
    exportable: false,
    hsmProtected: true,
    keySize: 2048 as 2048 | 3072 | 4096,
    ecCurve: "P-256" as "P-256" | "P-384" | "P-521",
    expiryDays: 365,
  });
  const [hsmConnectionStatus, setHsmConnectionStatus] = useState<"idle" | "testing" | "connected" | "failed">("idle");
  const [hsmKeyResult, setHsmKeyResult] = useState<{ keyId: string; keyName: string; vaultUrl: string; algorithm: string; keySize: number; hsmProtected: boolean; created: string; keyOperations: string[] } | null>(null);

  const testHsmMutation = trpc.hsm.testConnection.useMutation({
    onSuccess: (data: { connected: boolean; vaultName?: string; error?: string }) => {
      if (data.connected) {
        setHsmConnectionStatus("connected");
        toast.success(`Connected to ${data.vaultName || "Azure Key Vault"}`);
      } else {
        setHsmConnectionStatus("failed");
        toast.error(`Connection failed: ${data.error}`);
      }
    },
    onError: (err: { message: string }) => {
      setHsmConnectionStatus("failed");
      toast.error(`HSM connection error: ${err.message}`);
    },
  });

  const generateHsmKeyMutation = trpc.hsm.createKey.useMutation({
    onSuccess: (data: { keyId: string; keyName: string; keyVersion: string; keyType: string; vaultUrl: string; tier: string; publicKeyPem: string; publicKeyJwk: object; keyOperations: string[]; exportable: boolean; enabled?: boolean; createdOn?: Date; updatedOn?: Date; expiresOn?: Date }) => {
      setHsmKeyResult({
        keyId: data.keyId,
        keyName: data.keyName,
        vaultUrl: data.vaultUrl,
        algorithm: data.keyType,
        keySize: data.keyType.startsWith("RSA") ? 2048 : 256,
        hsmProtected: data.tier === "key_vault_premium" || data.tier === "managed_hsm" || data.tier === "dedicated_hsm",
        created: data.createdOn ? new Date(data.createdOn).toISOString() : new Date().toISOString(),
        keyOperations: data.keyOperations,
      });
      toast.success(`Key "${data.keyName}" generated in Azure Key Vault!`);
    },
    onError: (err: { message: string }) => toast.error(`HSM key generation failed: ${err.message}`),
  });

  const handleHsmVendorClick = (vendor: string) => {
    setSelectedHsmVendor(vendor);
    setHsmConnectionStatus("idle");
    setHsmKeyResult(null);
    setHsmModalOpen(true);
  };

  const handleTestHsmConnection = () => {
    setHsmConnectionStatus("testing");
    testHsmMutation.mutate({
      tier: hsmConfig.tier,
      vaultUrl: hsmConfig.vaultUrl,
      tenantId: hsmConfig.tenantId,
      clientId: hsmConfig.clientId,
      clientSecret: hsmConfig.clientSecret,
    });
  };

  const handleGenerateHsmKey = () => {
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + hsmConfig.expiryDays);
    const keyType = algorithm.startsWith("ECDSA")
      ? (hsmConfig.hsmProtected ? "EC-HSM" : "EC")
      : (hsmConfig.hsmProtected ? "RSA-HSM" : "RSA");
    generateHsmKeyMutation.mutate({
      keyName: hsmConfig.keyName || `sig-key-${Date.now()}`,
      keyType: keyType as "RSA" | "RSA-HSM" | "EC" | "EC-HSM",
      keySize: algorithm.startsWith("ECDSA") ? undefined : hsmConfig.keySize,
      curve: algorithm.startsWith("ECDSA") ? hsmConfig.ecCurve as "P-256" | "P-384" | "P-521" : undefined,
      policy: {
        exportable: hsmConfig.exportable,
        keyOperations: (hsmConfig.keyPolicy === "sign-verify"
          ? ["sign", "verify"]
          : hsmConfig.keyPolicy === "encrypt-decrypt"
          ? ["encrypt", "decrypt", "wrapKey", "unwrapKey"]
          : ["sign", "verify", "encrypt", "decrypt", "wrapKey", "unwrapKey"]) as ("encrypt" | "decrypt" | "sign" | "verify" | "wrapKey" | "unwrapKey")[],
        expiryDate,
        enabled: true,
      },
      config: {
        tier: hsmConfig.tier,
        vaultUrl: hsmConfig.vaultUrl,
        tenantId: hsmConfig.tenantId || undefined,
        clientId: hsmConfig.clientId || undefined,
        clientSecret: hsmConfig.clientSecret || undefined,
      },
    });
  };

  const generateMutation = trpc.keys.generate.useMutation({
    onSuccess: () => {
      setStep(5);
      toast.success("Key pair generated successfully!");
    },
    onError: (err) => toast.error(`Generation failed: ${err.message}`),
  });

  const [savedToVault, setSavedToVault] = useState(false);
  const [saveCount, setSaveCount] = useState(0);
  const saveToVaultMutation = trpc.vault.store.useMutation({
    onSuccess: () => {
      setSaveCount(c => {
        const next = c + 1;
        if (next >= 2) {
          setSavedToVault(true);
          toast.success("Key pair saved to Key Vault — private key (encrypted) + public key (2 entries)");
        }
        return next;
      });
    },
    onError: (err) => toast.error(`Vault save failed: ${err.message}`),
  });

  const handleSaveToVault = () => {
    if (!result) return;
    const baseName = `${result.algorithm.toLowerCase().replace(/[^a-z0-9]/g, "-")}-key-${new Date().toISOString().slice(0,10)}`;
    const privType = result.algorithm.startsWith("Ed") ? "ED25519_PRIVATE" : result.algorithm.startsWith("EC") ? "EC_PRIVATE" : "RSA_PRIVATE";
    const pubType  = result.algorithm.startsWith("Ed") ? "ED25519_PUBLIC"  : result.algorithm.startsWith("EC") ? "EC_PUBLIC"  : "RSA_PUBLIC";
    // Store private key entry
    saveToVaultMutation.mutate({
      keyName: baseName,
      keyType: privType,
      algorithm: result.algorithm,
      privateKeyPem: result.privateKeyPem,
      publicKeyPem: result.publicKeyPem,
      description: `Generated by Key Generator — ${result.algorithm}, ${result.keySize} bits (private key)`,
      tags: { source: "key-generator", algorithm: result.algorithm, keyRole: "private" },
    });
    // Store public key as a separate entry
    saveToVaultMutation.mutate({
      keyName: `${baseName}-public`,
      keyType: pubType,
      algorithm: result.algorithm,
      publicKeyPem: result.publicKeyPem,
      description: `Generated by Key Generator — ${result.algorithm}, ${result.keySize} bits (public key)`,
      tags: { source: "key-generator", algorithm: result.algorithm, keyRole: "public" },
    });
  };

  const verifyMutation = trpc.keys.verifyMatch.useMutation({
    onSuccess: (data) => {
      if (data.match) toast.success("Key pair verified — public and private keys match!");
      else toast.error("Key pair mismatch — keys do NOT correspond to each other.");
    },
  });

  const copyToClipboard = useCallback((text: string, field: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      toast.success(`${field} copied to clipboard`);
      setTimeout(() => setCopiedField(null), 2000);
    });
  }, []);

  const downloadFile = useCallback((content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  }, []);

  const handleGenerate = () => {
    const normalizedSubject = subject.commonName ? {
      ...subject,
      country: subject.country ? normalizeCountry(subject.country) : "",
    } : undefined;
    if (!generateForUserId) {
      toast.error("Select a user for key assignment.");
      return;
    }
    if (!relatedDocumentId) {
      toast.error("Select a related document for access control.");
      return;
    }
    generateMutation.mutate({
      algorithm,
      passphrase: passphrase || undefined,
      generateCert,
      generateCsr,
      validityDays,
      generateForUserId: generateForUserId ?? undefined,
      relatedDocumentId: relatedDocumentId ?? undefined,
      subject: normalizedSubject,
    });
  };

  const result = generateMutation.data;
  const algoInfo = ALGO_INFO[algorithm];

  const ratingColor = (rating: string) =>
    rating === "PRODUCTION_READY" ? "text-green-400" :
    rating === "CONDITIONAL" ? "text-yellow-400" : "text-red-400";

  const ratingIcon = (rating: string) =>
    rating === "PRODUCTION_READY" ? <ShieldCheck className="h-5 w-5 text-green-400" /> :
    rating === "CONDITIONAL" ? <ShieldAlert className="h-5 w-5 text-yellow-400" /> :
    <ShieldX className="h-5 w-5 text-red-400" />;

  const statusColor = (s: string) =>
    s === "COMPLIANT" ? "text-green-400" :
    s === "CONDITIONAL" ? "text-yellow-400" : "text-red-400";

  const HSM_VENDOR_INFO: Record<string, { description: string; docsUrl: string; fields: string[]; color: string }> = {
    "Simulated HSM (Local)": {
      description: "Zero-config local HSM simulation. Mirrors the Azure Key Vault API surface using AES-256-GCM encrypted storage in SQL Server. Auto-connects instantly — no credentials required. Ideal for development, testing, and offline environments.",
      docsUrl: "#",
      fields: ["No configuration required — auto-connects on open"],
      color: "text-emerald-400",
    },
    "AWS CloudHSM": {
      description: "AWS-managed FIPS 140-2 Level 3 HSM cluster. Keys never leave the HSM in plaintext. Integrates with AWS KMS for key management.",
      docsUrl: "https://docs.aws.amazon.com/cloudhsm/",
      fields: ["Cluster ID", "Region", "IAM Role ARN"],
      color: "text-orange-400",
    },
    "Azure Key Vault": {
      description: "Azure-managed FIPS 140-2 Level 3 HSM. Supports RSA-2048/4096 and EC P-256/P-384/P-521 keys. Integrates with Azure AD for authentication.",
      docsUrl: "https://learn.microsoft.com/en-us/azure/key-vault/",
      fields: ["Vault URL", "Tenant ID", "Client ID", "Client Secret"],
      color: "text-blue-400",
    },
    "Thales Luna": {
      description: "On-premises FIPS 140-3 Level 3 HSM appliance. Industry standard for banking, government, and regulated industries. Requires Luna client SDK.",
      docsUrl: "https://cpl.thalesgroup.com/encryption/hardware-security-modules/network-hsms",
      fields: ["HSM IP", "Partition Label", "Partition Password", "Client Certificate"],
      color: "text-purple-400",
    },
    "Utimaco": {
      description: "On-premises FIPS 140-2 Level 3 HSM. Widely used in payment processing (PCI-DSS), PKI, and code signing. Requires Utimaco CryptoServer SDK.",
      docsUrl: "https://utimaco.com/products/hardware-security-modules",
      fields: ["HSM Host", "Port", "Device Password", "Key Group"],
      color: "text-green-400",
    },
  };

  // ── AI Fill Button Component ───────────────────────────────────────────────
  const AIFillButton = ({ tab, label }: { tab: "algorithm" | "subject" | "security" | "hsm"; label?: string }) => (
    <Button
      variant="outline"
      size="sm"
      className="border-purple-500/40 text-purple-400 hover:bg-purple-500/10 hover:border-purple-500/60 gap-1.5"
      onClick={() => openAIFill(tab)}
      disabled={fillKeyGenMutation.isPending && aiFillDialog.tab === tab}
    >
      {fillKeyGenMutation.isPending && aiFillDialog.tab === tab ? (
        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Sparkles className="h-3.5 w-3.5" />
      )}
      {label || "AI Fill"}
    </Button>
  );

  return (
    <AppLayout title="Key Pair Generator">
      {/* ── AI Fill Context Dialog ── */}
      <AIFillDialog
        open={aiFillDialog.open}
        onClose={() => setAiFillDialog(prev => ({ ...prev, open: false }))}
        onSubmit={handleAIFill}
        tab={aiFillDialog.tab}
        isLoading={fillKeyGenMutation.isPending}
      />

      {/* ── Azure Key Vault / HSM Connection Modal ── */}
      <Dialog open={hsmModalOpen} onOpenChange={setHsmModalOpen}>
        <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <Shield className="h-5 w-5 text-blue-400" />
              {selectedHsmVendor} — HSM Connection
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              {selectedHsmVendor && HSM_VENDOR_INFO[selectedHsmVendor]?.description}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 mt-2">
            {/* Connection Status Banner */}
            {hsmConnectionStatus !== "idle" && (
              <div className={`flex items-center gap-3 p-3 rounded-lg border ${
                hsmConnectionStatus === "connected" ? "bg-green-500/10 border-green-500/30 text-green-400" :
                hsmConnectionStatus === "failed" ? "bg-red-500/10 border-red-500/30 text-red-400" :
                "bg-blue-500/10 border-blue-500/30 text-blue-400"
              }`}>
                {hsmConnectionStatus === "testing" && <RefreshCw className="h-4 w-4 animate-spin" />}
                {hsmConnectionStatus === "connected" && <CheckCircle2 className="h-4 w-4" />}
                {hsmConnectionStatus === "failed" && <XCircle className="h-4 w-4" />}
                <span className="text-sm font-medium">
                  {hsmConnectionStatus === "testing" ? "Testing connection…" :
                   hsmConnectionStatus === "connected" ? "Connected to Azure Key Vault successfully" :
                   "Connection failed — check credentials and vault URL"}
                </span>
              </div>
            )}

            {/* Azure Key Vault fields */}
            {selectedHsmVendor === "Azure Key Vault" && (
              <>
                {/* AI Fill for HSM tab */}
                <div className="flex items-center justify-between p-3 rounded-lg border border-purple-500/20 bg-purple-500/5">
                  <div className="flex items-center gap-2">
                    <Brain className="h-4 w-4 text-purple-400" />
                    <span className="text-sm text-purple-300">AI can recommend tier, key name, policy, and expiry</span>
                  </div>
                  <AIFillButton tab="hsm" label="AI Configure" />
                </div>

                {/* AI Suggestion Banner for HSM */}
                {aiSuggestions.hsm && (
                  <AISuggestionBanner
                    reasoning={aiSuggestions.hsm.reasoning}
                    model={aiSuggestions.hsm.model}
                    expanded={aiSuggestions.hsm.expanded}
                    onDismiss={() => dismissSuggestion("hsm")}
                    onToggle={() => toggleSuggestion("hsm")}
                  />
                )}

                <HelpNode id="hsm-tier" title="Azure Key Vault Tier" description="Choose the protection level for your key. Standard: software-protected keys, cheapest. Premium: HSM-backed keys (FIPS 140-2 Level 2), recommended for production. Managed HSM: dedicated FIPS 140-2 Level 3 HSM pool, highest security, required for eIDAS QES. Dedicated HSM: full dedicated HSM appliance." standard="FIPS 140-2, eIDAS Article 29">
                  <div>
                    <Label className="text-slate-300 text-sm">Key Vault Tier <span className="text-red-400">*</span></Label>
                    <Select value={hsmConfig.tier} onValueChange={(v) => setHsmConfig(c => ({ ...c, tier: v as typeof c.tier }))}>
                      <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-800 border-slate-700">
                        <SelectItem value="key_vault_standard" className="text-slate-200">Standard (Software-Protected)</SelectItem>
                        <SelectItem value="key_vault_premium" className="text-slate-200">Premium (HSM-Backed, FIPS 140-2 L2) ★ Recommended</SelectItem>
                        <SelectItem value="managed_hsm" className="text-slate-200">Managed HSM (FIPS 140-2 L3, eIDAS QES)</SelectItem>
                        <SelectItem value="dedicated_hsm" className="text-slate-200">Dedicated HSM (Full Appliance)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </HelpNode>

                <HelpNode id="hsm-vault-url" title="Azure Key Vault URL" description="The full URI of your Azure Key Vault, e.g. https://myvault.vault.azure.net. For Managed HSM, use https://myvault.managedhsm.azure.net. Find this in Azure Portal → Key Vaults → your vault → Vault URI." standard="Azure Key Vault REST API">
                  <div>
                    <Label className="text-slate-300 text-sm">Vault URL <span className="text-red-400">*</span></Label>
                    <Input
                      value={hsmConfig.vaultUrl}
                      onChange={(e) => setHsmConfig(c => ({ ...c, vaultUrl: e.target.value }))}
                      placeholder="https://myvault.vault.azure.net"
                      className="bg-slate-800 border-slate-700 text-slate-200 mt-1 font-mono text-sm"
                    />
                  </div>
                </HelpNode>

                <div className="grid grid-cols-2 gap-4">
                  <HelpNode id="hsm-tenant-id" title="Azure Tenant ID" description="Your Azure Active Directory tenant ID (also called Directory ID). Find it in Azure Portal → Azure Active Directory → Overview → Tenant ID. It looks like: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx." standard="Azure AD OAuth 2.0">
                    <div>
                      <Label className="text-slate-300 text-sm">Tenant ID <span className="text-red-400">*</span></Label>
                      <Input
                        value={hsmConfig.tenantId}
                        onChange={(e) => setHsmConfig(c => ({ ...c, tenantId: e.target.value }))}
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1 font-mono text-xs"
                      />
                    </div>
                  </HelpNode>

                  <HelpNode id="hsm-client-id" title="Azure Client ID (App Registration)" description="The Application (client) ID of your Azure AD App Registration that has access to this Key Vault. Go to Azure Portal → App Registrations → your app → Application (client) ID." standard="Azure AD App Registration">
                    <div>
                      <Label className="text-slate-300 text-sm">Client ID <span className="text-red-400">*</span></Label>
                      <Input
                        value={hsmConfig.clientId}
                        onChange={(e) => setHsmConfig(c => ({ ...c, clientId: e.target.value }))}
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1 font-mono text-xs"
                      />
                    </div>
                  </HelpNode>
                </div>

                <HelpNode id="hsm-client-secret" title="Azure Client Secret" description="A secret credential for your App Registration. Go to Azure Portal → App Registrations → your app → Certificates & Secrets → New client secret. Store this in Azure Key Vault or a secrets manager — never in source code." standard="Azure AD Client Credentials Flow">
                  <div>
                    <Label className="text-slate-300 text-sm">Client Secret <span className="text-red-400">*</span></Label>
                    <Input
                      type="password"
                      value={hsmConfig.clientSecret}
                      onChange={(e) => setHsmConfig(c => ({ ...c, clientSecret: e.target.value }))}
                      placeholder="Enter client secret…"
                      className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                    />
                  </div>
                </HelpNode>

                <Button
                  onClick={handleTestHsmConnection}
                  disabled={!hsmConfig.vaultUrl || !hsmConfig.tenantId || !hsmConfig.clientId || !hsmConfig.clientSecret || hsmConnectionStatus === "testing"}
                  variant="outline"
                  className="w-full border-blue-500/40 text-blue-400 hover:bg-blue-500/10"
                >
                  {hsmConnectionStatus === "testing" ? <><RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Testing…</> : <><Zap className="h-4 w-4 mr-2" /> Test Connection</>}
                </Button>

                {hsmConnectionStatus === "connected" && (
                  <>
                    <Separator className="bg-slate-700" />
                    <div className="text-sm font-semibold text-slate-300">Key Generation Options</div>

                    <HelpNode id="hsm-key-name" title="Key Name in Azure Key Vault" description="A unique name for this key in your Azure Key Vault. Key names can contain letters, numbers, and hyphens. The key will be accessible at: {vaultUrl}/keys/{keyName}. Use a descriptive name like 'doc-signing-2026' or 'invoice-signing-prod'." standard="Azure Key Vault Key Naming">
                      <div>
                        <Label className="text-slate-300 text-sm">Key Name</Label>
                        <Input
                          value={hsmConfig.keyName}
                          onChange={(e) => setHsmConfig(c => ({ ...c, keyName: e.target.value }))}
                          placeholder={`sig-key-${new Date().getFullYear()}`}
                          className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                        />
                      </div>
                    </HelpNode>

                    <div className="grid grid-cols-2 gap-4">
                      <HelpNode id="hsm-key-policy" title="Key Operations Policy" description="Defines what cryptographic operations this key is permitted to perform. 'Sign & Verify' is for document signing workflows. 'Encrypt & Decrypt' is for data encryption. 'All Operations' grants full permissions — use with caution." standard="Azure Key Vault Key Policy">
                        <div>
                          <Label className="text-slate-300 text-sm">Key Operations</Label>
                          <Select value={hsmConfig.keyPolicy} onValueChange={(v) => setHsmConfig(c => ({ ...c, keyPolicy: v as typeof c.keyPolicy }))}>
                            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-slate-800 border-slate-700">
                              <SelectItem value="sign-verify" className="text-slate-200">Sign & Verify (document signing)</SelectItem>
                              <SelectItem value="encrypt-decrypt" className="text-slate-200">Encrypt & Decrypt (data protection)</SelectItem>
                              <SelectItem value="all" className="text-slate-200">All Operations</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </HelpNode>

                      <HelpNode id="hsm-expiry" title="Key Expiry" description="Number of days until this key expires in Azure Key Vault. After expiry, the key cannot be used for new operations but existing signatures remain valid. NIST SP 800-57 recommends 1-2 year key lifetimes for signing keys." standard="NIST SP 800-57 Part 1 Rev 5">
                        <div>
                          <Label className="text-slate-300 text-sm">Expiry (days)</Label>
                          <Input
                            type="number"
                            value={hsmConfig.expiryDays}
                            onChange={(e) => setHsmConfig(c => ({ ...c, expiryDays: Number(e.target.value) }))}
                            min={30} max={3650}
                            className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                          />
                        </div>
                      </HelpNode>
                    </div>

                    <HelpNode id="hsm-exportable" title="Key Exportability" description="Whether the private key can be exported from Azure Key Vault. Non-exportable keys (recommended) can only be used for cryptographic operations inside the vault — the private key bytes never leave. Exportable keys can be downloaded but reduce security." standard="Azure Key Vault Key Release Policy">
                      <div>
                        <Label className="text-slate-300 text-sm">Exportability</Label>
                        <Select value={hsmConfig.exportable ? "exportable" : "non-exportable"} onValueChange={(v) => setHsmConfig(c => ({ ...c, exportable: v === "exportable" }))}>
                          <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-slate-800 border-slate-700">
                            <SelectItem value="non-exportable" className="text-slate-200">Non-Exportable (recommended)</SelectItem>
                            <SelectItem value="exportable" className="text-slate-200">Exportable</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </HelpNode>

                    {hsmKeyResult && (
                      <div className="space-y-3 p-4 rounded-lg border border-green-500/30 bg-green-500/5">
                        <div className="flex items-center gap-2 text-green-400 text-sm font-medium">
                          <CheckCircle2 className="h-4 w-4" /> Key Generated Successfully
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {[
                            { label: "Key ID", value: hsmKeyResult.keyId.split("/").slice(-3).join("/") },
                            { label: "Algorithm", value: hsmKeyResult.algorithm },
                            { label: "Key Size", value: `${hsmKeyResult.keySize} bits` },
                            { label: "HSM Protected", value: hsmKeyResult.hsmProtected ? "Yes (FIPS 140-2 L3)" : "Software" },
                            { label: "Created", value: new Date(hsmKeyResult.created).toLocaleString() },
                            { label: "Operations", value: hsmKeyResult.keyOperations.join(", ") },
                          ].map((item) => (
                            <div key={item.label} className="p-2 bg-slate-800 rounded">
                              <div className="text-slate-500">{item.label}</div>
                              <div className="text-slate-300 font-mono break-all">{item.value}</div>
                            </div>
                          ))}
                        </div>
                        <div className="p-2 bg-slate-800 rounded">
                          <div className="text-xs text-slate-500 mb-1">Full Key ID (Azure Resource URI)</div>
                          <div className="text-xs text-green-400 font-mono break-all">{hsmKeyResult.keyId}</div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-slate-700 text-slate-300"
                          onClick={() => copyToClipboard(hsmKeyResult.keyId, "Key ID")}
                        >
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy Key ID
                        </Button>
                      </div>
                    )}

                    <Button
                      onClick={handleGenerateHsmKey}
                      disabled={generateHsmKeyMutation.isPending}
                      className="w-full bg-blue-600 hover:bg-blue-700"
                    >
                      {generateHsmKeyMutation.isPending ? (
                        <><RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Generating in Azure Key Vault…</>
                      ) : (
                        <><Key className="h-4 w-4 mr-2" /> Generate Key in Azure Key Vault</>
                      )}
                    </Button>
                  </>
                )}
              </>
            )}

            {/* Simulated HSM (Local) — zero-config, full dashboard */}
            {selectedHsmVendor === "Simulated HSM (Local)" && (
              <div className="space-y-4">
                {/* Vault Info Banner */}
                {simHsmVaultInfo.isLoading ? (
                  <div className="flex items-center gap-2 p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 text-emerald-400 text-sm">
                    <RefreshCw className="h-4 w-4 animate-spin" /> Connecting to Simulated HSM…
                  </div>
                ) : simHsmVaultInfo.data ? (
                  <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                    <div className="flex items-center gap-2 text-emerald-400 text-sm font-medium mb-2">
                      <CheckCircle2 className="h-4 w-4" /> Connected — {simHsmVaultInfo.data.vaultName}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="p-2 bg-slate-800 rounded">
                        <div className="text-slate-500">Vault URL</div>
                        <div className="text-slate-300 font-mono truncate">{simHsmVaultInfo.data.vaultUrl}</div>
                      </div>
                      <div className="p-2 bg-slate-800 rounded">
                        <div className="text-slate-500">Tier</div>
                        <div className="text-emerald-400 font-medium">{simHsmVaultInfo.data.tier}</div>
                      </div>
                      <div className="p-2 bg-slate-800 rounded">
                        <div className="text-slate-500">Total Keys</div>
                        <div className="text-slate-300 font-bold">{simHsmVaultInfo.data.totalKeys}</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs mt-2">
                      <div className="p-2 bg-slate-800 rounded">
                        <div className="text-slate-500">Active</div>
                        <div className="text-green-400">{simHsmVaultInfo.data.activeKeys}</div>
                      </div>
                      <div className="p-2 bg-slate-800 rounded">
                        <div className="text-slate-500">Deleted</div>
                        <div className="text-red-400">{simHsmVaultInfo.data.deletedKeys}</div>
                      </div>
                      <div className="p-2 bg-slate-800 rounded">
                        <div className="text-slate-500">Encryption</div>
                        <div className="text-slate-300">AES-256-GCM</div>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Tabs */}
                <div className="flex gap-1 flex-wrap">
                  {(["dashboard", "create", "keys", "sign", "encrypt"] as const).map(t => (
                    <button
                      key={t}
                      onClick={() => setSimHsmTab(t)}
                      className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                        simHsmTab === t ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                      }`}
                    >
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                </div>

                {/* Dashboard tab */}
                {simHsmTab === "dashboard" && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-lg border border-slate-700 bg-slate-800/50 text-xs text-slate-400">
                      <p className="font-medium text-slate-300 mb-1">About Simulated HSM</p>
                      <p>This is a zero-configuration local HSM simulation that mirrors the Azure Key Vault API surface. All key material is encrypted with AES-256-GCM using the Vault Master Password and stored in SQL Server. No Azure credentials are required.</p>
                      <ul className="mt-2 space-y-1">
                        <li>• Supports RSA-2048/3072/4096 and EC P-256/P-384/P-521 keys</li>
                        <li>• Key operations: sign, verify, encrypt, decrypt, wrapKey, unwrapKey</li>
                        <li>• FIPS 140-2 Level 1 equivalent (software simulation)</li>
                        <li>• All operations are audit-logged</li>
                      </ul>
                    </div>
                    <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={() => setSimHsmTab("create")}>
                      <Key className="h-4 w-4 mr-2" /> Create New Key
                    </Button>
                  </div>
                )}

                {/* Create Key tab */}
                {simHsmTab === "create" && (
                  <div className="space-y-4">
                    <div>
                      <Label className="text-slate-300 text-sm">Key Name</Label>
                      <Input
                        value={simHsmKeyName}
                        onChange={(e) => setSimHsmKeyName(e.target.value)}
                        placeholder={`sig-key-${new Date().getFullYear()}`}
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-slate-300 text-sm">Key Type</Label>
                      <Select value={simHsmKeyType} onValueChange={(v) => setSimHsmKeyType(v as typeof simHsmKeyType)}>
                        <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          <SelectItem value="RSA-HSM" className="text-slate-200">RSA-HSM (HSM-backed, recommended)</SelectItem>
                          <SelectItem value="RSA" className="text-slate-200">RSA (software)</SelectItem>
                          <SelectItem value="EC-HSM" className="text-slate-200">EC-HSM (HSM-backed)</SelectItem>
                          <SelectItem value="EC" className="text-slate-200">EC (software)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {simHsmKeyType.startsWith("EC") ? (
                      <div>
                        <Label className="text-slate-300 text-sm">Curve</Label>
                        <Select value={simHsmCurve} onValueChange={(v) => setSimHsmCurve(v as typeof simHsmCurve)}>
                          <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-slate-800 border-slate-700">
                            <SelectItem value="P-256" className="text-slate-200">P-256 (128-bit security)</SelectItem>
                            <SelectItem value="P-384" className="text-slate-200">P-384 (192-bit security) ★ Recommended</SelectItem>
                            <SelectItem value="P-521" className="text-slate-200">P-521 (260-bit security)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <div>
                        <Label className="text-slate-300 text-sm">Key Size</Label>
                        <Select value={String(simHsmKeySize)} onValueChange={(v) => setSimHsmKeySize(Number(v) as typeof simHsmKeySize)}>
                          <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-slate-800 border-slate-700">
                            <SelectItem value="2048" className="text-slate-200">2048-bit (112-bit security)</SelectItem>
                            <SelectItem value="3072" className="text-slate-200">3072-bit (128-bit security) ★ Recommended</SelectItem>
                            <SelectItem value="4096" className="text-slate-200">4096-bit (140-bit security)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label className="text-slate-300 text-sm">Key Operations</Label>
                        <Select value={simHsmKeyPolicy} onValueChange={(v) => setSimHsmKeyPolicy(v as typeof simHsmKeyPolicy)}>
                          <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-slate-800 border-slate-700">
                            <SelectItem value="sign-verify" className="text-slate-200">Sign & Verify</SelectItem>
                            <SelectItem value="encrypt-decrypt" className="text-slate-200">Encrypt & Decrypt</SelectItem>
                            <SelectItem value="all" className="text-slate-200">All Operations</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-slate-300 text-sm">Expiry (days)</Label>
                        <Input
                          type="number"
                          value={simHsmExpiryDays}
                          onChange={(e) => setSimHsmExpiryDays(Number(e.target.value))}
                          min={30} max={3650}
                          className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-slate-300 text-sm">Exportability</Label>
                      <Select value={simHsmExportable ? "exportable" : "non-exportable"} onValueChange={(v) => setSimHsmExportable(v === "exportable")}>
                        <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          <SelectItem value="non-exportable" className="text-slate-200">Non-Exportable (recommended)</SelectItem>
                          <SelectItem value="exportable" className="text-slate-200">Exportable</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {simHsmCreatedKey && (
                      <div className="space-y-2 p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                        <div className="flex items-center gap-2 text-emerald-400 text-sm font-medium">
                          <CheckCircle2 className="h-4 w-4" /> Key Created Successfully
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {[
                            { label: "Key Name", value: simHsmCreatedKey.name },
                            { label: "Version", value: simHsmCreatedKey.version },
                            { label: "Key ID", value: simHsmCreatedKey.id.substring(0, 32) + "…" },
                            { label: "Fingerprint", value: simHsmCreatedKey.fingerprint.substring(0, 24) + "…" },
                          ].map(item => (
                            <div key={item.label} className="p-2 bg-slate-800 rounded">
                              <div className="text-slate-500">{item.label}</div>
                              <div className="text-slate-300 font-mono break-all">{item.value}</div>
                            </div>
                          ))}
                        </div>
                        <Button size="sm" variant="outline" className="border-slate-700 text-slate-300" onClick={() => copyToClipboard(simHsmCreatedKey.id, "Key ID")}>
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy Key ID
                        </Button>
                      </div>
                    )}
                    <Button
                      onClick={handleSimHsmCreateKey}
                      disabled={simHsmCreateKeyMutation.isPending}
                      className="w-full bg-emerald-600 hover:bg-emerald-700"
                    >
                      {simHsmCreateKeyMutation.isPending ? (
                        <><RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Creating Key…</>
                      ) : (
                        <><Key className="h-4 w-4 mr-2" /> Create Key in Simulated HSM</>
                      )}
                    </Button>
                  </div>
                )}

                {/* Keys tab */}
                {simHsmTab === "keys" && (
                  <div className="space-y-3">
                    {simHsmKeys.isLoading ? (
                      <div className="text-slate-400 text-sm text-center py-4"><RefreshCw className="h-4 w-4 animate-spin inline mr-2" />Loading keys…</div>
                    ) : simHsmKeys.data && simHsmKeys.data.length > 0 ? (
                      <div className="space-y-2">
                        {simHsmKeys.data.map((k) => (
                          <div key={k.id} className="p-3 rounded-lg border border-slate-700 bg-slate-800/50">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-sm font-medium text-slate-200">{k.name}</div>
                                <div className="text-xs text-slate-500 font-mono">{k.keyType} · {k.keySize ? `${k.keySize}-bit` : k.curve} · v{k.version.substring(0, 8)}</div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge className={k.status === "enabled" ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-red-500/20 text-red-400 border-red-500/30"}>
                                  {k.status}
                                </Badge>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs h-7"
                                  onClick={() => simHsmDeleteMutation.mutate({ keyName: k.name })}
                                  disabled={simHsmDeleteMutation.isPending}
                                >
                                  Delete
                                </Button>
                              </div>
                            </div>
                            <div className="mt-2 text-xs text-slate-500">
                              Ops: {k.policy.keyOperations.join(", ")} · Expires: {k.attributes.expires ? new Date(k.attributes.expires).toLocaleDateString() : "Never"}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500">
                        <Key className="h-8 w-8 mx-auto mb-2 opacity-30" />
                        <p className="text-sm">No keys yet. Create one in the Create tab.</p>
                      </div>
                    )}
                    <Button variant="outline" size="sm" className="border-slate-700 text-slate-400" onClick={() => simHsmKeys.refetch()}>
                      <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh
                    </Button>
                  </div>
                )}

                {/* Sign tab */}
                {simHsmTab === "sign" && (
                  <div className="space-y-4">
                    <div>
                      <Label className="text-slate-300 text-sm">Key Name</Label>
                      <Input
                        value={simHsmSignKeyName}
                        onChange={(e) => setSimHsmSignKeyName(e.target.value)}
                        placeholder="Key name to sign with"
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-slate-300 text-sm">Algorithm</Label>
                      <Select value={simHsmSignAlgo} onValueChange={(v) => setSimHsmSignAlgo(v as typeof simHsmSignAlgo)}>
                        <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          {["RS256","RS384","RS512","PS256","PS384","PS512","ES256","ES384","ES512"].map(a => (
                            <SelectItem key={a} value={a} className="text-slate-200">{a}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-slate-300 text-sm">Data to Sign</Label>
                      <Textarea
                        value={simHsmSignData}
                        onChange={(e) => setSimHsmSignData(e.target.value)}
                        placeholder="Enter text or hash to sign…"
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1 font-mono text-xs"
                        rows={3}
                      />
                    </div>
                    {simHsmSignResult && (
                      <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                        <div className="text-emerald-400 text-sm font-medium flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4" /> Signed with {simHsmSignResult.algorithm}
                        </div>
                        <div className="text-xs font-mono text-slate-400 break-all">{simHsmSignResult.signatureBase64.substring(0, 80)}…</div>
                        <Button size="sm" variant="outline" className="border-slate-700 text-slate-300" onClick={() => copyToClipboard(simHsmSignResult.signatureBase64, "Signature")}>
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy Signature
                        </Button>
                      </div>
                    )}
                    <Button onClick={handleSimHsmSign} disabled={simHsmSignMutation.isPending || !simHsmSignKeyName} className="w-full bg-emerald-600 hover:bg-emerald-700">
                      {simHsmSignMutation.isPending ? <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Signing…</> : <><Shield className="h-4 w-4 mr-2" />Sign Data</>}
                    </Button>
                  </div>
                )}

                {/* Encrypt tab */}
                {simHsmTab === "encrypt" && (
                  <div className="space-y-4">
                    <div>
                      <Label className="text-slate-300 text-sm">Key Name (RSA key required)</Label>
                      <Input
                        value={simHsmEncKeyName}
                        onChange={(e) => setSimHsmEncKeyName(e.target.value)}
                        placeholder="RSA key name"
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-slate-300 text-sm">Plaintext</Label>
                      <Textarea
                        value={simHsmPlaintext}
                        onChange={(e) => setSimHsmPlaintext(e.target.value)}
                        placeholder="Enter text to encrypt…"
                        className="bg-slate-800 border-slate-700 text-slate-200 mt-1 font-mono text-xs"
                        rows={3}
                      />
                    </div>
                    {simHsmEncResult && (
                      <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                        <div className="text-emerald-400 text-sm font-medium flex items-center gap-2">
                          <Lock className="h-4 w-4" /> Encrypted (RSA-OAEP-256)
                        </div>
                        <div className="text-xs font-mono text-slate-400 break-all">{simHsmEncResult.ciphertextBase64.substring(0, 80)}…</div>
                        <Button size="sm" variant="outline" className="border-slate-700 text-slate-300" onClick={() => copyToClipboard(simHsmEncResult.ciphertextBase64, "Ciphertext")}>
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy Ciphertext
                        </Button>
                      </div>
                    )}
                    <Button onClick={handleSimHsmEncrypt} disabled={simHsmEncryptMutation.isPending || !simHsmEncKeyName} className="w-full bg-emerald-600 hover:bg-emerald-700">
                      {simHsmEncryptMutation.isPending ? <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Encrypting…</> : <><Lock className="h-4 w-4 mr-2" />Encrypt Data</>}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Non-Azure vendors: show info + docs link */}
            {selectedHsmVendor && selectedHsmVendor !== "Azure Key Vault" && selectedHsmVendor !== "Simulated HSM (Local)" && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg border border-slate-700 bg-slate-800/50">
                  <p className="text-sm text-slate-300">{HSM_VENDOR_INFO[selectedHsmVendor]?.description}</p>
                  <div className="mt-3">
                    <div className="text-xs text-slate-500 mb-2">Required configuration fields:</div>
                    <ul className="space-y-1">
                      {HSM_VENDOR_INFO[selectedHsmVendor]?.fields.map((f) => (
                        <li key={f} className="text-xs text-slate-400 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />{f}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-yellow-500/30 bg-yellow-500/5 text-xs text-yellow-300">
                  <AlertTriangle className="h-3.5 w-3.5 inline mr-1" />
                  Direct {selectedHsmVendor} integration requires the vendor SDK installed on your server. Contact your HSM administrator to configure the connection. For cloud deployments, Azure Key Vault is the recommended option.
                </div>
                <Button
                  variant="outline"
                  className="w-full border-slate-700 text-slate-300"
                  onClick={() => window.open(HSM_VENDOR_INFO[selectedHsmVendor]?.docsUrl, "_blank")}
                >
                  <Globe className="h-4 w-4 mr-2" /> View {selectedHsmVendor} Documentation
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <HelpNode
        id="keypair-page"
        title="Key Pair Generator"
        description="Generate cryptographic key pairs (private + public key) using industry-standard algorithms. The private key is the secret component used to create digital signatures. The public key is shared openly and used to verify those signatures. Think of it like a padlock (public key) and its unique key (private key)."
        standard="NIST FIPS 186-5, PKCS#8 (RFC 5958), X.509 (RFC 5280)"
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                <Key className="h-6 w-6 text-blue-400" />
                Key Pair Generator
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                Generate RSA, ECDSA, or Ed25519 key pairs with self-signed certificates and CSRs
              </p>
            </div>
            {step === 5 && (
              <Button
                variant="outline"
                className="border-slate-700 text-slate-300 hover:bg-slate-800"
                onClick={() => { setStep(1); generateMutation.reset(); setPassphrase(""); }}
              >
                <RefreshCw className="h-4 w-4 mr-2" /> Generate New
              </Button>
            )}
          </div>

          {/* Step Progress */}
          <HelpNode
            id="keypair-steps"
            title="Generation Wizard Steps"
            description="A 5-step guided wizard for generating a cryptographic key pair. Step 1: choose algorithm. Step 2: set certificate subject (your identity). Step 3: configure security options (passphrase, validity). Step 4: review and generate. Step 5: download results."
          >
            <div className="flex items-center gap-2">
              {STEPS.map((s, i) => (
                <div key={s.id} className="flex items-center gap-2">
                  <button
                    onClick={() => step > s.id && setStep(s.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      step === s.id ? "bg-blue-600 text-white" :
                      step > s.id ? "bg-slate-700 text-slate-300 hover:bg-slate-600 cursor-pointer" :
                      "bg-slate-900 text-muted-foreground cursor-not-allowed"
                    }`}
                  >
                    <s.icon className="h-4 w-4" />
                    <span className="hidden sm:inline">{s.label}</span>
                  </button>
                  {i < STEPS.length - 1 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                </div>
              ))}
            </div>
          </HelpNode>

          {/* ── Step 1: Algorithm Selection ── */}
          {step === 1 && (
            <HelpNode
              id="keypair-algo-select"
              title="Algorithm Selection"
              description="Choose the cryptographic algorithm for your key pair. RSA is the most widely supported but produces large keys. ECDSA provides equivalent security with much smaller keys. Ed25519 is the fastest but has limited CA support. For most enterprise document signing use cases, ECDSA P-256 or RSA-4096 is recommended."
              standard="NIST FIPS 186-5, NIST SP 800-186"
            >
              <Card className="bg-slate-900 border-slate-800">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-slate-200 text-base">Select Algorithm</CardTitle>
                    <AIFillButton tab="algorithm" label="AI Recommend" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* AI Suggestion Banner */}
                  {aiSuggestions.algorithm && (
                    <AISuggestionBanner
                      reasoning={aiSuggestions.algorithm.reasoning}
                      warnings={aiSuggestions.algorithm.warnings}
                      model={aiSuggestions.algorithm.model}
                      expanded={aiSuggestions.algorithm.expanded}
                      onDismiss={() => dismissSuggestion("algorithm")}
                      onToggle={() => toggleSuggestion("algorithm")}
                    />
                  )}

                  {(Object.entries(ALGO_INFO) as [KeyAlgorithm, AlgoInfo][]).map(([key, info]) => (
                    <HelpNode
                      key={key}
                      id={`algo-${key}`}
                      title={info.label}
                      description={info.description}
                      standard={`NIST FIPS 186-5 | ${info.securityBits}-bit security`}
                    >
                      <button
                        onClick={() => setAlgorithm(key)}
                        className={`w-full text-left p-4 rounded-lg border transition-all ${
                          algorithm === key
                            ? "border-blue-500 bg-blue-500/10"
                            : "border-slate-700 bg-slate-800/50 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              algorithm === key ? "border-blue-500" : "border-slate-600"
                            }`}>
                              {algorithm === key && <div className="w-2 h-2 rounded-full bg-blue-500" />}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className={`font-semibold ${info.color}`}>{info.label}</span>
                                {info.recommended && (
                                  <Badge className="bg-green-500/20 text-green-400 border-green-500/30 text-xs">
                                    Recommended
                                  </Badge>
                                )}
                                <Badge className="bg-slate-700 text-slate-400 border-slate-600 text-xs">
                                  {info.category}
                                </Badge>
                              </div>
                              <p className="text-xs text-slate-400 mt-1">{info.description}</p>
                            </div>
                          </div>
                          <div className="text-right shrink-0 ml-4 space-y-1">
                            <div className="text-xs text-slate-400">{info.securityBits}-bit security</div>
                            <div className={`text-xs flex items-center gap-1 justify-end ${
                              info.speed === "Fast" ? "text-green-400" :
                              info.speed === "Medium" ? "text-yellow-400" : "text-orange-400"
                            }`}>
                              <Zap className="h-3 w-3" /> {info.speed}
                            </div>
                          </div>
                        </div>
                        {info.useCases.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {info.useCases.map(uc => (
                              <span key={uc} className="text-xs bg-slate-700/50 text-slate-400 px-2 py-0.5 rounded">{uc}</span>
                            ))}
                          </div>
                        )}
                      </button>
                    </HelpNode>
                  ))}

                  {algorithm && (
                    <div className="mt-4 rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                      <Label className="text-slate-300 text-sm">Generate Key For</Label>
                      <Select
                        value={generateForUserId ? String(generateForUserId) : ""}
                        onValueChange={handleGenerateForSelect}
                      >
                        <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-2 w-full">
                          <SelectValue placeholder="Select a user by department" />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700 max-h-80">
                          {groupedDirectoryUsers.length === 0 ? (
                            <div className="px-2 py-2 text-xs text-slate-400">No active users found.</div>
                          ) : (
                            groupedDirectoryUsers.map(([dept, users], idx) => (
                              <SelectGroup key={dept}>
                                {idx > 0 && <SelectSeparator />}
                                <SelectLabel className="text-slate-400">{dept}</SelectLabel>
                                {users.map((u) => (
                                  <SelectItem key={u.id} value={String(u.id)} className="text-slate-200">
                                    {u.name ?? "Unknown"} ({u.employeeId ?? "-"} / {u.email ?? "-"})
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {generateForUserId ? (
                        <div className="text-xs text-slate-400 mt-2">
                          Selected: <span className="text-slate-200 font-medium">{generateForUserLabel}</span>
                          {generateForDepartment ? ` — ${generateForDepartment}` : ""}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500 mt-2">Select the user who will receive this key.</div>
                      )}
                    </div>
                  )}
                  {algorithm && generateForUserId && (
                    <div className="mt-4 rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                      <Label className="text-slate-300 text-sm">Related Document (Pending Access)</Label>
                      <Select
                        value={relatedDocumentId ? String(relatedDocumentId) : ""}
                        onValueChange={handleRelatedDocumentSelect}
                      >
                        <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 mt-2 w-full">
                          <SelectValue placeholder="Select a document for access control" />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700 max-h-80">
                          {assignableDocuments.length === 0 ? (
                            <div className="px-2 py-2 text-xs text-slate-400">No documents available for this user.</div>
                          ) : (
                            assignableDocuments.map((doc: any) => (
                              <SelectItem key={doc.id} value={String(doc.id)} className="text-slate-200">
                                {doc.originalName ?? doc.filename ?? `Document #${doc.id}`}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {relatedDocumentId ? (
                        <div className="text-xs text-slate-400 mt-2">
                          Selected: <span className="text-slate-200 font-medium">{relatedDocumentLabel}</span>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500 mt-2">Choose the document that will be gated by this key.</div>
                      )}
                    </div>
                  )}
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 mt-2"
                    disabled={!generateForUserId || !relatedDocumentId}
                    onClick={() => setStep(2)}
                  >
                    Continue with {algoInfo.label} <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </CardContent>
              </Card>
            </HelpNode>
          )}

          {/* ── Step 2: Subject / Identity ── */}
          {step === 2 && (
            <HelpNode
              id="keypair-subject"
              title="Certificate Subject (Identity)"
              description="The Subject is the identity that will be embedded in your self-signed certificate and CSR. The Common Name (CN) is the most important field — it identifies who owns the key. For document signing, use your full legal name or organization name. This information is visible to anyone who inspects your certificate."
              standard="X.509 v3 (RFC 5280) — Subject Distinguished Name"
            >
              <Card className="bg-slate-900 border-slate-800">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-slate-200 text-base">Certificate Subject (Identity)</CardTitle>
                    <AIFillButton tab="subject" label="AI Fill Fields" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* AI Suggestion Banner */}
                  {aiSuggestions.subject && (
                    <AISuggestionBanner
                      reasoning={aiSuggestions.subject.reasoning}
                      model={aiSuggestions.subject.model}
                      expanded={aiSuggestions.subject.expanded}
                      onDismiss={() => dismissSuggestion("subject")}
                      onToggle={() => toggleSuggestion("subject")}
                    />
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { field: "commonName", label: "Common Name (CN) *", placeholder: "John Doe or ACME Corp", help: "The primary identifier in the certificate. For individuals: full legal name. For organizations: company name. For servers: domain name. This is the most important field.", required: true },
                      { field: "organization", label: "Organization (O)", placeholder: "ACME Corporation", help: "Your organization's full legal name. This appears in the certificate's Subject DN and helps relying parties identify the certificate owner's organization.", required: false },
                      { field: "organizationalUnit", label: "Organizational Unit (OU)", placeholder: "Finance Department", help: "The department or division within your organization. Optional but helps identify which team or function the certificate belongs to.", required: false },
                      { field: "country", label: "Country (C)", placeholder: "QA", help: "ISO 3166-1 alpha-2 two-letter country code (e.g., US, GB, DE, QA). Required for eIDAS QES certificates.", required: false },
                      { field: "state", label: "State / Province (ST)", placeholder: "Ad Dawhah", help: "Full state or province name. Do not abbreviate. Required for some CA-issued certificates.", required: false },
                      { field: "locality", label: "Locality / City (L)", placeholder: "Doha", help: "City or locality name. Required for OV (Organization Validated) and EV (Extended Validation) certificates.", required: false },
                      { field: "email", label: "Email (E)", placeholder: "john@acme.com", help: "Email address of the certificate owner. Used for S/MIME email signing certificates and as a contact point for certificate lifecycle notifications.", required: false },
                    ].map(({ field, label, placeholder, help, required }) => (
                      <HelpNode key={field} id={`subject-${field}`} title={label} description={help} standard="X.509 v3 RFC 5280">
                        <div>
                          <Label className="text-slate-300 text-sm">{label}</Label>
                          <Input
                            value={(subject as Record<string, string>)[field]}
                            onChange={(e) => setSubject(prev => ({
                              ...prev,
                              [field]: field === "country" ? normalizeCountry(e.target.value) : e.target.value,
                            }))}
                            placeholder={placeholder}
                            className="mt-1 bg-slate-800 border-slate-700 text-slate-200 placeholder:text-muted-foreground"
                          />
                        </div>
                      </HelpNode>
                    ))}
                  </div>

                  {/* Options */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800">
                    <HelpNode id="opt-cert" title="Self-Signed Certificate" description="Generate an X.509 v3 self-signed certificate from your key pair. A self-signed cert is signed by your own private key (not a CA). Useful for testing, internal systems, and as a template for a CA-signed certificate. NOT trusted by browsers or public PKI by default." standard="X.509 v3 RFC 5280">
                      <label className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" checked={generateCert} onChange={(e) => setGenerateCert(e.target.checked)} className="w-4 h-4 accent-blue-500" />
                        <div>
                          <span className="text-sm text-slate-300 font-medium">Self-Signed Certificate</span>
                          <p className="text-xs text-slate-500">X.509 v3 PEM certificate</p>
                        </div>
                      </label>
                    </HelpNode>
                    <HelpNode id="opt-csr" title="Certificate Signing Request (CSR)" description="Generate a PKCS#10 CSR — a formal request to a Certificate Authority (CA) to issue a certificate for your public key. Submit this to ZeroSSL, DigiCert, or your internal CA to get a publicly trusted certificate. The CSR contains your public key and subject information, signed with your private key." standard="PKCS#10 RFC 2986">
                      <label className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" checked={generateCsr} onChange={(e) => setGenerateCsr(e.target.checked)} className="w-4 h-4 accent-blue-500" />
                        <div>
                          <span className="text-sm text-slate-300 font-medium">CSR for CA Submission</span>
                          <p className="text-xs text-slate-500">PKCS#10 PEM request</p>
                        </div>
                      </label>
                    </HelpNode>
                    <HelpNode id="opt-validity" title="Certificate Validity Period" description="How long the self-signed certificate will be valid. 365 days (1 year) is standard for most certificates. Root CA certificates can be valid for 10-25 years. NIST SP 800-57 recommends shorter validity periods for higher-risk certificates." standard="NIST SP 800-57 Part 1 Rev 5">
                      <div>
                        <span className="text-sm text-slate-300 font-medium flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Validity</span>
                        <div className="flex items-center gap-2 mt-1">
                          <Input
                            type="number"
                            value={validityDays}
                            onChange={(e) => setValidityDays(Number(e.target.value))}
                            min={1} max={3650}
                            className="bg-slate-800 border-slate-700 text-slate-200 w-24"
                          />
                          <span className="text-xs text-slate-500">days ({Math.round(validityDays / 365 * 10) / 10} yr)</span>
                        </div>
                      </div>
                    </HelpNode>
                  </div>

                  <div className="flex gap-3">
                    <Button variant="outline" className="border-slate-700 text-slate-300" onClick={() => setStep(1)}>Back</Button>
                    <Button className="flex-1 bg-blue-600 hover:bg-blue-700" onClick={() => setStep(3)}>
                      Continue <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          )}

          {/* ── Step 3: Security Options ── */}
          {step === 3 && (
            <HelpNode
              id="keypair-security"
              title="Private Key Security"
              description="Configure how your private key will be protected. A passphrase encrypts the private key using AES-256-CBC (PKCS#8 EncryptedPrivateKeyInfo format). Without a passphrase, the private key is stored in plaintext — anyone with access to the file can use it. In enterprise environments, always use a passphrase AND store the key in an HSM."
              standard="PKCS#8 RFC 5958, NIST SP 800-57"
            >
              <Card className="bg-slate-900 border-slate-800">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-slate-200 text-base">Private Key Protection</CardTitle>
                    <AIFillButton tab="security" label="AI Advise" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* AI Suggestion Banner */}
                  {aiSuggestions.security && (
                    <AISuggestionBanner
                      reasoning={aiSuggestions.security.reasoning}
                      warnings={aiSuggestions.security.warnings}
                      model={aiSuggestions.security.model}
                      expanded={aiSuggestions.security.expanded}
                      onDismiss={() => dismissSuggestion("security")}
                      onToggle={() => toggleSuggestion("security")}
                    />
                  )}

                  <HelpNode
                    id="passphrase-field"
                    title="Private Key Passphrase"
                    description="A passphrase encrypts your private key with AES-256-CBC before export (PKCS#8 EncryptedPrivateKeyInfo). This means even if someone steals your private key file, they cannot use it without the passphrase. Use a strong passphrase (16+ characters, mixed case, numbers, symbols). Store the passphrase in a secrets manager (HashiCorp Vault, AWS Secrets Manager, Azure Key Vault) — NOT in the same place as the key file."
                    standard="PKCS#8 EncryptedPrivateKeyInfo (RFC 5958)"
                  >
                    <div>
                      <Label className="text-slate-300 text-sm flex items-center gap-2">
                        <Lock className="h-4 w-4 text-blue-400" />
                        Passphrase (recommended)
                      </Label>
                      <div className="relative mt-1">
                        <Input
                          type={showPassphrase ? "text" : "password"}
                          value={passphrase}
                          onChange={(e) => setPassphrase(e.target.value)}
                          placeholder="Enter a strong passphrase to encrypt the private key…"
                          className="bg-slate-800 border-slate-700 text-slate-200 pr-10"
                        />
                        <button
                          onClick={() => setShowPassphrase(!showPassphrase)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                        >
                          {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {passphrase && (
                        <div className="mt-2">
                          <div className={`text-xs font-medium ${
                            passphrase.length >= 16 ? "text-green-400" :
                            passphrase.length >= 8 ? "text-yellow-400" : "text-red-400"
                          }`}>
                            {passphrase.length >= 16 ? "✓ Strong passphrase" :
                             passphrase.length >= 8 ? "⚠ Moderate — use 16+ characters" :
                             "✗ Too short — minimum 8 characters"}
                          </div>
                        </div>
                      )}
                      {!passphrase && (
                        <p className="text-xs text-yellow-400 mt-2 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          No passphrase: private key will be exported in plaintext. Not recommended for production.
                        </p>
                      )}
                    </div>
                  </HelpNode>

                  {/* Enterprise HSM Notice */}
                  <HelpNode
                    id="hsm-notice"
                    title="Hardware Security Module (HSM) Recommendation"
                    description="An HSM is a dedicated hardware device that generates and stores cryptographic keys in tamper-resistant hardware. Keys generated in an HSM never leave the device in plaintext — all cryptographic operations happen inside the HSM. FIPS 140-2 Level 3 HSMs are required for eIDAS QES (Qualified Electronic Signatures) and many government compliance frameworks. Examples: AWS CloudHSM, Azure Dedicated HSM, Thales Luna, Utimaco. Software-generated keys (like this tool) are suitable for development, testing, and low-assurance signing only."
                    standard="FIPS 140-2 Level 3, eIDAS Article 29, ETSI EN 419 221"
                  >
                    <div className="p-4 rounded-lg border border-blue-500/20 bg-blue-500/5">
                      <div className="flex items-start gap-3">
                        <Info className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm text-slate-300 font-medium">Enterprise HSM Recommendation</p>
                          <p className="text-xs text-slate-400 mt-1">
                            For production document signing, eIDAS QES compliance, or high-value transactions, store your key in an HSM.
                            Software-generated keys are suitable for development and low-assurance use cases only.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {Object.entries(HSM_VENDOR_INFO).map(([vendor, info]) => (
                              <Button
                                key={vendor}
                                variant="outline"
                                size="sm"
                                className={`border-slate-700 ${info.color} hover:bg-slate-800 text-xs`}
                                onClick={() => handleHsmVendorClick(vendor)}
                              >
                                {vendor}
                              </Button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </HelpNode>

                  <div className="flex gap-3">
                    <Button variant="outline" className="border-slate-700 text-slate-300" onClick={() => setStep(2)}>Back</Button>
                    <Button className="flex-1 bg-blue-600 hover:bg-blue-700" onClick={() => setStep(4)}>
                      Continue <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          )}

          {/* ── Step 4: Review & Generate ── */}
          {step === 4 && (
            <HelpNode
              id="keypair-review"
              title="Review & Generate"
              description="Review your key generation configuration before generating. Once generated, the private key cannot be recovered if lost — download and store it securely immediately. The generation uses Node.js crypto module with OS-level CSPRNG (Cryptographically Secure Pseudo-Random Number Generator)."
              standard="NIST SP 800-90A Rev 1 (CSPRNG), PKCS#8 RFC 5958"
            >
              <Card className="bg-slate-900 border-slate-800">
                <CardHeader>
                  <CardTitle className="text-slate-200 text-base">Review Configuration</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { label: "Algorithm", value: algoInfo.label, color: algoInfo.color },
                      { label: "Security", value: `${algoInfo.securityBits}-bit`, color: "text-slate-300" },
                      { label: "Passphrase", value: passphrase ? `✓ Set (${passphrase.length} chars)` : "✗ None", color: passphrase ? "text-green-400" : "text-yellow-400" },
                      { label: "Validity", value: `${validityDays} days`, color: "text-slate-300" },
                    ].map(item => (
                      <div key={item.label} className="p-3 bg-slate-800 rounded-lg">
                        <div className="text-xs text-slate-500">{item.label}</div>
                        <div className={`text-sm font-medium mt-1 ${item.color}`}>{item.value}</div>
                      </div>
                    ))}
                  </div>

                  {subject.commonName && (
                    <div className="p-3 bg-slate-800 rounded-lg">
                      <div className="text-xs text-slate-500 mb-2">Subject DN</div>
                      <div className="text-xs text-slate-300 font-mono space-y-1">
                        {subject.commonName && <div>CN={subject.commonName}</div>}
                        {subject.organization && <div>O={subject.organization}</div>}
                        {subject.organizationalUnit && <div>OU={subject.organizationalUnit}</div>}
                        {subject.country && <div>C={subject.country}</div>}
                        {subject.state && <div>ST={subject.state}</div>}
                        {subject.locality && <div>L={subject.locality}</div>}
                        {subject.email && <div>E={subject.email}</div>}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-3 flex-wrap">
                    {generateCert && <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30"><Shield className="h-3 w-3 mr-1" />Self-Signed Certificate</Badge>}
                    {generateCsr && <Badge className="bg-purple-500/20 text-purple-400 border-purple-500/30"><Globe className="h-3 w-3 mr-1" />CSR for CA</Badge>}
                  </div>

                  {!passphrase && (
                    <div className="p-3 rounded-lg border border-yellow-500/30 bg-yellow-500/5 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-yellow-400 shrink-0 mt-0.5" />
                      <p className="text-xs text-yellow-300">No passphrase set. The private key will be exported in plaintext. Consider going back to Step 3 to set a passphrase.</p>
                    </div>
                  )}

                  <div className="flex gap-3">
                    <Button variant="outline" className="border-slate-700 text-slate-300" onClick={() => setStep(3)}>Back</Button>
                    <Button
                      className="flex-1 bg-green-600 hover:bg-green-700"
                      onClick={handleGenerate}
                      disabled={generateMutation.isPending}
                    >
                      {generateMutation.isPending ? (
                        <><RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Generating Key Pair…</>
                      ) : (
                        <><Key className="h-4 w-4 mr-2" /> Generate Key Pair</>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          )}

          {/* ── Step 5: Results ── */}
          {step === 5 && result && (
            <div className="space-y-4">
              {/* Enterprise Assessment */}
              <HelpNode
                id="enterprise-assessment"
                title="Enterprise Readiness Assessment"
                description="An automated assessment of this key pair's suitability for enterprise production use. Evaluates NIST FIPS 186-5 compliance, eIDAS QES eligibility, key strength, and compliance with major cryptographic standards. A score of 80+ indicates production-ready. Below 60 indicates significant limitations."
                standard="NIST FIPS 186-5, NIST SP 800-131A Rev 2, eIDAS 2.0 (Regulation EU 2024/1183)"
              >
                <Card className="bg-slate-900 border-slate-800">
                  <CardHeader>
                    <CardTitle className="text-slate-200 text-base flex items-center gap-2">
                      {ratingIcon(result.enterpriseAssessment?.overallRating ?? "")}
                      Enterprise Readiness Assessment
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-4 flex-wrap">
                      <div className="flex items-baseline gap-1">
                        <div className={`text-4xl font-bold ${
                          (result.enterpriseAssessment?.score ?? 0) >= 80 ? "text-green-400" :
                          (result.enterpriseAssessment?.score ?? 0) >= 60 ? "text-yellow-400" : "text-red-400"
                        }`}>
                          {result.enterpriseAssessment?.score ?? 0}
                        </div>
                        <div className="text-xs text-slate-500">/ 100</div>
                      </div>
                      <div>
                        <div className={`text-lg font-semibold ${ratingColor(result.enterpriseAssessment?.overallRating ?? "")}`}>
                          {(result.enterpriseAssessment?.overallRating ?? "").replace(/_/g, " ")}
                        </div>
                        <div className="text-xs text-slate-400 mt-1">{result.enterpriseAssessment?.keyStrength}</div>
                        <div className="text-xs text-slate-400">{result.enterpriseAssessment?.fips140Level}</div>
                        <div className="text-xs text-slate-400">{result.enterpriseAssessment?.eIDASLevel}</div>
                      </div>
                      <div className="ml-auto flex gap-2 flex-wrap">
                        <Badge className={result.enterpriseAssessment?.nistApproved ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-red-500/20 text-red-400 border-red-500/30"}>
                          {result.enterpriseAssessment?.nistApproved ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <XCircle className="h-3 w-3 mr-1" />}
                          NIST FIPS 186-5
                        </Badge>
                        <Badge className="bg-red-500/20 text-red-400 border-red-500/30">
                          <ShieldX className="h-3 w-3 mr-1" /> Not Post-Quantum
                        </Badge>
                      </div>
                    </div>

                    {/* Compliance Matrix */}
                    <HelpNode
                      id="compliance-matrix"
                      title="Compliance Matrix"
                      description="Shows whether this key pair meets the requirements of major cryptographic standards and regulations."
                    >
                      <div className="space-y-2">
                        <div className="text-xs text-slate-500 font-medium uppercase tracking-wider">Compliance Matrix</div>
                        {(result.enterpriseAssessment?.complianceMatrix ?? []).map((item) => (
                          <div key={item.standard} className="flex items-start gap-3 p-2 bg-slate-800/50 rounded">
                            <span className={`text-xs font-medium w-24 shrink-0 ${statusColor(item.status)}`}>
                              {item.status.replace(/_/g, " ")}
                            </span>
                            <div>
                              <div className="text-xs text-slate-300 font-medium">{item.standard}</div>
                              <div className="text-xs text-slate-500">{item.note}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </HelpNode>

                    {/* Warnings */}
                    {(result.enterpriseAssessment?.warnings ?? []).length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs text-slate-500 font-medium uppercase tracking-wider">Warnings</div>
                        {(result.enterpriseAssessment?.warnings ?? []).map((w, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-yellow-300 bg-yellow-500/5 border border-yellow-500/20 p-2 rounded">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-yellow-400" />
                            {w}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Recommendations */}
                    <div className="space-y-2">
                      <div className="text-xs text-slate-500 font-medium uppercase tracking-wider">Recommendations</div>
                      {(result.enterpriseAssessment?.recommendations ?? []).map((r, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs text-blue-300 bg-blue-500/5 border border-blue-500/20 p-2 rounded">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-blue-400" />
                          {r}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>

              {/* Key Details */}
              <Card className="bg-slate-900 border-slate-800">
                <CardContent className="p-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { label: "Algorithm", value: result.algorithm },
                      { label: "Key Size", value: `${result.keySize} bits` },
                      { label: "Encrypted", value: result.privateKeyEncrypted ? "Yes (AES-256-CBC)" : "No (plaintext)" },
                      { label: "Serial Number", value: result.serialNumber ? result.serialNumber.substring(0, 16) + "…" : "N/A" },
                    ].map((item) => (
                      <div key={item.label} className="p-3 bg-slate-800 rounded-lg">
                        <div className="text-xs text-slate-500">{item.label}</div>
                        <div className="text-sm text-slate-300 font-mono mt-1 break-all">{item.value}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 p-3 bg-slate-800 rounded-lg">
                    <div className="text-xs text-slate-500 mb-1">SHA-256 Fingerprint (Public Key)</div>
                    <div className="text-xs text-slate-300 font-mono break-all">{result.fingerprint}</div>
                  </div>
                  {result.subjectDN && (
                    <div className="mt-3 p-3 bg-slate-800 rounded-lg">
                      <div className="text-xs text-slate-500 mb-1">Subject Distinguished Name</div>
                      <div className="text-xs text-slate-300 font-mono">{result.subjectDN}</div>
                    </div>
                  )}
                  {result.notBefore && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div className="p-3 bg-slate-800 rounded-lg">
                        <div className="text-xs text-slate-500">Valid From</div>
                        <div className="text-xs text-slate-300 mt-1">{new Date(result.notBefore).toLocaleString()}</div>
                      </div>
                      <div className="p-3 bg-slate-800 rounded-lg">
                        <div className="text-xs text-slate-500">Valid Until</div>
                        <div className="text-xs text-slate-300 mt-1">{new Date(result.notAfter!).toLocaleString()}</div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Key Material Tabs */}
              <Card className="bg-slate-900 border-slate-800">
                <CardHeader>
                  <CardTitle className="text-slate-200 text-base flex items-center gap-2">
                    <FileKey className="h-4 w-4 text-blue-400" />
                    Key Material
                    <Badge className="bg-red-500/20 text-red-400 border-red-500/30 ml-auto text-xs">
                      Download & Store Securely
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {/* Save to Vault CTA */}
                  <div className="mb-4 p-3 rounded-lg border border-violet-500/30 bg-violet-500/10 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-violet-300">Save Private Key to Key Vault</p>
                      <p className="text-xs text-slate-400 mt-0.5">Encrypts with AES-256-GCM and stores in SQL Server. No need to re-upload when signing documents.</p>
                    </div>
                    {savedToVault ? (
                      <Badge className="bg-green-500/20 text-green-400 border-green-500/30 whitespace-nowrap">
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Saved to Vault
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        className="bg-violet-600 hover:bg-violet-700 text-white whitespace-nowrap"
                        onClick={handleSaveToVault}
                        disabled={saveToVaultMutation.isPending}
                      >
                        <Lock className="h-3.5 w-3.5 mr-1" />
                        {saveToVaultMutation.isPending ? "Saving..." : "Save to Vault"}
                      </Button>
                    )}
                  </div>

                  <Tabs value={activeTab} onValueChange={setActiveTab}>
                    <TabsList className="bg-slate-800 border border-slate-700">
                      <TabsTrigger value="private" className="data-[state=active]:bg-slate-700">Private Key</TabsTrigger>
                      <TabsTrigger value="public" className="data-[state=active]:bg-slate-700">Public Key</TabsTrigger>
                      {result.selfSignedCert && <TabsTrigger value="cert" className="data-[state=active]:bg-slate-700">Certificate</TabsTrigger>}
                      {result.csr && <TabsTrigger value="csr" className="data-[state=active]:bg-slate-700">CSR</TabsTrigger>}
                      {result.jwk && <TabsTrigger value="jwk" className="data-[state=active]:bg-slate-700">JWK</TabsTrigger>}
                    </TabsList>

                    {[
                      { key: "private", content: result.privateKeyPem, filename: `private_key_${result.algorithm.toLowerCase()}.pem`, label: "Private Key (PKCS#8)", warning: "NEVER share this key. Store encrypted in an HSM or secrets manager.", icon: <Lock className="h-4 w-4 text-red-400" /> },
                      { key: "public", content: result.publicKeyPem, filename: `public_key_${result.algorithm.toLowerCase()}.pem`, label: "Public Key (SPKI)", warning: "Safe to share. Used by others to verify your signatures.", icon: <Unlock className="h-4 w-4 text-green-400" /> },
                      result.selfSignedCert ? { key: "cert", content: result.selfSignedCert, filename: `certificate_${result.algorithm.toLowerCase()}.pem`, label: "Self-Signed Certificate (X.509 v3)", warning: "Self-signed. Not trusted by public PKI. Submit CSR to a CA for a trusted certificate.", icon: <Shield className="h-4 w-4 text-blue-400" /> } : null,
                      result.csr ? { key: "csr", content: result.csr, filename: `csr_${result.algorithm.toLowerCase()}.pem`, label: "Certificate Signing Request (PKCS#10)", warning: "Submit this to ZeroSSL, DigiCert, or your internal CA to get a publicly trusted certificate.", icon: <Globe className="h-4 w-4 text-purple-400" /> } : null,
                      result.jwk ? { key: "jwk", content: JSON.stringify(result.jwk.publicKey, null, 2), filename: `public_key_${result.algorithm.toLowerCase()}.jwk`, label: "JSON Web Key (JWK) — Public", warning: "Public key in JWK format for use with JWT, JOSE, and web APIs.", icon: <FileText className="h-4 w-4 text-cyan-400" /> } : null,
                    ].filter(Boolean).map((tab) => (
                      <TabsContent key={tab!.key} value={tab!.key} className="mt-3">
                        <div className="flex items-center gap-2 mb-2">
                          {tab!.icon}
                          <span className="text-sm text-slate-300 font-medium">{tab!.label}</span>
                        </div>
                        <p className="text-xs text-slate-500 mb-2">{tab!.warning}</p>
                        <div className="relative">
                          <pre className="bg-slate-950 border border-slate-800 rounded-lg p-4 text-xs text-green-400 font-mono overflow-auto max-h-48 whitespace-pre-wrap break-all">
                            {tab!.content}
                          </pre>
                          <div className="flex gap-2 mt-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-slate-700 text-slate-300 hover:bg-slate-800"
                              onClick={() => copyToClipboard(tab!.content, tab!.label)}
                            >
                              {copiedField === tab!.label ? <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-green-400" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                              Copy
                            </Button>
                            <Button
                              size="sm"
                              className="bg-blue-600 hover:bg-blue-700"
                              onClick={() => downloadFile(tab!.content, tab!.filename)}
                            >
                              <Download className="h-3.5 w-3.5 mr-1" /> Download {tab!.filename.split(".").pop()?.toUpperCase()}
                            </Button>
                          </div>
                        </div>
                      </TabsContent>
                    ))}
                  </Tabs>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </HelpNode>
    </AppLayout>
  );
}
