import { useState, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  GitMerge, Upload, Users, CheckCircle2, XCircle, Clock, Download,
  Plus, Search, ChevronDown, ChevronUp, FileText, Loader2, AlertCircle,
  Shield, Hash, Calendar, Building2, User, RefreshCw,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
interface SignerResult {
  staffMemberId: number;
  name: string;
  status: "signed" | "failed" | "pending";
  signatureId?: string;
  certSerial?: string;
  certSubject?: string;
  certIssuer?: string;
  certNotBefore?: string;
  certNotAfter?: string;
  docHash?: string;
  sigAlgorithm?: string;
  error?: string;
  downloadUrl?: string;
}

// ─── Quick Add Staff Modal ─────────────────────────────────────────────────
function QuickAddModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [form, setForm] = useState({ fullName: "", email: "", department: "", jobTitle: "" });
  const addMutation = trpc.staffPki.quickAddMember.useMutation({
    onSuccess: () => {
      toast.success("Staff member added successfully");
      setForm({ fullName: "", email: "", department: "", jobTitle: "" });
      onAdded();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Staff Member
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label>Full Name *</Label>
            <Input placeholder="e.g. Ahmed Al-Rashid" value={form.fullName}
              onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} />
          </div>
          <div>
            <Label>Email *</Label>
            <Input type="email" placeholder="ahmed@company.com" value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <Label>Department</Label>
            <Input placeholder="e.g. Finance" value={form.department}
              onChange={e => setForm(f => ({ ...f, department: e.target.value }))} />
          </div>
          <div>
            <Label>Job Title</Label>
            <Input placeholder="e.g. CFO" value={form.jobTitle}
              onChange={e => setForm(f => ({ ...f, jobTitle: e.target.value }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!form.fullName || !form.email || addMutation.isPending}
            onClick={() => addMutation.mutate(form)}
          >
            {addMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
            Add Staff
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Signer Result Card ────────────────────────────────────────────────────
function SignerResultCard({ result }: { result: SignerResult }) {
  const [expanded, setExpanded] = useState(false);
  const statusColor =
    result.status === "signed" ? "text-green-400 border-green-500/30 bg-green-500/10" :
    result.status === "failed"  ? "text-red-400 border-red-500/30 bg-red-500/10" :
                                  "text-yellow-400 border-yellow-500/30 bg-yellow-500/10";
  const StatusIcon =
    result.status === "signed" ? CheckCircle2 :
    result.status === "failed"  ? XCircle : Clock;

  return (
    <div className={`rounded-lg border p-4 transition-all ${statusColor}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <StatusIcon className="w-5 h-5 flex-shrink-0" />
          <div>
            <p className="font-medium text-foreground">{result.name}</p>
            <p className="text-xs opacity-70">
              {result.status === "signed" ? `Sig ID: ${result.signatureId ?? "—"}` :
               result.status === "failed"  ? result.error ?? "Signing failed" :
               "Waiting..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {result.status === "signed" && result.downloadUrl && (
            <a href={result.downloadUrl} download>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Download className="w-3 h-3" /> Download
              </Button>
            </a>
          )}
          {result.status === "signed" && (
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
              onClick={() => setExpanded(e => !e)}>
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </Button>
          )}
        </div>
      </div>

      {expanded && result.status === "signed" && (
        <div className="mt-3 pt-3 border-t border-current/20 grid grid-cols-2 gap-2 text-xs text-foreground/80">
          <div className="flex items-center gap-1.5">
            <User className="w-3 h-3 opacity-50" />
            <span className="opacity-50">Signer:</span>
            <span className="font-mono truncate">{result.certSubject ?? "—"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Building2 className="w-3 h-3 opacity-50" />
            <span className="opacity-50">Issuer:</span>
            <span className="font-mono truncate">{result.certIssuer ?? "—"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Shield className="w-3 h-3 opacity-50" />
            <span className="opacity-50">Serial:</span>
            <span className="font-mono truncate">{result.certSerial ?? "—"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Hash className="w-3 h-3 opacity-50" />
            <span className="opacity-50">Algorithm:</span>
            <span className="font-mono">{result.sigAlgorithm ?? "—"}</span>
          </div>
          <div className="flex items-center gap-1.5 col-span-2">
            <Calendar className="w-3 h-3 opacity-50" />
            <span className="opacity-50">Valid:</span>
            <span className="font-mono">
              {result.certNotBefore ? new Date(result.certNotBefore).toLocaleDateString() : "—"}
              {" → "}
              {result.certNotAfter ? new Date(result.certNotAfter).toLocaleDateString() : "—"}
            </span>
          </div>
          {result.docHash && (
            <div className="flex items-center gap-1.5 col-span-2">
              <Hash className="w-3 h-3 opacity-50" />
              <span className="opacity-50">Doc Hash:</span>
              <span className="font-mono text-[10px] break-all">{result.docHash}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main MultiSign Page ───────────────────────────────────────────────────
export default function MultiSign() {
  // Document upload state
  const [file, setFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Staff selection state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showAddModal, setShowAddModal] = useState(false);

  // Format & signing options
  const [format, setFormat] = useState<"OOXML" | "CAdES" | "PAdES">("OOXML");
  const [reason, setReason] = useState("Multi-party approval");
  const [location, setLocation] = useState("Doha, Qatar");

  // Results state
  const [results, setResults] = useState<SignerResult[]>([]);
  const [isSigning, setIsSigning] = useState(false);

  // Fetch staff list
  const { data: staffData, refetch: refetchStaff } = trpc.staffPki.list.useQuery({
    page: 1, limit: 200, search: searchQuery,
  });
  const staffList = staffData?.items ?? [];

  // Multi-sign mutation
  const multiSignMutation = trpc.signing.multiSignDocument.useMutation({
    onSuccess: (data) => {
      setResults(data.results.map((r: any) => ({
        staffMemberId: r.staffMemberId,
        name: r.name,
        status: r.success ? "signed" : "failed",
        signatureId: r.signatureId,
        certSerial: r.certSerial,
        certSubject: r.certSubject,
        certIssuer: r.certIssuer,
        certNotBefore: r.certNotBefore,
        certNotAfter: r.certNotAfter,
        docHash: r.docHash,
        sigAlgorithm: r.sigAlgorithm,
        error: r.error,
        downloadUrl: r.downloadUrl,
      })));
      const successCount = data.results.filter((r: any) => r.success).length;
      const failCount = data.results.length - successCount;
      if (failCount === 0) {
        toast.success(`All ${successCount} signatures applied successfully`);
      } else {
        toast.warning(`${successCount} signed, ${failCount} failed`);
      }
      setIsSigning(false);
    },
    onError: (e) => {
      toast.error(e.message);
      setIsSigning(false);
    },
  });

  // File drop handling
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) loadFile(dropped);
  }, []);

  const loadFile = (f: File) => {
    setFile(f);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const b64 = (ev.target?.result as string).split(",")[1];
      setFileBase64(b64);
    };
    reader.readAsDataURL(f);
  };

  const toggleSigner = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSign = () => {
    if (!fileBase64 || selectedIds.size === 0) return;
    setIsSigning(true);
    setResults([]);
    multiSignMutation.mutate({
      fileBase64,
      fileName: file!.name,
      staffMemberIds: Array.from(selectedIds),
      format,
      reason,
      location,
    });
  };

  const resetAll = () => {
    setFile(null);
    setFileBase64("");
    setSelectedIds(new Set());
    setResults([]);
    setIsSigning(false);
  };

  const signedCount = results.filter(r => r.status === "signed").length;
  const failedCount = results.filter(r => r.status === "failed").length;
  const hasResults = results.length > 0;

  // Filter staff by search
  const filteredStaff = staffList.filter(s =>
    !searchQuery ||
    s.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.department?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.jobTitle?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <GitMerge className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Multi Sign</h1>
            <p className="text-sm text-muted-foreground">
              Sign a document with multiple staff members in one click
            </p>
          </div>
        </div>
        {hasResults && (
          <Button variant="outline" onClick={resetAll} className="gap-2">
            <RefreshCw className="w-4 h-4" /> New Session
          </Button>
        )}
      </div>

      {/* Results Panel (shown after signing) */}
      {hasResults && (
        <Card className="border-primary/20">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-primary" />
                Signing Results
              </CardTitle>
              <div className="flex gap-2">
                {signedCount > 0 && (
                  <Badge variant="outline" className="text-green-400 border-green-500/30 bg-green-500/10">
                    {signedCount} Signed
                  </Badge>
                )}
                {failedCount > 0 && (
                  <Badge variant="outline" className="text-red-400 border-red-500/30 bg-red-500/10">
                    {failedCount} Failed
                  </Badge>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {results.map((r, i) => <SignerResultCard key={i} result={r} />)}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Document Upload */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" /> Document
            </CardTitle>
            <CardDescription>Upload the document to sign</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Drop zone */}
            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                isDragging ? "border-primary bg-primary/5" :
                file ? "border-green-500/50 bg-green-500/5" :
                "border-border hover:border-primary/50"
              }`}
              onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".docx,.pdf,.xml"
                onChange={e => e.target.files?.[0] && loadFile(e.target.files[0])}
              />
              {file ? (
                <div className="flex flex-col items-center gap-2">
                  <FileText className="w-8 h-8 text-green-400" />
                  <p className="font-medium text-sm">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                  <Badge variant="outline" className="text-green-400 border-green-500/30">
                    Ready to sign
                  </Badge>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                  <Upload className="w-8 h-8" />
                  <p className="text-sm font-medium">Drop file here or click to browse</p>
                  <p className="text-xs">Supports .docx, .pdf, .xml</p>
                </div>
              )}
            </div>

            {/* Signing options */}
            <div className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Signature Format</Label>
                <Select value={format} onValueChange={v => setFormat(v as any)}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OOXML">OOXML (Word .docx)</SelectItem>
                    <SelectItem value="CAdES">CAdES (PDF / any file)</SelectItem>
                    <SelectItem value="PAdES">PAdES (PDF native)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Signing Reason</Label>
                <Input className="h-8 text-sm" value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="e.g. Multi-party approval" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Location</Label>
                <Input className="h-8 text-sm" value={location}
                  onChange={e => setLocation(e.target.value)}
                  placeholder="e.g. Doha, Qatar" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right: Staff Selection */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" /> Select Signers
                  {selectedIds.size > 0 && (
                    <Badge className="ml-1 text-xs">{selectedIds.size} selected</Badge>
                  )}
                </CardTitle>
                <CardDescription>Choose staff members to sign with</CardDescription>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                onClick={() => setShowAddModal(true)}>
                <Plus className="w-3 h-3" /> Add Staff
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                className="pl-8 h-8 text-sm"
                placeholder="Search by name, department..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Staff list */}
            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {filteredStaff.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>No staff members found</p>
                  <Button size="sm" variant="link" className="mt-1 text-xs"
                    onClick={() => setShowAddModal(true)}>
                    Add your first staff member
                  </Button>
                </div>
              ) : (
                filteredStaff.map(s => {
                  const isSelected = selectedIds.has(s.id);
                  const isProvisioned = s.pkiStatus === "active";
                  return (
                    <div
                      key={s.id}
                      onClick={() => toggleSigner(s.id)}
                      className={`flex items-center gap-3 p-2.5 rounded-lg cursor-pointer border transition-all ${
                        isSelected
                          ? "border-primary bg-primary/10"
                          : "border-transparent hover:border-border hover:bg-muted/30"
                      } ${!isProvisioned ? "opacity-50" : ""}`}
                    >
                      {/* Checkbox */}
                      <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                        isSelected ? "border-primary bg-primary" : "border-muted-foreground"
                      }`}>
                        {isSelected && <CheckCircle2 className="w-3 h-3 text-primary-foreground" />}
                      </div>
                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{s.fullName}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {s.department ?? "—"} · {s.jobTitle ?? "—"}
                        </p>
                      </div>
                      {/* Status badge */}
                      {isProvisioned ? (
                        <Badge variant="outline" className="text-green-400 border-green-500/30 text-[10px] flex-shrink-0">
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground text-[10px] flex-shrink-0">
                          No cert
                        </Badge>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Select all / clear */}
            {filteredStaff.length > 0 && (
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="ghost" className="h-7 text-xs flex-1"
                  onClick={() => setSelectedIds(new Set(filteredStaff.filter(s => s.pkiStatus === "active").map(s => s.id)))}>
                  Select All Active
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs flex-1"
                  onClick={() => setSelectedIds(new Set())}>
                  Clear
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Sign Button */}
      <div className="flex items-center justify-between p-4 rounded-xl border bg-card">
        <div className="text-sm text-muted-foreground">
          {!file && !selectedIds.size && "Upload a document and select signers to begin"}
          {file && !selectedIds.size && "Select at least one signer"}
          {!file && selectedIds.size > 0 && "Upload a document to continue"}
          {file && selectedIds.size > 0 && (
            <span className="text-foreground font-medium">
              Ready to sign <span className="text-primary">{file.name}</span> with{" "}
              <span className="text-primary">{selectedIds.size} signer{selectedIds.size > 1 ? "s" : ""}</span>
            </span>
          )}
        </div>
        <Button
          size="lg"
          disabled={!file || selectedIds.size === 0 || isSigning}
          onClick={handleSign}
          className="gap-2 min-w-[180px]"
        >
          {isSigning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Signing ({selectedIds.size})...
            </>
          ) : (
            <>
              <GitMerge className="w-4 h-4" />
              Sign with {selectedIds.size || "All"} Signer{selectedIds.size !== 1 ? "s" : ""}
            </>
          )}
        </Button>
      </div>

      {/* Info banner */}
      {!hasResults && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-blue-500/20 bg-blue-500/5 text-sm text-blue-300">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium mb-1">How Multi Sign works</p>
            <p className="text-xs text-blue-300/80">
              The document is signed sequentially by each selected staff member using their provisioned
              server-side certificate. Each signature is cryptographically chained to the previous one,
              producing a single output file with all signatures embedded. Only staff members with an
              active (provisioned) certificate can sign.
            </p>
          </div>
        </div>
      )}

      {/* Quick Add Modal */}
      <QuickAddModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        onAdded={() => refetchStaff()}
      />
    </div>
  );
}
