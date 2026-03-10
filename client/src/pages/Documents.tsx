import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FileText, Upload, Search, Trash2, Play, Eye,
  CheckCircle2, XCircle, Clock, AlertTriangle, Loader2
} from "lucide-react";
import { useState, useRef, useCallback } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string; icon: React.ReactNode }> = {
    valid: { label: "Valid", className: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: <CheckCircle2 className="h-3 w-3" /> },
    invalid: { label: "Invalid", className: "bg-red-50 text-red-700 border-red-200", icon: <XCircle className="h-3 w-3" /> },
    warning: { label: "Warning", className: "bg-amber-50 text-amber-700 border-amber-200", icon: <AlertTriangle className="h-3 w-3" /> },
    pending: { label: "Pending", className: "bg-slate-50 text-muted-foreground border-border", icon: <Clock className="h-3 w-3" /> },
    validating: { label: "Validating...", className: "bg-blue-50 text-blue-700 border-blue-200", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
    error: { label: "Error", className: "bg-red-50 text-red-600 border-red-200", icon: <XCircle className="h-3 w-3" /> },
  };
  const s = map[status] ?? map.pending;
  return (
    <Badge variant="outline" className={`${s.className} gap-1 flex items-center`}>
      {s.icon}{s.label}
    </Badge>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Documents() {
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [validatingId, setValidatingId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();

  const { data: documents, isLoading } = trpc.documents.list.useQuery({ limit: 100, offset: 0 });

  const uploadMutation = trpc.documents.upload.useMutation({
    onSuccess: () => {
      utils.documents.list.invalidate();
      utils.documents.stats.invalidate();
      toast.success("Document uploaded successfully.");
      setUploading(false);
    },
    onError: (err) => {
      toast.error(`Upload failed: ${err.message}`);
      setUploading(false);
    },
  });

  const validateMutation = trpc.documents.validate.useMutation({
    onSuccess: (result) => {
      utils.documents.list.invalidate();
      utils.documents.stats.invalidate();
      utils.validations.stats.invalidate();
      setValidatingId(null);
      const status = result.overallStatus;
      if (status === "valid") toast.success("Signature validated successfully.");
      else if (status === "warning") toast.warning("Validation completed with warnings.");
      else toast.error("Signature validation failed.");
    },
    onError: (err) => {
      setValidatingId(null);
      utils.documents.list.invalidate();
      toast.error(`Validation error: ${err.message}`);
    },
  });

  const deleteMutation = trpc.documents.delete.useMutation({
    onSuccess: () => {
      utils.documents.list.invalidate();
      utils.documents.stats.invalidate();
      toast.success("Document deleted.");
    },
    onError: (err) => toast.error(`Delete failed: ${err.message}`),
  });

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    for (const file of Array.from(files)) {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const base64 = (e.target?.result as string).split(",")[1];
        await uploadMutation.mutateAsync({
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          fileSize: file.size,
          fileBase64: base64,
        });
      };
      reader.readAsDataURL(file);
    }
  }, [uploadMutation]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }, [handleFiles]);

  const filtered = documents?.filter((d) =>
    d.originalName.toLowerCase().includes(search.toLowerCase()) ||
    (d.signatureFormat ?? "").toLowerCase().includes(search.toLowerCase())
  ) ?? [];

  return (
    <AppLayout title="Documents">
      <div className="space-y-5">
        {/* Upload Zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
            dragging
              ? "border-blue-400 bg-blue-50"
              : "border-border bg-card hover:border-blue-300 hover:bg-slate-50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.xml,.p7s,.p7m,.cms,.cades,.xades"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="h-8 w-8 text-blue-500 animate-spin" />
              <p className="text-sm text-blue-600 font-medium">Uploading...</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="bg-blue-50 rounded-full p-3">
                <Upload className="h-6 w-6 text-blue-500" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">
                Drag & drop documents here, or <span className="text-blue-600">browse</span>
              </p>
              <p className="text-xs text-slate-400">
                Supports PDF (PAdES), XML (XAdES), CMS/P7S (CAdES) — up to 10 MB
              </p>
            </div>
          )}
        </div>

        {/* Search & Filter */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by filename or format..."
              className="pl-9 bg-card border-border"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Badge variant="outline" className="text-muted-foreground border-border bg-card px-3 py-1.5">
            {filtered.length} document{filtered.length !== 1 ? "s" : ""}
          </Badge>
        </div>

        {/* Documents Table */}
        <Card className="border-border">
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 text-blue-500 animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <FileText className="h-10 w-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">No documents found</p>
                <p className="text-xs mt-1">Upload a signed document to get started</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Document</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Format</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Size</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Uploaded</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-slate-400 flex-shrink-0" />
                            <span className="font-medium text-slate-800 truncate max-w-[180px]">{doc.originalName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          {doc.signatureFormat ? (
                            <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-200">
                              {doc.signatureFormat}
                            </Badge>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500 hidden md:table-cell text-xs">
                          {formatBytes(doc.fileSize)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={doc.status} />
                        </td>
                        <td className="px-4 py-3 text-slate-400 text-xs hidden lg:table-cell">
                          {formatDistanceToNow(new Date(doc.createdAt), { addSuffix: true })}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {(doc.status === "pending" || doc.status === "error") && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs gap-1 border-blue-200 text-blue-700 hover:bg-blue-50"
                                disabled={validatingId === doc.id}
                                onClick={() => {
                                  setValidatingId(doc.id);
                                  validateMutation.mutate({ id: doc.id });
                                }}
                              >
                                {validatingId === doc.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Play className="h-3 w-3" />
                                )}
                                Validate
                              </Button>
                            )}
                            <Link href={`/documents/${doc.id}`}>
                              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-slate-400 hover:text-blue-600">
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-400 hover:text-red-500"
                              onClick={() => {
                                if (confirm("Delete this document?")) {
                                  deleteMutation.mutate({ id: doc.id });
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
      </div>
    </AppLayout>
  );
}
