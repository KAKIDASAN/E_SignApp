/**
 * DocumentHistory — Unified history of all signed (outgoing) and validated (incoming) documents.
 * Every element is wrapped in HelpNode for Alt+F1 contextual help.
 */
import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode, HelpButton } from "@/components/HelpSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";
import {
  FileText, CheckCircle2, XCircle, AlertTriangle, Clock,
  ArrowDownToLine, ArrowUpFromLine, Search, Filter, RefreshCw,
  Shield, User, PlayCircle, Trash2, Download, Link2, PenLine
} from "lucide-react";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; class: string; Icon: typeof CheckCircle2 }> = {
    valid:      { label: "Valid",      class: "bg-green-100 text-green-700 border-green-200",     Icon: CheckCircle2 },
    invalid:    { label: "Invalid",    class: "bg-red-100 text-red-700 border-red-200",           Icon: XCircle },
    warning:    { label: "Warning",    class: "bg-amber-100 text-amber-700 border-amber-200",     Icon: AlertTriangle },
    pending:    { label: "Pending",    class: "bg-blue-100 text-blue-700 border-blue-200",        Icon: Clock },
    validating: { label: "Validating", class: "bg-purple-100 text-purple-700 border-purple-200", Icon: RefreshCw },
    signed:     { label: "Signed",     class: "bg-indigo-100 text-indigo-700 border-indigo-200", Icon: Shield },
  };
  const cfg = map[status] ?? map.pending;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.class}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function DirectionBadge({ direction }: { direction: string }) {
  if (direction === "signed_out") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-600 border border-indigo-200">
        <ArrowUpFromLine className="w-3 h-3" /> Signed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-teal-50 text-teal-600 border border-teal-200">
      <ArrowDownToLine className="w-3 h-3" /> Validated
    </span>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DocumentHistory() {
  const [search, setSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [revalidateResult, setRevalidateResult] = useState<{ total: number; valid: number; invalid: number; errors: number } | null>(null);
  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const PAGE_SIZE = 15;

  const offset = (page - 1) * PAGE_SIZE;
  const { data, isLoading, refetch } = trpc.documents.list.useQuery({
    limit: PAGE_SIZE,
    offset,
  });

  const utils = trpc.useUtils();

  const revalidateAllMut = trpc.documents.revalidateAll.useMutation({
    onSuccess: (result) => {
      setRevalidateResult(result);
      utils.documents.list.invalidate();
    },
  });

  const deleteMut = trpc.documents.delete.useMutation({
    onSuccess: () => {
      setDeleteTarget(null);
      utils.documents.list.invalidate();
    },
  });

  const documents = (Array.isArray(data) ? data : []) as unknown as Record<string, unknown>[];
  const total = documents.length < PAGE_SIZE ? offset + documents.length : offset + PAGE_SIZE + 1;

  // Client-side filter
  const filtered = documents.filter(doc => {
    const name = String(doc.originalName ?? doc.filename ?? "").toLowerCase();
    const matchSearch = !search || name.includes(search.toLowerCase());
    const matchDir = directionFilter === "all" || doc.direction === directionFilter;
    const matchStatus = statusFilter === "all" || doc.status === statusFilter;
    return matchSearch && matchDir && matchStatus;
  });

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <AppLayout title="Document History">
      <div className="space-y-6">

        {/* ── Header ── */}
        <HelpNode
          id="dh-header"
          title="Document History"
          description="A complete, persistent record of every document that has passed through this platform — both documents you have signed (outgoing, direction = 'signed_out') and documents whose signatures you have validated (incoming, direction = 'validated_in'). Records can be deleted individually using the trash icon on each row. Each record includes the document name, file size, MIME type, signature format, signer identity, risk score, ETSI compliance level, and the full validation result."
          standard="ETSI EN 319 102-1 / ISO 27001 Audit Trail"
          category="general"
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground">Document History</h1>
              <p className="text-slate-500 text-sm mt-1">
                All signed and validated documents — persistent SQL Server record
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                <RefreshCw className="w-4 h-4 mr-2" /> Refresh
              </Button>
              <Button
                size="sm"
                variant="default"
                disabled={revalidateAllMut.isPending}
                onClick={() => { setRevalidateResult(null); revalidateAllMut.mutate({}); }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {revalidateAllMut.isPending ? (
                  <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Re-validating…</>
                ) : (
                  <><PlayCircle className="w-4 h-4 mr-2" /> Re-validate All</>
                )}
              </Button>
            </div>
          </div>
        </HelpNode>

        {/* ── Re-validate Result Banner ── */}
        {revalidateResult && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3 text-sm">
              <CheckCircle2 className="w-4 h-4 text-indigo-600" />
              <span className="font-medium text-indigo-800">
                Re-validation complete — {revalidateResult.total} document{revalidateResult.total !== 1 ? "s" : ""} processed
              </span>
              <span className="text-green-700 font-semibold">{revalidateResult.valid} valid</span>
              {revalidateResult.invalid > 0 && <span className="text-red-600 font-semibold">{revalidateResult.invalid} invalid</span>}
              {revalidateResult.errors > 0 && <span className="text-amber-600 font-semibold">{revalidateResult.errors} error{revalidateResult.errors !== 1 ? "s" : ""}</span>}
            </div>
            <button onClick={() => setRevalidateResult(null)} className="text-indigo-400 hover:text-indigo-600 text-lg leading-none">&times;</button>
          </div>
        )}

        {/* ── Stats Row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Documents", value: total, icon: FileText, color: "text-blue-600", help: "Total number of documents in the history, including both signed and validated documents.", id: "dh-stat-total" },
            { label: "Signed (Out)", value: documents.filter(d => d.direction === "signed_out").length, icon: ArrowUpFromLine, color: "text-indigo-600", help: "Documents you have signed using this platform. These are outgoing documents where you are the signer.", id: "dh-stat-signed" },
            { label: "Validated (In)", value: documents.filter(d => d.direction === "validated_in").length, icon: ArrowDownToLine, color: "text-teal-600", help: "Documents submitted for signature validation. These are incoming documents where you verified someone else's signature.", id: "dh-stat-validated" },
            { label: "Valid", value: documents.filter(d => d.status === "valid").length, icon: CheckCircle2, color: "text-green-600", help: "Documents with a valid signature status — all PKI checks passed.", id: "dh-stat-valid" },
          ].map(stat => {
            const Icon = stat.icon;
            return (
              <HelpNode key={stat.id} id={stat.id} title={stat.label} description={stat.help} category="general">
                <Card className="border-border">
                  <CardContent className="p-4 flex items-center gap-3">
                    <Icon className={`w-5 h-5 ${stat.color}`} />
                    <div>
                      <p className="text-xl font-bold text-slate-800">{stat.value}</p>
                      <p className="text-xs text-slate-500">{stat.label}</p>
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>
            );
          })}
        </div>

        {/* ── Filters ── */}
        <HelpNode
          id="dh-filters"
          title="Search and Filter Controls"
          description="Filter the document history by name, direction (signed or validated), and status. The search is applied to the document file name. Direction filter: 'Signed' shows only documents you signed; 'Validated' shows only documents submitted for validation. Status filter: 'Valid' shows documents that passed all PKI checks; 'Invalid' shows documents that failed."
          category="general"
        >
          <Card className="border-border">
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    placeholder="Search by document name..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <HelpNode id="dh-dir-filter" title="Direction Filter" description="Filter by document direction. 'Signed' = documents you signed (outgoing). 'Validated' = documents whose signatures you verified (incoming). 'All' = show both." category="general">
                  <Select value={directionFilter} onValueChange={setDirectionFilter}>
                    <SelectTrigger className="w-40">
                      <Filter className="w-3 h-3 mr-1" />
                      <SelectValue placeholder="Direction" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Directions</SelectItem>
                      <SelectItem value="signed_out">Signed (Out)</SelectItem>
                      <SelectItem value="validated_in">Validated (In)</SelectItem>
                    </SelectContent>
                  </Select>
                </HelpNode>
                <HelpNode id="dh-status-filter" title="Status Filter" description="Filter by validation status. Valid = all PKI checks passed. Invalid = one or more checks failed. Warning = valid with advisory issues. Pending = not yet processed." category="signature">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-36">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="valid">Valid</SelectItem>
                      <SelectItem value="invalid">Invalid</SelectItem>
                      <SelectItem value="warning">Warning</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </HelpNode>
              </div>
            </CardContent>
          </Card>
        </HelpNode>

        {/* ── Document Table ── */}
        <HelpNode
          id="dh-table"
          title="Document History Table"
          description="Each row represents one document. Columns: Direction (signed out or validated in), Document Name (original file name), Format (PAdES/CAdES/XAdES/JAdES/VC), Status (valid/invalid/warning/pending), Signer (certificate subject of the signer), Risk Score (0–100 composite PKI trust score), Compliance Level (ETSI EN 319 102-1 level: B, B-T, B-LT, B-LTA), Date (when the document was processed), and Actions (View report or Delete record). Deleting a record also removes all associated validation records via cascade."
          standard="ETSI EN 319 102-1 / RFC 5280"
          category="general"
        >
          <Card className="border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-muted-foreground">
                {filtered.length} document{filtered.length !== 1 ? "s" : ""} found
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-8 text-center text-slate-400">
                  <RefreshCw className="w-6 h-6 mx-auto mb-2 animate-spin" />
                  Loading document history...
                </div>
              ) : filtered.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <FileText className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="font-medium">No documents found</p>
                  <p className="text-sm mt-1">Sign or validate a document to see it here</p>
                  <div className="flex justify-center gap-3 mt-4">
                    <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700 text-white">
                      <Link href="/sign">Sign a Document</Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href="/validate">Validate a Document</Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        {[
                          { id: "th-dir",    label: "Direction",  help: "Whether this document was signed by you (outgoing) or validated by you (incoming)." },
                          { id: "th-name",   label: "Document",   help: "The original file name of the document." },
                          { id: "th-format", label: "Format",     help: "The digital signature format detected: PAdES (PDF), CAdES (CMS), XAdES (XML), JAdES (JSON), or VC (W3C Verifiable Credential)." },
                          { id: "th-status", label: "Status",     help: "The overall validation result: Valid (all checks passed), Invalid (one or more checks failed), Warning (valid with advisory issues), Pending (not yet processed)." },
                          { id: "th-signer", label: "Signer",     help: "The Distinguished Name (DN) of the certificate subject — the identity of the person or organization that signed the document, as stated in their X.509 certificate." },
                          { id: "th-risk",   label: "Risk",       help: "The composite 0–100 risk score. Higher = more trusted. Computed from 7 factors: signature integrity, certificate trust, revocation status, timestamp quality, algorithm strength, policy compliance, and post-quantum readiness." },
                          { id: "th-level",  label: "ETSI Level", help: "The ETSI EN 319 102-1 compliance level: B (basic), B-T (with trusted timestamp), B-LT (with long-term validation material), B-LTA (with archive timestamp — highest level, suitable for 30+ year retention)." },
                          { id: "th-date",   label: "Date",       help: "The UTC date and time when this document was processed by the platform." },
                          { id: "th-action", label: "Actions",    help: "View the full validation report, or delete this record. Deletion also removes all associated validation records and is logged in the audit trail." },
                        ].map(col => (
                          <th key={col.id} className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{col.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((doc, i) => (
                        <tr key={String(doc.id ?? i)} className="border-b border-slate-50 hover:bg-slate-50 transition-colors group">
                          <td className="px-4 py-3">
                            <DirectionBadge direction={String(doc.direction ?? "validated_in")} />
                          </td>
                          <td className="px-4 py-3 max-w-[200px]">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="font-medium text-muted-foreground truncate">{String(doc.originalName ?? doc.filename ?? "Unknown")}</p>
                                <p className="text-xs text-slate-400">{((Number(doc.fileSize ?? 0)) / 1024).toFixed(1)} KB</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {doc.signatureFormat ? (
                              <Badge variant="outline" className="text-xs font-mono">{String(doc.signatureFormat)}</Badge>
                            ) : (
                              <span className="text-slate-300 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={String(doc.status ?? "pending")} />
                          </td>
                          <td className="px-4 py-3 max-w-[160px]">
                            {doc.signerSubject ? (
                              <div className="flex items-center gap-1">
                                <User className="w-3 h-3 text-slate-400 flex-shrink-0" />
                                <span className="text-xs text-muted-foreground truncate">{String(doc.signerSubject)}</span>
                              </div>
                            ) : (
                              <span className="text-slate-300 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {doc.riskScore != null ? (
                              <div className="flex items-center gap-1.5">
                                <div className="w-12 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${Number(doc.riskScore) >= 90 ? "bg-green-500" : Number(doc.riskScore) >= 70 ? "bg-blue-500" : Number(doc.riskScore) >= 50 ? "bg-amber-500" : "bg-red-500"}`}
                                    style={{ width: `${doc.riskScore}%` }}
                                  />
                                </div>
                                <span className={`text-xs font-semibold ${Number(doc.riskScore) >= 90 ? "text-green-600" : Number(doc.riskScore) >= 70 ? "text-blue-600" : Number(doc.riskScore) >= 50 ? "text-amber-600" : "text-red-600"}`}>
                                  {String(doc.riskScore)}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-300 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {doc.complianceLevel ? (
                              <Badge variant="outline" className="text-xs">{String(doc.complianceLevel)}</Badge>
                            ) : (
                              <span className="text-slate-300 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                            {doc.createdAt ? new Date(String(doc.createdAt)).toLocaleString() : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <Button asChild size="sm" variant="ghost" className="h-7 text-xs">
                                <Link href={`/documents/${doc.id}`}>View</Link>
                              </Button>
                              <Button asChild size="sm" variant="ghost" className="h-7 text-xs text-purple-600 hover:text-purple-700 hover:bg-purple-50 opacity-0 group-hover:opacity-100 transition-opacity" title="Sign this document">
                                <Link href="/sign"><PenLine className="w-3 h-3 mr-1" />Sign</Link>
                              </Button>
                              {/* P7 chain download — only shown for signed_out documents that have a stored .p7b */}
                              {doc.direction === "signed_out" && Boolean(doc.p7bUrl) && (
                                <a
                                  href={String(doc.p7bUrl ?? "")}
                                  download={`${String(doc.originalName ?? doc.filename ?? "chain").replace(/\.[^.]+$/, "")}.p7b`}
                                  title="Download certificate chain (.p7b)"
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                                title="Delete record"
                                onClick={() => setDeleteTarget({ id: Number(doc.id), name: String(doc.originalName ?? doc.filename ?? "this document") })}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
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
        </HelpNode>

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <HelpNode
            id="dh-pagination"
            title="Pagination Controls"
            description="Navigate through pages of document history. Each page shows 15 documents. The total count shown above the table reflects all documents matching the current filter, not just the current page."
            category="general"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">
                Page {page} of {totalPages} · {total} total documents
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </HelpNode>
        )}

        <HelpButton />
      </div>

      {/* ── Delete Confirmation Dialog ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-red-500" />
              Delete Document Record
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold text-foreground">{deleteTarget?.name}</span>?
              <br /><br />
              This will remove the document record and all associated validation results from the database. The action is logged in the audit trail but <strong>cannot be undone</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMut.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMut.isPending}
              className="bg-red-600 hover:bg-red-700 text-white focus:ring-red-600"
              onClick={() => {
                if (deleteTarget) {
                  deleteMut.mutate({ id: deleteTarget.id });
                }
              }}
            >
              {deleteMut.isPending ? (
                <><RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Deleting…</>
              ) : (
                <><Trash2 className="w-3.5 h-3.5 mr-1.5" /> Delete Permanently</>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
