import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ClipboardList, Search, Loader2, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { format } from "date-fns";

type RouterOutput = inferRouterOutputs<AppRouter>;
type AuditLogEntry = RouterOutput["auditLogs"]["list"][number];

function StatusIcon({ status }: { status: string }) {
  if (status === "success") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
  if (status === "failure") return <XCircle className="h-3.5 w-3.5 text-red-500" />;
  return <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />;
}

export default function AuditLogs() {
  const [search, setSearch] = useState("");
  const { data = [], isLoading } = trpc.auditLogs.list.useQuery({ limit: 100, offset: 0 });

  const filtered = (data ?? []).filter((l: AuditLogEntry) =>
    l.action.toLowerCase().includes(search.toLowerCase()) ||
    (l.userName ?? "").toLowerCase().includes(search.toLowerCase()) ||
    (l.resourceType ?? "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AppLayout title="Audit Logs">
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search logs..."
              className="pl-9 bg-card border-border"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Badge variant="outline" className="text-muted-foreground border-border bg-card px-3 py-1.5">
            {filtered.length} entries
          </Badge>
        </div>
        <Card className="border-border">
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 text-blue-500 animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <ClipboardList className="h-10 w-10 mb-3 opacity-30" />
                <p className="text-sm">No audit logs found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Timestamp</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Action</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">User</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Resource</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((log: AuditLogEntry) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                          {format(new Date(log.createdAt), "MMM d, HH:mm:ss")}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-muted-foreground">{log.action}</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground hidden sm:table-cell">
                          {log.userName ?? log.userEmail ?? "—"}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500 hidden md:table-cell">
                          {log.resourceType ? `${log.resourceType}${log.resourceId ? ` #${log.resourceId}` : ""}` : "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            <StatusIcon status={log.status} />
                            <span className="text-xs capitalize text-muted-foreground">{log.status}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
