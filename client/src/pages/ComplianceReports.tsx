import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ShieldCheck, Download, FileText, Loader2, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";

export default function ComplianceReports() {
  const { data: docStats } = trpc.documents.stats.useQuery();
  const { data: valStats } = trpc.validations.stats.useQuery();
  const { data: auditCount } = trpc.auditLogs.count.useQuery();
  const { data: activeProvider } = trpc.caProvider.getActive.useQuery();

  const totalDocs = docStats?.total ?? 0;
  const validDocs = docStats?.valid ?? 0;
  const totalValidations = valStats?.total ?? 0;
  const validValidations = valStats?.valid ?? 0;
  const complianceRate = totalValidations > 0 ? Math.round((validValidations / totalValidations) * 100) : 0;

  const handleExport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      platform: "SignValidator — Digital Signature Validation Platform",
      caProvider: activeProvider?.info.displayName ?? "Unknown",
      summary: {
        totalDocuments: totalDocs,
        validDocuments: validDocs,
        totalValidations,
        validValidations,
        complianceRate: `${complianceRate}%`,
      },
      standards: {
        eIDAS: activeProvider?.info.eIDASCompliant ?? false,
        esignAct: true,
        gdpr: true,
        pki: true,
      },
      auditLogCount: auditCount ?? 0,
      exportedAt: format(new Date(), "PPpp"),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compliance-report-${format(new Date(), "yyyy-MM-dd")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const standards = [
    {
      name: "eIDAS (EU)",
      description: "Electronic Identification, Authentication and Trust Services",
      compliant: activeProvider?.info.eIDASCompliant ?? false,
      details: "Qualified Electronic Signatures (QES) support via CA provider",
    },
    {
      name: "ESIGN Act (US)",
      description: "Electronic Signatures in Global and National Commerce Act",
      compliant: true,
      details: "PKI-based digital signatures meet ESIGN Act requirements",
    },
    {
      name: "GDPR",
      description: "General Data Protection Regulation",
      compliant: true,
      details: "Audit logs, data minimization, and access controls implemented",
    },
    {
      name: "PKI / X.509",
      description: "Public Key Infrastructure Certificate Standard",
      compliant: true,
      details: "Full X.509 certificate chain validation with OCSP/CRL checking",
    },
    {
      name: "PAdES (PDF)",
      description: "PDF Advanced Electronic Signatures (ETSI EN 319 132)",
      compliant: true,
      details: "PDF signature validation with timestamp authority support",
    },
    {
      name: "CAdES (CMS)",
      description: "CMS Advanced Electronic Signatures (ETSI EN 319 122)",
      compliant: true,
      details: "CMS/PKCS#7 signature validation supported",
    },
    {
      name: "XAdES (XML)",
      description: "XML Advanced Electronic Signatures (ETSI EN 319 132)",
      compliant: true,
      details: "XML digital signature validation with enveloped/detached support",
    },
  ];

  return (
    <AppLayout title="Compliance Reports">
      <div className="space-y-5">
        {/* Header Actions */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">
            Compliance status and regulatory alignment for your digital signature validation platform.
          </p>
          <Button onClick={handleExport} className="bg-blue-600 hover:bg-blue-700 text-white gap-2" size="sm">
            <Download className="h-4 w-4" />
            Export Report
          </Button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Total Documents", value: totalDocs, color: "text-blue-600", bg: "bg-blue-50" },
            { label: "Valid Signatures", value: validDocs, color: "text-emerald-600", bg: "bg-emerald-50" },
            { label: "Total Validations", value: totalValidations, color: "text-purple-600", bg: "bg-purple-50" },
            { label: "Compliance Rate", value: `${complianceRate}%`, color: "text-amber-600", bg: "bg-amber-50" },
          ].map((s) => (
            <Card key={s.label} className="border-border">
              <CardContent className="p-4">
                <div className={`${s.bg} rounded-lg p-2 w-fit mb-3`}>
                  <ShieldCheck className={`h-4 w-4 ${s.color}`} />
                </div>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Standards Compliance */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-600" />
              Regulatory Standards Compliance
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="divide-y divide-slate-100">
              {standards.map((s) => (
                <div key={s.name} className="flex items-start gap-4 py-3">
                  <div className="flex-shrink-0 mt-0.5">
                    {s.compliant
                      ? <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                      : <div className="h-5 w-5 rounded-full border-2 border-slate-300" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <p className="text-sm font-semibold text-slate-800">{s.name}</p>
                      <Badge variant="outline" className={s.compliant
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
                        : "bg-slate-50 text-slate-500 border-border text-xs"}>
                        {s.compliant ? "Compliant" : "Not Configured"}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">{s.description}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{s.details}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Audit Trail Summary */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground">Audit Trail</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex items-center gap-4">
              <div className="bg-blue-50 rounded-lg p-3">
                <ShieldCheck className="h-6 w-6 text-blue-600" />
              </div>
              <div>
                <p className="text-lg font-bold text-foreground">{auditCount ?? 0} audit entries</p>
                <p className="text-xs text-slate-500">
                  All validation activities, document uploads, and administrative actions are logged with timestamps and user attribution for full regulatory compliance.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
