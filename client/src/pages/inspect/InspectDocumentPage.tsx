/**
 * SignatureInspectionModule — Inspect Document Page
 * Route: /inspect/document
 *
 * ADD-ON MODULE: Does NOT modify any existing pages or routes.
 * Document-centric view: overall hash, status, signer summary table,
 * then expandable per-signer detail panels.
 */
import { useState, useCallback, useRef } from "react";
import { useDropzone } from "react-dropzone";
import { Link } from "wouter";
import {
  FileSearch, Upload, CheckCircle2, XCircle, AlertTriangle,
  ChevronDown, ChevronRight, Clock, Hash, Award, Fingerprint,
  ArrowLeft, Copy, Check, Info, Lock, Shield, Globe, Calendar,
  Users, FileText, Layers,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

type SignerStatus = "valid" | "invalid" | "warning";

interface InspectionCert {
  subjectCN: string | null; subjectO: string | null; subjectOU: string | null;
  subjectC: string | null; issuerCN: string | null; issuerO: string | null;
  serial: string | null; validFrom: string | null; validTo: string | null;
  thumbprint: string | null; chainStatus: string; sigAlgorithm: string | null;
  keySize: number | null; keyUsage: string[]; extKeyUsage: string[];
  email: string | null;
}
interface InspectionTimestamp {
  present: boolean; tsa: string | null; time: string | null;
  valid: boolean; hashAlgorithm: string | null;
}
interface InspectionSignature {
  index: number; name: string; organization: string | null; email: string | null;
  signingTime: string | null; status: SignerStatus; signatureType: string;
  message: string | null; signingReason: string | null; signingLocation: string | null;
  rejectionReasons: string[]; rejectionMessage: string | null;
  integrityValid: boolean; score: number;
  certificate: InspectionCert; timestamp: InspectionTimestamp;
}
interface InspectionReport {
  documentHash: string; overallStatus: SignerStatus; totalSignatures: number;
  overallScore: number; summary: string; validatedAt: string; filename: string;
  warnings: string[]; errors: string[];
  signatures: InspectionSignature[];
}

function statusColor(s: SignerStatus) {
  if (s === "valid")   return "text-emerald-400";
  if (s === "invalid") return "text-red-400";
  return "text-yellow-400";
}
function statusBgBorder(s: SignerStatus) {
  if (s === "valid")   return "bg-emerald-950/40 border-emerald-700/40";
  if (s === "invalid") return "bg-red-950/40 border-red-700/40";
  return "bg-yellow-950/40 border-yellow-700/40";
}
function statusIcon(s: SignerStatus, cls = "w-4 h-4") {
  if (s === "valid")   return <CheckCircle2 className={`${cls} text-emerald-400`} />;
  if (s === "invalid") return <XCircle className={`${cls} text-red-400`} />;
  return <AlertTriangle className={`${cls} text-yellow-400`} />;
}
function fmt(v: string | null | undefined) { return v ?? "—"; }
function fmtDate(v: string | null | undefined) {
  if (!v) return "—";
  try { return new Date(v).toLocaleString(); } catch { return v; }
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button onClick={() => { navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
      className="ml-1 text-slate-500 hover:text-slate-300 transition-colors">
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

function Row({ label, value, mono = false, copy = false }: { label: string; value: string; mono?: boolean; copy?: boolean }) {
  return (
    <div className="flex items-start gap-2 text-xs py-1 border-b border-slate-800/60 last:border-0">
      <span className="text-slate-500 w-28 shrink-0">{label}</span>
      <span className={`text-slate-200 break-all flex-1 ${mono ? "font-mono" : ""}`}>{value}</span>
      {copy && value !== "—" && <CopyButton value={value} />}
    </div>
  );
}

function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? "bg-emerald-500" : score >= 50 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, score)}%` }} />
      </div>
      <span className="text-xs text-slate-500">{score}/100</span>
    </div>
  );
}

function SignerRow({ sig }: { sig: InspectionSignature }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-xl border ${statusBgBorder(sig.status)} overflow-hidden`}>
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-white/5 transition-colors"
      >
        <span className="text-slate-500 text-xs w-5 shrink-0">#{sig.index}</span>
        {statusIcon(sig.status, "w-4 h-4 shrink-0")}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white truncate">{sig.name}</p>
          <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
            {sig.organization && <span>{sig.organization}</span>}
            {sig.signingTime && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{fmtDate(sig.signingTime)}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge className={`text-xs ${sig.status === "valid" ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/30" : sig.status === "invalid" ? "bg-red-600/20 text-red-300 border-red-500/30" : "bg-yellow-600/20 text-yellow-300 border-yellow-500/30"}`}>
            {sig.status.toUpperCase()}
          </Badge>
          {open ? <ChevronDown className="w-4 h-4 text-slate-500" /> : <ChevronRight className="w-4 h-4 text-slate-500" />}
        </div>
      </button>

      {open && (
        <div className="border-t border-slate-700/40 p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Certificate */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-violet-400" /> Certificate
            </p>
            <Row label="Common Name" value={fmt(sig.certificate.subjectCN)} />
            <Row label="Organization" value={fmt(sig.certificate.subjectO)} />
            <Row label="Org Unit" value={fmt(sig.certificate.subjectOU)} />
            <Row label="Country" value={fmt(sig.certificate.subjectC)} />
            <Row label="Email" value={fmt(sig.certificate.email)} />
            <Row label="Issuer CN" value={fmt(sig.certificate.issuerCN)} />
            <Row label="Serial" value={fmt(sig.certificate.serial)} mono copy />
            <Row label="Valid From" value={fmtDate(sig.certificate.validFrom)} />
            <Row label="Valid Until" value={fmtDate(sig.certificate.validTo)} />
            <Row label="Algorithm" value={fmt(sig.certificate.sigAlgorithm)} />
            <Row label="Key Size" value={sig.certificate.keySize ? `${sig.certificate.keySize} bit` : "—"} />
            <Row label="Thumbprint" value={fmt(sig.certificate.thumbprint)} mono copy />
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-slate-500 w-28">Chain Trust</span>
              <Badge className={`text-xs ${sig.certificate.chainStatus === "trusted" ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/30" : sig.certificate.chainStatus === "self-signed" ? "bg-yellow-600/20 text-yellow-300 border-yellow-500/30" : "bg-red-600/20 text-red-300 border-red-500/30"}`}>
                {sig.certificate.chainStatus}
              </Badge>
            </div>
          </div>

          {/* Timestamp + Integrity + Message */}
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-yellow-400" /> RFC 3161 Timestamp
              </p>
              <Row label="Present" value={sig.timestamp.present ? "Yes" : "No"} />
              {sig.timestamp.present && <>
                <Row label="Valid" value={sig.timestamp.valid ? "Yes" : "No"} />
                <Row label="TSA" value={fmt(sig.timestamp.tsa)} />
                <Row label="Time" value={fmtDate(sig.timestamp.time)} />
                <Row label="Hash Alg." value={fmt(sig.timestamp.hashAlgorithm)} />
              </>}
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <Fingerprint className="w-3.5 h-3.5 text-violet-400" /> Integrity
              </p>
              <div className={`flex items-center gap-2 text-xs rounded-lg px-3 py-2 border ${sig.integrityValid ? "text-emerald-300 bg-emerald-950/20 border-emerald-700/30" : "text-red-300 bg-red-950/20 border-red-700/30"}`}>
                {sig.integrityValid
                  ? <><CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" /> Document not modified after signing.</>
                  : <><XCircle className="w-3.5 h-3.5 shrink-0 text-red-400" /> Document may have been modified.</>
                }
              </div>
            </div>

            {(sig.signingReason || sig.message || sig.signingLocation) && (
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-blue-400" /> Signing Context
                </p>
                {sig.signingReason && <Row label="Reason" value={sig.signingReason} />}
                {sig.signingLocation && <Row label="Location" value={sig.signingLocation} />}
                {sig.message && <Row label="Message" value={sig.message} />}
              </div>
            )}

            {sig.rejectionReasons.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-red-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <XCircle className="w-3.5 h-3.5" /> Rejection Reasons
                </p>
                {sig.rejectionReasons.map((r) => (
                  <div key={r} className="flex items-center gap-2 text-xs text-red-300 bg-red-950/20 border border-red-700/30 rounded-lg px-3 py-1.5 mb-1">
                    <XCircle className="w-3 h-3 shrink-0 text-red-400" />
                    {r.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function InspectDocumentPage() {
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [fileName, setFileName] = useState("");

  const inspectMutation = trpc.signing.inspectModule.useMutation({
    onSuccess: (data) => setReport(data as InspectionReport),
    onError: (e) => toast.error(`Inspection failed: ${e.message}`),
  });

  const onDrop = useCallback((accepted: File[]) => {
    const file = accepted[0];
    if (!file) return;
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
        <span className="text-slate-300">Inspect Document</span>
      </div>

      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
          <FileSearch className="w-4.5 h-4.5 text-blue-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Inspect Document</h1>
          <p className="text-slate-400 text-xs">Document-centric signature audit — hash, status, all signers at a glance</p>
        </div>
        <Badge className="ml-auto bg-blue-600/20 text-blue-300 border-blue-500/30 text-xs">SignatureInspectionModule</Badge>
      </div>

      {/* Drop zone */}
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
          isDragActive ? "border-blue-500 bg-blue-950/20" : "border-slate-700 hover:border-slate-500 bg-slate-900/40"
        }`}
      >
        <input {...getInputProps()} />
        {loading ? (
          <div className="space-y-2">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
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
          {/* Document overview card */}
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-slate-300 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-400" /> Document Overview
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-slate-800/60 rounded-xl p-3 space-y-1">
                  <p className="text-xs text-slate-500">Overall Status</p>
                  <div className={`flex items-center gap-1.5 font-semibold text-sm ${statusColor(report.overallStatus)}`}>
                    {statusIcon(report.overallStatus, "w-4 h-4")}
                    {report.overallStatus.toUpperCase()}
                  </div>
                </div>
                <div className="bg-slate-800/60 rounded-xl p-3 space-y-1">
                  <p className="text-xs text-slate-500">Signers</p>
                  <div className="flex items-center gap-1.5 text-white font-semibold text-sm">
                    <Users className="w-4 h-4 text-blue-400" />
                    {report.totalSignatures}
                  </div>
                </div>
                <div className="bg-slate-800/60 rounded-xl p-3 space-y-1">
                  <p className="text-xs text-slate-500">Score</p>
                  <p className={`font-semibold text-sm ${report.overallScore >= 80 ? "text-emerald-400" : report.overallScore >= 50 ? "text-yellow-400" : "text-red-400"}`}>
                    {report.overallScore}/100
                  </p>
                </div>
                <div className="bg-slate-800/60 rounded-xl p-3 space-y-1">
                  <p className="text-xs text-slate-500">Validated</p>
                  <p className="text-slate-300 text-xs">{fmtDate(report.validatedAt)}</p>
                </div>
              </div>

              <ScoreBar score={report.overallScore} />

              <div className="space-y-1">
                <p className="text-xs text-slate-500 flex items-center gap-1.5"><Hash className="w-3 h-3" /> Document Hash (SHA-256)</p>
                <div className="flex items-center gap-2 bg-slate-800/60 rounded-lg px-3 py-2">
                  <code className="text-xs text-emerald-300 font-mono break-all flex-1">{report.documentHash}</code>
                  <CopyButton value={report.documentHash} />
                </div>
              </div>

              <p className="text-xs text-slate-400">{report.summary}</p>

              {report.warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-yellow-400 bg-yellow-950/20 border border-yellow-700/30 rounded-lg px-3 py-1.5">
                  <AlertTriangle className="w-3 h-3 shrink-0" /> {w}
                </div>
              ))}
              {report.errors.map((e, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-red-400 bg-red-950/20 border border-red-700/30 rounded-lg px-3 py-1.5">
                  <XCircle className="w-3 h-3 shrink-0" /> {e}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Signer list */}
          {report.signatures.length === 0 ? (
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 text-center space-y-2">
              <Info className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-slate-400 text-sm">No digital signatures found in this document.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-400" />
                Signers ({report.signatures.length}) — click to expand
              </h2>
              {report.signatures.map((sig) => (
                <SignerRow key={sig.index} sig={sig} />
              ))}
            </div>
          )}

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

      <div className="flex items-center gap-2 text-xs text-slate-600 border-t border-slate-800 pt-4">
        <Lock className="w-3 h-3" />
        Read-only inspection. No private keys are accessed. Documents are not modified or stored.
      </div>
    </div>
  );
}
