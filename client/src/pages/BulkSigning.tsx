/**
 * Bulk Signing Page
 * ==================
 * Sign multiple documents in a single batch operation.
 * Supports PAdES, CAdES, XAdES, JAdES, S/MIME, OOXML formats.
 *
 * Alt+F1 = contextual help | Alt+F2 = DB & API inspector
 */
import { useState, useCallback } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Files, Upload, Trash2, CheckCircle2, XCircle, Clock, RefreshCw,
  Download, Shield, Settings, ChevronDown, ChevronUp, AlertTriangle,
  Zap, FileText, FileCode, FileArchive, Mail
} from "lucide-react";

// ─── File Item ────────────────────────────────────────────────────────────────
function FileItem({ file, result, onRemove }: { file: { name: string; base64: string; mimeType: string }; result?: any; onRemove: () => void }) {
  const icon = file.mimeType === "application/pdf" ? FileText :
    file.mimeType.includes("xml") ? FileCode :
    file.mimeType.includes("zip") || file.mimeType.includes("docx") ? FileArchive : FileText;
  const Icon = icon;

  return (
    <div className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${
      result?.success ? "border-emerald-500/30 bg-emerald-500/5" :
      result?.error ? "border-red-500/30 bg-red-500/5" :
      "border-slate-700 bg-slate-800/50"
    }`}>
      <Icon className="w-5 h-5 text-slate-400 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-200 truncate">{file.name}</p>
        <p className="text-xs text-slate-500">{file.mimeType}</p>
      </div>
      {result ? (
        result.success
          ? <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          : <div className="flex items-center gap-1"><XCircle className="w-4 h-4 text-red-400 flex-shrink-0" /><span className="text-xs text-red-300 truncate max-w-24">{result.error}</span></div>
      ) : (
        <button onClick={onRemove} className="text-slate-500 hover:text-red-400 transition-colors flex-shrink-0">
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function BulkSigning() {
  const [files, setFiles] = useState<Array<{ fileName: string; fileBase64: string; mimeType: string }>>([]);
  const [dragOver, setDragOver] = useState(false);
  const [format, setFormat] = useState<"PAdES" | "CAdES" | "XAdES" | "JAdES" | "SMIME" | "OOXML">("PAdES");
  const [level, setLevel] = useState<"B" | "B-T" | "B-LT" | "B-LTA">("B");
  const [algorithm, setAlgorithm] = useState<"SHA-256" | "SHA-384" | "SHA-512">("SHA-256");
  const [useTestCert, setUseTestCert] = useState(true);
  const [certPem, setCertPem] = useState("");
  const [privateKeyPem, setPrivateKeyPem] = useState("");
  const [reason, setReason] = useState("");
  const [location, setLocation] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [bulkResult, setBulkResult] = useState<any>(null);

  const bulkSignMut = trpc.advancedSigning.bulkSign.useMutation();

  const handleFiles = useCallback((newFiles: File[]) => {
    const readers = newFiles.map(file => new Promise<{ fileName: string; fileBase64: string; mimeType: string }>((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as ArrayBuffer;
        const bytes = new Uint8Array(result);
        let binary = "";
        bytes.forEach(b => binary += String.fromCharCode(b));
        resolve({ fileName: file.name, fileBase64: btoa(binary), mimeType: file.type || "application/octet-stream" });
      };
      reader.readAsArrayBuffer(file);
    }));
    Promise.all(readers).then(loaded => {
      setFiles(prev => [...prev, ...loaded]);
      toast.success(`Added ${loaded.length} file(s)`);
    });
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleFiles(Array.from(e.dataTransfer.files));
  }, [handleFiles]);

  async function handleBulkSign() {
    if (files.length === 0) { toast.error("Add at least one file"); return; }
    if (!useTestCert && (!certPem || !privateKeyPem)) { toast.error("Provide certificate and private key, or use test certificate"); return; }
    try {
      const result = await bulkSignMut.mutateAsync({
        files,
        format,
        level,
        algorithm,
        useTestCert,
        certPem: useTestCert ? undefined : certPem,
        privateKeyPem: useTestCert ? undefined : privateKeyPem,
        reason: reason || undefined,
        location: location || undefined,
      });
      setBulkResult(result);
      toast.success(`Bulk signing complete: ${result.successCount}/${result.totalFiles} succeeded`);
    } catch (e: any) { toast.error(e.message); }
  }

  function downloadResult(base64: string, fileName: string, mimeType: string) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
  }

  const formatOptions = [
    { value: "PAdES", label: "PAdES", desc: "PDF", icon: FileText },
    { value: "CAdES", label: "CAdES", desc: "Binary/CMS", icon: FileArchive },
    { value: "XAdES", label: "XAdES", desc: "XML", icon: FileCode },
    { value: "OOXML", label: "OOXML", desc: "Word/Excel", icon: FileText },
    { value: "SMIME", label: "S/MIME", desc: "Email", icon: Mail },
  ];

  return (
    <AppLayout title="Bulk Signing">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <HelpNode
          id="bulk-sign-header"
          title="Bulk Document Signing"
          description="Sign multiple documents in a single batch operation. All documents will be signed with the same certificate, format, and parameters. Useful for signing a set of contracts, reports, or certificates at once."
          standard="Tables: audit_logs | Routes: trpc.advancedSigning.bulkSign"
        >
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
              <div className="bg-gradient-to-br from-orange-500 to-orange-700 p-2 rounded-lg">
                <Files className="w-6 h-6 text-white" />
              </div>
              Bulk Document Signing
            </h1>
            <p className="text-slate-400 mt-1">Sign multiple documents simultaneously with a single certificate</p>
          </div>
        </HelpNode>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: File List */}
          <div className="lg:col-span-2 space-y-4">
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center justify-between">
                  <span className="flex items-center gap-2"><Upload className="w-5 h-5 text-orange-400" /> Documents ({files.length})</span>
                  {files.length > 0 && !bulkResult && (
                    <Button size="sm" variant="ghost" onClick={() => setFiles([])} className="text-red-400 hover:text-red-300 text-xs">
                      Clear All
                    </Button>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Drop Zone */}
                {!bulkResult && (
                  <HelpNode
                    id="bulk-drop-zone"
                    title="File Drop Zone"
                    description="Drag and drop multiple files here. Supported: PDF (.pdf), XML (.xml), Word (.docx), Excel (.xlsx), and any binary file (.bin, .dat). All files will be signed with the same settings."
                  >
                    <div
                      onDrop={handleDrop}
                      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                      onDragLeave={() => setDragOver(false)}
                      onClick={() => document.getElementById("bulk-file-input")?.click()}
                      className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                        dragOver ? "border-orange-400 bg-orange-500/10" : "border-slate-600 hover:border-slate-500 hover:bg-slate-800/50"
                      }`}
                    >
                      <input
                        id="bulk-file-input"
                        type="file"
                        multiple
                        className="hidden"
                        onChange={e => { if (e.target.files) handleFiles(Array.from(e.target.files)); }}
                      />
                      <Files className={`w-8 h-8 mx-auto mb-2 ${dragOver ? "text-orange-400" : "text-slate-500"}`} />
                      <p className="text-slate-300 text-sm">Drop files here or click to browse</p>
                      <p className="text-slate-500 text-xs mt-1">PDF, XML, DOCX, XLSX, or any binary file</p>
                    </div>
                  </HelpNode>
                )}

                {/* File List */}
                {files.length > 0 && (
                  <div className="space-y-2">
                    {files.map((file, i) => (
                      <HelpNode key={i} id={`file-${i}`} title={file.fileName} description={`File to be signed: ${file.fileName}. MIME type: ${file.mimeType}. This file will be signed using the ${format} format.`}>
                        <FileItem
                          file={{ name: file.fileName, base64: file.fileBase64, mimeType: file.mimeType }}
                          result={bulkResult?.results?.[i]}
                          onRemove={() => setFiles(prev => prev.filter((_, idx) => idx !== i))}
                        />
                      </HelpNode>
                    ))}
                  </div>
                )}

                {files.length === 0 && !bulkResult && (
                  <p className="text-center text-slate-500 text-sm py-4">No files added yet</p>
                )}

                {/* Bulk Result Summary */}
                {bulkResult && (
                  <div className={`p-4 rounded-lg border ${bulkResult.failureCount === 0 ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10"}`}>
                    <div className="flex items-center gap-2 mb-2">
                      {bulkResult.failureCount === 0
                        ? <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        : <AlertTriangle className="w-5 h-5 text-amber-400" />}
                      <span className="font-semibold text-slate-100">
                        {bulkResult.successCount}/{bulkResult.totalFiles} files signed successfully
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">Processing time: {bulkResult.processingTimeMs}ms</p>
                    {bulkResult.results?.filter((r: any) => r.success).map((r: any, i: number) => (
                      <div key={i} className="flex items-center justify-between mt-2 p-2 bg-slate-800 rounded">
                        <span className="text-xs text-slate-300 truncate">{r.fileName}</span>
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => downloadResult(r.signedBase64 || "", r.fileName, r.mimeType)}>
                          <Download className="w-3 h-3 mr-1" /> Download
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right: Settings */}
          <div className="space-y-4">
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader>
                <CardTitle className="text-slate-100 flex items-center gap-2">
                  <Settings className="w-5 h-5 text-slate-400" /> Signing Settings
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Format */}
                <HelpNode id="bulk-format" title="Signature Format" description="PAdES for PDFs, XAdES for XML, OOXML for Word/Excel, CAdES for binary files, S/MIME for email. The format must match the file type for valid signatures.">
                  <div>
                    <Label className="text-slate-300 text-xs mb-1 block">Format</Label>
                    <div className="grid grid-cols-3 gap-1">
                      {formatOptions.map(f => (
                        <button key={f.value} onClick={() => setFormat(f.value as any)}
                          className={`p-1.5 rounded text-center text-xs transition-all border ${format === f.value ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}>
                          <div className="font-medium">{f.label}</div>
                          <div className="text-slate-500 text-[10px]">{f.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </HelpNode>

                {/* Level */}
                <HelpNode id="bulk-level" title="Signature Level" description="B = Basic signature. B-T = With timestamp. B-LT = With long-term validation data. B-LTA = Archival quality with timestamps on validation data. Higher levels provide more long-term trustworthiness.">
                  <div>
                    <Label className="text-slate-300 text-xs mb-1 block">Level</Label>
                    <div className="grid grid-cols-4 gap-1">
                      {(["B", "B-T", "B-LT", "B-LTA"] as const).map(l => (
                        <button key={l} onClick={() => setLevel(l)}
                          className={`p-1.5 rounded text-xs font-medium transition-all border ${level === l ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                </HelpNode>

                {/* Algorithm */}
                <HelpNode id="bulk-algorithm" title="Hash Algorithm" description="SHA-256 is the standard for most use cases. SHA-384 and SHA-512 provide additional security margin for high-assurance applications. All three are NIST-approved.">
                  <div>
                    <Label className="text-slate-300 text-xs mb-1 block">Hash Algorithm</Label>
                    <div className="grid grid-cols-3 gap-1">
                      {(["SHA-256", "SHA-384", "SHA-512"] as const).map(a => (
                        <button key={a} onClick={() => setAlgorithm(a)}
                          className={`p-1.5 rounded text-xs font-medium transition-all border ${algorithm === a ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}>
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                </HelpNode>

                {/* Certificate */}
                <HelpNode id="bulk-cert" title="Signing Certificate" description="Use the built-in test certificate for testing (not trusted by external parties). For production, provide your own certificate and private key from the Application Vault.">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input type="checkbox" id="use-test-cert" checked={useTestCert} onChange={e => setUseTestCert(e.target.checked)} className="rounded" />
                      <Label htmlFor="use-test-cert" className="text-slate-300 text-xs cursor-pointer">Use built-in test certificate</Label>
                    </div>
                    {!useTestCert && (
                      <div className="space-y-2">
                        <Textarea value={certPem} onChange={e => setCertPem(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----..." className="bg-slate-800 border-slate-600 text-slate-100 text-xs h-16 font-mono" />
                        <Textarea value={privateKeyPem} onChange={e => setPrivateKeyPem(e.target.value)} placeholder="-----BEGIN RSA PRIVATE KEY-----..." className="bg-slate-800 border-slate-600 text-slate-100 text-xs h-16 font-mono" />
                      </div>
                    )}
                  </div>
                </HelpNode>

                {/* Advanced Options Toggle */}
                <button onClick={() => setShowAdvanced(!showAdvanced)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-300 transition-colors">
                  {showAdvanced ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  Advanced Options
                </button>

                {showAdvanced && (
                  <div className="space-y-2">
                    <div>
                      <Label className="text-slate-400 text-xs">Reason</Label>
                      <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Approved by Legal" className="mt-0.5 bg-slate-800 border-slate-600 text-slate-100 text-xs h-8" />
                    </div>
                    <div>
                      <Label className="text-slate-400 text-xs">Location</Label>
                      <Input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. New York, USA" className="mt-0.5 bg-slate-800 border-slate-600 text-slate-100 text-xs h-8" />
                    </div>
                  </div>
                )}

                <Button
                  onClick={handleBulkSign}
                  disabled={files.length === 0 || bulkSignMut.isPending}
                  className="w-full bg-orange-600 hover:bg-orange-700"
                >
                  {bulkSignMut.isPending
                    ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Signing {files.length} files...</>
                    : <><Zap className="w-4 h-4 mr-2" /> Sign {files.length} File{files.length !== 1 ? "s" : ""}</>
                  }
                </Button>

                {bulkResult && (
                  <Button variant="outline" onClick={() => { setBulkResult(null); setFiles([]); }} className="w-full border-slate-600 text-xs">
                    Start New Batch
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
