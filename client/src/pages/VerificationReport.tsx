import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { FileSearch, Download, RefreshCw, CheckCircle2, XCircle, AlertCircle } from "lucide-react";

export default function VerificationReport() {
  const { data: validations = [], refetch, isLoading } = trpc.validation.list.useQuery({ limit: 50 });

  const downloadReport = (v: any) => {
    const report = v.rawReport ? JSON.parse(v.rawReport) : v;
    const content = JSON.stringify(report, null, 2);
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `validation-report-${v.id}.json`; a.click();
    URL.revokeObjectURL(url);
    toast.success("Report downloaded");
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-green-400";
    if (score >= 50) return "text-yellow-400";
    return "text-red-400";
  };

  const getScoreBg = (score: number) => {
    if (score >= 80) return "bg-green-500";
    if (score >= 50) return "bg-yellow-500";
    return "bg-red-500";
  };

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <FileSearch className="h-6 w-6 text-primary" /> Verification Reports
            </h1>
            <p className="text-muted-foreground mt-1">Detailed cryptographic validation reports for all submitted documents</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw className="h-4 w-4 mr-2" />Refresh</Button>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">Loading validation reports...</div>
        ) : (validations as any[]).length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <FileSearch className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>No validation reports yet. Upload and validate a signed PDF to generate reports.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {(validations as any[]).map((v: any) => (
              <Card key={v.id} className="hover:border-primary/30 transition-colors">
                <CardContent className="pt-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <div className="relative h-14 w-14 flex-shrink-0">
                        <svg className="h-14 w-14 -rotate-90" viewBox="0 0 36 36">
                          <circle cx="18" cy="18" r="15.9" fill="none" stroke="hsl(var(--muted))" strokeWidth="3" />
                          <circle cx="18" cy="18" r="15.9" fill="none" stroke={v.overallScore >= 80 ? "#22c55e" : v.overallScore >= 50 ? "#eab308" : "#ef4444"} strokeWidth="3" strokeDasharray={`${v.overallScore} ${100 - v.overallScore}`} strokeLinecap="round" />
                        </svg>
                        <div className={`absolute inset-0 flex items-center justify-center text-xs font-bold ${getScoreColor(v.overallScore)}`}>{v.overallScore}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium truncate">{v.filename ?? `Validation #${v.id}`}</div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {new Date(v.validatedAt).toLocaleString()} · {v.signerCount} signer(s)
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <Badge variant="outline" className={v.isValid ? "text-green-400 border-green-500/30 bg-green-500/10" : "text-red-400 border-red-500/30 bg-red-500/10"}>
                            {v.isValid ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <XCircle className="h-3 w-3 mr-1" />}
                            {v.isValid ? "Valid" : "Invalid"}
                          </Badge>
                          <Badge variant="outline" className={v.integrityValid ? "text-green-400 border-green-500/30 bg-green-500/10" : "text-red-400 border-red-500/30 bg-red-500/10"}>
                            Integrity: {v.integrityValid ? "OK" : "Failed"}
                          </Badge>
                          <Badge variant="outline" className={v.certTrusted ? "text-green-400 border-green-500/30 bg-green-500/10" : "text-yellow-400 border-yellow-500/30 bg-yellow-500/10"}>
                            Cert: {v.certTrusted ? "Trusted" : "Untrusted"}
                          </Badge>
                          <Badge variant="outline" className={v.timestampPresent ? "text-blue-400 border-blue-500/30 bg-blue-500/10" : "text-muted-foreground"}>
                            Timestamp: {v.timestampPresent ? "Present" : "Missing"}
                          </Badge>
                          {v.ocspStatus && (
                            <Badge variant="outline" className={v.ocspStatus === "good" ? "text-green-400 border-green-500/30 bg-green-500/10" : v.ocspStatus === "revoked" ? "text-red-400 border-red-500/30 bg-red-500/10" : "text-yellow-400 border-yellow-500/30"}>
                              OCSP: {v.ocspStatus}
                            </Badge>
                          )}
                        </div>
                        {v.summary && <p className="text-xs text-muted-foreground mt-2 line-clamp-2">{v.summary}</p>}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => downloadReport(v)}>
                      <Download className="h-3 w-3 mr-1" />Download
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
