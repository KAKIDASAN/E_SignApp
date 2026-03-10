import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { RefreshCw, AlertTriangle, CheckCircle2, Clock, Shield } from "lucide-react";

export default function CertRenewal() {
  const { data: certs = [], refetch } = trpc.certificates.list.useQuery();

  const now = new Date();
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  const ninetyDays = 90 * 24 * 60 * 60 * 1000;

  const getCertStatus = (cert: any) => {
    if (!cert.validTo) return "unknown";
    const expiry = new Date(cert.validTo);
    const diff = expiry.getTime() - now.getTime();
    if (diff < 0) return "expired";
    if (diff < thirtyDays) return "critical";
    if (diff < ninetyDays) return "warning";
    return "valid";
  };

  const getDaysUntilExpiry = (validTo: string | null) => {
    if (!validTo) return null;
    const diff = new Date(validTo).getTime() - now.getTime();
    return Math.ceil(diff / (24 * 60 * 60 * 1000));
  };

  const statusConfig: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
    valid: { label: "Valid", color: "text-green-400 border-green-500/30 bg-green-500/10", icon: <CheckCircle2 className="h-3 w-3" /> },
    warning: { label: "Expiring Soon", color: "text-yellow-400 border-yellow-500/30 bg-yellow-500/10", icon: <Clock className="h-3 w-3" /> },
    critical: { label: "Critical", color: "text-red-400 border-red-500/30 bg-red-500/10", icon: <AlertTriangle className="h-3 w-3" /> },
    expired: { label: "Expired", color: "text-gray-400 border-gray-500/30 bg-gray-500/10", icon: <AlertTriangle className="h-3 w-3" /> },
    unknown: { label: "Unknown", color: "text-muted-foreground border-muted", icon: <Clock className="h-3 w-3" /> },
  };

  const expired = (certs as any[]).filter((c: any) => getCertStatus(c) === "expired");
  const critical = (certs as any[]).filter((c: any) => getCertStatus(c) === "critical");
  const warning = (certs as any[]).filter((c: any) => getCertStatus(c) === "warning");
  const valid = (certs as any[]).filter((c: any) => getCertStatus(c) === "valid");

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <RefreshCw className="h-6 w-6 text-primary" /> Certificate Renewal
            </h1>
            <p className="text-muted-foreground mt-1">Monitor certificate expiry and renew certificates before they expire</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw className="h-4 w-4 mr-2" />Refresh</Button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="border-green-500/20"><CardContent className="pt-6"><div className="text-2xl font-bold text-green-400">{valid.length}</div><div className="text-sm text-muted-foreground">Valid</div></CardContent></Card>
          <Card className="border-yellow-500/20"><CardContent className="pt-6"><div className="text-2xl font-bold text-yellow-400">{warning.length}</div><div className="text-sm text-muted-foreground">Expiring (90d)</div></CardContent></Card>
          <Card className="border-red-500/20"><CardContent className="pt-6"><div className="text-2xl font-bold text-red-400">{critical.length}</div><div className="text-sm text-muted-foreground">Critical (30d)</div></CardContent></Card>
          <Card className="border-gray-500/20"><CardContent className="pt-6"><div className="text-2xl font-bold text-gray-400">{expired.length}</div><div className="text-sm text-muted-foreground">Expired</div></CardContent></Card>
        </div>

        {(critical.length > 0 || expired.length > 0) && (
          <div className="p-4 rounded-lg border border-red-500/30 bg-red-500/5">
            <div className="flex items-center gap-2 text-red-400 font-medium mb-1">
              <AlertTriangle className="h-4 w-4" /> Action Required
            </div>
            <p className="text-sm text-muted-foreground">
              {expired.length > 0 && `${expired.length} certificate(s) have expired. `}
              {critical.length > 0 && `${critical.length} certificate(s) expire within 30 days. `}
              Renew them immediately to avoid service disruption.
            </p>
          </div>
        )}

        <Card>
          <CardHeader><CardTitle>All Certificates</CardTitle></CardHeader>
          <CardContent>
            {(certs as any[]).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Shield className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No certificates found. Issue certificates from the Internal CA or import them in the Certificates page.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {[...expired, ...critical, ...warning, ...valid].map((cert: any) => {
                  const status = getCertStatus(cert);
                  const days = getDaysUntilExpiry(cert.validTo);
                  const cfg = statusConfig[status];
                  return (
                    <div key={cert.id} className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/30 transition-colors">
                      <div className="flex items-center gap-4">
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                          <Shield className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <div className="font-medium">{cert.commonName}</div>
                          <div className="text-xs text-muted-foreground">
                            Issuer: {cert.issuer ?? "Unknown"} ·
                            {cert.validTo ? ` Expires: ${new Date(cert.validTo).toLocaleDateString()}` : " No expiry info"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {days !== null && (
                          <span className={`text-xs font-medium ${days < 0 ? "text-red-400" : days < 30 ? "text-red-400" : days < 90 ? "text-yellow-400" : "text-green-400"}`}>
                            {days < 0 ? `${Math.abs(days)}d ago` : `${days}d left`}
                          </span>
                        )}
                        <Badge variant="outline" className={`${cfg.color} flex items-center gap-1`}>
                          {cfg.icon}{cfg.label}
                        </Badge>
                        {(status === "expired" || status === "critical" || status === "warning") && (
                          <Button size="sm" variant="outline" onClick={() => toast.info("To renew: generate a new CSR using the CSR Wizard, then issue a new certificate from Internal CA with the same subject.")}>
                            <RefreshCw className="h-3 w-3 mr-1" />Renew
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
