import { useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { BarChart3, Download, Loader2, FileText, CheckCircle, XCircle, Clock, Shield } from "lucide-react";

type ReportType = "signing_activity" | "certificate_usage" | "validation_summary" | "audit_trail";

export default function ComplianceReports() {
  const [reportType, setReportType] = useState<ReportType>("signing_activity");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  const generateMutation = trpc.compliance.generateReport.useMutation({
    onSuccess: (data) => {
      setReport(data as unknown as Record<string, unknown>);
      toast.success("Report generated");
    },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const downloadReport = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compliance-report-${reportType}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const reportOptions: { value: ReportType; label: string; description: string; icon: React.ReactNode }[] = [
    { value: "signing_activity", label: "Signing Activity", description: "Document signing trends and statistics", icon: <FileText className="h-4 w-4 text-blue-400" /> },
    { value: "certificate_usage", label: "Certificate Usage", description: "Certificate utilization and expiry analysis", icon: <Shield className="h-4 w-4 text-green-400" /> },
    { value: "validation_summary", label: "Validation Summary", description: "Signature validation results overview", icon: <CheckCircle className="h-4 w-4 text-primary" /> },
    { value: "audit_trail", label: "Audit Trail", description: "Complete audit log export", icon: <Clock className="h-4 w-4 text-yellow-400" /> },
  ];

  const summary = report?.summary as Record<string, unknown> | undefined;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Compliance Reports
          </h1>
          <p className="text-muted-foreground mt-1">Generate compliance and audit reports for regulatory requirements.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Configuration */}
          <Card className="border-border bg-card lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-foreground">Report Configuration</CardTitle>
              <CardDescription>Select report type and date range</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="text-foreground">Report Type</Label>
                <div className="space-y-2">
                  {reportOptions.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setReportType(opt.value)}
                      className={`w-full p-3 rounded-lg border text-left transition-all ${reportType === opt.value ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}
                    >
                      <div className="flex items-center gap-2 mb-0.5">
                        {opt.icon}
                        <span className="text-sm font-medium text-foreground">{opt.label}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{opt.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-foreground">From Date (optional)</Label>
                <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="bg-background border-border" />
              </div>

              <div className="space-y-2">
                <Label className="text-foreground">To Date (optional)</Label>
                <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="bg-background border-border" />
              </div>

              <Button className="w-full" onClick={() => generateMutation.mutate({ reportType, fromDate: fromDate || undefined, toDate: toDate || undefined })} disabled={generateMutation.isPending}>
                {generateMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Generating...</> : <><BarChart3 className="h-4 w-4 mr-2" /> Generate Report</>}
              </Button>
            </CardContent>
          </Card>

          {/* Report Output */}
          <Card className="border-border bg-card lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-foreground">Report Output</CardTitle>
                  <CardDescription>Generated report results</CardDescription>
                </div>
                {report && (
                  <Button variant="outline" size="sm" onClick={downloadReport}>
                    <Download className="h-4 w-4 mr-2" /> Download JSON
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {!report ? (
                <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
                  <BarChart3 className="h-12 w-12 mb-3 opacity-30" />
                  <p className="text-sm">Configure and generate a report to see results here</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-400" />
                    <span className="font-semibold text-green-400">Report generated successfully</span>
                    <Badge variant="outline" className="text-xs">{String(report.reportType)}</Badge>
                  </div>

                  <div className="rounded-lg bg-muted/30 border border-border p-3 space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Report Metadata</p>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <div>
                        <p className="text-xs text-muted-foreground">Generated At</p>
                        <p className="text-xs text-foreground font-medium">{new Date(String(report.generatedAt)).toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Generated By</p>
                        <p className="text-xs text-foreground font-medium">{String(report.generatedBy)}</p>
                      </div>
                    </div>
                  </div>

                  {summary && (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {Object.entries(summary).map(([key, value]) => (
                        <div key={key} className="rounded-lg bg-muted/30 border border-border p-3">
                          <p className="text-xs text-muted-foreground capitalize">{key.replace(/([A-Z])/g, " $1").trim()}</p>
                          <p className="text-lg font-bold text-foreground">{String(value)}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Raw JSON</p>
                    <pre className="text-xs bg-muted/30 border border-border rounded p-3 overflow-auto max-h-64 text-muted-foreground">
                      {JSON.stringify(report, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
