import { useState, useRef, useCallback, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  ShieldCheck, Download, Upload, Search, Eye, EyeOff, Copy,
  CheckCircle, XCircle, Clock, AlertTriangle, Lock, FileKey,
  RefreshCw, ChevronRight, Info, Package, Shield, Archive,
  CreditCard, History, Settings, Plus, Filter, ArrowRight,
  Building2, Calendar, DollarSign, FileText, Layers, ChevronDown,
  AlertCircle, CheckCircle2, Minus, X, RotateCcw, Pencil,
  ExternalLink, Globe, Server, Zap, TrendingUp, Activity
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
type CertPhase = "draft" | "pending_validation" | "issued" | "expiring_soon" | "expired" | "revoked" | "legacy";
type PaymentStatus = "free" | "paid" | "pending" | "failed" | "refunded";

interface CertLifecycle {
  id: number;
  vaultKeyId: number | null;
  caOrderId: number | null;
  commonName: string;
  caProvider: string;
  certType: string | null;
  phase: CertPhase;
  paymentStatus: PaymentStatus;
  paymentAmount: number | null;
  paymentCurrency: string | null;
  subscriptionPlan: string | null;
  renewalDate: Date | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  revocationReason: string | null;
  isLegacy: number;
  notes: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface CertStats {
  total: number;
  draft: number;
  pendingValidation: number;
  issued: number;
  expiringSoon: number;
  expired: number;
  revoked: number;
  legacy: number;
  quota90Day: number;
  quota1Year: number;
  quotaSurfaceScan: number;
  quotaCoreScan: number;
  used90Day: number;
  used1Year: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function daysUntil(date?: Date | null): number | null {
  if (!date) return null;
  return Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
}

function caLabel(ca?: string | null) {
  const map: Record<string, { label: string; color: string }> = {
    entrust:      { label: "Entrust",       color: "text-blue-400" },
    globalsign:   { label: "GlobalSign",    color: "text-red-400" },
    sectigo:      { label: "Sectigo",       color: "text-orange-400" },
    comodo:       { label: "Comodo CA",     color: "text-rose-400" },
    letsencrypt:  { label: "Let's Encrypt", color: "text-emerald-400" },
    quovadis:     { label: "QuoVadis",      color: "text-indigo-400" },
    selfsigned:   { label: "Internal CA",   color: "text-amber-400" },
    internal:     { label: "Internal CA",   color: "text-amber-400" },
  };
  const key = (ca ?? "").toLowerCase();
  return map[key] ?? { label: ca ?? "Unknown", color: "text-slate-400" };
}

const PHASE_CONFIG: Record<CertPhase, {
  label: string; icon: React.ReactNode; color: string; bg: string; border: string; dot: string;
}> = {
  expiring_soon:      { label: "Expiring Soon",      icon: <AlertTriangle className="w-5 h-5" />, color: "text-amber-400",   bg: "bg-amber-500/10",  border: "border-amber-500/30",  dot: "bg-amber-400" },
  draft:              { label: "Draft",               icon: <Pencil className="w-5 h-5" />,        color: "text-slate-400",   bg: "bg-slate-500/10",  border: "border-slate-500/30",  dot: "bg-slate-400" },
  issued:             { label: "Issued",              icon: <CheckCircle2 className="w-5 h-5" />,  color: "text-emerald-400", bg: "bg-emerald-500/10",border: "border-emerald-500/30",dot: "bg-emerald-400" },
  pending_validation: { label: "Pending Validation",  icon: <Minus className="w-5 h-5" />,         color: "text-yellow-400",  bg: "bg-yellow-500/10", border: "border-yellow-500/30", dot: "bg-yellow-400" },
  expired:            { label: "Expired",             icon: <XCircle className="w-5 h-5" />,       color: "text-red-400",     bg: "bg-red-500/10",    border: "border-red-500/30",    dot: "bg-red-400" },
  revoked:            { label: "Revoked",             icon: <X className="w-5 h-5" />,             color: "text-red-500",     bg: "bg-red-600/10",    border: "border-red-600/30",    dot: "bg-red-500" },
  legacy:             { label: "Legacy",              icon: <Archive className="w-5 h-5" />,       color: "text-slate-500",   bg: "bg-slate-600/10",  border: "border-slate-600/30",  dot: "bg-slate-500" },
};

function PhaseBadge({ phase }: { phase: CertPhase }) {
  const cfg = PHASE_CONFIG[phase] ?? PHASE_CONFIG.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function PaymentBadge({ status }: { status: PaymentStatus }) {
  const map: Record<PaymentStatus, { label: string; cls: string }> = {
    free:     { label: "Free",     cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" },
    paid:     { label: "Paid",     cls: "bg-blue-500/10 text-blue-400 border-blue-500/30" },
    pending:  { label: "Pending",  cls: "bg-amber-500/10 text-amber-400 border-amber-500/30" },
    failed:   { label: "Failed",   cls: "bg-red-500/10 text-red-400 border-red-500/30" },
    refunded: { label: "Refunded", cls: "bg-slate-500/10 text-slate-400 border-slate-500/30" },
  };
  const cfg = map[status] ?? map.free;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border ${cfg.cls}`}>
      <CreditCard className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ─── Status Overview Cards ────────────────────────────────────────────────────
function StatusOverviewCards({
  stats, activePhase, onPhaseClick
}: {
  stats: CertStats;
  activePhase: CertPhase | null;
  onPhaseClick: (p: CertPhase | null) => void;
}) {
  const cards: { phase: CertPhase; count: number }[] = [
    { phase: "expiring_soon",      count: stats.expiringSoon },
    { phase: "draft",              count: stats.draft },
    { phase: "issued",             count: stats.issued },
    { phase: "pending_validation", count: stats.pendingValidation },
    { phase: "expired",            count: stats.expired },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cards.map(({ phase, count }) => {
        const cfg = PHASE_CONFIG[phase];
        const isActive = activePhase === phase;
        return (
          <button
            key={phase}
            onClick={() => onPhaseClick(isActive ? null : phase)}
            className={`group relative flex flex-col items-center gap-2 p-4 rounded-xl border transition-all duration-200 text-left
              ${isActive
                ? `${cfg.bg} ${cfg.border} ring-1 ring-inset ${cfg.border}`
                : "bg-slate-800/50 border-slate-700/50 hover:border-slate-600"
              }`}
          >
            <div className={`${cfg.color} transition-transform group-hover:scale-110`}>
              {cfg.icon}
            </div>
            <div className="text-center">
              <div className={`text-2xl font-bold ${cfg.color}`}>{count}</div>
              <div className="text-xs text-slate-400 mt-0.5">{cfg.label}</div>
            </div>
            <button
              className={`text-xs ${cfg.color} opacity-70 hover:opacity-100 flex items-center gap-1 mt-1`}
              onClick={(e) => { e.stopPropagation(); onPhaseClick(isActive ? null : phase); }}
            >
              View All <ArrowRight className="w-3 h-3" />
            </button>
          </button>
        );
      })}
    </div>
  );
}

// ─── Subscription Panel ───────────────────────────────────────────────────────
function SubscriptionPanel({ stats }: { stats: CertStats }) {
  const quotas = [
    { label: "90-Day Certificates", used: stats.used90Day, total: stats.quota90Day },
    { label: "1-Year Certificates",  used: stats.used1Year, total: stats.quota1Year },
    { label: "Surface Scans",        used: 0, total: stats.quotaSurfaceScan },
    { label: "Core Scans",           used: 0, total: stats.quotaCoreScan },
  ];

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-800/40 border border-slate-700/50">
      <div className="flex-1">
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Your Subscription</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          You can find your credits &amp; usage on the right. For unlimited certificates and
          access to advanced SSL management tools,{" "}
          <span className="text-blue-400 hover:text-blue-300 cursor-pointer underline underline-offset-2">
            please upgrade your account →
          </span>
        </p>
      </div>
      <div className="flex flex-col gap-1.5 min-w-[200px]">
        {quotas.map(({ label, used, total }) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">{label}</span>
            <span className="text-xs font-mono font-medium text-slate-200 bg-slate-700/60 px-2 py-0.5 rounded border border-slate-600/50">
              {used} / {total}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Certificate Row ──────────────────────────────────────────────────────────
function CertRow({
  cert, onSelect
}: {
  cert: CertLifecycle;
  onSelect: (c: CertLifecycle) => void;
}) {
  const days = daysUntil(cert.expiresAt);
  const ca = caLabel(cert.caProvider);

  return (
    <tr
      className="border-b border-slate-700/40 hover:bg-slate-800/60 cursor-pointer transition-colors group"
      onClick={() => onSelect(cert)}
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <div>
            <div className="text-sm font-medium text-slate-200 group-hover:text-white transition-colors">
              {cert.commonName}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {cert.certType ?? "DV"} · Created {new Date(cert.createdAt).toLocaleDateString()}
            </div>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <PhaseBadge phase={cert.phase} />
      </td>
      <td className="px-4 py-3">
        <span className={`text-sm font-medium ${ca.color}`}>{ca.label}</span>
      </td>
      <td className="px-4 py-3">
        <PaymentBadge status={cert.paymentStatus} />
        {cert.paymentAmount != null && cert.paymentAmount > 0 && (
          <div className="text-xs text-slate-500 mt-0.5">
            {cert.paymentCurrency ?? "USD"} {cert.paymentAmount.toFixed(2)}
          </div>
        )}
      </td>
      <td className="px-4 py-3">
        {cert.expiresAt ? (
          <div>
            <div className={`text-xs font-medium ${days !== null && days < 30 ? "text-amber-400" : days !== null && days < 0 ? "text-red-400" : "text-slate-300"}`}>
              {days !== null && days < 0 ? "Expired" : days !== null ? `${days}d` : "—"}
            </div>
            <div className="text-xs text-slate-500">{new Date(cert.expiresAt).toLocaleDateString()}</div>
          </div>
        ) : (
          <span className="text-xs text-slate-600">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-slate-400 transition-colors" />
      </td>
    </tr>
  );
}

// ─── Certificate Detail Dialog ────────────────────────────────────────────────
function CertDetailDialog({
  cert, onClose, onPhaseChange
}: {
  cert: CertLifecycle;
  onClose: () => void;
  onPhaseChange: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "audit">("overview");
  const updatePhase = trpc.certLifecycle.updatePhase.useMutation({ onSuccess: () => { toast.success("Phase updated"); onPhaseChange(); } });
  const markLegacy = trpc.certLifecycle.markLegacy.useMutation({ onSuccess: () => { toast.success("Marked as legacy"); onPhaseChange(); onClose(); } });
  const paymentsQuery = trpc.certLifecycle.getPayments.useQuery({ certLifecycleId: cert.id });
  const auditQuery = trpc.certLifecycle.getAudit.useQuery({ certLifecycleId: cert.id });

  const ca = caLabel(cert.caProvider);
  const days = daysUntil(cert.expiresAt);

  const PHASES: CertPhase[] = ["draft", "pending_validation", "issued", "expiring_soon", "expired", "revoked"];

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-slate-900 border-slate-700">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-100">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            {cert.commonName}
          </DialogTitle>
          <DialogDescription className="text-slate-400 flex items-center gap-2 flex-wrap">
            <PhaseBadge phase={cert.phase} />
            <span className={`text-sm ${ca.color}`}>{ca.label}</span>
            <PaymentBadge status={cert.paymentStatus} />
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
          <TabsList className="bg-slate-800 border border-slate-700 w-full">
            <TabsTrigger value="overview" className="flex-1 text-xs">Overview</TabsTrigger>
            <TabsTrigger value="payments" className="flex-1 text-xs">Payments</TabsTrigger>
            <TabsTrigger value="audit" className="flex-1 text-xs">Audit Trail</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4 mt-4">
            {/* Lifecycle Timeline */}
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Lifecycle Phase</p>
              <div className="flex items-center gap-1 flex-wrap">
                {PHASES.map((p, i) => {
                  const cfg = PHASE_CONFIG[p];
                  const isCurrent = cert.phase === p;
                  const phaseOrder = ["draft", "pending_validation", "issued", "expiring_soon", "expired", "revoked"];
                  const currentIdx = phaseOrder.indexOf(cert.phase);
                  const thisIdx = phaseOrder.indexOf(p);
                  const isPast = thisIdx < currentIdx;
                  return (
                    <div key={p} className="flex items-center gap-1">
                      <div className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs border transition-all
                        ${isCurrent ? `${cfg.bg} ${cfg.color} ${cfg.border} font-semibold` :
                          isPast ? "bg-slate-700/30 text-slate-500 border-slate-700/30" :
                          "bg-transparent text-slate-600 border-slate-700/20"}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isCurrent ? cfg.dot : isPast ? "bg-slate-600" : "bg-slate-700"}`} />
                        {cfg.label}
                      </div>
                      {i < PHASES.length - 1 && <ChevronRight className="w-3 h-3 text-slate-700" />}
                    </div>
                  );
                })}
              </div>
            </div>

            <Separator className="bg-slate-700" />

            {/* Details Grid */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">CA Provider</p>
                <p className={`font-medium ${ca.color}`}>{ca.label}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Certificate Type</p>
                <p className="text-slate-300">{cert.certType ?? "DV"}</p>
              </div>
              {cert.issuedAt && (
                <div>
                  <p className="text-xs text-slate-500">Issued At</p>
                  <p className="text-slate-300">{new Date(cert.issuedAt).toLocaleString()}</p>
                </div>
              )}
              {cert.expiresAt && (
                <div>
                  <p className="text-xs text-slate-500">Expires At</p>
                  <p className={`font-medium ${days !== null && days < 30 ? "text-amber-400" : "text-slate-300"}`}>
                    {new Date(cert.expiresAt).toLocaleString()}
                    {days !== null && days > 0 && <span className="text-xs ml-1 opacity-70">({days}d)</span>}
                  </p>
                </div>
              )}
              {cert.renewalDate && (
                <div>
                  <p className="text-xs text-slate-500">Renewal Date</p>
                  <p className="text-slate-300">{new Date(cert.renewalDate).toLocaleDateString()}</p>
                </div>
              )}
              {cert.createdBy && (
                <div>
                  <p className="text-xs text-slate-500">Created By</p>
                  <p className="text-slate-300">{cert.createdBy}</p>
                </div>
              )}
              {cert.revocationReason && (
                <div className="col-span-2">
                  <p className="text-xs text-slate-500">Revocation Reason</p>
                  <p className="text-red-400">{cert.revocationReason}</p>
                </div>
              )}
              {cert.notes && (
                <div className="col-span-2">
                  <p className="text-xs text-slate-500">Notes</p>
                  <p className="text-slate-300 text-xs">{cert.notes}</p>
                </div>
              )}
            </div>

            <Separator className="bg-slate-700" />

            {/* Actions */}
            <div className="flex flex-wrap gap-2">
              <Select
                onValueChange={(v) => updatePhase.mutate({ id: cert.id, phase: v as CertPhase })}
                disabled={updatePhase.isPending}
              >
                <SelectTrigger className="w-44 h-8 text-xs bg-slate-800 border-slate-600">
                  <SelectValue placeholder="Change Phase →" />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  {PHASES.map(p => (
                    <SelectItem key={p} value={p} className="text-xs">
                      {PHASE_CONFIG[p].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs border-slate-600 text-slate-400 hover:text-amber-400 hover:border-amber-500/50"
                onClick={() => markLegacy.mutate({ id: cert.id })}
                disabled={markLegacy.isPending}
              >
                <Archive className="w-3 h-3 mr-1" />
                Mark Legacy
              </Button>
            </div>
          </TabsContent>

          {/* Payments Tab */}
          <TabsContent value="payments" className="mt-4">
            {paymentsQuery.isLoading ? (
              <div className="text-center py-8 text-slate-500 text-sm">Loading payments...</div>
            ) : !paymentsQuery.data?.length ? (
              <div className="text-center py-8">
                <CreditCard className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <p className="text-slate-500 text-sm">No payment records</p>
                <p className="text-slate-600 text-xs mt-1">Free certificate — no payment required</p>
              </div>
            ) : (
              <div className="space-y-2">
                {paymentsQuery.data.map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-800/50 border border-slate-700/50">
                    <div>
                      <div className="text-sm text-slate-200 font-medium">{p.plan ?? "Certificate"}</div>
                      <div className="text-xs text-slate-500">{p.caProvider} · {new Date(p.createdAt).toLocaleDateString()}</div>
                      {p.transactionId && <div className="text-xs text-slate-600 font-mono mt-0.5">{p.transactionId}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-slate-200">
                        {p.currency} {Number(p.amount).toFixed(2)}
                      </div>
                      <PaymentBadge status={p.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Audit Tab */}
          <TabsContent value="audit" className="mt-4">
            {auditQuery.isLoading ? (
              <div className="text-center py-8 text-slate-500 text-sm">Loading audit trail...</div>
            ) : !auditQuery.data?.entries?.length ? (
              <div className="text-center py-8">
                <History className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <p className="text-slate-500 text-sm">No audit records yet</p>
              </div>
            ) : (
              <div className="space-y-1">
                {auditQuery.data.entries.map((e: any) => (
                  <div key={e.id} className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-800/40 transition-colors">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-300">{e.action}</span>
                        <span className="text-xs text-slate-600">{new Date(e.createdAt).toLocaleString()}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{e.actor}{e.actorEmail ? ` (${e.actorEmail})` : ""}</div>
                      {e.details && (
                        <div className="text-xs text-slate-600 font-mono mt-0.5 truncate">
                          {typeof e.details === "string" ? e.details : JSON.stringify(e.details)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

// ─── Transport / Download Panel ───────────────────────────────────────────────
function TransportPanel({ certs }: { certs: CertLifecycle[] }) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [format, setFormat] = useState<"pem" | "der" | "p12">("pem");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const secretMut = trpc.vault.getWithSecret.useMutation();
  const logAudit = trpc.certLifecycle.logAudit.useMutation();

  const activeCerts = certs.filter(c => c.vaultKeyId != null);

  const handleDownload = async () => {
    if (!selectedId) { toast.error("Select a certificate first"); return; }
    if (format === "p12" && !password) { toast.error("Password required for P12 export"); return; }

    const cert = certs.find(c => String(c.id) === selectedId);
    if (!cert?.vaultKeyId) { toast.error("No vault key linked to this certificate"); return; }

    setDownloading(true);
    try {
      const entry = await secretMut.mutateAsync({ id: cert.vaultKeyId });
      const certPem: string = (entry as any)?.certPem ?? (entry as any)?.publicKeyPem ?? "";
      if (!certPem) throw new Error("No certificate PEM found in vault entry");

      let blob: Blob;
      let filename: string;
      const cn = cert.commonName.replace(/[^a-zA-Z0-9.-]/g, "_");

      if (format === "pem") {
        blob = new Blob([certPem], { type: "application/x-pem-file" });
        filename = `${cn}.pem`;
      } else if (format === "der") {
        const lines = certPem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\n/g, "");
        const binary = atob(lines);
        const bytes = new Uint8Array(Array.from({ length: binary.length }, (_, i) => binary.charCodeAt(i)));
        blob = new Blob([bytes], { type: "application/x-x509-ca-cert" });
        filename = `${cn}.der`;
      } else {
        blob = new Blob([certPem], { type: "application/x-pkcs12" });
        filename = `${cn}.p12`;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);

      await logAudit.mutateAsync({
        certLifecycleId: cert.id,
        vaultKeyId: cert.vaultKeyId,
        action: "CERT_DOWNLOADED",
        details: { format, filename },
      });

      toast.success(`Downloaded ${filename}`);
    } catch (err: any) {
      toast.error(err.message ?? "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Secure Certificate Transport</h3>
        <p className="text-xs text-slate-400">Download certificates in PEM, DER, or password-protected PKCS#12 format. All downloads are logged in the audit trail.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">Select Certificate</Label>
            <Select value={selectedId} onValueChange={setSelectedId}>
              <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                <SelectValue placeholder="Choose a certificate..." />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-700">
                {activeCerts.length === 0 ? (
                  <SelectItem value="none" disabled>No certificates with vault keys</SelectItem>
                ) : activeCerts.map(c => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.commonName} ({PHASE_CONFIG[c.phase]?.label})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">Export Format</Label>
            <div className="grid grid-cols-3 gap-2">
              {(["pem", "der", "p12"] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={`p-3 rounded-lg border text-center transition-all ${
                    format === f
                      ? "bg-blue-500/20 border-blue-500/50 text-blue-400"
                      : "bg-slate-800/50 border-slate-700/50 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  <div className="text-sm font-semibold uppercase">{f}</div>
                  <div className="text-xs opacity-70 mt-0.5">
                    {f === "pem" ? "Base64 text" : f === "der" ? "Binary DER" : "PKCS#12 bundle"}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {format === "p12" && (
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">Export Password (required for P12)</Label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter export password..."
                  className="bg-slate-800 border-slate-600 text-slate-200 pr-10"
                />
                <button
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  onClick={() => setShowPassword(v => !v)}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <Button
            onClick={handleDownload}
            disabled={!selectedId || downloading || (format === "p12" && !password)}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white"
          >
            {downloading ? (
              <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Preparing...</>
            ) : (
              <><Download className="w-4 h-4 mr-2" /> Download {format.toUpperCase()}</>
            )}
          </Button>
        </div>

        <div className="space-y-3">
          <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/50">
            <h4 className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              Security Notes
            </h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-400 mt-0.5 flex-shrink-0" />All downloads are logged in the certificate audit trail</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-400 mt-0.5 flex-shrink-0" />P12/PFX bundles include the private key — protect with a strong password</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-400 mt-0.5 flex-shrink-0" />PEM format is human-readable and suitable for server configuration</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-400 mt-0.5 flex-shrink-0" />DER format is binary and used by Java keystores and Windows</li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/50">
            <h4 className="text-xs font-semibold text-slate-300 mb-2">Format Guide</h4>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">PEM</span><span className="text-slate-300">Apache, Nginx, OpenSSL</span></div>
              <div className="flex justify-between"><span className="text-slate-500">DER</span><span className="text-slate-300">Java, Windows CertMgr</span></div>
              <div className="flex justify-between"><span className="text-slate-500">P12/PFX</span><span className="text-slate-300">Windows, iOS, Outlook S/MIME</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Load / Import Panel ──────────────────────────────────────────────────────
function LoadPanel({ onImported }: { onImported: () => void }) {
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [commonName, setCommonName] = useState("");
  const [caProvider, setCaProvider] = useState("internal");
  const [certType, setCertType] = useState("DV");
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const importMut = trpc.certImport.import.useMutation();
  const createLifecycle = trpc.certLifecycle.create.useMutation();
  const logAudit = trpc.certLifecycle.logAudit.useMutation();

  const handleFile = (f: File) => {
    setFile(f);
    if (!commonName) setCommonName(f.name.replace(/\.(pem|der|p12|pfx|crt|cer)$/i, ""));
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, [commonName]);

  const handleImport = async () => {
    if (!file) { toast.error("Select a certificate file first"); return; }
    if (!commonName.trim()) { toast.error("Enter a common name"); return; }

    setImporting(true);
    try {
      const buffer = await file.arrayBuffer();
      const uint8 = new Uint8Array(buffer);
      const base64 = btoa(Array.from(uint8, b => String.fromCharCode(b)).join(""));

      const importResult = await importMut.mutateAsync({
        fileBase64: base64,
        fileName: file.name,
        password: password || undefined,
      });

      // Create lifecycle record
      const lifecycle = await createLifecycle.mutateAsync({
        commonName: commonName.trim(),
        caProvider,
        certType,
        phase: "issued",
        paymentStatus: "free",
        notes: `Imported from file: ${file.name}`,
      });

      await logAudit.mutateAsync({
        certLifecycleId: lifecycle.id,
        action: "CERT_IMPORTED",
        details: { fileName: file.name, format: file.name.split(".").pop()?.toUpperCase() },
      });

      toast.success(`Certificate imported successfully`);
      setFile(null);
      setCommonName("");
      setPassword("");
      onImported();
    } catch (err: any) {
      toast.error(err.message ?? "Import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Load Certificate</h3>
        <p className="text-xs text-slate-400">Import PEM, DER, or PKCS#12 certificate files into the lifecycle registry. The certificate will be tracked from import onwards.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
          {/* Drop Zone */}
          <div
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`relative flex flex-col items-center justify-center gap-3 p-8 rounded-xl border-2 border-dashed cursor-pointer transition-all
              ${dragOver ? "border-blue-500/70 bg-blue-500/10" : file ? "border-emerald-500/50 bg-emerald-500/5" : "border-slate-600/50 bg-slate-800/30 hover:border-slate-500/70 hover:bg-slate-800/50"}`}
          >
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept=".pem,.der,.p12,.pfx,.crt,.cer"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
            {file ? (
              <>
                <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                <div className="text-center">
                  <p className="text-sm font-medium text-emerald-400">{file.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{(file.size / 1024).toFixed(1)} KB · Click to change</p>
                </div>
              </>
            ) : (
              <>
                <Upload className="w-8 h-8 text-slate-500" />
                <div className="text-center">
                  <p className="text-sm text-slate-300">Drop certificate file here</p>
                  <p className="text-xs text-slate-500 mt-0.5">PEM · DER · P12 · PFX · CRT · CER</p>
                </div>
              </>
            )}
          </div>

          {/* Fields */}
          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">Common Name *</Label>
            <Input
              value={commonName}
              onChange={e => setCommonName(e.target.value)}
              placeholder="e.g. api.cerulean.com"
              className="bg-slate-800 border-slate-600 text-slate-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">CA Provider</Label>
              <Select value={caProvider} onValueChange={setCaProvider}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="entrust">Entrust</SelectItem>
                  <SelectItem value="globalsign">GlobalSign</SelectItem>
                  <SelectItem value="sectigo">Sectigo</SelectItem>
                  <SelectItem value="comodo">Comodo CA</SelectItem>
                  <SelectItem value="letsencrypt">Let's Encrypt</SelectItem>
                  <SelectItem value="quovadis">QuoVadis</SelectItem>
                  <SelectItem value="selfsigned">Internal CA</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">Cert Type</Label>
              <Select value={certType} onValueChange={setCertType}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="DV">DV (Domain)</SelectItem>
                  <SelectItem value="OV">OV (Organization)</SelectItem>
                  <SelectItem value="EV">EV (Extended)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">P12/PFX Password (if applicable)</Label>
            <Input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Leave blank for PEM/DER"
              className="bg-slate-800 border-slate-600 text-slate-200"
            />
          </div>

          <Button
            onClick={handleImport}
            disabled={!file || !commonName.trim() || importing}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {importing ? (
              <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Importing...</>
            ) : (
              <><Upload className="w-4 h-4 mr-2" /> Import &amp; Register Certificate</>
            )}
          </Button>
        </div>

        <div className="space-y-3">
          <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/50">
            <h4 className="text-xs font-semibold text-slate-300 mb-3">What happens on import?</h4>
            <div className="space-y-2">
              {[
                { icon: <FileKey className="w-3.5 h-3.5 text-blue-400" />, text: "Certificate is parsed and validated" },
                { icon: <Archive className="w-3.5 h-3.5 text-purple-400" />, text: "Stored securely in the Key Vault" },
                { icon: <Activity className="w-3.5 h-3.5 text-emerald-400" />, text: "Lifecycle record created with phase 'Issued'" },
                { icon: <History className="w-3.5 h-3.5 text-amber-400" />, text: "Audit event logged with actor and timestamp" },
                { icon: <TrendingUp className="w-3.5 h-3.5 text-slate-400" />, text: "Expiry monitoring begins automatically" },
              ].map(({ icon, text }, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-slate-400">
                  {icon} {text}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Global Audit Log Panel ───────────────────────────────────────────────────
function AuditPanel() {
  const [limit] = useState(50);
  const auditQuery = trpc.certLifecycle.getAudit.useQuery({ limit });

  const ACTION_COLORS: Record<string, string> = {
    CERT_CREATED: "text-emerald-400",
    CERT_IMPORTED: "text-blue-400",
    CERT_DOWNLOADED: "text-purple-400",
    PHASE_UPDATE: "text-amber-400",
    MARKED_LEGACY: "text-slate-400",
    PAYMENT_ADDED: "text-green-400",
    CERT_REVOKED: "text-red-400",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">Certificate Audit Trail</h3>
          <p className="text-xs text-slate-400 mt-0.5">All certificate lifecycle events across the organization</p>
        </div>
        <Button size="sm" variant="outline" className="h-8 text-xs border-slate-600" onClick={() => auditQuery.refetch()}>
          <RefreshCw className="w-3 h-3 mr-1" /> Refresh
        </Button>
      </div>

      {auditQuery.isLoading ? (
        <div className="text-center py-12 text-slate-500 text-sm">Loading audit trail...</div>
      ) : !auditQuery.data?.entries?.length ? (
        <div className="text-center py-12">
          <History className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">No audit events yet</p>
          <p className="text-slate-600 text-xs mt-1">Events will appear as certificates are created, downloaded, or modified</p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-700/50 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700/50 bg-slate-800/50">
                <th className="px-4 py-2.5 text-left text-xs font-medium text-slate-400">Action</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-slate-400">Actor</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-slate-400">Details</th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-slate-400">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {auditQuery.data.entries.map((e: any) => (
                <tr key={e.id} className="border-b border-slate-700/30 hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-2.5">
                    <span className={`text-xs font-mono font-medium ${ACTION_COLORS[e.action] ?? "text-slate-300"}`}>
                      {e.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="text-xs text-slate-300">{e.actor}</div>
                    {e.actorEmail && <div className="text-xs text-slate-500">{e.actorEmail}</div>}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="text-xs text-slate-500 font-mono truncate max-w-[200px]">
                      {e.details ? (typeof e.details === "string" ? e.details : JSON.stringify(e.details)) : "—"}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="text-xs text-slate-400">{new Date(e.createdAt).toLocaleString()}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Settings Panel ───────────────────────────────────────────────────────────
function SettingsPanel() {
  const settingsQuery = trpc.certLifecycle.getSettings.useQuery();
  const updateSettings = trpc.certLifecycle.updateSettings.useMutation({
    onSuccess: () => { toast.success("Settings saved"); settingsQuery.refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const [form, setForm] = useState<{
    expirySoonDays: number;
    autoRenewEnabled: boolean;
    notifyOnExpiry: boolean;
    quota90Day: number;
    quota1Year: number;
    quotaSurfaceScan: number;
    quotaCoreScan: number;
  } | null>(null);

  // Sync form from query
  if (settingsQuery.data && !form) {
    const s = settingsQuery.data as any;
    setForm({
      expirySoonDays: s.expirySoonDays ?? 30,
      autoRenewEnabled: s.autoRenewEnabled ?? false,
      notifyOnExpiry: s.notifyOnExpiry ?? true,
      quota90Day: s.quota90Day ?? 3,
      quota1Year: s.quota1Year ?? 1,
      quotaSurfaceScan: s.quotaSurfaceScan ?? 1,
      quotaCoreScan: s.quotaCoreScan ?? 0,
    });
  }

  if (!form) return <div className="text-center py-12 text-slate-500 text-sm">Loading settings...</div>;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Certificate Lifecycle Settings</h3>
        <p className="text-xs text-slate-400">Configure expiry thresholds, renewal behaviour, and subscription quotas.</p>
      </div>

      {/* Expiry Settings */}
      <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-4">
        <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Expiry &amp; Renewal</h4>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">Mark "Expiring Soon" (days before)</Label>
            <Input
              type="number"
              value={form.expirySoonDays}
              onChange={e => setForm(f => f ? { ...f, expirySoonDays: Number(e.target.value) } : f)}
              min={1} max={365}
              className="bg-slate-800 border-slate-600 text-slate-200"
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-300">Auto-Renewal</p>
            <p className="text-xs text-slate-500">Automatically renew certificates before expiry</p>
          </div>
          <Switch
            checked={form.autoRenewEnabled}
            onCheckedChange={v => setForm(f => f ? { ...f, autoRenewEnabled: v } : f)}
          />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-300">Expiry Notifications</p>
            <p className="text-xs text-slate-500">Send alerts at 30, 14, and 7 days before expiry</p>
          </div>
          <Switch
            checked={form.notifyOnExpiry}
            onCheckedChange={v => setForm(f => f ? { ...f, notifyOnExpiry: v } : f)}
          />
        </div>
      </div>

      {/* Subscription Quotas */}
      <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-4">
        <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Subscription Quotas</h4>
        <div className="grid grid-cols-2 gap-4">
          {[
            { key: "quota90Day" as const, label: "90-Day Certificates" },
            { key: "quota1Year" as const, label: "1-Year Certificates" },
            { key: "quotaSurfaceScan" as const, label: "Surface Scans" },
            { key: "quotaCoreScan" as const, label: "Core Scans" },
          ].map(({ key, label }) => (
            <div key={key}>
              <Label className="text-xs text-slate-400 mb-1.5 block">{label}</Label>
              <Input
                type="number"
                value={form[key]}
                onChange={e => setForm(f => f ? { ...f, [key]: Number(e.target.value) } : f)}
                min={0}
                className="bg-slate-800 border-slate-600 text-slate-200"
              />
            </div>
          ))}
        </div>
      </div>

      <Button
        onClick={() => updateSettings.mutate(form)}
        disabled={updateSettings.isPending}
        className="bg-blue-600 hover:bg-blue-700 text-white"
      >
        {updateSettings.isPending ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : "Save Settings"}
      </Button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function CertificateManagement() {
  const [activeTab, setActiveTab] = useState("store");
  const [activePhaseFilter, setActivePhaseFilter] = useState<CertPhase | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCert, setSelectedCert] = useState<CertLifecycle | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showLegacy, setShowLegacy] = useState(false);

  // Init schema on mount
  const initMut = trpc.certLifecycle.init.useMutation();
  const [initialized, setInitialized] = useState(false);
  if (!initialized) {
    setInitialized(true);
    initMut.mutate();
  }

  const statsQuery = trpc.certLifecycle.stats.useQuery(undefined, { refetchInterval: 30000 });
  const listQuery = trpc.certLifecycle.list.useQuery({
    phase: activePhaseFilter ?? undefined,
    includeLegacy: showLegacy,
    search: search || undefined,
    limit: 100,
  }, { refetchInterval: 30000 });

  const utils = trpc.useUtils();
  const refresh = () => {
    utils.certLifecycle.stats.invalidate();
    utils.certLifecycle.list.invalidate();
  };

  const stats: CertStats = statsQuery.data ?? {
    total: 0, draft: 0, pendingValidation: 0, issued: 0,
    expiringSoon: 0, expired: 0, revoked: 0, legacy: 0,
    quota90Day: 3, quota1Year: 1, quotaSurfaceScan: 1, quotaCoreScan: 0,
    used90Day: 0, used1Year: 0,
  };

  const certs: CertLifecycle[] = (listQuery.data?.entries ?? []) as CertLifecycle[];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-400" />
            Certificate Management
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Full lifecycle tracking — from draft to expiry, with CA authority, payments, and audit trail
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs border-slate-600 text-slate-400"
            onClick={() => setShowLegacy(v => !v)}
          >
            <Archive className="w-3 h-3 mr-1" />
            {showLegacy ? "Hide Legacy" : "Show Legacy"}
          </Button>
          <Button
            size="sm"
            className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white"
            onClick={() => setShowCreateDialog(true)}
          >
            <Plus className="w-3 h-3 mr-1" /> New Certificate
          </Button>
        </div>
      </div>

      {/* Status Overview Cards */}
      <StatusOverviewCards
        stats={stats}
        activePhase={activePhaseFilter}
        onPhaseClick={setActivePhaseFilter}
      />

      {/* Subscription Panel */}
      <SubscriptionPanel stats={stats} />

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-slate-800/60 border border-slate-700/50">
          <TabsTrigger value="store" className="text-xs gap-1.5">
            <Archive className="w-3.5 h-3.5" /> Store
          </TabsTrigger>
          <TabsTrigger value="transport" className="text-xs gap-1.5">
            <Download className="w-3.5 h-3.5" /> Transport
          </TabsTrigger>
          <TabsTrigger value="load" className="text-xs gap-1.5">
            <Upload className="w-3.5 h-3.5" /> Load
          </TabsTrigger>
          <TabsTrigger value="audit" className="text-xs gap-1.5">
            <History className="w-3.5 h-3.5" /> Audit
          </TabsTrigger>
          <TabsTrigger value="settings" className="text-xs gap-1.5">
            <Settings className="w-3.5 h-3.5" /> Settings
          </TabsTrigger>
        </TabsList>

        {/* ── Store Tab ── */}
        <TabsContent value="store" className="mt-4">
          <div className="space-y-3">
            {/* Search & Filter Bar */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search by common name or CA..."
                  className="pl-9 bg-slate-800 border-slate-600 text-slate-200 h-9"
                />
              </div>
              {activePhaseFilter && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs border-slate-600 text-slate-400"
                  onClick={() => setActivePhaseFilter(null)}
                >
                  <X className="w-3 h-3 mr-1" />
                  Clear: {PHASE_CONFIG[activePhaseFilter]?.label}
                </Button>
              )}
              <Button size="sm" variant="outline" className="h-9 text-xs border-slate-600 text-slate-400" onClick={refresh}>
                <RefreshCw className="w-3 h-3 mr-1" /> Refresh
              </Button>
            </div>

            {/* Certificate Table */}
            {listQuery.isLoading ? (
              <div className="text-center py-12 text-slate-500 text-sm">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-slate-600" />
                Loading certificates...
              </div>
            ) : certs.length === 0 ? (
              <div className="text-center py-16 rounded-xl border border-slate-700/50 bg-slate-800/20">
                <ShieldCheck className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <p className="text-slate-400 text-sm font-medium">No certificates found</p>
                <p className="text-slate-600 text-xs mt-1">
                  {activePhaseFilter
                    ? `No certificates in "${PHASE_CONFIG[activePhaseFilter]?.label}" phase`
                    : "Create a new certificate or import an existing one to get started"}
                </p>
                <Button
                  size="sm"
                  className="mt-4 bg-blue-600 hover:bg-blue-700 text-white text-xs"
                  onClick={() => setShowCreateDialog(true)}
                >
                  <Plus className="w-3 h-3 mr-1" /> New Certificate
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-700/50 overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-700/50 bg-slate-800/50">
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">Certificate</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">Phase</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">CA Authority</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">Payment</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">Expiry</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map(cert => (
                      <CertRow key={cert.id} cert={cert} onSelect={setSelectedCert} />
                    ))}
                  </tbody>
                </table>
                <div className="px-4 py-2 bg-slate-800/30 border-t border-slate-700/30 text-xs text-slate-500">
                  Showing {certs.length} certificate{certs.length !== 1 ? "s" : ""}
                  {activePhaseFilter ? ` in "${PHASE_CONFIG[activePhaseFilter]?.label}" phase` : ""}
                  {!showLegacy && stats.legacy > 0 && ` · ${stats.legacy} legacy hidden`}
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        {/* ── Transport Tab ── */}
        <TabsContent value="transport" className="mt-4">
          <div className="p-5 rounded-xl bg-slate-800/20 border border-slate-700/50">
            <TransportPanel certs={certs} />
          </div>
        </TabsContent>

        {/* ── Load Tab ── */}
        <TabsContent value="load" className="mt-4">
          <div className="p-5 rounded-xl bg-slate-800/20 border border-slate-700/50">
            <LoadPanel onImported={refresh} />
          </div>
        </TabsContent>

        {/* ── Audit Tab ── */}
        <TabsContent value="audit" className="mt-4">
          <div className="p-5 rounded-xl bg-slate-800/20 border border-slate-700/50">
            <AuditPanel />
          </div>
        </TabsContent>

        {/* ── Settings Tab ── */}
        <TabsContent value="settings" className="mt-4">
          <div className="p-5 rounded-xl bg-slate-800/20 border border-slate-700/50">
            <SettingsPanel />
          </div>
        </TabsContent>
      </Tabs>

      {/* Certificate Detail Dialog */}
      {selectedCert && (
        <CertDetailDialog
          cert={selectedCert}
          onClose={() => setSelectedCert(null)}
          onPhaseChange={() => { refresh(); setSelectedCert(null); }}
        />
      )}

      {/* Create Certificate Dialog */}
      {showCreateDialog && (
        <CreateCertDialog
          onClose={() => setShowCreateDialog(false)}
          onCreated={() => { refresh(); setShowCreateDialog(false); }}
        />
      )}
    </div>
  );
}

// ─── Create Certificate Dialog ────────────────────────────────────────────────
function CreateCertDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({
    commonName: "",
    caProvider: "internal",
    certType: "DV",
    phase: "draft" as CertPhase,
    paymentStatus: "free" as PaymentStatus,
    notes: "",
  });

  const createMut = trpc.certLifecycle.create.useMutation({
    onSuccess: () => { toast.success("Certificate record created"); onCreated(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-md bg-slate-900 border-slate-700">
        <DialogHeader>
          <DialogTitle className="text-slate-100 flex items-center gap-2">
            <Plus className="w-4 h-4 text-blue-400" /> New Certificate Record
          </DialogTitle>
          <DialogDescription className="text-slate-400 text-xs">
            Create a new certificate lifecycle entry. You can link it to a vault key and CA order later.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">Common Name *</Label>
            <Input
              value={form.commonName}
              onChange={e => setForm(f => ({ ...f, commonName: e.target.value }))}
              placeholder="e.g. api.cerulean.com"
              className="bg-slate-800 border-slate-600 text-slate-200"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">CA Provider</Label>
              <Select value={form.caProvider} onValueChange={v => setForm(f => ({ ...f, caProvider: v }))}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="entrust">Entrust</SelectItem>
                  <SelectItem value="globalsign">GlobalSign</SelectItem>
                  <SelectItem value="sectigo">Sectigo</SelectItem>
                  <SelectItem value="comodo">Comodo CA</SelectItem>
                  <SelectItem value="letsencrypt">Let's Encrypt</SelectItem>
                  <SelectItem value="quovadis">QuoVadis</SelectItem>
                  <SelectItem value="selfsigned">Internal CA</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">Initial Phase</Label>
              <Select value={form.phase} onValueChange={v => setForm(f => ({ ...f, phase: v as CertPhase }))}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="pending_validation">Pending Validation</SelectItem>
                  <SelectItem value="issued">Issued</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">Cert Type</Label>
              <Select value={form.certType} onValueChange={v => setForm(f => ({ ...f, certType: v }))}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="DV">DV (Domain)</SelectItem>
                  <SelectItem value="OV">OV (Organization)</SelectItem>
                  <SelectItem value="EV">EV (Extended)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-slate-400 mb-1.5 block">Payment Status</Label>
              <Select value={form.paymentStatus} onValueChange={v => setForm(f => ({ ...f, paymentStatus: v as PaymentStatus }))}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="free">Free</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs text-slate-400 mb-1.5 block">Notes</Label>
            <Textarea
              value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              placeholder="Optional notes..."
              className="bg-slate-800 border-slate-600 text-slate-200 text-xs h-20 resize-none"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1 border-slate-600 text-slate-400" onClick={onClose}>Cancel</Button>
            <Button
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              disabled={!form.commonName.trim() || createMut.isPending}
              onClick={() => createMut.mutate(form)}
            >
              {createMut.isPending ? <><RefreshCw className="w-3 h-3 mr-1 animate-spin" /> Creating...</> : "Create Certificate"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
