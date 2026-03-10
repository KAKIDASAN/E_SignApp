import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import {
  Shield, CheckCircle2, XCircle, AlertTriangle, Clock, Lock,
  FileText, Award, ChevronRight, ArrowLeft, User, Building2,
  Calendar, Hash, Key, Fingerprint, Globe, Download
} from "lucide-react";
import { useLocation, useParams } from "wouter";

type OcspStatus = "good" | "revoked" | "unknown" | "error";

function ScoreRing({ score }: { score: number }) {
  const radius = 45;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 80 ? "#22c55e" : score >= 60 ? "#f59e0b" : "#ef4444";

  return (
    <div className="relative w-28 h-28 flex items-center justify-center">
      <svg className="w-28 h-28 -rotate-90" viewBox="0 0 110 110">
        <circle cx="55" cy="55" r={radius} fill="none" stroke="currentColor" strokeWidth="9" className="text-border" />
        <circle
          cx="55" cy="55" r={radius} fill="none"
          stroke={color} strokeWidth="9"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 1.2s ease-out" }}
        />
      </svg>
      <div className="absolute text-center">
        <span className="text-2xl font-bold text-foreground">{score}</span>
        <span className="block text-xs text-muted-foreground">/100</span>
      </div>
    </div>
  );
}

function OcspBadge({ status }: { status: OcspStatus }) {
  const map: Record<OcspStatus, { cls: string; label: string }> = {
    good: { cls: "badge-good", label: "Good" },
    revoked: { cls: "badge-revoked", label: "Revoked" },
    unknown: { cls: "badge-unknown", label: "Unknown" },
    error: { cls: "badge-warning", label: "Error" },
  };
  const { cls, label } = map[status] ?? map.unknown;
  return <span className={`${cls} px-2 py-0.5 rounded-full text-xs font-medium`}>{label}</span>;
}

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border last:border-0">
      <Icon className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
      <span className="text-xs text-muted-foreground w-32 flex-shrink-0">{label}</span>
      <span className="text-xs text-foreground font-mono break-all">{value ?? "—"}</span>
    </div>
  );
}

export default function ValidationReport() {
  const params = useParams<{ documentId: string }>();
  const [, navigate] = useLocation();
  const documentId = parseInt(params.documentId ?? "0", 10);

  const { data, isLoading, error } = trpc.validation.getReport.useQuery(
    { documentId },
    { enabled: documentId > 0 }
  );

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="p-6 space-y-4">
          <div className="h-8 w-64 bg-muted rounded animate-pulse" />
          <div className="h-48 bg-muted rounded-xl animate-pulse" />
          <div className="h-64 bg-muted rounded-xl animate-pulse" />
        </div>
      </DashboardLayout>
    );
  }

  if (error || !data) {
    return (
      <DashboardLayout>
        <div className="p-6 text-center py-20">
          <XCircle className="w-12 h-12 text-red-400 mx-auto mb-3" />
          <p className="text-foreground font-semibold">Report not found</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate("/validations")}>
            Back to Validations
          </Button>
        </div>
      </DashboardLayout>
    );
  }

  const { document: doc, result, signatures } = data;
  const rawReport = result.rawReport as Record<string, unknown> | null;
  const warnings = (rawReport?.warnings as string[]) ?? [];
  const errors = (rawReport?.errors as string[]) ?? [];

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6 max-w-5xl mx-auto">
        {/* Back + header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/validations")} className="gap-1 text-muted-foreground">
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Validation Report</h1>
            <p className="text-sm text-muted-foreground mt-1 font-mono">{doc?.filename ?? `Document #${documentId}`}</p>
          </div>
          <div className="text-xs text-muted-foreground text-right">
            <p>Validated: {new Date(result.validatedAt).toLocaleString()}</p>
            <p>Signatures: {result.signerCount}</p>
          </div>
        </div>

        {/* Overall result card */}
        <Card className={`border-2 ${result.isValid ? "border-emerald-500/30 bg-emerald-500/5" : "border-red-500/30 bg-red-500/5"}`}>
          <CardContent className="p-6">
            <div className="flex items-center gap-6">
              <ScoreRing score={result.overallScore} />
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  {result.isValid ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  ) : (
                    <XCircle className="w-6 h-6 text-red-400" />
                  )}
                  <h2 className={`text-xl font-bold ${result.isValid ? "text-emerald-400" : "text-red-400"}`}>
                    {result.isValid ? "Signature Valid" : "Signature Invalid or Untrusted"}
                  </h2>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-xl">
                  {result.summary}
                </p>

                {/* Quick status grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                  {[
                    {
                      label: "Integrity",
                      ok: result.integrityValid,
                      icon: Shield,
                    },
                    {
                      label: "Certificate",
                      ok: result.certTrusted,
                      icon: Award,
                    },
                    {
                      label: "OCSP",
                      ok: result.ocspStatus === "good",
                      icon: Lock,
                    },
                    {
                      label: "Timestamp",
                      ok: result.timestampPresent,
                      icon: Clock,
                    },
                  ].map((item) => (
                    <div key={item.label} className={`p-3 rounded-lg border text-center ${
                      item.ok ? "border-emerald-500/20 bg-emerald-500/10" : "border-border bg-muted/30"
                    }`}>
                      <item.icon className={`w-4 h-4 mx-auto mb-1 ${item.ok ? "text-emerald-400" : "text-muted-foreground"}`} />
                      <p className="text-xs font-medium text-foreground">{item.label}</p>
                      <p className={`text-xs ${item.ok ? "text-emerald-400" : "text-muted-foreground"}`}>
                        {item.ok ? "Pass" : "Fail"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Warnings & errors */}
        {(warnings.length > 0 || errors.length > 0) && (
          <div className="space-y-2">
            {errors.map((e, i) => (
              <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-400">{e}</p>
              </div>
            ))}
            {warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
                <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-amber-400">{w}</p>
              </div>
            ))}
          </div>
        )}

        {/* Per-signature details */}
        {signatures.map((sig, idx) => (
          <Card key={sig.id} className="bg-card border-border">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-xs font-bold text-primary">
                    {idx + 1}
                  </div>
                  Signature #{idx + 1}
                  {sig.signerName && (
                    <span className="text-sm font-normal text-muted-foreground">— {sig.signerName}</span>
                  )}
                </CardTitle>
                <div className="flex items-center gap-2">
                  <OcspBadge status={(sig.ocspStatus ?? "unknown") as OcspStatus} />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs"
                    onClick={() => navigate(`/certificate/${sig.id}`)}
                  >
                    View Certificate <ChevronRight className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Status indicators */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Integrity", ok: sig.integrityValid, icon: Shield },
                  { label: "Certificate", ok: sig.certTrusted, icon: Award },
                  { label: "OCSP", ok: sig.ocspStatus === "good", icon: Lock },
                  { label: "Timestamp", ok: sig.timestampPresent, icon: Clock },
                ].map((item) => (
                  <div key={item.label} className={`p-3 rounded-lg border text-center ${
                    item.ok ? "border-emerald-500/20 bg-emerald-500/10" : "border-border bg-muted/30"
                  }`}>
                    <item.icon className={`w-4 h-4 mx-auto mb-1 ${item.ok ? "text-emerald-400" : "text-muted-foreground"}`} />
                    <p className="text-xs font-medium text-foreground">{item.label}</p>
                    <p className={`text-xs ${item.ok ? "text-emerald-400" : "text-muted-foreground"}`}>
                      {item.ok ? "Pass" : "Fail"}
                    </p>
                  </div>
                ))}
              </div>

              <Separator className="bg-border" />

              {/* Signer details */}
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Signer Identity</p>
                <InfoRow icon={User} label="Common Name" value={sig.signerName} />
                <InfoRow icon={Building2} label="Organization" value={sig.signerOrg} />
                <InfoRow icon={Globe} label="Email" value={sig.signerEmail} />
              </div>

              <Separator className="bg-border" />

              {/* Certificate details */}
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Certificate</p>
                <InfoRow icon={Building2} label="Issuer" value={sig.issuerName} />
                <InfoRow icon={Hash} label="Serial Number" value={sig.serialNumber} />
                <InfoRow icon={Calendar} label="Valid From" value={sig.validFrom ? new Date(sig.validFrom).toLocaleDateString() : null} />
                <InfoRow icon={Calendar} label="Valid To" value={sig.validTo ? new Date(sig.validTo).toLocaleDateString() : null} />
                <InfoRow icon={Key} label="Algorithm" value={sig.sigAlgorithm} />
                <InfoRow icon={Key} label="Key Size" value={sig.keySize ? `${sig.keySize} bits` : null} />
                <InfoRow icon={Fingerprint} label="Fingerprint" value={sig.fingerprint} />
              </div>

              {/* OCSP */}
              <Separator className="bg-border" />
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">OCSP Revocation</p>
                <InfoRow icon={Lock} label="Status" value={sig.ocspStatus ?? "unknown"} />
                <InfoRow icon={Globe} label="Responder URL" value={sig.ocspUrl} />
                <InfoRow icon={Calendar} label="Checked At" value={sig.ocspCheckedAt ? new Date(sig.ocspCheckedAt).toLocaleString() : null} />
              </div>

              {/* Timestamp */}
              {sig.timestampPresent && (
                <>
                  <Separator className="bg-border" />
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Timestamp</p>
                    <InfoRow icon={Clock} label="Timestamp Time" value={sig.timestampTime ? new Date(sig.timestampTime).toLocaleString() : null} />
                    <InfoRow icon={Building2} label="TSA Name" value={sig.tsaName} />
                    <InfoRow icon={CheckCircle2} label="Valid" value={sig.timestampValid ? "Yes" : "No"} />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        ))}

        {signatures.length === 0 && (
          <Card className="bg-card border-border">
            <CardContent className="p-8 text-center">
              <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-3" />
              <p className="text-foreground font-medium">No signature details available</p>
              <p className="text-sm text-muted-foreground mt-1">The document may not contain embedded digital signatures</p>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
