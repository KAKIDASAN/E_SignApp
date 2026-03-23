/**
 * Inspect Signature / Inspect Document — Signature Audit Viewer
 * Provides a deep inspection view for signed documents with 7 sections:
 * 1. Document Summary   4. Signer Message/Comment
 * 2. Signers List       5. Rejection Details
 * 3. Signer Details     6. RFC 3161 Timestamp
 *                       7. Signature Integrity
 */
import { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import {
  CheckCircle2, XCircle, AlertTriangle, Upload, FileText,
  ChevronDown, ChevronRight, Shield, Clock, Hash, User,
  Building2, Mail, Calendar, Key, Fingerprint, Link2,
  AlertCircle, Info, Lock, Unlock, FileCheck, Search
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { trpc } from "@/lib/trpc";
import type { InspectionReport, InspectionSigner, SignerStatus } from "../../../server/signatureInspectionService";

// ── Status helpers ────────────────────────────────────────────────────────────

function StatusIcon({ status, size = 18 }: { status: SignerStatus; size?: number }) {
  if (status === "valid") return <CheckCircle2 size={size} className="text-green-500" />;
  if (status === "invalid") return <XCircle size={size} className="text-red-500" />;
  return <AlertTriangle size={size} className="text-yellow-500" />;
}

function StatusBadge({ status }: { status: SignerStatus }) {
  if (status === "valid") return <Badge className="bg-green-500/15 text-green-600 border-green-500/30">Valid</Badge>;
  if (status === "invalid") return <Badge className="bg-red-500/15 text-red-600 border-red-500/30">Invalid</Badge>;
  return <Badge className="bg-yellow-500/15 text-yellow-600 border-yellow-500/30">Warning</Badge>;
}

function ChainBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    trusted:     { label: "Trusted",     cls: "bg-green-500/15 text-green-600 border-green-500/30" },
    untrusted:   { label: "Untrusted",   cls: "bg-red-500/15 text-red-600 border-red-500/30" },
    "self-signed": { label: "Self-Signed", cls: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30" },
    expired:     { label: "Expired",     cls: "bg-red-500/15 text-red-600 border-red-500/30" },
    unknown:     { label: "Unknown",     cls: "bg-gray-500/15 text-gray-500 border-gray-500/30" },
  };
  const { label, cls } = map[status] ?? map.unknown;
  return <Badge className={cls}>{label}</Badge>;
}

function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? "bg-green-500" : score >= 50 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-primary/20">
        <div className={`h-full transition-all ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className="text-xs font-mono w-8 text-right">{score}</span>
    </div>
  );
}

function InfoRow({ icon, label, value, mono = false }: {
  icon: React.ReactNode; label: string; value: React.ReactNode; mono?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="mt-0.5 text-muted-foreground shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground mb-0.5">{label}</p>
        <p className={`text-sm break-all ${mono ? "font-mono" : ""}`}>{value ?? <span className="text-muted-foreground italic">—</span>}</p>
      </div>
    </div>
  );
}

// ── Rejection reason labels ───────────────────────────────────────────────────

const REJECTION_LABELS: Record<string, string> = {
  document_modified:   "Document Modified After Signing",
  certificate_expired: "Certificate Expired",
  certificate_revoked: "Certificate Revoked",
  unknown_signer:      "Unknown Signer",
  invalid_timestamp:   "Invalid RFC 3161 Timestamp",
  untrusted_chain:     "Untrusted Certificate Chain",
  other:               "Other Reason",
};

// ── Signer Card ───────────────────────────────────────────────────────────────

function SignerCard({ signer, index }: { signer: InspectionSigner; index: number }) {
  const [expanded, setExpanded] = useState(index === 0);

  const borderColor =
    signer.status === "valid" ? "border-green-500/40" :
    signer.status === "invalid" ? "border-red-500/40" :
    "border-yellow-500/40";

  const bgColor =
    signer.status === "valid" ? "bg-green-500/5" :
    signer.status === "invalid" ? "bg-red-500/5" :
    "bg-yellow-500/5";

  return (
    <div className={`border rounded-lg overflow-hidden ${borderColor}`}>
      {/* Header row — always visible */}
      <button
        className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors ${bgColor}`}
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-center justify-center w-7 h-7 rounded-full bg-muted text-xs font-bold shrink-0">
          {signer.index}
        </div>
        <StatusIcon status={signer.status} size={20} />
        <div className="flex-1 min-w-0">
          <p className="font-medium truncate">{signer.signerCN ?? signer.signerName ?? "Unknown Signer"}</p>
          <p className="text-xs text-muted-foreground truncate">
            {signer.organization ?? "—"} · {signer.signatureType}
            {signer.signingTime ? ` · ${new Date(signer.signingTime).toLocaleString()}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <StatusBadge status={signer.status} />
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-2 space-y-4 border-t border-border/50">
          {/* Score */}
          <div>
            <p className="text-xs text-muted-foreground mb-1">Signature Score</p>
            <ScoreBar score={signer.score} />
          </div>

          {/* Section 3: Certificate Details */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Shield size={12} /> Certificate Details
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 divide-y md:divide-y-0">
              <InfoRow icon={<User size={14} />} label="Subject CN" value={signer.certificate.subjectCN} />
              <InfoRow icon={<Building2 size={14} />} label="Organization (O)" value={signer.certificate.subjectO} />
              <InfoRow icon={<Mail size={14} />} label="Email" value={signer.certificate.email} />
              <InfoRow icon={<Building2 size={14} />} label="Country / State / City"
                value={[signer.certificate.subjectC, signer.certificate.subjectST, signer.certificate.subjectL].filter(Boolean).join(", ") || null} />
              <InfoRow icon={<Link2 size={14} />} label="Issuer" value={signer.certificate.issuerCN} />
              <InfoRow icon={<Building2 size={14} />} label="Issuer Org" value={signer.certificate.issuerO} />
              <InfoRow icon={<Key size={14} />} label="Serial Number" value={signer.certificate.serialNumber} mono />
              <InfoRow icon={<Fingerprint size={14} />} label="SHA-256 Thumbprint" value={signer.certificate.thumbprint} mono />
              <InfoRow icon={<Calendar size={14} />} label="Valid From"
                value={signer.certificate.validFrom ? new Date(signer.certificate.validFrom).toLocaleString() : null} />
              <InfoRow icon={<Calendar size={14} />} label="Valid Until"
                value={signer.certificate.validTo ? new Date(signer.certificate.validTo).toLocaleString() : null} />
              <InfoRow icon={<Lock size={14} />} label="Algorithm" value={signer.certificate.sigAlgorithm} />
              <InfoRow icon={<Key size={14} />} label="Key Size" value={signer.certificate.keySize ? `${signer.certificate.keySize} bits` : null} />
            </div>
            <div className="flex items-center gap-2 mt-2">
              <span className="text-xs text-muted-foreground">Chain Status:</span>
              <ChainBadge status={signer.certificate.chainStatus} />
            </div>
          </div>

          <Separator />

          {/* Section 4: Signer Message / Comment */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Info size={12} /> Signing Message &amp; Metadata
            </h4>
            {signer.signingReason || signer.signingLocation || signer.signingContact || signer.customMessage ? (
              <div className="space-y-1">
                {signer.signingReason && <InfoRow icon={<FileText size={14} />} label="Reason" value={signer.signingReason} />}
                {signer.signingLocation && <InfoRow icon={<Building2 size={14} />} label="Location" value={signer.signingLocation} />}
                {signer.signingContact && <InfoRow icon={<Mail size={14} />} label="Contact" value={signer.signingContact} />}
                {signer.customMessage && (
                  <div className="mt-2 p-3 rounded-md bg-muted/40 border border-border/50">
                    <p className="text-xs text-muted-foreground mb-1">Custom Message</p>
                    <p className="text-sm italic">"{signer.customMessage}"</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground italic">No signing message or comment embedded in this signature.</p>
            )}
          </div>

          <Separator />

          {/* Section 5: Rejection Details */}
          {signer.status !== "valid" && signer.rejectionReasons.length > 0 && (
            <>
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-red-500 mb-2 flex items-center gap-1">
                  <AlertCircle size={12} /> Rejection Details
                </h4>
                <div className="space-y-2">
                  {signer.rejectionReasons.map((reason) => (
                    <div key={reason} className="flex items-start gap-2 p-2 rounded-md bg-red-500/10 border border-red-500/20">
                      <XCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
                      <span className="text-sm text-red-700 dark:text-red-400">{REJECTION_LABELS[reason] ?? reason}</span>
                    </div>
                  ))}
                  {signer.rejectionMessage && (
                    <p className="text-xs text-muted-foreground mt-1">{signer.rejectionMessage}</p>
                  )}
                </div>
              </div>
              <Separator />
            </>
          )}

          {/* Section 6: RFC 3161 Timestamp */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Clock size={12} /> RFC 3161 Timestamp
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow icon={<Clock size={14} />} label="Timestamp Present"
                value={signer.timestamp.present
                  ? <span className="text-green-600 flex items-center gap-1"><CheckCircle2 size={14} /> Yes</span>
                  : <span className="text-muted-foreground flex items-center gap-1"><XCircle size={14} /> No</span>} />
              {signer.timestamp.present && (
                <>
                  <InfoRow icon={<Building2 size={14} />} label="Timestamp Authority (TSA)" value={signer.timestamp.tsa} />
                  <InfoRow icon={<Calendar size={14} />} label="Signing Time"
                    value={signer.timestamp.time ? new Date(signer.timestamp.time).toLocaleString() : null} />
                  <InfoRow icon={<Shield size={14} />} label="Timestamp Valid"
                    value={signer.timestamp.valid
                      ? <span className="text-green-600 flex items-center gap-1"><CheckCircle2 size={14} /> Valid</span>
                      : <span className="text-red-600 flex items-center gap-1"><XCircle size={14} /> Invalid</span>} />
                </>
              )}
            </div>
          </div>

          <Separator />

          {/* Section 7: Signature Integrity */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Hash size={12} /> Signature Integrity
            </h4>
            <div className="flex items-start gap-2 p-3 rounded-md border border-border/50 bg-muted/20">
              {signer.integrityValid
                ? <CheckCircle2 size={16} className="text-green-500 mt-0.5 shrink-0" />
                : <XCircle size={16} className="text-red-500 mt-0.5 shrink-0" />}
              <div>
                <p className={`text-sm font-medium ${signer.integrityValid ? "text-green-600" : "text-red-600"}`}>
                  {signer.integrityValid ? "Document Intact — No modifications detected" : "Document Modified — Signature invalid"}
                </p>
                {signer.integrityError && (
                  <p className="text-xs text-muted-foreground mt-0.5">{signer.integrityError}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Upload Drop Zone ──────────────────────────────────────────────────────────

function UploadZone({ onFile }: { onFile: (file: File) => void }) {
  const onDrop = useCallback((accepted: File[]) => {
    if (accepted[0]) onFile(accepted[0]);
  }, [onFile]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "application/pkcs7-signature": [".p7s"],
      "application/pkcs7-mime": [".p7m"],
    },
    maxFiles: 1,
  });

  return (
    <div
      {...getRootProps()}
      className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors
        ${isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30"}`}
    >
      <input {...getInputProps()} />
      <Upload size={36} className="mx-auto mb-3 text-muted-foreground" />
      <p className="font-medium">Drop a signed document here</p>
      <p className="text-sm text-muted-foreground mt-1">or click to browse</p>
      <p className="text-xs text-muted-foreground mt-3">Supports: PDF, DOCX, .p7s, .p7m</p>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function InspectSignature() {
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const inspectMutation = trpc.signing.inspectDocument.useMutation({
    onSuccess: (data) => {
      setReport(data as InspectionReport);
      setError(null);
    },
    onError: (err) => {
      setError(err.message);
    },
  });

  const handleFile = useCallback(async (file: File) => {
    setReport(null);
    setError(null);
    setFileName(file.name);
    const arrayBuffer = await file.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
    inspectMutation.mutate({ fileBase64: base64, fileName: file.name });
  }, [inspectMutation]);

  const overallStatus = report?.overallStatus ?? "valid";
  const overallBg =
    overallStatus === "valid" ? "from-green-500/10 to-transparent" :
    overallStatus === "invalid" ? "from-red-500/10 to-transparent" :
    "from-yellow-500/10 to-transparent";

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <Search size={22} className="text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Signature Audit Viewer</h1>
          <p className="text-sm text-muted-foreground">Deep inspection of digital signatures — OOXML, CAdES, PAdES, XMLDSig/XAdES</p>
        </div>
      </div>

      {/* Upload zone */}
      <Card>
        <CardContent className="pt-5">
          <UploadZone onFile={handleFile} />
        </CardContent>
      </Card>

      {/* Loading state */}
      {inspectMutation.isPending && (
        <Card>
          <CardContent className="py-10 text-center">
            <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-3" />
            <p className="font-medium">Inspecting signatures…</p>
            <p className="text-sm text-muted-foreground mt-1">Parsing certificate chain, verifying integrity, checking timestamps</p>
          </CardContent>
        </Card>
      )}

      {/* Error state */}
      {error && (
        <Card className="border-red-500/40">
          <CardContent className="py-5 flex items-start gap-3">
            <XCircle size={20} className="text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-red-600">Inspection Failed</p>
              <p className="text-sm text-muted-foreground mt-0.5">{error}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Results */}
      {report && (
        <div className="space-y-5">
          {/* Section 1: Document Summary */}
          <Card className={`bg-gradient-to-b ${overallBg}`}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileCheck size={18} />
                Section 1 — Document Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <FileText size={32} className="text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{report.filename}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Inspected {new Date(report.validatedAt).toLocaleString()}</p>
                </div>
                <StatusBadge status={overallStatus} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-lg bg-muted/40 p-3 text-center">
                  <p className="text-2xl font-bold">{report.totalSignatures}</p>
                  <p className="text-xs text-muted-foreground">Total Signatures</p>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-center">
                  <p className="text-2xl font-bold text-green-600">{report.signers.filter(s => s.status === "valid").length}</p>
                  <p className="text-xs text-muted-foreground">Valid</p>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-center">
                  <p className="text-2xl font-bold text-red-600">{report.signers.filter(s => s.status === "invalid").length}</p>
                  <p className="text-xs text-muted-foreground">Invalid</p>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-center">
                  <p className="text-2xl font-bold text-yellow-600">{report.signers.filter(s => s.status === "warning").length}</p>
                  <p className="text-xs text-muted-foreground">Warnings</p>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Overall Confidence Score</span>
                  <span className="font-mono">{report.overallScore}/100</span>
                </div>
                <ScoreBar score={report.overallScore} />
              </div>

              <div className="p-3 rounded-md bg-muted/30 border border-border/50">
                <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1"><Hash size={12} /> SHA-256 Document Hash</p>
                <p className="text-xs font-mono break-all">{report.documentHash}</p>
              </div>

              {report.summary && (
                <p className="text-sm text-muted-foreground">{report.summary}</p>
              )}

              {/* Warnings */}
              {report.warnings.length > 0 && (
                <div className="space-y-1">
                  {report.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2 text-sm text-yellow-700 dark:text-yellow-400">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Errors */}
              {report.errors.length > 0 && (
                <div className="space-y-1">
                  {report.errors.map((e, i) => (
                    <div key={i} className="flex items-start gap-2 text-sm text-red-700 dark:text-red-400">
                      <XCircle size={14} className="shrink-0 mt-0.5" />
                      <span>{e}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Section 2+: Signers List */}
          {report.totalSignatures === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <Unlock size={36} className="mx-auto mb-3 text-muted-foreground" />
                <p className="font-medium">No Digital Signatures Found</p>
                <p className="text-sm text-muted-foreground mt-1">This document has not been digitally signed.</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <User size={18} />
                  Section 2 — Signers ({report.totalSignatures})
                  <span className="text-xs font-normal text-muted-foreground ml-1">Click a signer to expand details</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ScrollArea className="max-h-[600px] pr-2">
                  <div className="space-y-3">
                    {report.signers.map((signer, i) => (
                      <SignerCard key={i} signer={signer} index={i} />
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          )}

          {/* Inspect another document */}
          <div className="flex justify-center">
            <Button
              variant="outline"
              onClick={() => { setReport(null); setError(null); setFileName(""); }}
            >
              <Upload size={16} className="mr-2" />
              Inspect Another Document
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
