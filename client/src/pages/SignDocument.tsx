import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";
import { PenLine, Upload, CheckCircle, AlertCircle, Loader2, FileText, ShieldCheck, Hash } from "lucide-react";

export default function SignDocument() {
  const [, navigate] = useLocation();
  const [file, setFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [certId, setCertId] = useState("");
  const [reason, setReason] = useState("");
  const [location, setLocation] = useState("");
  const [documentHash, setDocumentHash] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: number; signedUrl: string; signatureHash: string; signerName: string | null } | null>(null);

  const { data: certs = [] } = trpc.certificates.list.useQuery();
  const activeCerts = certs.filter((c) => c.status === "active" && !c.isCA);

  const computeHashMutation = trpc.signing.computeHash.useMutation({
    onSuccess: (data) => setDocumentHash(data.sha256),
  });

  const isTransientErr = (err: unknown) => {
    const msg = (err as Error)?.message ?? "";
    return msg.includes("Unexpected token") || msg.includes("<!doctype") || msg.includes("502") || msg.includes("Failed to fetch") || msg.includes("NetworkError");
  };

  const signMutation = trpc.signing.sign.useMutation({
    onSuccess: (data) => {
      setResult(data);
      toast.success("Document signed successfully");
    },
    onError: (err) => {
      if (!isTransientErr(err)) toast.error(`Signing failed: ${err.message}`);
      else toast.info("Server is restarting, retrying automatically...");
    },
    retry: (failureCount, error) => isTransientErr(error) && failureCount < 3,
    retryDelay: (attempt) => Math.min(1500 * 2 ** attempt, 8000),
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setDocumentHash(null);
    setResult(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const bytes = new Uint8Array(ev.target?.result as ArrayBuffer);
      let binary = "";
      bytes.forEach((b) => { binary += String.fromCharCode(b); });
      const b64 = btoa(binary);
      setFileBase64(b64);
      computeHashMutation.mutate({ fileBase64: b64 });
    };
    reader.readAsArrayBuffer(f);
  };

  const handleSign = () => {
    if (!fileBase64 || !certId || !file) return;
    signMutation.mutate({
      fileBase64,
      fileName: file.name,
      fileSize: file.size,
      certId: parseInt(certId),
      reason: reason || undefined,
      location: location || undefined,
    });
  };

  return (
<div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <PenLine className="h-6 w-6 text-primary" />
            Sign Document
          </h1>
          <p className="text-muted-foreground mt-1">Apply a cryptographic digital signature to a PDF document using your certificate.</p>
        </div>

        {result ? (
          <Card className="border-green-500/30 bg-green-500/5">
            <CardHeader>
              <CardTitle className="text-green-400 flex items-center gap-2">
                <CheckCircle className="h-5 w-5" />
                Document Signed Successfully
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground mb-1">Signer</p>
                  <p className="text-sm font-medium text-foreground">{result.signerName ?? "Unknown"}</p>
                </div>
                <div className="rounded-lg bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground mb-1">Signature Hash</p>
                  <code className="text-xs font-mono text-muted-foreground break-all">{result.signatureHash.substring(0, 32)}...</code>
                </div>
              </div>
              <div className="flex gap-3">
                <Button asChild className="flex-1">
                  <a href={result.signedUrl} target="_blank" rel="noopener noreferrer">
                    <FileText className="h-4 w-4 mr-2" /> Download Signed Document
                  </a>
                </Button>
                <Button variant="outline" onClick={() => navigate("/signed-documents")}>
                  View All Signed Documents
                </Button>
              </div>
              <Button variant="ghost" className="w-full" onClick={() => { setFile(null); setFileBase64(null); setDocumentHash(null); setResult(null); setCertId(""); }}>
                Sign Another Document
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Upload Panel */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-foreground">Document</CardTitle>
                <CardDescription>Upload the PDF document you want to sign</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  className="border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                  onClick={() => document.getElementById("doc-upload")?.click()}
                >
                  {file ? (
                    <div className="space-y-2">
                      <FileText className="h-10 w-10 mx-auto text-primary" />
                      <p className="font-medium text-foreground">{file.name}</p>
                      <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Upload className="h-10 w-10 mx-auto text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">Click to upload PDF document</p>
                    </div>
                  )}
                  <input id="doc-upload" type="file" accept=".pdf" className="hidden" onChange={handleFileChange} />
                </div>

                {documentHash && (
                  <div className="rounded-lg bg-muted/30 border border-border p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <Hash className="h-3 w-3 text-primary" />
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">SHA-256 Hash</p>
                    </div>
                    <code className="text-xs font-mono text-muted-foreground break-all">{documentHash}</code>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Signing Options */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-foreground">Signing Options</CardTitle>
                <CardDescription>Select certificate and optional metadata</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-foreground">Signing Certificate *</Label>
                  {activeCerts.length === 0 ? (
                    <div className="flex items-start gap-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 p-3">
                      <AlertCircle className="h-4 w-4 text-yellow-400 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs text-yellow-300">No certificates available. Import a certificate first.</p>
                        <Button variant="link" className="h-auto p-0 text-xs text-yellow-400" onClick={() => navigate("/certificates")}>Go to Certificates →</Button>
                      </div>
                    </div>
                  ) : (
                    <Select value={certId} onValueChange={setCertId}>
                      <SelectTrigger className="bg-background border-border">
                        <SelectValue placeholder="Select certificate..." />
                      </SelectTrigger>
                      <SelectContent>
                        {activeCerts.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="h-3 w-3 text-primary" />
                              <span>{c.commonName}</span>
                              <Badge variant="outline" className="text-xs ml-1">{c.certType}</Badge>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-foreground">Reason (optional)</Label>
                  <Input placeholder="e.g., Approved for release" value={reason} onChange={(e) => setReason(e.target.value)} className="bg-background border-border" />
                </div>

                <div className="space-y-2">
                  <Label className="text-foreground">Location (optional)</Label>
                  <Input placeholder="e.g., New York, USA" value={location} onChange={(e) => setLocation(e.target.value)} className="bg-background border-border" />
                </div>

                <div className="rounded-lg bg-muted/30 border border-border p-3 space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">What happens when you sign</p>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    <li>• A PKCS#7 detached signature is created</li>
                    <li>• The document SHA-256 hash is cryptographically signed</li>
                    <li>• Signature is embedded in the PDF /Contents field</li>
                    <li>• The signed document is stored securely in S3</li>
                  </ul>
                </div>

                <Button
                  className="w-full"
                  onClick={handleSign}
                  disabled={!file || !certId || signMutation.isPending}
                >
                  {signMutation.isPending ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Signing...</>
                  ) : (
                    <><PenLine className="h-4 w-4 mr-2" /> Sign Document</>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
);
}
