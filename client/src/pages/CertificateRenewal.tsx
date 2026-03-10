import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { HelpNode } from "@/components/HelpSystem";
import {
  RefreshCw, AlertTriangle, CheckCircle2, Clock, Bell,
  Calendar, Shield, ChevronRight, Loader2, XCircle, Info,
  TrendingUp, Activity, Database
} from "lucide-react";

const severityColors: Record<string, string> = {
  info: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  warning: "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
  critical: "bg-orange-500/10 text-orange-400 border-orange-500/30",
  urgent: "bg-red-500/10 text-red-400 border-red-500/30",
};

const severityIcons: Record<string, React.ReactNode> = {
  info: <Info className="h-4 w-4" />,
  warning: <AlertTriangle className="h-4 w-4" />,
  critical: <AlertTriangle className="h-4 w-4" />,
  urgent: <XCircle className="h-4 w-4" />,
};

const statusColors: Record<string, string> = {
  pending: "bg-slate-500/20 text-slate-300",
  in_progress: "bg-blue-500/20 text-blue-300",
  completed: "bg-emerald-500/20 text-emerald-300",
  failed: "bg-red-500/20 text-red-300",
  skipped: "bg-slate-500/20 text-slate-400",
};

export default function CertificateRenewal() {
  const [daysAhead, setDaysAhead] = useState(30);
  const [renewingId, setRenewingId] = useState<number | null>(null);
  const [selectedVaultId, setSelectedVaultId] = useState("");
  const [renewNotes, setRenewNotes] = useState("");
  const [caProvider, setCaProvider] = useState("selfsigned");

  // Init schema on mount
  const initMutation = trpc.renewal.init.useMutation();

  // Scan for expiring certs
  const { data: scanData, isLoading: scanLoading, refetch: refetchScan } = trpc.renewal.scan.useQuery(
    { daysAhead }
  );

  // Stats
  const { data: stats, refetch: refetchStats } = trpc.renewal.stats.useQuery(undefined);

  // History
  const { data: history, refetch: refetchHistory } = trpc.renewal.history.useQuery(
    { limit: 50 }
  );

  const triggerMutation = trpc.renewal.triggerRenewal.useMutation({
    onSuccess: (record: any) => {
      if (record.status === "completed") {
        toast.success("Renewal Successful", { description: record.errorMessage ?? "Certificate renewed" });
      } else {
        toast.info("Renewal Initiated", { description: record.errorMessage ?? "Renewal in progress" });
      }
      setRenewingId(null);
      refetchScan();
      refetchStats();
      refetchHistory();
    },
    onError: (err: any) => {
      toast.error("Renewal Failed", { description: err.message });
      setRenewingId(null);
    },
  });

  const alertsMutation = trpc.renewal.sendAlerts.useMutation({
    onSuccess: (res: any) => {
      toast.success("Alerts Sent", { description: `${res.notificationsSent} notification(s) sent for ${res.alertsFound} expiring certificate(s).` });
    },
    onError: (err: any) => {
      toast.error("Alert Failed", { description: err.message });
    },
  });

  const handleRenew = (vaultKeyId: number) => {
    setRenewingId(vaultKeyId);
    triggerMutation.mutate({ vaultKeyId, caProvider, notes: renewNotes || undefined });
  };

  const alerts = scanData?.alerts ?? [];
  const urgent = alerts.filter(a => a.severity === "urgent" || a.severity === "critical");
  const warning = alerts.filter(a => a.severity === "warning");
  const info = alerts.filter(a => a.severity === "info");

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <HelpNode
            id="renewal-title"
            title="Certificate Renewal Workflow"
            description="Certificate Renewal Workflow monitors all certificates in the Vault for upcoming expiry. It scans by configurable days-ahead window, sends owner notifications, and triggers one-click renewal via the CA provider abstraction (ZeroSSL, DigiCert, or Internal CA)."
            standard="RFC 5280 §4.1.2.5 — Certificate validity period and renewal obligations"
          >
            <h1 className="text-2xl font-bold text-white">Certificate Renewal Workflow</h1>
          </HelpNode>
          <p className="text-slate-400 mt-1">Monitor expiring certificates and trigger renewals automatically</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => alertsMutation.mutate()}
            disabled={alertsMutation.isPending}
            className="border-slate-600 text-slate-300"
          >
            {alertsMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Bell className="h-4 w-4 mr-2" />}
            Send Alerts
          </Button>
          <Button
            onClick={() => { refetchScan(); refetchStats(); refetchHistory(); }}
            className="bg-blue-600 hover:bg-blue-700"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-slate-800/50 border-slate-700">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-red-500/10">
                <XCircle className="h-5 w-5 text-red-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400">Urgent / Critical</p>
                <p className="text-2xl font-bold text-red-400">{urgent.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-slate-800/50 border-slate-700">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-yellow-500/10">
                <AlertTriangle className="h-5 w-5 text-yellow-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400">Warning</p>
                <p className="text-2xl font-bold text-yellow-400">{warning.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-slate-800/50 border-slate-700">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/10">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400">Renewals Completed</p>
                <p className="text-2xl font-bold text-emerald-400">{stats?.renewalsSucceeded ?? 0}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-slate-800/50 border-slate-700">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <Activity className="h-5 w-5 text-blue-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400">Total Monitored</p>
                <p className="text-2xl font-bold text-blue-400">{stats?.totalCerts ?? 0}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="alerts" className="space-y-4">
        <TabsList className="bg-slate-800 border border-slate-700">
          <TabsTrigger value="alerts" className="data-[state=active]:bg-slate-700">
            Expiry Alerts
            {alerts.length > 0 && (
              <Badge className="ml-2 bg-red-500/20 text-red-300 text-xs">{alerts.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="renew" className="data-[state=active]:bg-slate-700">Manual Renew</TabsTrigger>
          <TabsTrigger value="history" className="data-[state=active]:bg-slate-700">Renewal History</TabsTrigger>
          <TabsTrigger value="guide" className="data-[state=active]:bg-slate-700">How It Works</TabsTrigger>
        </TabsList>

        {/* Expiry Alerts Tab */}
        <TabsContent value="alerts" className="space-y-4">
          {/* Scan Controls */}
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-4">
                <Label className="text-slate-300 whitespace-nowrap">Scan window:</Label>
                <Select value={String(daysAhead)} onValueChange={(v) => setDaysAhead(Number(v))}>
                  <SelectTrigger className="w-40 bg-slate-700 border-slate-600 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-800 border-slate-700">
                    {[7, 14, 30, 60, 90, 180].map(d => (
                      <SelectItem key={d} value={String(d)} className="text-slate-200">{d} days ahead</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  onClick={() => refetchScan()}
                  disabled={scanLoading}
                  className="border-slate-600 text-slate-300"
                >
                  {scanLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                  Scan Now
                </Button>
                <p className="text-slate-400 text-sm">
                  {scanLoading ? "Scanning vault..." : `Found ${alerts.length} certificate(s) expiring within ${daysAhead} days`}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Alert Cards */}
          {scanLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
            </div>
          ) : alerts.length === 0 ? (
            <Card className="bg-slate-800/50 border-slate-700">
              <CardContent className="py-12 text-center">
                <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto mb-3" />
                <p className="text-slate-300 font-medium">All certificates are healthy</p>
                <p className="text-slate-500 text-sm mt-1">No certificates expiring within {daysAhead} days</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <Card key={alert.vaultKeyId} className={`border ${severityColors[alert.severity] || "border-slate-700"} bg-slate-800/50`}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1">
                        <div className={`p-2 rounded-lg mt-0.5 ${severityColors[alert.severity]}`}>
                          {severityIcons[alert.severity]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-white text-sm font-medium">{alert.keyName}</p>
                            <Badge className={`text-xs ${severityColors[alert.severity]}`}>
                              {alert.severity.toUpperCase()}
                            </Badge>
                            <Badge className="text-xs bg-slate-700 text-slate-300">{alert.algorithm}</Badge>
                          </div>
                          <p className="text-slate-400 text-sm mt-1">{alert.subjectDn ?? alert.keyId}</p>
                          <div className="flex items-center gap-4 mt-2 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              Expires: {new Date(alert.expiresAt).toLocaleDateString()}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {alert.daysUntilExpiry} days remaining
                            </span>
                          </div>
                          {/* Expiry progress bar */}
                          <div className="mt-2">
                            <Progress
                              value={Math.max(0, Math.min(100, (alert.daysUntilExpiry / 365) * 100))}
                              className="h-1.5 bg-slate-700"
                            />
                          </div>
                          <p className="text-slate-400 text-xs mt-2">{alert.autoRenewEligible ? "Auto-renew eligible — click Renew Now to proceed" : "Manual renewal required"}</p>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 shrink-0">
                        <Button
                          size="sm"
                          onClick={() => handleRenew(alert.vaultKeyId)}
                          disabled={triggerMutation.isPending && renewingId === alert.vaultKeyId}
                          className="bg-blue-600 hover:bg-blue-700 text-white"
                        >
                          {triggerMutation.isPending && renewingId === alert.vaultKeyId ? (
                            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3 mr-1" />
                          )}
                          Renew Now
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Manual Renew Tab */}
        <TabsContent value="renew" className="space-y-4">
          <Card className="bg-slate-800/50 border-slate-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center gap-2">
                <RefreshCw className="h-5 w-5 text-blue-400" />
                Manual Certificate Renewal
              </CardTitle>
              <CardDescription className="text-slate-400">
                Trigger a renewal for any certificate in the Vault by its key ID
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <HelpNode
            id="vault-key-id"
            title="Vault Key ID"
            description="The numeric ID of the vault entry to renew. Find this in the Key Vault page under the key's details panel."
          >
                    <Label className="text-slate-300">Vault Key ID</Label>
                  </HelpNode>
                  <Input
                    type="number"
                    placeholder="e.g. 42"
                    value={selectedVaultId}
                    onChange={(e) => setSelectedVaultId(e.target.value)}
                    className="bg-slate-700 border-slate-600 text-white"
                  />
                </div>
                <div className="space-y-2">
                  <HelpNode
            id="renewal-ca"
            title="CA Provider"
            description="The CA provider to use for renewal. 'selfsigned' uses the Internal CA (instant, free). 'zerossl' or 'digicert' requires API credentials configured in the CA Provider settings."
          >
                    <Label className="text-slate-300">CA Provider</Label>
                  </HelpNode>
                  <Select value={caProvider} onValueChange={setCaProvider}>
                    <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="selfsigned" className="text-slate-200">Internal CA (Self-Signed)</SelectItem>
                      <SelectItem value="zerossl" className="text-slate-200">ZeroSSL (Free DV)</SelectItem>
                      <SelectItem value="digicert" className="text-slate-200">DigiCert (Enterprise)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-300">Notes (optional)</Label>
                <Textarea
                  placeholder="Reason for renewal, ticket number, etc."
                  value={renewNotes}
                  onChange={(e) => setRenewNotes(e.target.value)}
                  className="bg-slate-700 border-slate-600 text-white resize-none"
                  rows={3}
                />
              </div>
              <Button
                onClick={() => {
                  if (!selectedVaultId) {
                    toast.error("Vault Key ID required");
                    return;
                  }
                  handleRenew(Number(selectedVaultId));
                }}
                disabled={triggerMutation.isPending}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {triggerMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4 mr-2" />
                )}
                Trigger Renewal
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="space-y-4">
          <Card className="bg-slate-800/50 border-slate-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center gap-2">
                <Database className="h-5 w-5 text-blue-400" />
                Renewal History
              </CardTitle>
              <CardDescription className="text-slate-400">All past renewal operations with status and timestamps</CardDescription>
            </CardHeader>
            <CardContent>
              {!history || history.length === 0 ? (
                <div className="text-center py-8">
                  <Clock className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
                  <p className="text-slate-400">No renewal history yet</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {history.map((record, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 rounded-lg bg-slate-700/50 border border-slate-600">
                      <div className="flex items-center gap-3">
                        <div className={`p-1.5 rounded ${statusColors[record.status]}`}>
                          {record.status === "completed" ? <CheckCircle2 className="h-4 w-4" /> :
                           record.status === "failed" ? <XCircle className="h-4 w-4" /> :
                           <Clock className="h-4 w-4" />}
                        </div>
                        <div>
                          <p className="text-white text-sm font-medium">Vault Key #{record.vaultKeyId}</p>
                          <p className="text-slate-400 text-xs">{record.errorMessage ?? "Renewal operation completed"}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge className={`text-xs ${statusColors[record.status]}`}>{record.status}</Badge>
                        <p className="text-slate-500 text-xs mt-1">
                          {new Date(record.triggeredAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* How It Works Tab */}
        <TabsContent value="guide" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="bg-slate-800/50 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-blue-400" />
                  Renewal Lifecycle
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { step: "1", title: "Scan", desc: "Platform scans all Vault entries daily for certificates expiring within the configured window (default: 30 days)." },
                  { step: "2", title: "Alert", desc: "Owner notifications sent at 30, 14, and 7 days before expiry. Severity escalates: info → warning → critical → urgent." },
                  { step: "3", title: "Renew", desc: "One-click renewal triggers a new CSR from the existing key pair and submits it to the configured CA provider." },
                  { step: "4", title: "Issue", desc: "CA issues a new certificate with extended validity. The new cert is stored in the Vault, replacing the expiring one." },
                  { step: "5", title: "Audit", desc: "All renewal operations are logged to the Audit Log with user, timestamp, CA provider, and new certificate serial." },
                ].map(({ step, title, desc }) => (
                  <div key={step} className="flex gap-3">
                    <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                      {step}
                    </div>
                    <div>
                      <p className="text-white text-sm font-medium">{title}</p>
                      <p className="text-slate-400 text-xs">{desc}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-slate-800/50 border-slate-700">
              <CardHeader>
                <CardTitle className="text-white text-base flex items-center gap-2">
                  <Shield className="h-4 w-4 text-emerald-400" />
                  Best Practices
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { title: "Renew at 30 days", desc: "Start renewal 30 days before expiry to allow time for CA validation and any issues." },
                  { title: "Keep the same key pair", desc: "Renewing with the same private key avoids re-distributing the public key to all relying parties." },
                  { title: "Internal CA for speed", desc: "Use Internal CA for instant renewal of internal certificates. Reserve public CAs for external-facing certs." },
                  { title: "Automate with webhooks", desc: "Configure Webhook Notifications to trigger your CI/CD pipeline when a certificate is renewed." },
                  { title: "Test before expiry", desc: "Always verify the new certificate is deployed and trusted before the old one expires." },
                ].map(({ title, desc }) => (
                  <div key={title} className="flex gap-2">
                    <ChevronRight className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-white text-sm font-medium">{title}</p>
                      <p className="text-slate-400 text-xs">{desc}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
