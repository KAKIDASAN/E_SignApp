import { useState, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  GitMerge, Upload, CheckCircle2, XCircle, Clock, Download,
  ChevronDown, ChevronUp, FileText, Loader2, AlertCircle,
  Shield, Hash, Calendar, Building2, User, RefreshCw,
} from "lucide-react";
import {
  SigningGroupsPanel,
  flattenGroupsToIds,
  type SigningGroup,
} from "@/components/SigningGroupsPanel";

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

  // Signing groups state (replaces flat selectedIds)
  const [signingGroups, setSigningGroups] = useState<SigningGroup[]>([]);

  // Format & signing options
  const [format, setFormat] = useState<"OOXML" | "CAdES" | "PAdES">("OOXML");
  const [reason, setReason] = useState("Multi-party approval");
  const [location, setLocation] = useState("Doha, Qatar");

  // Results state
  const [results, setResults] = useState<SignerResult[]>([]);
  const [isSigning, setIsSigning] = useState(false);

  // Multi-sign mutation (uses existing multiSignDocument API — no backend change)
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

  // Flatten groups to ordered staffMemberIds for the existing API
  const orderedIds = flattenGroupsToIds(signingGroups);
  const totalSigners = orderedIds.length;

  const handleSign = () => {
    if (!fileBase64 || totalSigners === 0) return;
    setIsSigning(true);
    setResults([]);
    multiSignMutation.mutate({
      fileBase64,
      fileName: file!.name,
      staffMemberIds: orderedIds,
      format,
      reason,
      location,
    });
  };

  const resetAll = () => {
    setFile(null);
    setFileBase64("");
    setSigningGroups([]);
    setResults([]);
    setIsSigning(false);
  };

  const signedCount = results.filter(r => r.status === "signed").length;
  const failedCount = results.filter(r => r.status === "failed").length;
  const hasResults = results.length > 0;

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
              Sign a document with multiple staff members across departments in one click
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

        {/* Right: Signing Groups Panel */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-primary" /> Signing Groups
              {totalSigners > 0 && (
                <Badge className="ml-1 text-xs">{totalSigners} signer{totalSigners !== 1 ? "s" : ""}</Badge>
              )}
            </CardTitle>
            <CardDescription>
              Organise signers by department. Each group can have unlimited staff.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SigningGroupsPanel
              groups={signingGroups}
              onChange={setSigningGroups}
            />
          </CardContent>
        </Card>
      </div>

      {/* Sign Button */}
      <div className="flex items-center justify-between p-4 rounded-xl border border-border bg-card">
        <div className="text-sm text-muted-foreground">
          {!file && totalSigners === 0 && "Upload a document and add signing groups to begin"}
          {file && totalSigners === 0 && "Add at least one signing group with a signer"}
          {!file && totalSigners > 0 && "Upload a document to continue"}
          {file && totalSigners > 0 && (
            <span className="text-foreground font-medium">
              Ready to sign <span className="text-primary">{file.name}</span> with{" "}
              <span className="text-primary">{totalSigners} signer{totalSigners !== 1 ? "s" : ""}</span>
              {" across "}
              <span className="text-primary">{signingGroups.length} group{signingGroups.length !== 1 ? "s" : ""}</span>
            </span>
          )}
        </div>
        <Button
          size="lg"
          disabled={!file || totalSigners === 0 || isSigning}
          onClick={handleSign}
          className="gap-2 min-w-[200px]"
        >
          {isSigning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Signing ({totalSigners})...
            </>
          ) : (
            <>
              <GitMerge className="w-4 h-4" />
              Sign with {totalSigners || "All"} Signer{totalSigners !== 1 ? "s" : ""}
            </>
          )}
        </Button>
      </div>

      {/* Info banner */}
      {!hasResults && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-blue-500/20 bg-blue-500/5 text-sm text-blue-300">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium mb-1">How Signing Groups work</p>
            <p className="text-xs text-blue-300/80">
              Create one group per department (e.g. Finance, HR, Legal). Each group can have unlimited
              staff members. The same department can appear multiple times for different signing rounds.
              Signers are applied in the global order shown — each signature is cryptographically chained
              to the previous one. Only staff with an active (provisioned) certificate can sign.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
