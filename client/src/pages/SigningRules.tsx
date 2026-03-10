/**
 * SigningRules.tsx
 *
 * Signing Rules Engine — configurable table of:
 *   - Procurement types (Petty Cash, LPO, Tender, Contract, etc.)
 *   - Amount thresholds (min / max)
 *   - Required signing level (1 = Officer, 2 = Manager, 3 = Director)
 *   - Co-signing rules (multi-signer approval chains)
 *
 * Also includes a live "Rule Evaluator" to test which signer is required
 * for a given amount and procurement type.
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  Scale,
  Plus,
  Trash2,
  RefreshCw,
  Pencil,
  CheckCircle2,
  XCircle,
  Zap,
  Users,
  ChevronRight,
  Sparkles,
} from "lucide-react";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function levelBadge(level: number, coSign?: boolean, coSignLevels?: string | null) {
  const map: Record<number, { label: string; cls: string }> = {
    1: { label: "L1 Officer",  cls: "bg-sky-500/15 text-sky-400 border-sky-500/30" },
    2: { label: "L2 Manager",  cls: "bg-violet-500/15 text-violet-400 border-violet-500/30" },
    3: { label: "L3 Director", cls: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
  };
  const m = map[level] ?? { label: `Level ${level}`, cls: "" };
  if (coSign && coSignLevels) {
    const levels = coSignLevels.split(",").map(Number);
    return (
      <div className="flex gap-1 flex-wrap">
        {levels.map(l => {
          const lm = map[l] ?? { label: `L${l}`, cls: "" };
          return <Badge key={l} className={lm.cls}>{lm.label}</Badge>;
        })}
        <Badge variant="outline" className="text-xs"><Users className="w-3 h-3 mr-1" />Co-Sign</Badge>
      </div>
    );
  }
  return <Badge className={m.cls}>{m.label}</Badge>;
}

function fmtAmount(n: number | null | undefined, currency = "QAR") {
  if (n === null || n === undefined) return "Unlimited";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
}

const PROCUREMENT_TYPES = [
  "ALL",
  "Petty Cash",
  "Direct Purchase",
  "Office Supplies",
  "Quotation",
  "LPO",
  "Local Purchase Order",
  "Service Agreement",
  "Tender",
  "Contract",
  "Framework Agreement",
  "Capital Expenditure",
];

// ─── Rule Form ────────────────────────────────────────────────────────────────

interface RuleFormData {
  ruleName: string;
  description: string;
  procurementType: string;
  amountMin: string;
  amountMax: string;
  currency: string;
  requiredLevel: string;
  requireCoSign: boolean;
  coSignLevels: string;
  sortOrder: string;
}

const EMPTY_FORM: RuleFormData = {
  ruleName: "",
  description: "",
  procurementType: "ALL",
  amountMin: "0",
  amountMax: "",
  currency: "QAR",
  requiredLevel: "1",
  requireCoSign: false,
  coSignLevels: "",
  sortOrder: "0",
};

function RuleFormDialog({
  trigger,
  initial,
  onSave,
  title,
  description,
}: {
  trigger: React.ReactNode;
  initial?: RuleFormData;
  onSave: (data: RuleFormData) => void;
  title: string;
  description: string;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<RuleFormData>(initial ?? EMPTY_FORM);

  function handleOpen(v: boolean) {
    setOpen(v);
    if (v) setForm(initial ?? EMPTY_FORM);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Rule Name *</Label>
            <Input placeholder="e.g. Tender & Contract" value={form.ruleName} onChange={e => setForm(f => ({ ...f, ruleName: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label>Description</Label>
            <Textarea placeholder="Brief description of this signing rule..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Procurement Type</Label>
              <Select value={form.procurementType} onValueChange={v => setForm(f => ({ ...f, procurementType: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PROCUREMENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Or type comma-separated values for multiple types</p>
              <Input placeholder="e.g. Tender,Contract,Capital Expenditure" value={form.procurementType} onChange={e => setForm(f => ({ ...f, procurementType: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Currency</Label>
              <Select value={form.currency} onValueChange={v => setForm(f => ({ ...f, currency: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="QAR">QAR — Qatari Riyal</SelectItem>
                  <SelectItem value="EUR">EUR — Euro</SelectItem>
                  <SelectItem value="GBP">GBP — British Pound</SelectItem>
                  <SelectItem value="USD">USD — US Dollar</SelectItem>
                  <SelectItem value="SGD">SGD</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Minimum Amount</Label>
              <Input type="number" min="0" placeholder="0" value={form.amountMin} onChange={e => setForm(f => ({ ...f, amountMin: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Maximum Amount (leave blank = unlimited)</Label>
              <Input type="number" min="0" placeholder="Unlimited" value={form.amountMax} onChange={e => setForm(f => ({ ...f, amountMax: e.target.value }))} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Required Signing Level *</Label>
            <Select value={form.requiredLevel} onValueChange={v => setForm(f => ({ ...f, requiredLevel: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Level 1 — Officer</SelectItem>
                <SelectItem value="2">Level 2 — Manager</SelectItem>
                <SelectItem value="3">Level 3 — Director</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-3">
            <Switch
              checked={form.requireCoSign}
              onCheckedChange={v => setForm(f => ({ ...f, requireCoSign: v }))}
            />
            <Label>Require Co-Signing (multiple signers)</Label>
          </div>
          {form.requireCoSign && (
            <div className="space-y-2">
              <Label>Co-Sign Levels (comma-separated, e.g. 2,3)</Label>
              <Input placeholder="e.g. 2,3" value={form.coSignLevels} onChange={e => setForm(f => ({ ...f, coSignLevels: e.target.value }))} />
              <p className="text-xs text-muted-foreground">All listed levels must sign the document before it is considered fully signed.</p>
            </div>
          )}
          <div className="space-y-2">
            <Label>Sort Order (lower = shown first)</Label>
            <Input type="number" value={form.sortOrder} onChange={e => setForm(f => ({ ...f, sortOrder: e.target.value }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={!form.ruleName}
            onClick={() => { onSave(form); setOpen(false); }}
          >
            Save Rule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Rules Table ──────────────────────────────────────────────────────────────

function RulesTable() {
  const { data: rules, refetch, isLoading } = trpc.signingRules.list.useQuery();

  const create = trpc.signingRules.create.useMutation({
    onSuccess: () => { toast.success("Rule created"); refetch(); },
    onError: (err) => toast.error(err.message),
  });

  const update = trpc.signingRules.update.useMutation({
    onSuccess: () => { toast.success("Rule updated"); refetch(); },
    onError: (err) => toast.error(err.message),
  });

  const del = trpc.signingRules.delete.useMutation({
    onSuccess: () => { toast.success("Rule deleted"); refetch(); },
    onError: (err) => toast.error(err.message),
  });

  const seed = trpc.signingRules.seedDefaults.useMutation({
    onSuccess: (d) => { toast.success(`${d.seeded} default rules seeded`); refetch(); },
    onError: (err) => toast.error(err.message),
  });

  function handleCreate(form: RuleFormData) {
    create.mutate({
      ruleName: form.ruleName,
      description: form.description || undefined,
      procurementType: form.procurementType,
      amountMin: parseFloat(form.amountMin) || 0,
      amountMax: form.amountMax ? parseFloat(form.amountMax) : null,
      currency: form.currency,
      requiredLevel: parseInt(form.requiredLevel),
      requireCoSign: form.requireCoSign ? 1 : 0,
      coSignLevels: form.coSignLevels || undefined,
      signingOrder: form.requireCoSign && form.coSignLevels
        ? form.coSignLevels.split(",").map(Number)
        : [parseInt(form.requiredLevel)],
      sortOrder: parseInt(form.sortOrder) || 0,
    });
  }

  function handleUpdate(id: number, form: RuleFormData) {
    update.mutate({
      id,
      ruleName: form.ruleName,
      description: form.description || undefined,
      procurementType: form.procurementType,
      amountMin: parseFloat(form.amountMin) || 0,
      amountMax: form.amountMax ? parseFloat(form.amountMax) : null,
      currency: form.currency,
      requiredLevel: parseInt(form.requiredLevel),
      requireCoSign: form.requireCoSign ? 1 : 0,
      coSignLevels: form.coSignLevels || undefined,
      signingOrder: form.requireCoSign && form.coSignLevels
        ? form.coSignLevels.split(",").map(Number)
        : [parseInt(form.requiredLevel)],
      sortOrder: parseInt(form.sortOrder) || 0,
    });
  }

  if (isLoading) return <div className="flex items-center justify-center py-12"><RefreshCw className="w-5 h-5 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">{rules?.length ?? 0} rules defined</p>
        <div className="flex gap-2">
          {(!rules || rules.length === 0) && (
            <Button variant="outline" size="sm" onClick={() => seed.mutate()} disabled={seed.isPending}>
              {seed.isPending ? <RefreshCw className="w-4 h-4 mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />}
              Seed Default Rules
            </Button>
          )}
          <RuleFormDialog
            title="Create Signing Rule"
            description="Define a new amount/procurement-based signing authority rule."
            trigger={<Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Rule</Button>}
            onSave={handleCreate}
          />
        </div>
      </div>

      {!rules?.length ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3 border rounded-lg">
          <Scale className="w-12 h-12 opacity-20" />
          <p className="text-sm">No signing rules defined yet.</p>
          <Button variant="outline" size="sm" onClick={() => seed.mutate()} disabled={seed.isPending}>
            <Sparkles className="w-4 h-4 mr-1" />Seed Default Rules for Shahul / Nasrin / Rish
          </Button>
        </div>
      ) : (
        <div className="rounded-md border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead>Procurement Type</TableHead>
                <TableHead>Amount Range</TableHead>
                <TableHead>Required Signer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.map((rule) => (
                <TableRow key={rule.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{rule.ruleName}</p>
                      {rule.description && <p className="text-xs text-muted-foreground mt-0.5">{rule.description}</p>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {rule.procurementType.split(",").map(t => (
                        <Badge key={t.trim()} variant="outline" className="text-xs">{t.trim()}</Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">
                      <span className="text-emerald-400">{fmtAmount(rule.amountMin, rule.currency)}</span>
                      <span className="text-muted-foreground mx-1">→</span>
                      <span className="text-amber-400">{fmtAmount(rule.amountMax, rule.currency)}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {levelBadge(rule.requiredLevel, !!rule.requireCoSign, rule.coSignLevels)}
                  </TableCell>
                  <TableCell>
                    {rule.isActive
                      ? <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30"><CheckCircle2 className="w-3 h-3 mr-1" />Active</Badge>
                      : <Badge className="bg-muted text-muted-foreground"><XCircle className="w-3 h-3 mr-1" />Inactive</Badge>
                    }
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <RuleFormDialog
                        title="Edit Signing Rule"
                        description="Update this signing authority rule."
                        trigger={<Button variant="ghost" size="icon"><Pencil className="w-4 h-4" /></Button>}
                        initial={{
                          ruleName: rule.ruleName,
                          description: rule.description ?? "",
                          procurementType: rule.procurementType,
                          amountMin: String(rule.amountMin),
                          amountMax: rule.amountMax !== null && rule.amountMax !== undefined ? String(rule.amountMax) : "",
                          currency: rule.currency,
                          requiredLevel: String(rule.requiredLevel),
                          requireCoSign: !!rule.requireCoSign,
                          coSignLevels: rule.coSignLevels ?? "",
                          sortOrder: String(rule.sortOrder),
                        }}
                        onSave={(form) => handleUpdate(rule.id, form)}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => update.mutate({ id: rule.id, isActive: rule.isActive ? 0 : 1 })}
                        title={rule.isActive ? "Deactivate" : "Activate"}
                      >
                        {rule.isActive ? <XCircle className="w-4 h-4 text-amber-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </Button>
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="text-red-400 hover:text-red-300">
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Delete Rule</DialogTitle>
                            <DialogDescription>Delete the rule "<strong>{rule.ruleName}</strong>"? This cannot be undone.</DialogDescription>
                          </DialogHeader>
                          <DialogFooter>
                            <Button variant="outline">Cancel</Button>
                            <Button variant="destructive" onClick={() => del.mutate({ id: rule.id })} disabled={del.isPending}>Delete</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

// ─── Rule Evaluator ───────────────────────────────────────────────────────────

function RuleEvaluator() {
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("QAR");
  const [procType, setProcType] = useState("ALL");
  const [evaluated, setEvaluated] = useState(false);

  const evaluate = trpc.signingRules.evaluate.useQuery(
    { amount: parseFloat(amount) || 0, currency, procurementType: procType },
    { enabled: evaluated && !!amount }
  );

  return (
    <div className="space-y-6">
      <div className="bg-muted/30 rounded-lg p-4 text-sm text-muted-foreground">
        <p>Enter a document amount and procurement type to instantly see which staff member(s) are required to sign it based on your current rules.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>Document Amount *</Label>
          <Input
            type="number"
            min="0"
            placeholder="e.g. 75000"
            value={amount}
            onChange={e => { setAmount(e.target.value); setEvaluated(false); }}
          />
        </div>
        <div className="space-y-2">
          <Label>Currency</Label>
          <Select value={currency} onValueChange={v => { setCurrency(v); setEvaluated(false); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="QAR">QAR — Qatari Riyal</SelectItem>
              <SelectItem value="EUR">EUR — Euro</SelectItem>
              <SelectItem value="GBP">GBP — British Pound</SelectItem>
              <SelectItem value="USD">USD — US Dollar</SelectItem>
              <SelectItem value="SGD">SGD</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Procurement Type</Label>
          <Select value={procType} onValueChange={v => { setProcType(v); setEvaluated(false); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {PROCUREMENT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button
        onClick={() => setEvaluated(true)}
        disabled={!amount || evaluate.isFetching}
        className="w-full md:w-auto"
      >
        {evaluate.isFetching ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Zap className="w-4 h-4 mr-2" />}
        Evaluate Signing Requirement
      </Button>

      {evaluated && evaluate.data && (
        <div className="mt-4">
          {!evaluate.data.matched ? (
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-4">
              <p className="text-amber-400 font-medium">No matching rule found</p>
              <p className="text-sm text-muted-foreground mt-1">No active signing rule matches this amount and procurement type. Please add a rule or check your configuration.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-4">
                <p className="text-emerald-400 font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  Rule matched: <strong>{evaluate.data.rule?.ruleName}</strong>
                </p>
                <p className="text-sm text-muted-foreground mt-1">{evaluate.data.rule?.description}</p>
              </div>

              <div>
                <p className="text-sm font-medium mb-3">Required Signer(s):</p>
                {evaluate.data.requiredSigners.length === 0 ? (
                  <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-sm text-red-400">
                    No active staff certificates found for the required signing level. Issue or import certificates first.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {evaluate.data.requiredSigners.map((signer) => (
                      <div key={signer.id} className="border rounded-lg p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                          {signer.staffName.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1">
                          <p className="font-medium">{signer.staffName}</p>
                          <p className="text-xs text-muted-foreground">{signer.staffEmail}</p>
                          <div className="flex gap-1 mt-1">
                            {levelBadge(signer.signingLevel)}
                            {signer.certSource === "external" && (
                              <Badge variant="outline" className="text-xs border-blue-500/40 text-blue-400">{signer.externalProvider}</Badge>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {evaluate.data.rule?.requireCoSign ? (
                <div className="bg-violet-500/10 border border-violet-500/20 rounded-lg p-3 text-sm text-violet-400">
                  <Users className="w-4 h-4 inline mr-1" />
                  <strong>Co-signing required:</strong> All listed signers must sign this document.
                </div>
              ) : (
                <div className="bg-muted/30 rounded-lg p-3 text-sm text-muted-foreground">
                  Any one of the listed signers can sign this document.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SigningRules() {
  return (
    <div className="p-6 space-y-6 max-w-7xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Scale className="w-6 h-6 text-violet-400" />
          Signing Rules Engine
        </h1>
        <p className="text-muted-foreground mt-1">
          Define signing authority rules based on document amount and procurement type. The system automatically determines which staff member (Shahul, Nasrin, or Rish) must sign each document.
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-sky-500/20 bg-sky-500/5">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Level 1 — Officer</p>
            <p className="text-lg font-semibold text-sky-400">Up to QAR 10,000</p>
            <p className="text-xs text-muted-foreground mt-1">Petty Cash, Direct Purchase, Office Supplies</p>
          </CardContent>
        </Card>
        <Card className="border-violet-500/20 bg-violet-500/5">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Level 2 — Manager</p>
            <p className="text-lg font-semibold text-violet-400">QAR 10,001 – 100,000</p>
            <p className="text-xs text-muted-foreground mt-1">Quotation, LPO, Service Agreement</p>
          </CardContent>
        </Card>
        <Card className="border-amber-500/20 bg-amber-500/5">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Level 3 — Director</p>
            <p className="text-lg font-semibold text-amber-400">Above QAR 100,000</p>
            <p className="text-xs text-muted-foreground mt-1">Tender, Contract, Capital Expenditure</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="rules">
        <TabsList>
          <TabsTrigger value="rules"><Scale className="w-4 h-4 mr-1" />Rules Table</TabsTrigger>
          <TabsTrigger value="evaluate"><Zap className="w-4 h-4 mr-1" />Rule Evaluator</TabsTrigger>
        </TabsList>

        <TabsContent value="rules" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Signing Authority Rules</CardTitle>
              <CardDescription>
                Define rules that map document amounts and procurement types to required signing levels. Rules are evaluated in sort order — the first match wins.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RulesTable />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="evaluate" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Live Rule Evaluator</CardTitle>
              <CardDescription>
                Test which staff member is required to sign a document by entering the amount and procurement type.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RuleEvaluator />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
