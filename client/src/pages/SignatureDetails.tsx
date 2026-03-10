import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import {
  ArrowLeft, CheckCircle2, XCircle, Shield, Lock, Clock,
  Award, Hash, Key, Fingerprint, Calendar, Building2, User, Globe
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

export default function SignatureDetails() {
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
          <p className="text-foreground font-semibold">Signature not found</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate("/validations")}>Go Back</Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/validations")} className="gap-1 text-muted-foreground">
            <ArrowLeft className="w-4 h-4" /> Back to Validations
          </Button>
        </div>

        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Signature Details</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Signature #{sig.signatureIndex + 1} — Validation #{sig.validationId}
            </p>
          </div>
          <div className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
            sig.integrityValid ? "badge-valid" : "badge-invalid"
          }`}>
            {sig.integrityValid ? "Integrity Valid" : "Integrity Invalid"}
          </div>
        </div>

        {/* Status overview */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Integrity", ok: sig.integrityValid, icon: Shield },
            { label: "Certificate", ok: sig.certTrusted, icon: Award },
            { label: "OCSP", ok: sig.ocspStatus === "good", icon: Lock },
            { label: "Timestamp", ok: sig.timestampPresent, icon: Clock },
          ].map((item) => (
            <div key={item.label} className={`p-4 rounded-xl border text-center ${
              item.ok ? "border-emerald-500/20 bg-emerald-500/10" : "border-border bg-card"
            }`}>
              <item.icon className={`w-5 h-5 mx-auto mb-1.5 ${item.ok ? "text-emerald-400" : "text-muted-foreground"}`} />
              <p className="text-xs font-semibold text-foreground">{item.label}</p>
              <p className={`text-xs mt-0.5 ${item.ok ? "text-emerald-400" : "text-muted-foreground"}`}>
                {item.ok ? "Pass" : "Fail"}
              </p>
            </div>
          ))}
        </div>

        {/* Signer */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              Signer Identity
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={User} label="Common Name" value={sig.signerName} mono={false} />
            <InfoRow icon={Building2} label="Organization" value={sig.signerOrg} mono={false} />
            <InfoRow icon={Globe} label="Email" value={sig.signerEmail} mono={false} />
            <InfoRow icon={Building2} label="Issuer" value={sig.issuerName} mono={false} />
          </CardContent>
        </Card>

        {/* Cryptographic details */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Key className="w-4 h-4 text-primary" />
              Cryptographic Details
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={Hash} label="Serial Number" value={sig.serialNumber} />
            <InfoRow icon={Key} label="Algorithm" value={sig.sigAlgorithm} mono={false} />
            <InfoRow icon={Key} label="Key Size" value={sig.keySize ? `${sig.keySize} bits` : null} mono={false} />
            <InfoRow icon={Fingerprint} label="Fingerprint" value={sig.fingerprint} />
            <InfoRow icon={Calendar} label="Valid From" value={sig.validFrom ? new Date(sig.validFrom).toLocaleString() : null} mono={false} />
            <InfoRow icon={Calendar} label="Valid To" value={sig.validTo ? new Date(sig.validTo).toLocaleString() : null} mono={false} />
          </CardContent>
        </Card>

        {/* OCSP */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Lock className="w-4 h-4 text-primary" />
              OCSP Revocation Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={Lock} label="Status" value={sig.ocspStatus ?? "unknown"} mono={false} />
            <InfoRow icon={Globe} label="Responder URL" value={sig.ocspUrl} />
            <InfoRow icon={Calendar} label="Checked At" value={sig.ocspCheckedAt ? new Date(sig.ocspCheckedAt).toLocaleString() : null} mono={false} />
          </CardContent>
        </Card>

        {/* Timestamp */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" />
              RFC 3161 Timestamp
            </CardTitle>
          </CardHeader>
          <CardContent>
            <InfoRow icon={CheckCircle2} label="Present" value={sig.timestampPresent ? "Yes" : "No"} mono={false} />
            {sig.timestampPresent && (
              <>
                <InfoRow icon={Calendar} label="Timestamp Time" value={sig.timestampTime ? new Date(sig.timestampTime).toLocaleString() : null} mono={false} />
                <InfoRow icon={Building2} label="TSA Name" value={sig.tsaName} mono={false} />
                <InfoRow icon={CheckCircle2} label="Valid" value={sig.timestampValid ? "Yes" : "No"} mono={false} />
              </>
            )}
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex gap-3">
          <Button variant="outline" onClick={() => navigate("/certificate/" + sig.id)}>
            <Award className="w-4 h-4 mr-2" />
            View Full Certificate
          </Button>
          <Button variant="outline" onClick={() => navigate("/validations")}>
            <Shield className="w-4 h-4 mr-2" />
            Back to Report
          </Button>
        </div>
      </div>
    </DashboardLayout>
  );
}
