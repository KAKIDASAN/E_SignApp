import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import {
  ArrowLeft, Award, Building2, Calendar, CheckCircle2,
  Fingerprint, Globe, Hash, Key, Lock, User, XCircle, AlertTriangle
} from "lucide-react";
import { useLocation, useParams } from "wouter";

function InfoRow({ icon: Icon, label, value, mono = true }: {
  icon: React.ElementType; label: string; value: string | null | undefined; mono?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border last:border-0">
      <Icon className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
      <span className="text-xs text-muted-foreground w-36 flex-shrink-0">{label}</span>
      <span className={`text-xs text-foreground break-all ${mono ? "font-mono" : ""}`}>{value ?? "—"}</span>
    </div>
  );
}

export default function CertificateViewer() {
  const params = useParams<{ signatureId: string }>();
  const [, navigate] = useLocation();
  const signatureId = parseInt(params.signatureId ?? "0", 10);

  const { data: sig, isLoading, error } = trpc.signatures.getById.useQuery(
    { id: signatureId },
    { enabled: signatureId > 0 }
  );

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="p-6 space-y-4">
          <div className="h-8 w-64 bg-muted rounded animate-pulse" />
          <div className="h-64 bg-muted rounded-xl animate-pulse" />
        </div>
      </DashboardLayout>
    );
  }

  if (error || !sig) {
    return (
      <DashboardLayout>
        <div className="p-6 text-center py-20">
          <XCircle className="w-12 h-12 text-red-400 mx-auto mb-3" />
          <p className="text-foreground font-semibold">Certificate not found</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate("/validations")}>
            Go Back
          </Button>
        </div>
      </DashboardLayout>
    );
  }

  const now = new Date();
  const validTo = sig.validTo ? new Date(sig.validTo) : null;
  const validFrom = sig.validFrom ? new Date(sig.validFrom) : null;
  const isExpired = validTo ? validTo < now : false;
  const isNotYetValid = validFrom ? validFrom > now : false;
  const certStatus = isExpired ? "expired" : isNotYetValid ? "not-yet-valid" : "valid";

  const certChain = sig.certChain as string[] | null;

  return (
    <DashboardLayout>
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/validations")} className="gap-1 text-muted-foreground">
            <ArrowLeft className="w-4 h-4" /> Back to Report
          </Button>
        </div>

        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Certificate Viewer</h1>
            <p className="text-sm text-muted-foreground mt-1">
              X.509 Certificate — Signature #{sig.signatureIndex + 1}
            </p>
          </div>
          <div className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
            certStatus === "valid" ? "badge-valid" :
            certStatus === "expired" ? "badge-invalid" :
            "badge-warning"
          }`}>
            {certStatus === "valid" ? "Certificate Valid" :
             certStatus === "expired" ? "Certificate Expired" :
             "Not Yet Valid"}
          </div>
        </div>

        {/* Summary card */}
        <Card className="bg-card border-border">
          <CardContent className="p-6">
            <div className="flex items-center gap-4">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center flex-shrink-0 ${
                certStatus === "valid" ? "bg-emerald-500/10 border border-emerald-500/20" :
                "bg-red-500/10 border border-red-500/20"
              }`}>
                <Award className={`w-7 h-7 ${certStatus === "valid" ? "text-emerald-400" : "text-red-400"}`} />
              </div>
              <div>
                <p className="font-bold text-foreground text-lg">{sig.signerName ?? "Unknown Signer"}</p>
                <p className="text-sm text-muted-foreground">{sig.signerOrg ?? "Unknown Organization"}</p>
                {sig.signerEmail && (
                  <p className="text-xs text-muted-foreground font-mono">{sig.signerEmail}</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Subject */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              Subject (Signer)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={User} label="Common Name" value={sig.signerName} mono={false} />
            <InfoRow icon={Building2} label="Organization" value={sig.signerOrg} mono={false} />
            <InfoRow icon={Globe} label="Email" value={sig.signerEmail} mono={false} />
          </CardContent>
        </Card>

        {/* Issuer */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              Issuer (Certificate Authority)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={Building2} label="Issuer Name" value={sig.issuerName} mono={false} />
          </CardContent>
        </Card>

        {/* Validity */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary" />
              Validity Period
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={Calendar} label="Valid From" value={validFrom?.toLocaleString() ?? null} mono={false} />
            <InfoRow icon={Calendar} label="Valid To" value={validTo?.toLocaleString() ?? null} mono={false} />
            <div className="flex items-start gap-3 py-2.5">
              <CheckCircle2 className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
              <span className="text-xs text-muted-foreground w-36 flex-shrink-0">Status</span>
              <span className={`text-xs font-medium ${
                certStatus === "valid" ? "text-emerald-400" :
                certStatus === "expired" ? "text-red-400" :
                "text-amber-400"
              }`}>
                {certStatus === "valid" ? "Valid" : certStatus === "expired" ? "Expired" : "Not Yet Valid"}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Technical details */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Key className="w-4 h-4 text-primary" />
              Technical Details
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={Hash} label="Serial Number" value={sig.serialNumber} />
            <InfoRow icon={Key} label="Signature Algorithm" value={sig.sigAlgorithm} mono={false} />
            <InfoRow icon={Key} label="Key Size" value={sig.keySize ? `${sig.keySize} bits` : null} mono={false} />
            <InfoRow icon={Fingerprint} label="SHA-256 Fingerprint" value={sig.fingerprint} />
          </CardContent>
        </Card>

        {/* OCSP */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Lock className="w-4 h-4 text-primary" />
              OCSP Revocation
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={Lock} label="OCSP Status" value={sig.ocspStatus ?? "unknown"} mono={false} />
            <InfoRow icon={Globe} label="Responder URL" value={sig.ocspUrl} />
            <InfoRow icon={Calendar} label="Checked At" value={sig.ocspCheckedAt ? new Date(sig.ocspCheckedAt).toLocaleString() : null} mono={false} />
          </CardContent>
        </Card>

        {/* Certificate chain */}
        {certChain && certChain.length > 0 && (
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Award className="w-4 h-4 text-primary" />
                Certificate Chain ({certChain.length} certificate{certChain.length !== 1 ? "s" : ""})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {certChain.map((cert, i) => (
                <div key={i} className="flex items-start gap-3 py-2.5 border-b border-border last:border-0">
                  <div className="w-5 h-5 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0 mt-0.5">
                    {i + 1}
                  </div>
                  <span className="text-xs text-foreground font-mono break-all">{cert}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
