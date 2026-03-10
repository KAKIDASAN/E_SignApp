import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { HelpNode } from "@/components/HelpSystem";
import {
  Shield, Plus, Edit2, Trash2, CheckCircle2, XCircle,
  AlertTriangle, Play, Loader2, RefreshCw, Info, ChevronRight,
  Lock, FileText, Settings, BarChart3
} from "lucide-react";

const DOC_TYPES = ["pdf", "xml", "docx", "binary", "email", "invoice", "contract", "any"] as const;
const FORMATS = ["PAdES", "CAdES", "XAdES", "JAdES", "SMIME", "DOCX", "any"] as const;
const LEVELS = ["B", "T", "LT", "LTA", "any"] as const;
const HASH_ALGOS = ["SHA-256", "SHA-384", "SHA-512", "any"] as const;
const KEY_ALGOS = ["RSA-2048", "RSA-4096", "ECDSA-P256", "ECDSA-P384", "ECDSA-P521", "Ed25519", "any"] as const;
const EIDAS_LEVELS = ["QES", "AdES", "SES", "none"] as const;
const ACTIONS = ["enforce", "warn", "audit"] as const;

type DocType = typeof DOC_TYPES[number];
type Format = typeof FORMATS[number];
type Level = typeof LEVELS[number];
type HashAlgo = typeof HASH_ALGOS[number];
type KeyAlgo = typeof KEY_ALGOS[number];
type EidasLevel = typeof EIDAS_LEVELS[number];
type Action = typeof ACTIONS[number];

const actionColors: Record<Action, string> = {
  enforce: "bg-red-500/20 text-red-300 border-red-500/30",
  warn: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
  audit: "bg-blue-500/20 text-blue-300 border-blue-500/30",
};

const defaultForm = {
  name: "",
  description: "",
  documentType: "any" as DocType,
  requiredFormat: "any" as Format,
  minimumLevel: "any" as Level,
  allowedHashAlgorithms: ["SHA-256", "SHA-384", "SHA-512"] as HashAlgo[],
  allowedKeyAlgorithms: ["any"] as KeyAlgo[],
  requireTimestamp: false,
  requireRevocationCheck: true,
  requireCertificateChain: true,
  minimumKeySize: undefined as number | undefined,
  requiredEidasLevel: "none" as EidasLevel,
  action: "warn" as Action,
  enabled: true,
  priority: 100,
};

const defaultEval = {
  documentType: "pdf" as DocType,
  signatureFormat: "PAdES" as Format,
  signatureLevel: "B" as Level,
  hashAlgorithm: "SHA-256" as HashAlgo,
  keyAlgorithm: "RSA-2048" as KeyAlgo,
  keySize: 2048,
  hasTimestamp: false,
  hasRevocationCheck: true,
  hasCertificateChain: true,
  eidasLevel: "none" as EidasLevel,
};

export default function SignaturePolicy() {
  const [form, setForm] = useState({ ...defaultForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [evalInput, setEvalInput] = useState({ ...defaultEval });
  const [evalResult, setEvalResult] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);

  const utils = trpc.useUtils();

  // Init schema
  const initMutation = trpc.policy.init.useMutation();

  // List policies
  const { data: policies, isLoading: listLoading, refetch } = trpc.policy.list.useQuery(
    { includeDisabled: true }
  );

  const createMutation = trpc.policy.create.useMutation({
    onSuccess: () => {
      toast.success("Policy created");
      setForm({ ...defaultForm });
      setShowForm(false);
      refetch();
    },
    onError: (err: any) => toast.error("Create failed", { description: err.message }),
  });

  const updateMutation = trpc.policy.update.useMutation({
    onSuccess: () => {
      toast.success("Policy updated");
      setEditingId(null);
      setShowForm(false);
      setForm({ ...defaultForm });
      refetch();
    },
    onError: (err: any) => toast.error("Update failed", { description: err.message }),
  });

  const deleteMutation = trpc.policy.delete.useMutation({
    onSuccess: () => {
      toast.success("Policy deleted");
      refetch();
    },
    onError: (err: any) => toast.error("Delete failed", { description: err.message }),
  });

  const evaluateMutation = trpc.policy.evaluate.useMutation({
    onSuccess: (result: any) => {
      setEvalResult(result);
    },
    onError: (err: any) => toast.error("Evaluation failed", { description: err.message }),
  });

  const handleSubmit = () => {
    if (!form.name.trim()) { toast.error("Policy name is required"); return; }
    if (editingId) {
      updateMutation.mutate({ policyId: editingId, ...form });
    } else {
      createMutation.mutate(form as any);
    }
  };

  const handleEdit = (policy: any) => {
    setEditingId(policy.id);
    setForm({
      name: policy.name,
      description: policy.description ?? "",
      documentType: policy.documentType,
      requiredFormat: policy.requiredFormat,
      minimumLevel: policy.minimumLevel,
      allowedHashAlgorithms: policy.allowedHashAlgorithms ?? ["SHA-256", "SHA-384", "SHA-512"],
      allowedKeyAlgorithms: policy.allowedKeyAlgorithms ?? ["any"],
      requireTimestamp: policy.requireTimestamp ?? false,
      requireRevocationCheck: policy.requireRevocationCheck ?? true,
      requireCertificateChain: policy.requireCertificateChain ?? true,
      minimumKeySize: policy.minimumKeySize,
      requiredEidasLevel: policy.requiredEidasLevel ?? "none",
      action: policy.action,
      enabled: policy.enabled ?? true,
      priority: policy.priority ?? 100,
    });
    setShowForm(true);
  };

  const toggleHashAlgo = (algo: HashAlgo) => {
    setForm(f => ({
      ...f,
      allowedHashAlgorithms: f.allowedHashAlgorithms.includes(algo)
        ? f.allowedHashAlgorithms.filter(a => a !== algo)
        : [...f.allowedHashAlgorithms, algo],
    }));
  };

  const toggleKeyAlgo = (algo: KeyAlgo) => {
    setForm(f => ({
      ...f,
      allowedKeyAlgorithms: f.allowedKeyAlgorithms.includes(algo)
        ? f.allowedKeyAlgorithms.filter(a => a !== algo)
        : [...f.allowedKeyAlgorithms, algo],
    }));
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <HelpNode
            id="policy-title"
            title="Signature Policy Enforcement"
            description="Signature Policy Enforcement defines rules per document type that govern which signature formats, levels, algorithms, and trust requirements are acceptable. Policies are evaluated at signing time and can enforce (block), warn, or audit violations."
            standard="ETSI EN 319 102-1 §5.2 — Signature validation policy; ETSI TS 119 172 — Signature policies"
          >
            <h1 className="text-2xl font-bold text-white">Signature Policy Enforcement</h1>
          </HelpNode>
          <p className="text-slate-400 mt-1">Define and enforce signing rules per document type</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => refetch()}
            className="border-slate-600 text-slate-300"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Button
            onClick={() => { setEditingId(null); setForm({ ...defaultForm }); setShowForm(true); }}
            className="bg-blue-600 hover:bg-blue-700"
          >
            <Plus className="h-4 w-4 mr-2" />
            New Policy
          </Button>
        </div>
      </div>

      <Tabs defaultValue="policies" className="space-y-4">
        <TabsList className="bg-slate-800 border border-slate-700">
          <TabsTrigger value="policies" className="data-[state=active]:bg-slate-700">
            Policies
            {policies && <Badge className="ml-2 bg-slate-600 text-slate-300 text-xs">{policies.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="evaluate" className="data-[state=active]:bg-slate-700">Live Evaluator</TabsTrigger>
          <TabsTrigger value="guide" className="data-[state=active]:bg-slate-700">How It Works</TabsTrigger>
        </TabsList>

        {/* Policies Tab */}
        <TabsContent value="policies" className="space-y-4">
          {/* Policy Form */}
          {showForm && (
            <Card className="bg-slate-800/80 border-blue-500/30">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <Settings className="h-4 w-4 text-blue-400" />
                  {editingId ? "Edit Policy" : "Create New Policy"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-slate-300">Policy Name *</Label>
                    <Input
                      value={form.name}
                      onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Contract Signing Policy"
                      className="bg-slate-700 border-slate-600 text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-300">Priority (lower = higher priority)</Label>
                    <Input
                      type="number"
                      value={form.priority}
                      onChange={e => setForm(f => ({ ...f, priority: Number(e.target.value) }))}
                      className="bg-slate-700 border-slate-600 text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-300">Description</Label>
                  <Textarea
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="What this policy enforces and why"
                    className="bg-slate-700 border-slate-600 text-white resize-none"
                    rows={2}
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <HelpNode id="policy-doctype" title="Document Type" description="The document type this policy applies to. 'any' matches all document types.">
                      <Label className="text-slate-300">Document Type</Label>
                    </HelpNode>
                    <Select value={form.documentType} onValueChange={v => setForm(f => ({ ...f, documentType: v as DocType }))}>
                      <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-800 border-slate-700">
                        {DOC_TYPES.map(t => <SelectItem key={t} value={t} className="text-slate-200">{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <HelpNode id="policy-format" title="Required Format" description="The signature format required by this policy. 'any' allows all formats.">
                      <Label className="text-slate-300">Required Format</Label>
                    </HelpNode>
                    <Select value={form.requiredFormat} onValueChange={v => setForm(f => ({ ...f, requiredFormat: v as Format }))}>
                      <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-800 border-slate-700">
                        {FORMATS.map(f => <SelectItem key={f} value={f} className="text-slate-200">{f}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <HelpNode id="policy-level" title="Minimum Level" description="Minimum ETSI conformance level: B (basic), T (timestamp), LT (long-term), LTA (archival).">
                      <Label className="text-slate-300">Minimum Level</Label>
                    </HelpNode>
                    <Select value={form.minimumLevel} onValueChange={v => setForm(f => ({ ...f, minimumLevel: v as Level }))}>
                      <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-800 border-slate-700">
                        {LEVELS.map(l => <SelectItem key={l} value={l} className="text-slate-200">{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <HelpNode id="policy-action" title="Action" description="enforce: block non-compliant signatures. warn: allow but flag. audit: allow and log only.">
                      <Label className="text-slate-300">Action</Label>
                    </HelpNode>
                    <Select value={form.action} onValueChange={v => setForm(f => ({ ...f, action: v as Action }))}>
                      <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-800 border-slate-700">
                        {ACTIONS.map(a => <SelectItem key={a} value={a} className="text-slate-200">{a}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Hash Algorithms */}
                <div className="space-y-2">
                  <Label className="text-slate-300">Allowed Hash Algorithms</Label>
                  <div className="flex gap-3 flex-wrap">
                    {HASH_ALGOS.map(algo => (
                      <label key={algo} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={form.allowedHashAlgorithms.includes(algo)}
                          onCheckedChange={() => toggleHashAlgo(algo)}
                          className="border-slate-500"
                        />
                        <span className="text-slate-300 text-sm">{algo}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Key Algorithms */}
                <div className="space-y-2">
                  <Label className="text-slate-300">Allowed Key Algorithms</Label>
                  <div className="flex gap-3 flex-wrap">
                    {KEY_ALGOS.map(algo => (
                      <label key={algo} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={form.allowedKeyAlgorithms.includes(algo)}
                          onCheckedChange={() => toggleKeyAlgo(algo)}
                          className="border-slate-500"
                        />
                        <span className="text-slate-300 text-sm">{algo}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Boolean flags */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {[
                    { key: "requireTimestamp", label: "Require Timestamp" },
                    { key: "requireRevocationCheck", label: "Require Revocation Check" },
                    { key: "requireCertificateChain", label: "Require Certificate Chain" },
                    { key: "enabled", label: "Policy Enabled" },
                  ].map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-3 cursor-pointer p-3 rounded-lg bg-slate-700/50 border border-slate-600">
                      <Switch
                        checked={(form as any)[key]}
                        onCheckedChange={v => setForm(f => ({ ...f, [key]: v }))}
                      />
                      <span className="text-slate-300 text-sm">{label}</span>
                    </label>
                  ))}
                </div>

                {/* eIDAS Level */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-slate-300">Required eIDAS Level</Label>
                    <Select value={form.requiredEidasLevel} onValueChange={v => setForm(f => ({ ...f, requiredEidasLevel: v as EidasLevel }))}>
                      <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-800 border-slate-700">
                        {EIDAS_LEVELS.map(l => <SelectItem key={l} value={l} className="text-slate-200">{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-300">Minimum Key Size (bits, optional)</Label>
                    <Input
                      type="number"
                      value={form.minimumKeySize ?? ""}
                      onChange={e => setForm(f => ({ ...f, minimumKeySize: e.target.value ? Number(e.target.value) : undefined }))}
                      placeholder="e.g. 2048"
                      className="bg-slate-700 border-slate-600 text-white"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <Button
                    onClick={handleSubmit}
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {editingId ? "Update Policy" : "Create Policy"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { setShowForm(false); setEditingId(null); setForm({ ...defaultForm }); }}
                    className="border-slate-600 text-slate-300"
                  >
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Policy List */}
          {listLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
            </div>
          ) : !policies || policies.length === 0 ? (
            <Card className="bg-slate-800/50 border-slate-700">
              <CardContent className="py-12 text-center">
                <Shield className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                <p className="text-slate-300 font-medium">No policies defined yet</p>
                <p className="text-slate-500 text-sm mt-1">Create your first policy to start enforcing signing rules</p>
                <Button
                  onClick={() => setShowForm(true)}
                  className="mt-4 bg-blue-600 hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Create First Policy
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {[...policies].sort((a: any, b: any) => (a.priority ?? 100) - (b.priority ?? 100)).map((policy: any) => (
                <Card key={policy.id} className={`border ${policy.enabled ? "border-slate-700" : "border-slate-700/50 opacity-60"} bg-slate-800/50`}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium text-white">{policy.name}</p>
                          <Badge className={`text-xs border ${actionColors[policy.action as Action] ?? "bg-slate-600 text-slate-300"}`}>
                            {policy.action}
                          </Badge>
                          {!policy.enabled && <Badge className="text-xs bg-slate-600/50 text-slate-500">disabled</Badge>}
                          <Badge className="text-xs bg-slate-700 text-slate-300">priority: {policy.priority}</Badge>
                        </div>
                        {policy.description && (
                          <p className="text-slate-400 text-sm mt-1">{policy.description}</p>
                        )}
                        <div className="flex flex-wrap gap-2 mt-2">
                          <span className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded">
                            {policy.documentType} docs
                          </span>
                          <span className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded">
                            {policy.requiredFormat} format
                          </span>
                          <span className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded">
                            level ≥ {policy.minimumLevel}
                          </span>
                          {policy.requireTimestamp && (
                            <span className="text-xs bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded">timestamp required</span>
                          )}
                          {policy.requireRevocationCheck && (
                            <span className="text-xs bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded">revocation check</span>
                          )}
                          {policy.requiredEidasLevel && policy.requiredEidasLevel !== "none" && (
                            <span className="text-xs bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded">
                              eIDAS: {policy.requiredEidasLevel}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEdit(policy)}
                          className="border-slate-600 text-slate-300 hover:bg-slate-700"
                        >
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (confirm(`Delete policy "${policy.name}"?`)) {
                              deleteMutation.mutate({ policyId: policy.id });
                            }
                          }}
                          disabled={deleteMutation.isPending}
                          className="border-red-500/30 text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Live Evaluator Tab */}
        <TabsContent value="evaluate" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Input Panel */}
            <Card className="bg-slate-800/50 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <Play className="h-4 w-4 text-blue-400" />
                  Signature Parameters
                </CardTitle>
                <CardDescription className="text-slate-400">
                  Enter the parameters of a signature to evaluate against all active policies
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { key: "documentType", label: "Document Type", options: DOC_TYPES },
                    { key: "signatureFormat", label: "Signature Format", options: FORMATS },
                    { key: "signatureLevel", label: "Signature Level", options: LEVELS },
                    { key: "hashAlgorithm", label: "Hash Algorithm", options: HASH_ALGOS },
                    { key: "keyAlgorithm", label: "Key Algorithm", options: KEY_ALGOS },
                    { key: "eidasLevel", label: "eIDAS Level", options: EIDAS_LEVELS },
                  ].map(({ key, label, options }) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-slate-400 text-xs">{label}</Label>
                      <Select
                        value={(evalInput as any)[key]}
                        onValueChange={v => setEvalInput(e => ({ ...e, [key]: v }))}
                      >
                        <SelectTrigger className="bg-slate-700 border-slate-600 text-white text-sm h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          {options.map(o => <SelectItem key={o} value={o} className="text-slate-200 text-sm">{o}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-400 text-xs">Key Size (bits)</Label>
                  <Input
                    type="number"
                    value={evalInput.keySize}
                    onChange={e => setEvalInput(ev => ({ ...ev, keySize: Number(e.target.value) }))}
                    className="bg-slate-700 border-slate-600 text-white h-8 text-sm"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {[
                    { key: "hasTimestamp", label: "Has Timestamp" },
                    { key: "hasRevocationCheck", label: "Revocation Check" },
                    { key: "hasCertificateChain", label: "Certificate Chain" },
                  ].map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer p-2 rounded bg-slate-700/50 border border-slate-600">
                      <Switch
                        checked={(evalInput as any)[key]}
                        onCheckedChange={v => setEvalInput(e => ({ ...e, [key]: v }))}
                      />
                      <span className="text-slate-300 text-xs">{label}</span>
                    </label>
                  ))}
                </div>

                <Button
                  onClick={() => evaluateMutation.mutate(evalInput as any)}
                  disabled={evaluateMutation.isPending}
                  className="w-full bg-blue-600 hover:bg-blue-700"
                >
                  {evaluateMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 mr-2" />
                  )}
                  Evaluate Against All Policies
                </Button>
              </CardContent>
            </Card>

            {/* Result Panel */}
            <Card className="bg-slate-800/50 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-blue-400" />
                  Evaluation Result
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!evalResult ? (
                  <div className="text-center py-8">
                    <Shield className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
                    <p className="text-slate-400 text-sm">Run an evaluation to see results</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Overall result */}
                    <div className={`p-4 rounded-lg border flex items-center gap-3 ${
                      evalResult.overallResult === "pass"
                        ? "bg-emerald-500/10 border-emerald-500/30"
                        : evalResult.overallResult === "warn"
                        ? "bg-yellow-500/10 border-yellow-500/30"
                        : "bg-red-500/10 border-red-500/30"
                    }`}>
                      {evalResult.overallResult === "pass" ? (
                        <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
                      ) : evalResult.overallResult === "warn" ? (
                        <AlertTriangle className="h-6 w-6 text-yellow-400 shrink-0" />
                      ) : (
                        <XCircle className="h-6 w-6 text-red-400 shrink-0" />
                      )}
                      <div>
                        <p className={`font-bold text-lg ${
                          evalResult.overallResult === "pass" ? "text-emerald-400" :
                          evalResult.overallResult === "warn" ? "text-yellow-400" : "text-red-400"
                        }`}>
                          {evalResult.overallResult === "pass" ? "COMPLIANT" :
                           evalResult.overallResult === "warn" ? "WARNING" : "BLOCKED"}
                        </p>
                        <p className="text-slate-400 text-sm">
                          {evalResult.policiesEvaluated} polic{evalResult.policiesEvaluated === 1 ? "y" : "ies"} evaluated
                        </p>
                      </div>
                    </div>

                    {/* Violations */}
                    {evalResult.violations?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-red-400 text-sm font-medium flex items-center gap-1">
                          <XCircle className="h-3 w-3" /> Violations ({evalResult.violations.length})
                        </p>
                        {evalResult.violations.map((v: any, i: number) => (
                          <div key={i} className="p-2 rounded bg-red-500/10 border border-red-500/20 text-xs">
                            <p className="text-red-300 font-medium">{v.policyName}</p>
                            <p className="text-red-400 mt-0.5">{v.message}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Warnings */}
                    {evalResult.warnings?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-yellow-400 text-sm font-medium flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" /> Warnings ({evalResult.warnings.length})
                        </p>
                        {evalResult.warnings.map((w: any, i: number) => (
                          <div key={i} className="p-2 rounded bg-yellow-500/10 border border-yellow-500/20 text-xs">
                            <p className="text-yellow-300 font-medium">{w.policyName}</p>
                            <p className="text-yellow-400 mt-0.5">{w.message}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Passed policies */}
                    {evalResult.passedPolicies?.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-emerald-400 text-sm font-medium flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Passed ({evalResult.passedPolicies.length})
                        </p>
                        {evalResult.passedPolicies.map((p: string, i: number) => (
                          <div key={i} className="flex items-center gap-2 text-xs text-emerald-400">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            {p}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* How It Works Tab */}
        <TabsContent value="guide" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="bg-slate-800/50 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <Lock className="h-4 w-4 text-blue-400" />
                  Policy Evaluation Flow
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { step: "1", title: "Signing Request", desc: "When a user initiates signing, the platform extracts: document type, selected format, level, algorithm, and certificate properties." },
                  { step: "2", title: "Policy Matching", desc: "All enabled policies are matched against the document type. Policies are evaluated in priority order (lowest number first)." },
                  { step: "3", title: "Rule Evaluation", desc: "Each matched policy checks: format, level, hash algorithm, key algorithm, key size, timestamp, revocation, chain, and eIDAS level." },
                  { step: "4", title: "Action Applied", desc: "enforce: signing is blocked if any rule fails. warn: signing proceeds but a warning is shown. audit: signing proceeds and the violation is logged." },
                  { step: "5", title: "Audit Trail", desc: "All policy evaluations are logged to the Audit Log with the policy name, result, and specific violations." },
                ].map(({ step, title, desc }) => (
                  <div key={step} className="flex gap-3">
                    <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                      {step}
                    </div>
                    <div>
                      <p className="text-white text-sm font-medium">{title}</p>
                      <p className="text-slate-400 text-xs">{desc}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-slate-800/50 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-400" />
                  Example Policies
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { title: "Contract Signing Policy", desc: "Requires PAdES-LT or higher, SHA-256+, RSA-2048+, timestamp mandatory, revocation check mandatory. Action: enforce." },
                  { title: "Invoice XML Policy", desc: "Requires XAdES-B or higher for invoice documents, SHA-256 minimum. Action: warn." },
                  { title: "eIDAS QES Policy", desc: "Any document type requiring QES-level signatures must use a qualified certificate with a qualified timestamp. Action: enforce." },
                  { title: "Legacy Compatibility Policy", desc: "Audit-only policy that logs any use of SHA-1 or RSA-1024 (deprecated algorithms). Action: audit." },
                  { title: "Internal Document Policy", desc: "Internal documents may use any format at B-level minimum. Action: audit." },
                ].map(({ title, desc }) => (
                  <div key={title} className="flex gap-2">
                    <ChevronRight className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-white text-sm font-medium">{title}</p>
                      <p className="text-slate-400 text-xs">{desc}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
