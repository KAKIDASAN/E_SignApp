import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { format } from "date-fns";
import { Activity, ClipboardList, Loader2, Search, Shield } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

const actionColors: Record<string, string> = {
  DOCUMENT_UPLOAD: "bg-blue-100 text-blue-800 border-blue-200",
  DOCUMENT_VERIFY: "bg-purple-100 text-purple-800 border-purple-200",
  DOCUMENT_SIGN: "bg-emerald-100 text-emerald-800 border-emerald-200",
  DOCUMENT_DELETE: "bg-red-100 text-red-800 border-red-200",
  SIGNATURE_VERIFY: "bg-indigo-100 text-indigo-800 border-indigo-200",
  SIGNATURE_DELETE: "bg-red-100 text-red-800 border-red-200",
  CERTIFICATE_GENERATE: "bg-yellow-100 text-yellow-800 border-yellow-200",
  USER_ROLE_UPDATE: "bg-orange-100 text-orange-800 border-orange-200",
  USER_DELETE: "bg-red-100 text-red-800 border-red-200",
};

const statusColors: Record<string, string> = {
  success: "bg-emerald-100 text-emerald-800 border-emerald-200",
  failure: "bg-red-100 text-red-800 border-red-200",
  warning: "bg-yellow-100 text-yellow-800 border-yellow-200",
};

export default function AuditLogs() {
  return (
    <DashboardLayout>
      <AuditLogsContent />
    </DashboardLayout>
  );
}

function AuditLogsContent() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const isAdmin = user?.role === "admin";
  const [search, setSearch] = useState("");
  const [allUsers, setAllUsers] = useState(isAdmin);

  const { data: logs, isLoading } = trpc.auditLogs.list.useQuery({
    action: search || undefined,
    allUsers,
    limit: 200,
  });

  const filteredLogs = logs?.filter((log) =>
    !search ||
    log.action.toLowerCase().includes(search.toLowerCase()) ||
    log.details?.toLowerCase().includes(search.toLowerCase()) ||
    log.userEmail?.toLowerCase().includes(search.toLowerCase())
  ) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" />
            Audit Logs
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Complete audit trail of all system operations
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by action, user, or details..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {isAdmin && (
              <Button
                variant={allUsers ? "default" : "outline"}
                onClick={() => setAllUsers(!allUsers)}
                className="shrink-0"
              >
                {allUsers ? "All Users" : "My Logs"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mx-auto" />
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-12 text-center">
              <ClipboardList className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground font-medium">No audit logs found</p>
              <p className="text-sm text-muted-foreground mt-1">
                Actions will appear here as you use the platform
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead className="hidden md:table-cell">User</TableHead>
                  <TableHead className="hidden lg:table-cell">Details</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((log) => (
                  <TableRow key={log.id} className="hover:bg-muted/20">
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {format(new Date(log.createdAt), "MMM dd, HH:mm:ss")}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={`${actionColors[log.action] ?? "bg-gray-100 text-gray-800 border-gray-200"} border text-xs font-mono`}
                      >
                        {log.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                      {log.userEmail ?? `User #${log.userId}`}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground max-w-[300px]">
                      <span className="truncate block">{log.details ?? "—"}</span>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={`${statusColors[log.status] ?? statusColors.success} border text-xs capitalize`}
                      >
                        {log.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {filteredLogs.length > 0 && (
        <p className="text-xs text-muted-foreground text-right">
          Showing {filteredLogs.length} log entries
        </p>
      )}
    </div>
  );
}
