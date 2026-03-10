import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  ClipboardList, Search, Upload, Shield, Trash2, User, Filter, LogIn, LogOut
} from "lucide-react";
import { useState } from "react";

const ACTION_ICONS: Record<string, React.ElementType> = {
  DOCUMENT_UPLOAD: Upload,
  DOCUMENT_VALIDATE: Shield,
  DOCUMENT_DELETE: Trash2,
  USER_LOGIN: LogIn,
  USER_LOGOUT: LogOut,
  USER_ROLE_UPDATE: User,
  USER_DELETE: Trash2,
};

function StatusDot({ status }: { status: string }) {
  if (status === "success") return <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block flex-shrink-0" />;
  if (status === "failure") return <span className="w-2 h-2 rounded-full bg-red-500 inline-block flex-shrink-0" />;
  return <span className="w-2 h-2 rounded-full bg-amber-500 inline-block flex-shrink-0" />;
}

export default function AuditLogs() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [showAllUsers, setShowAllUsers] = useState(false);

  const { data, isLoading } = trpc.auditLogs.list.useQuery({
    action: actionFilter !== "all" ? actionFilter : undefined,
    allUsers: showAllUsers && isAdmin,
    limit: 200,
  });

  const filtered = data?.filter((log) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      log.action?.toLowerCase().includes(q) ||
      log.details?.toLowerCase().includes(q) ||
      log.userEmail?.toLowerCase().includes(q)
    );
  }) ?? [];

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Audit Logs</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Complete trace of all validation actions and system events
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-48 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search logs..."
              className="pl-9 bg-card border-border"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger className="w-52 bg-card border-border">
              <Filter className="w-4 h-4 mr-2 text-muted-foreground" />
              <SelectValue placeholder="Filter by action" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              <SelectItem value="DOCUMENT_UPLOAD">Document Upload</SelectItem>
              <SelectItem value="DOCUMENT_VALIDATE">Document Validate</SelectItem>
              <SelectItem value="DOCUMENT_DELETE">Document Delete</SelectItem>
              <SelectItem value="USER_LOGIN">User Login</SelectItem>
              <SelectItem value="USER_LOGOUT">User Logout</SelectItem>
            </SelectContent>
          </Select>

          {isAdmin && (
            <Button
              variant={showAllUsers ? "default" : "outline"}
              size="sm"
              onClick={() => setShowAllUsers(!showAllUsers)}
              className="gap-2"
            >
              <User className="w-4 h-4" />
              {showAllUsers ? "All Users" : "My Logs"}
            </Button>
          )}

          <span className="text-xs text-muted-foreground ml-auto">
            {filtered.length} event{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        <Card className="bg-card border-border">
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-12 rounded-lg bg-muted animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16">
                <ClipboardList className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-foreground font-medium">No audit logs found</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {search || actionFilter !== "all"
                    ? "Try adjusting your filters"
                    : "Actions will appear here as you use the platform"}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                <div className="grid grid-cols-12 gap-3 px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  <div className="col-span-1">St</div>
                  <div className="col-span-3">Action</div>
                  <div className="col-span-4">Details</div>
                  <div className="col-span-2">User</div>
                  <div className="col-span-2">Time</div>
                </div>

                {filtered.map((log) => {
                  const Icon = ACTION_ICONS[log.action ?? ""] ?? ClipboardList;
                  return (
                    <div key={log.id} className="grid grid-cols-12 gap-3 px-4 py-3 items-center hover:bg-muted/30 transition-colors">
                      <div className="col-span-1 flex items-center">
                        <StatusDot status={log.status ?? "success"} />
                      </div>
                      <div className="col-span-3 flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                          <Icon className="w-3.5 h-3.5 text-primary" />
                        </div>
                        <span className="text-xs font-mono text-foreground truncate">{log.action}</span>
                      </div>
                      <div className="col-span-4 min-w-0">
                        <p className="text-xs text-muted-foreground truncate" title={log.details ?? ""}>
                          {log.details ?? "—"}
                        </p>
                        {log.documentId && (
                          <p className="text-xs text-muted-foreground/60">Doc #{log.documentId}</p>
                        )}
                      </div>
                      <div className="col-span-2 min-w-0">
                        <p className="text-xs text-muted-foreground truncate">{log.userEmail ?? "—"}</p>
                      </div>
                      <div className="col-span-2">
                        <p className="text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <p className="text-xs text-muted-foreground/60">
                          {new Date(log.createdAt).toLocaleDateString()}
                        </p>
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
