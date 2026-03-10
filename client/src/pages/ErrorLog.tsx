import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  CheckCircle,
  Info,
  RefreshCw,
  Trash2,
  XCircle,
  ShieldAlert,
  Search,
  Filter,
  Clock,
  Activity,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
type Severity = "all" | "info" | "warn" | "error" | "critical";

interface ErrorEntry {
  id: number;
  severity: string;
  source: string;
  message: string;
  detail: string | null;
  context: string | null;
  resolved: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

interface ErrorStats {
  total: number;
  unresolved: number;
  last24h: number;
  bySeverity: { severity: string; count: number }[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function severityIcon(s: string) {
  switch (s) {
    case "critical": return <ShieldAlert className="w-4 h-4 text-red-600" />;
    case "error":    return <XCircle className="w-4 h-4 text-orange-500" />;
    case "warn":     return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
    case "info":     return <Info className="w-4 h-4 text-blue-400" />;
    default:         return <Info className="w-4 h-4 text-gray-400" />;
  }
}

function severityBadge(s: string) {
  const variants: Record<string, string> = {
    critical: "bg-red-100 text-red-700 border-red-300",
    error:    "bg-orange-100 text-orange-700 border-orange-300",
    warn:     "bg-yellow-100 text-yellow-700 border-yellow-300",
    info:     "bg-blue-100 text-blue-700 border-blue-300",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border ${variants[s] ?? "bg-gray-100 text-gray-600 border-gray-300"}`}>
      {severityIcon(s)}
      {s.toUpperCase()}
    </span>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString();
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function ErrorLog() {
  const [severity, setSeverity] = useState<Severity>("all");
  const [search, setSearch] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  // ── Queries ──────────────────────────────────────────────────────────────────
  const { data: statsData, refetch: refetchStats } = trpc.errorLog.stats.useQuery(undefined, {
    refetchInterval: autoRefresh ? 15000 : false,
  });

  const { data: listData, isLoading, refetch: refetchList } = trpc.errorLog.list.useQuery(
    {
      severity,
      resolved: showResolved ? undefined : false,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    },
    { refetchInterval: autoRefresh ? 15000 : false }
  );

  const stats: ErrorStats | undefined = statsData as ErrorStats | undefined;
  const entries: ErrorEntry[] = (listData as ErrorEntry[] | undefined) ?? [];

  // ── Filter by search client-side ──────────────────────────────────────────
  const filtered = search.trim()
    ? entries.filter(
        e =>
          e.message.toLowerCase().includes(search.toLowerCase()) ||
          e.source.toLowerCase().includes(search.toLowerCase()) ||
          (e.detail ?? "").toLowerCase().includes(search.toLowerCase())
      )
    : entries;

  // ── Mutations ─────────────────────────────────────────────────────────────
  const utils = trpc.useUtils();

  const resolveMutation = trpc.errorLog.resolve.useMutation({
    onSuccess: () => {
      utils.errorLog.list.invalidate();
      utils.errorLog.stats.invalidate();
      toast.success("Error marked as resolved");
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.errorLog.delete.useMutation({
    onSuccess: () => {
      utils.errorLog.list.invalidate();
      utils.errorLog.stats.invalidate();
      toast.success("Entry deleted");
    },
    onError: (e) => toast.error(e.message),
  });

  const clearMutation = trpc.errorLog.clear.useMutation({
    onSuccess: (data) => {
      utils.errorLog.list.invalidate();
      utils.errorLog.stats.invalidate();
      toast.success(`Cleared ${(data as { deleted: number }).deleted} entries`);
    },
    onError: (e) => toast.error(e.message),
  });

  // ── Auto-refresh countdown ────────────────────────────────────────────────
  const [countdown, setCountdown] = useState(15);
  useEffect(() => {
    if (!autoRefresh) return;
    setCountdown(15);
    const interval = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) { refetchList(); refetchStats(); return 15; }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [autoRefresh, refetchList, refetchStats]);

  // ── Stat cards ────────────────────────────────────────────────────────────
  const statCards = [
    { label: "Total Entries", value: stats?.total ?? 0, icon: <Activity className="w-5 h-5 text-slate-400" />, color: "text-slate-700" },
    { label: "Unresolved", value: stats?.unresolved ?? 0, icon: <XCircle className="w-5 h-5 text-orange-400" />, color: "text-orange-600" },
    { label: "Last 24 Hours", value: stats?.last24h ?? 0, icon: <Clock className="w-5 h-5 text-blue-400" />, color: "text-blue-600" },
    {
      label: "Critical",
      value: stats?.bySeverity?.find(s => s.severity === "critical")?.count ?? 0,
      icon: <ShieldAlert className="w-5 h-5 text-red-400" />,
      color: "text-red-600",
    },
  ];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Error Log</h1>
          <p className="text-sm text-muted-foreground mt-1">
            System errors, warnings, and background job events — updated every 15 seconds
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => { refetchList(); refetchStats(); setCountdown(15); }}
            className="gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </Button>
          <Button
            variant={autoRefresh ? "default" : "outline"}
            size="sm"
            onClick={() => setAutoRefresh(v => !v)}
            className="gap-2"
          >
            <Clock className="w-4 h-4" />
            {autoRefresh ? `Auto (${countdown}s)` : "Auto Off"}
          </Button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map(c => (
          <Card key={c.label} className="border shadow-sm">
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">{c.label}</span>
                {c.icon}
              </div>
              <div className={`text-3xl font-bold mt-1 ${c.color}`}>{c.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card className="border shadow-sm">
        <CardContent className="pt-4 pb-3">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search message, source..."
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(0); }}
                className="pl-9"
              />
            </div>

            <Select value={severity} onValueChange={v => { setSeverity(v as Severity); setPage(0); }}>
              <SelectTrigger className="w-40">
                <Filter className="w-4 h-4 mr-1" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Severities</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
                <SelectItem value="error">Error</SelectItem>
                <SelectItem value="warn">Warning</SelectItem>
                <SelectItem value="info">Info</SelectItem>
              </SelectContent>
            </Select>

            <Button
              variant={showResolved ? "default" : "outline"}
              size="sm"
              onClick={() => setShowResolved(v => !v)}
              className="gap-2"
            >
              <CheckCircle className="w-4 h-4" />
              {showResolved ? "Showing All" : "Show Resolved"}
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="gap-2 text-orange-600 border-orange-300 hover:bg-orange-50"
              onClick={() => {
                if (confirm("Clear all resolved entries?")) {
                  clearMutation.mutate({ resolvedOnly: true });
                }
              }}
            >
              <Trash2 className="w-4 h-4" />
              Clear Resolved
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="gap-2 text-red-600 border-red-300 hover:bg-red-50"
              onClick={() => {
                if (confirm("Clear all entries older than 30 days?")) {
                  clearMutation.mutate({ olderThanDays: 30 });
                }
              }}
            >
              <Trash2 className="w-4 h-4" />
              Clear 30d+
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Log Table */}
      <Card className="border shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">
            {isLoading ? "Loading..." : `${filtered.length} entries`}
            {search && <span className="text-muted-foreground font-normal text-sm ml-2">matching "{search}"</span>}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <CheckCircle className="w-12 h-12 mb-3 text-green-400" />
              <p className="font-medium">No errors found</p>
              <p className="text-sm mt-1">The system is running cleanly</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(entry => (
                <div
                  key={entry.id}
                  className={`px-4 py-3 hover:bg-muted/30 transition-colors ${entry.resolved ? "opacity-60" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    {/* Severity badge */}
                    <div className="mt-0.5 flex-shrink-0">
                      {severityBadge(entry.severity)}
                    </div>

                    {/* Main content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm text-foreground truncate">{entry.message}</span>
                        <Badge variant="outline" className="text-xs font-mono">{entry.source}</Badge>
                        {entry.resolved && (
                          <Badge className="text-xs bg-green-100 text-green-700 border-green-300">Resolved</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {formatDate(entry.createdAt)}
                        {entry.resolved && entry.resolvedAt && (
                          <span className="ml-2">· Resolved {formatDate(entry.resolvedAt)}</span>
                        )}
                      </div>

                      {/* Expandable detail */}
                      {(entry.detail || entry.context) && (
                        <button
                          className="text-xs text-blue-500 hover:underline mt-1"
                          onClick={() => setExpandedId(expandedId === entry.id ? null : entry.id)}
                        >
                          {expandedId === entry.id ? "Hide details" : "Show details"}
                        </button>
                      )}
                      {expandedId === entry.id && (
                        <div className="mt-2 space-y-1">
                          {entry.detail && (
                            <pre className="text-xs bg-muted rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                              {entry.detail}
                            </pre>
                          )}
                          {entry.context && (
                            <pre className="text-xs bg-muted rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                              {JSON.stringify(JSON.parse(entry.context), null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {!entry.resolved && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-green-600 hover:text-green-700 hover:bg-green-50"
                          onClick={() => resolveMutation.mutate({ id: entry.id })}
                          title="Mark as resolved"
                        >
                          <CheckCircle className="w-4 h-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-red-500 hover:text-red-600 hover:bg-red-50"
                        onClick={() => {
                          if (confirm("Delete this entry?")) {
                            deleteMutation.mutate({ id: entry.id });
                          }
                        }}
                        title="Delete entry"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {entries.length === PAGE_SIZE && (
        <div className="flex justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
            Previous
          </Button>
          <span className="text-sm text-muted-foreground self-center">Page {page + 1}</span>
          <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
