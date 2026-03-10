import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { RefreshCw, AlertTriangle, Shield, Zap, Search } from "lucide-react";

const SEVERITY_COLORS: Record<string, string> = {
  critical: "bg-red-100 text-red-800",
  error: "bg-orange-100 text-orange-800",
  warning: "bg-yellow-100 text-yellow-700",
  info: "bg-blue-100 text-blue-700",
};

export default function SystemLogs() {
  const [tab, setTab] = useState("errors");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [moduleFilter, setModuleFilter] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState<string>("all");
  const [endpointFilter, setEndpointFilter] = useState("");
  const [page, setPage] = useState(1);

  const { data: errorsData, refetch: refetchErrors } = trpc.logs.getErrors.useQuery({
    page, pageSize: 50,
    severity: severityFilter !== "all" ? severityFilter : undefined,
    module: moduleFilter || undefined,
  });

  const { data: auditData, refetch: refetchAudit } = trpc.logs.getAudit.useQuery({
    page, pageSize: 50,
    eventType: eventTypeFilter !== "all" ? eventTypeFilter : undefined,
  });

  const { data: perfData, refetch: refetchPerf } = trpc.logs.getPerformance.useQuery({
    page, pageSize: 50,
    endpoint: endpointFilter || undefined,
  });

  const errors: any[] = (errorsData as any)?.rows ?? [];
  const audit: any[] = (auditData as any)?.rows ?? [];
  const perf: any[] = (perfData as any)?.rows ?? [];

  const handleRefresh = () => {
    refetchErrors(); refetchAudit(); refetchPerf();
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-3">
          <Shield className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-semibold">System Logs & Audit Trail</h1>
            <p className="text-sm text-muted-foreground">Error log, audit trail, and performance metrics for all operations</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={handleRefresh}>
          <RefreshCw className="h-4 w-4 mr-1" /> Refresh
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-6 mt-4 w-fit">
          <TabsTrigger value="errors"><AlertTriangle className="h-4 w-4 mr-1" />Error Log</TabsTrigger>
          <TabsTrigger value="audit"><Shield className="h-4 w-4 mr-1" />Audit Trail</TabsTrigger>
          <TabsTrigger value="performance"><Zap className="h-4 w-4 mr-1" />Performance</TabsTrigger>
        </TabsList>

        {/* Error Log */}
        <TabsContent value="errors" className="flex-1 overflow-auto px-6 pb-4">
          <div className="flex gap-2 my-3">
            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger className="w-36"><SelectValue placeholder="Severity" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Severities</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
                <SelectItem value="error">Error</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="info">Info</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8 w-48" placeholder="Module filter…" value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            {!errors?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <AlertTriangle className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No error logs found.</p>
              </div>
            )}
            {errors?.map((e: any) => (
              <Card key={e.id} className="border-l-4" style={{ borderLeftColor: e.severity === "critical" ? "#ef4444" : e.severity === "error" ? "#f97316" : e.severity === "warning" ? "#eab308" : "#3b82f6" }}>
                <CardContent className="py-2 px-4">
                  <div className="flex items-start gap-3">
                    <Badge className={SEVERITY_COLORS[e.severity] ?? "bg-gray-100 text-gray-700"}>
                      {e.severity}
                    </Badge>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm">{e.message}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {e.module} · {e.endpoint ?? ""} · {new Date(e.occurredAt).toLocaleString()}
                      </div>
                      {e.stackTrace && (
                        <details className="mt-1">
                          <summary className="text-xs text-muted-foreground cursor-pointer">Stack trace</summary>
                          <pre className="text-xs bg-muted p-2 rounded mt-1 overflow-auto max-h-32">{e.stackTrace}</pre>
                        </details>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground whitespace-nowrap">
                      {e.durationMs != null ? `${e.durationMs}ms` : ""}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Audit Trail */}
        <TabsContent value="audit" className="flex-1 overflow-auto px-6 pb-4">
          <div className="flex gap-2 my-3">
            <Select value={eventTypeFilter} onValueChange={setEventTypeFilter}>
              <SelectTrigger className="w-48"><SelectValue placeholder="Event Type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Events</SelectItem>
                {["login", "logout", "create", "update", "delete", "sign", "verify", "export", "import",
                  "approve", "reject", "upload", "download", "config_change", "sla_breach", "task_escalate"].map(e => (
                  <SelectItem key={e} value={e}>{e}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            {!audit?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <Shield className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No audit events found.</p>
              </div>
            )}
            {audit?.map((a: any) => (
              <div key={a.id} className="flex items-center gap-3 py-2 px-4 border rounded-lg text-sm hover:bg-muted/30">
                <div className="text-xs text-muted-foreground w-36 flex-shrink-0">
                  {new Date(a.occurredAt).toLocaleString()}
                </div>
                <Badge variant="outline" className="text-xs flex-shrink-0">{a.eventType}</Badge>
                <div className="flex-1 min-w-0">
                  <span className="font-medium">{a.actorName ?? "System"}</span>
                  {a.description && <span className="text-muted-foreground"> — {a.description}</span>}
                </div>
                <div className="text-xs text-muted-foreground flex-shrink-0">
                  {a.entityType}{a.entityId ? ` #${a.entityId}` : ""}
                </div>
                {a.ipAddress && (
                  <div className="text-xs text-muted-foreground flex-shrink-0">{a.ipAddress}</div>
                )}
              </div>
            ))}
          </div>
        </TabsContent>

        {/* Performance */}
        <TabsContent value="performance" className="flex-1 overflow-auto px-6 pb-4">
          <div className="flex gap-2 my-3">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8 w-64" placeholder="Filter by endpoint…" value={endpointFilter}
                onChange={(e) => setEndpointFilter(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            {!perf?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <Zap className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No performance records found.</p>
              </div>
            )}
            {perf?.map((p: any) => (
              <div key={p.id} className="flex items-center gap-3 py-2 px-4 border rounded-lg text-sm hover:bg-muted/30">
                <div className="text-xs text-muted-foreground w-36 flex-shrink-0">
                  {new Date(p.occurredAt).toLocaleString()}
                </div>
                <div className="flex-1 font-mono text-xs">{p.endpoint}</div>
                <div className={`font-bold text-sm flex-shrink-0 ${p.durationMs > 2000 ? "text-red-600" : p.durationMs > 500 ? "text-yellow-600" : "text-green-600"}`}>
                  {p.durationMs}ms
                </div>
                <Badge variant="outline" className="text-xs flex-shrink-0">{p.statusCode}</Badge>
                <div className="text-xs text-muted-foreground flex-shrink-0">{p.actorName ?? "anon"}</div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
