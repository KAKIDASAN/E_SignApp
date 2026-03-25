/**
 * SignatureInspectionModule — Inspect Signature Page
 * Route: /inspect/signature
 *
 * ADD-ON MODULE: Does NOT modify any existing pages or routes.
 * Full multi-signer audit viewer with 7 sections per signer:
 *   1. Document Summary
 *   2. Signer List (ordered timeline)
 *   3. Certificate Details (X.509)
 *   4. Signer Message / Comment
 *   5. Rejection Details
 *   6. RFC 3161 Timestamp
 *   7. Signature Integrity
 */
import { useState, useCallback, useRef } from "react";
import { useDropzone } from "react-dropzone";
import { Link } from "wouter";
import {
  Microscope, Upload, FileText, CheckCircle2, XCircle, AlertTriangle,
  ChevronDown, ChevronRight, Shield, Clock, Hash, Award, MessageSquare,
  AlertOctagon, Fingerprint, ArrowLeft, Copy, Check, Info, Lock,
  Building2, Globe, Calendar, Key, Layers,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

// ── Types (mirrors InspectionReport from server) ─────────────────────────────
type SignerStatus = "valid" | "invalid" | "warning";
interface InspectionCert {
  subject: string; subjectCN: string | null; subjectO: string | null;
  subjectOU: string | null; subjectC: string | null; subjectST: string | null;
  subjectL: string | null; issuer: string; issuerCN: string | null;
  issuerO: string | null; serial: string | null; validFrom: string | null;
  validTo: string | null; thumbprint: string | null;
  chainStatus: "trusted" | "untrusted" | "self-signed" | "expired" | "unknown";
  keyUsage: string[]; extKeyUsage: string[]; sigAlgorithm: string | null;
  keySize: number | null; email: string | null;
}
interface InspectionTimestamp {
  present: boolean; tsa: string | null; time: string | null;
  valid: boolean; hashAlgorithm: string | null;
}
interface InspectionSignature {
  index: number; name: string; organization: string | null; email: string | null;
  signingTime: string | null; status: SignerStatus; signatureType: string;
  message: string | null; signingReason: string | null; signingLocation: string | null;
  signingContact: string | null; rejectionReason: string | null;
  rejectionReasons: string[]; rejectionMessage: string | null;
  integrityValid: boolean; integrityError: string | null; score: number;
  certificate: InspectionCert; timestamp: InspectionTimestamp;
}
interface InspectionReport {
  documentHash: string; overallStatus: SignerStatus; totalSignatures: number;
  overallScore: number; summary: string; validatedAt: string; filename: string;
  warnings: string[]; errors: string[];
  signatures: InspectionSignature[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function statusColor(s: SignerStatus) {
  if (s === "valid")   return "text-emerald-400";
  if (s === "invalid") return "text-red-400";
  return "text-yellow-400";
}
function statusBg(s: SignerStatus) {
  if (s === "valid")   return "bg-emerald-950/40 border-emerald-700/40";
  if (s === "invalid") return "bg-red-950/40 border-red-700/40";
  return "bg-yellow-950/40 border-yellow-700/40";
}
function statusIcon(s: SignerStatus, cls = "w-4 h-4") {
  if (s === "valid")   return <CheckCircle2 className={`${cls} text-emerald-400`} />;
  if (s === "invalid") return <XCircle className={`${cls} text-red-400`} />;
  return <AlertTriangle className={`${cls} text-yellow-400`} />;
}
function chainBadge(c: string) {
  const map: Record<string, string> = {
    trusted: "bg-emerald-600/20 text-emerald-300 border-emerald-500/30",
    untrusted: "bg-red-600/20 text-red-300 border-red-500/30",
    "self-signed": "bg-yellow-600/20 text-yellow-300 border-yellow-500/30",
    expired: "bg-red-600/20 text-red-300 border-red-500/30",
    unknown: "bg-slate-600/20 text-slate-300 border-slate-500/30",
  };
  return map[c] ?? map.unknown;
}
function fmt(v: string | null | undefined) { return v ?? "—"; }
function fmtDate(v: string | null | undefined) {
  if (!v) return "—";
  try { return new Date(v).toLocaleString(); } catch { return v; }
}

// ── CopyButton ────────────────────────────────────────────────────────────────
function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button onClick={() => { navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
      className="ml-1 text-slate-500 hover:text-slate-300 transition-colors">
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

// ── Row helper ────────────────────────────────────────────────────────────────
function Row({ label, value, mono = false, copy = false }: { label: string; value: string; mono?: boolean; copy?: boolean }) {
  return (
    <div className="flex items-start gap-2 text-xs py-1 border-b border-slate-800/60 last:border-0">
      <span className="text-slate-500 w-28 shrink-0">{label}</span>
      <span className={`text-slate-200 break-all flex-1 ${mono ? "font-mono" : ""}`}>{value}</span>
      {copy && value !== "—" && <CopyButton value={value} />}
    </div>
  );
}

// ── SignerCard ────────────────────────────────────────────────────────────────
function SignerCard({ sig, defaultOpen }: { sig: InspectionSignature; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const [tab, setTab] = useState<"cert" | "ts" | "msg" | "reject" | "integrity">("cert");

  const tabs = [
    { id: "cert" as const,      label: "Certificate",  icon: Award },
    { id: "ts" as const,        label: "Timestamp",    icon: Clock },
    { id: "msg" as const,       label: "Message",      icon: MessageSquare },
    { id: "reject" as const,    label: "Rejection",    icon: AlertOctagon },
    { id: "integrity" as const, label: "Integrity",    icon: Fingerprint },
  ];

  return (
    <div className={`rounded-xl border ${statusBg(sig.status)} overflow-hidden`}>
      {/* Card header — always visible */}
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-white/5 transition-colors"
      >
        <span className="text-slate-500 text-xs w-5 shrink-0">#{sig.index}</span>
        {statusIcon(sig.status)}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white truncate">{sig.name}</p>
          <p className="text-xs text-slate-400 truncate">{fmt(sig.organization)} {sig.email ? `· ${sig.email}` : ""}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge className={`text-xs ${sig.status === "valid" ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/30" : sig.status === "invalid" ? "bg-red-600/20 text-red-300 border-red-500/30" : "bg-yellow-600/20 text-yellow-300 border-yellow-500/30"}`}>
            {sig.status.toUpperCase()}
          </Badge>
          <Badge className="bg-slate-700/40 text-slate-400 border-slate-600/30 text-xs">{sig.signatureType}</Badge>
          {open ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
        </div>
      </button>

      {/* Signing time quick-info */}
      {!open && sig.signingTime && (
        <div className="px-4 pb-2 text-xs text-slate-500 flex items-center gap-1.5">
          <Clock className="w-3 h-3" /> Signed: {fmtDate(sig.signingTime)}
        </div>
      )}

      {/* Expanded detail */}
      {open && (
        <div className="border-t border-slate-700/40">
          {/* Tab bar */}
          <div className="flex gap-0 border-b border-slate-700/40 bg-slate-900/40 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors ${
                  tab === t.id ? "text-white border-b-2 border-violet-500 bg-violet-600/10" : "text-slate-500 hover:text-slate-300"
                }`}
              >
                <t.icon className="w-3 h-3" /> {t.label}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-1">
            {/* Section 3: Certificate */}
            {tab === "cert" && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-violet-400" /> X.509 Certificate Details
                </p>
                <Row label="Common Name" value={fmt(sig.certificate.subjectCN)} />
                <Row label="Organization" value={fmt(sig.certificate.subjectO)} />
                <Row label="Org Unit" value={fmt(sig.certificate.subjectOU)} />
                <Row label="Country" value={fmt(sig.certificate.subjectC)} />
                <Row label="State" value={fmt(sig.certificate.subjectST)} />
                <Row label="Locality" value={fmt(sig.certificate.subjectL)} />
                <Row label="Email" value={fmt(sig.certificate.email)} />
                <Row label="Issuer CN" value={fmt(sig.certificate.issuerCN)} />
                <Row label="Issuer Org" value={fmt(sig.certificate.issuerO)} />
                <Row label="Serial" value={fmt(sig.certificate.serial)} mono copy />
                <Row label="Valid From" value={fmtDate(sig.certificate.validFrom)} />
                <Row label="Valid Until" value={fmtDate(sig.certificate.validTo)} />
                <Row label="Thumbprint" value={fmt(sig.certificate.thumbprint)} mono copy />
                <Row label="Algorithm" value={fmt(sig.certificate.sigAlgorithm)} />
                <Row label="Key Size" value={sig.certificate.keySize ? `${sig.certificate.keySize} bit` : "—"} />
                {sig.certificate.keyUsage.length > 0 && (
                  <Row label="Key Usage" value={sig.certificate.keyUsage.join(", ")} />
                )}
                {sig.certificate.extKeyUsage.length > 0 && (
                  <Row label="Ext Key Usage" value={sig.certificate.extKeyUsage.join(", ")} />
                )}
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-slate-500 w-28">Chain Trust</span>
                  <Badge className={`text-xs ${chainBadge(sig.certificate.chainStatus)}`}>
                    {sig.certificate.chainStatus}
                  </Badge>
                </div>
              </div>
            )}

            {/* Section 6: Timestamp */}
            {tab === "ts" && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-yellow-400" /> RFC 3161 Timestamp
                </p>
                <Row label="Present" value={sig.timestamp.present ? "Yes" : "No"} />
                <Row label="Valid" value={sig.timestamp.present ? (sig.timestamp.valid ? "Yes" : "No") : "N/A"} />
                <Row label="TSA Authority" value={fmt(sig.timestamp.tsa)} />
                <Row label="Signing Time" value={fmtDate(sig.timestamp.time)} />
                <Row label="Hash Algorithm" value={fmt(sig.timestamp.hashAlgorithm)} />
                {!sig.timestamp.present && (
                  <div className="mt-2 flex items-center gap-2 text-xs text-yellow-400 bg-yellow-950/20 border border-yellow-700/30 rounded-lg px-3 py-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    No RFC 3161 timestamp. Signature time cannot be independently verified.
                  </div>
                )}
              </div>
            )}

            {/* Section 4: Message */}
            {tab === "msg" && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-blue-400" /> Signer Message & Comment
                </p>
                <Row label="Signing Reason" value={fmt(sig.signingReason)} />
                <Row label="Location" value={fmt(sig.signingLocation)} />
                <Row label="Contact" value={fmt(sig.signingContact)} />
                <Row label="Custom Message" value={fmt(sig.message)} />
                {!sig.signingReason && !sig.message && (
                  <div className="mt-2 text-xs text-slate-500 italic">No signing message or comment embedded in this signature.</div>
                )}
              </div>
            )}

            {/* Section 5: Rejection */}
            {tab === "reject" && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <AlertOctagon className="w-3.5 h-3.5 text-red-400" /> Rejection Details
                </p>
                {sig.rejectionReasons.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-950/20 border border-emerald-700/30 rounded-lg px-3 py-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> No rejection reasons detected.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sig.rejectionReasons.map((r) => (
                      <div key={r} className="flex items-center gap-2 text-xs text-red-300 bg-red-950/20 border border-red-700/30 rounded-lg px-3 py-2">
                        <XCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
                        {r.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                      </div>
                    ))}
                    {sig.rejectionMessage && (
                      <p className="text-xs text-slate-400 mt-1">{sig.rejectionMessage}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Section 7: Integrity */}
            {tab === "integrity" && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <Fingerprint className="w-3.5 h-3.5 text-violet-400" /> Signature Integrity
                </p>
                <div className={`flex items-center gap-2 text-xs rounded-lg px-3 py-2 border ${
                  sig.integrityValid
                    ? "text-emerald-300 bg-emerald-950/20 border-emerald-700/30"
                    : "text-red-300 bg-red-950/20 border-red-700/30"
                }`}>
                  {sig.integrityValid
                    ? <><CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" /> Integrity check passed — document not modified after signing.</>
                    : <><XCircle className="w-3.5 h-3.5 shrink-0 text-red-400" /> Integrity check FAILED — document may have been modified after signing.</>
                  }
                </div>
                {sig.integrityError && (
                  <p className="text-xs text-red-400 mt-1">{sig.integrityError}</p>
                )}
                <Row label="Score" value={`${sig.score}/100`} />
                <Row label="Signing Time" value={fmtDate(sig.signingTime)} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── ScoreBar ──────────────────────────────────────────────────────────────────
function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? "bg-emerald-500" : score >= 50 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(100, score)}%` }} />
      </div>
      <span className="text-xs text-slate-400 w-10 text-right">{score}/100</span>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function InspectSignaturePage() {
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [fileName, setFileName] = useState("");
  const fileRef = useRef<File | null>(null);

  const inspectMutation = trpc.signing.inspectModule.useMutation({
    onSuccess: (data) => setReport(data as InspectionReport),
    onError: (e) => toast.error(`Inspection failed: ${e.message}`),
  });

  const onDrop = useCallback((accepted: File[]) => {
    const file = accepted[0];
    if (!file) return;
    fileRef.current = file;
    setFileName(file.name);
    setReport(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const b64 = (e.target?.result as string).split(",")[1];
      inspectMutation.mutate({ fileBase64: b64, fileName: file.name });
    };
    reader.readAsDataURL(file);
  }, [inspectMutation]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "application/pdf": [".pdf"],
      "application/xml": [".xml"],
      "text/xml": [".xml"],
      "application/pkcs7-signature": [".p7s"],
      "application/pkcs7-mime": [".p7m"],
    },
    maxFiles: 1,
    maxSize: 50 * 1024 * 1024,
  });

  const loading = inspectMutation.isPending;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/inspect" className="hover:text-slate-300 flex items-center gap-1"><ArrowLeft className="w-3 h-3" /> Inspect Hub</Link>
        <span>/</span>
        <span className="text-slate-300">Inspect Signature</span>
      </div>

      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
          <Microscope className="w-4.5 h-4.5 text-violet-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Inspect Signature</h1>
          <p className="text-slate-400 text-xs">Deep per-signer audit — certificate, timestamp, rejection, integrity</p>
        </div>
        <Badge className="ml-auto bg-violet-600/20 text-violet-300 border-violet-500/30 text-xs">SignatureInspectionModule</Badge>
      </div>

      {/* Drop zone */}
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
          isDragActive
            ? "border-violet-500 bg-violet-950/20"
            : "border-slate-700 hover:border-slate-500 bg-slate-900/40"
        }`}
      >
        <input {...getInputProps()} />
        {loading ? (
          <div className="space-y-2">
            <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-slate-400 text-sm">Inspecting {fileName}…</p>
          </div>
        ) : (
          <div className="space-y-2">
            <Upload className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-slate-300 text-sm font-medium">
              {isDragActive ? "Drop to inspect" : "Drop a signed document here, or click to browse"}
            </p>
            <p className="text-slate-500 text-xs">Supports: .docx, .pdf, .xml, .p7s, .p7m — max 50 MB</p>
          </div>
        )}
      </div>

      {/* Results */}
      {report && (
        <div className="space-y-6">
          {/* Section 1: Document Summary */}
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-slate-300 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-400" /> Document Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3 flex-wrap">
                <Badge className={`text-sm px-3 py-1 ${report.overallStatus === "valid" ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/30" : report.overallStatus === "invalid" ? "bg-red-600/20 text-red-300 border-red-500/30" : "bg-yellow-600/20 text-yellow-300 border-yellow-500/30"}`}>
                  {statusIcon(report.overallStatus, "w-3.5 h-3.5 inline mr-1")}
                  {report.overallStatus.toUpperCase()}
                </Badge>
                <span className="text-slate-300 text-sm font-medium">{report.filename}</span>
                <Badge className="bg-slate-700/40 text-slate-400 border-slate-600/30 text-xs">
                  {report.totalSignatures} signer{report.totalSignatures !== 1 ? "s" : ""}
                </Badge>
              </div>
              <ScoreBar score={report.overallScore} />
              <p className="text-xs text-slate-400">{report.summary}</p>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Hash className="w-3 h-3" />
                <span className="font-mono break-all">{report.documentHash}</span>
                <CopyButton value={report.documentHash} />
              </div>
              <p className="text-xs text-slate-600">Validated: {fmtDate(report.validatedAt)}</p>
              {report.warnings.length > 0 && (
                <div className="space-y-1">
                  {report.warnings.map((w, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-yellow-400 bg-yellow-950/20 border border-yellow-700/30 rounded-lg px-3 py-1.5">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> {w}
                    </div>
                  ))}
                </div>
              )}
              {report.errors.length > 0 && (
                <div className="space-y-1">
                  {report.errors.map((e, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-red-400 bg-red-950/20 border border-red-700/30 rounded-lg px-3 py-1.5">
                      <XCircle className="w-3 h-3 shrink-0" /> {e}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Section 2+: Signer list */}
          {report.signatures.length === 0 ? (
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 text-center space-y-2">
              <Info className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-slate-400 text-sm">No digital signatures found in this document.</p>
              <p className="text-slate-600 text-xs">The file may be unsigned or use an unsupported signature format.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-400" />
                Signers ({report.signatures.length}) — click to expand
              </h2>
              {report.signatures.map((sig, i) => (
                <SignerCard key={sig.index} sig={sig} defaultOpen={i === 0} />
              ))}
            </div>
          )}

          {/* Inspect another */}
          <div className="flex justify-center pt-2">
            <Button
              variant="outline"
              className="bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
              onClick={() => { setReport(null); setFileName(""); }}
            >
              <Upload className="w-4 h-4 mr-2" /> Inspect Another Document
            </Button>
          </div>
        </div>
      )}

      {/* Security notice */}
      <div className="flex items-center gap-2 text-xs text-slate-600 border-t border-slate-800 pt-4">
        <Lock className="w-3 h-3" />
        Read-only inspection. No private keys are accessed. Documents are not modified or stored.
      </div>
    </div>
  );
}
