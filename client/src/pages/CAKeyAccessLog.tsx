/**
 * CAKeyAccessLog.tsx
 * Audit viewer for CA private key decryption events.
 * Shows every time the CA_PRIVATE key was loaded from pki_pk_certificate,
 * who accessed it, when, for what reason, and whether it succeeded or failed.
 */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ShieldCheck, ShieldX, Key, Clock, User, AlertTriangle,
  CheckCircle2, XCircle, RefreshCw, ChevronLeft, ChevronRight,
  Filter, Search, Trash2, Download, Info
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
interface LogEntry {
  id: number;
  accessedBy: string;
  userName: string;
  action: string;
  success: boolean;
  keyId: string;
  reason: string;
  error: string | null;
  accessedAt: Date;
}

interface CAKeyInfo {
  id: number;
  keyId: string;
  keyName: string;
  algorithm: string;
  version: number;
  status: string;
  subjectDn: string;
  fingerprint: string;
  accessCount: number;
  lastAccessedAt: Date | null;
  lastAccessedBy: string | null;
  lastAccessReason: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  description: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString();
}

function reasonLabel(reason: string): string {
  const map: Record<string, string> = {
    "staff-provisioning":    "Staff Provisioning",
    "certificate_issuance":  "Certificate Issuance",
    "auto_generate":         "Auto-Generate",
    "key_rotation":          "Key Rotation",
    "system":                "System",
  };
  return map[reason] || reason;
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function CAKeyAccessLog() {
  const [page, setPage]             = useState(1);
  const [pageSize]                  = useState(50);
  const [status, setStatus]         = useState<"all" | "success" | "failed">("all");
  const [accessedBy, setAccessedBy] = useState("");
  const [reason, setReason]         = useState("");
  const [dateFrom, setDateFrom]     = useState("");
  const [dateTo, setDateTo]         = useState("");
  const [showHelp, setShowHelp]     = useState(false);

  // Stable query input
  const queryInput = useMemo(() => ({
    page, pageSize, status,
    accessedBy: accessedBy || undefined,
    reason:     reason     || undefined,
    dateFrom:   dateFrom   || undefined,
    dateTo:     dateTo     || undefined,
  }), [page, pageSize, status, accessedBy, reason, dateFrom, dateTo]);

  const { data, isLoading, refetch } = trpc.staffPki.caKeyAccessLog.useQuery(queryInput);
  const { data: caKey }              = trpc.staffPki.caKeyInfo.useQuery();

  // Delete mutation (clears a single audit log entry) — placeholder if procedure exists
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const deleteMut = (trpc.staffPki as any).deleteAuditLogEntry?.useMutation?.({
    onSuccess: () => refetch(),
  });

  // Export CSV
  function exportCSV() {
    if (!data?.entries?.length) return;
    const header = "ID,Accessed By,User Name,Success,Reason,Error,Accessed At\n";
    const rows = data.entries.map((e: LogEntry) =>
      `${e.id},"${e.accessedBy}","${e.userName}",${e.success},"${e.reason}","${e.error ?? ""}","${fmtDate(e.accessedAt)}"`
    ).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href     = url;
    a.download = `ca-key-access-log-${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const stats = data?.stats;

  return (
    <TooltipProvider>
      <div className="p-6 space-y-6 max-w-7xl mx-auto">

        {/* ── Page Header ──────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <Key className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">CA Key Access Log</h1>
              <p className="text-sm text-muted-foreground">
                Audit trail for every CA private key decryption event
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" onClick={() => setShowHelp(h => !h)}>
                  <Info className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Alt+F1 — Toggle contextual help</TooltipContent>
            </Tooltip>
            <Button variant="outline" size="sm" onClick={exportCSV} disabled={!data?.entries?.length}>
              <Download className="w-4 h-4 mr-1" /> Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="w-4 h-4 mr-1" /> Refresh
            </Button>
          </div>
        </div>

        {/* ── Alt+F1 Help Panel ─────────────────────────────────────────────── */}
        {showHelp && (
          <Card className="border-blue-500/30 bg-blue-500/5">
            <CardContent className="pt-4 text-sm text-muted-foreground space-y-1">
              <p><strong>CA Key Access Log</strong> — Records every time the CA private key was decrypted from the <code>pki_pk_certificate</code> table.</p>
              <p><strong>CA Key Info card</strong> — Shows the currently active CA_PRIVATE key: its fingerprint, algorithm, version, and total access count.</p>
              <p><strong>Stats cards</strong> — Total accesses, successful decryptions, failed attempts, and last access time.</p>
              <p><strong>Filters</strong> — Filter by status (all/success/failed), accessed-by email, reason keyword, and date range.</p>
              <p><strong>Table</strong> — Each row is one decryption event. <span className="text-green-400">Green = success</span>, <span className="text-red-400">Red = failure</span>. Failure rows show the error message.</p>
              <p><strong>Database objects used:</strong> <code>audit_logs</code> (action IN CA_KEY_DECRYPTED, CA_KEY_DECRYPT_FAILED), <code>pki_pk_certificate</code></p>
            </CardContent>
          </Card>
        )}

        {/* ── CA Key Info Banner ────────────────────────────────────────────── */}
        {caKey && (
          <Card className="border-amber-500/20 bg-amber-500/5">
            <CardContent className="pt-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Active CA Key</p>
                  <p className="font-medium text-foreground">{caKey.keyName}</p>
                  <p className="text-xs text-muted-foreground">{caKey.algorithm} · v{caKey.version}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Fingerprint</p>
                  <p className="font-mono text-xs text-amber-400 break-all">{caKey.fingerprint?.slice(0, 32)}…</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Total Accesses</p>
                  <p className="text-2xl font-bold text-foreground">{caKey.accessCount}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Last Accessed</p>
                  <p className="text-xs text-foreground">{fmtDate(caKey.lastAccessedAt)}</p>
                  <p className="text-xs text-muted-foreground">{caKey.lastAccessedBy ?? "—"}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Stats Cards ───────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <Key className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats?.total ?? 0}</p>
                <p className="text-xs text-muted-foreground">Total Events</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-500/10">
                <ShieldCheck className="w-5 h-5 text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold text-green-400">{stats?.successes ?? 0}</p>
                <p className="text-xs text-muted-foreground">Successful</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-red-500/10">
                <ShieldX className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <p className="text-2xl font-bold text-red-400">{stats?.failures ?? 0}</p>
                <p className="text-xs text-muted-foreground">Failed</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-purple-500/10">
                <Clock className="w-5 h-5 text-purple-400" />
              </div>
              <div>
                <p className="text-sm font-medium">{fmtDate(stats?.lastAccess)}</p>
                <p className="text-xs text-muted-foreground">Last Access</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ── Filters ───────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Filter className="w-4 h-4" /> Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <Select value={status} onValueChange={(v: any) => { setStatus(v); setPage(1); }}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Events</SelectItem>
                  <SelectItem value="success">Success Only</SelectItem>
                  <SelectItem value="failed">Failed Only</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative">
                <Search className="absolute left-2 top-1.5 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  className="h-8 text-xs pl-7"
                  placeholder="Accessed by…"
                  value={accessedBy}
                  onChange={e => { setAccessedBy(e.target.value); setPage(1); }}
                />
              </div>

              <div className="relative">
                <Search className="absolute left-2 top-1.5 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  className="h-8 text-xs pl-7"
                  placeholder="Reason keyword…"
                  value={reason}
                  onChange={e => { setReason(e.target.value); setPage(1); }}
                />
              </div>

              <Input
                type="date"
                className="h-8 text-xs"
                value={dateFrom}
                onChange={e => { setDateFrom(e.target.value); setPage(1); }}
                title="From date"
              />
              <Input
                type="date"
                className="h-8 text-xs"
                value={dateTo}
                onChange={e => { setDateTo(e.target.value); setPage(1); }}
                title="To date"
              />

              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setStatus("all"); setAccessedBy(""); setReason("");
                  setDateFrom(""); setDateTo(""); setPage(1);
                }}
              >
                Clear
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ── Log Table ─────────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-sm">
              Access Events
              {data && (
                <span className="ml-2 text-muted-foreground font-normal">
                  ({data.total} total, page {data.page} of {data.totalPages})
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
                <RefreshCw className="w-4 h-4 animate-spin mr-2" /> Loading…
              </div>
            ) : !data?.entries?.length ? (
              <div className="flex flex-col items-center justify-center h-32 text-muted-foreground text-sm gap-2">
                <Key className="w-8 h-8 opacity-30" />
                <p>No CA key access events found.</p>
                <p className="text-xs">Events are recorded every time the CA private key is decrypted.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="text-xs">
                      <TableHead className="w-8">#</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Accessed By</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Key ID</TableHead>
                      <TableHead>Error</TableHead>
                      <TableHead>Accessed At</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.entries.map((entry: LogEntry) => (
                      <TableRow
                        key={entry.id}
                        className={entry.success ? "" : "bg-red-500/5 hover:bg-red-500/10"}
                      >
                        <TableCell className="text-xs text-muted-foreground">{entry.id}</TableCell>
                        <TableCell>
                          {entry.success ? (
                            <Badge variant="outline" className="text-green-400 border-green-500/30 bg-green-500/10 text-xs gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Success
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-red-400 border-red-500/30 bg-red-500/10 text-xs gap-1">
                              <XCircle className="w-3 h-3" /> Failed
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-muted-foreground" />
                            <div>
                              <p className="text-xs font-medium">{entry.accessedBy}</p>
                              {entry.userName && entry.userName !== entry.accessedBy && (
                                <p className="text-xs text-muted-foreground">{entry.userName}</p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-xs">
                            {reasonLabel(entry.reason)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs text-muted-foreground">
                            {entry.keyId}
                          </span>
                        </TableCell>
                        <TableCell>
                          {entry.error ? (
                            <Tooltip>
                              <TooltipTrigger>
                                <div className="flex items-center gap-1 text-red-400 text-xs">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  <span className="truncate max-w-[160px]">{entry.error}</span>
                                </div>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs text-xs">{entry.error}</TooltipContent>
                            </Tooltip>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="w-3 h-3" />
                            {fmtDate(entry.accessedAt)}
                          </div>
                        </TableCell>
                        <TableCell>
                          {deleteMut && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 text-muted-foreground hover:text-red-400"
                                  onClick={() => deleteMut.mutate({ id: entry.id })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Delete this log entry</TooltipContent>
                            </Tooltip>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Pagination ────────────────────────────────────────────────────── */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-center gap-3">
            <Button
              variant="outline" size="sm"
              disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {page} of {data.totalPages}
            </span>
            <Button
              variant="outline" size="sm"
              disabled={page >= data.totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
