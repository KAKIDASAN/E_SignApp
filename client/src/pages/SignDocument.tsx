import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";
import { PenLine, Upload, CheckCircle, AlertCircle, Loader2, FileText, ShieldCheck, Hash, Send, Key, Clock, Shield, Award, Lock } from "lucide-react";
import { SendToNextUserDialog } from "@/components/SendToNextUserDialog";

const SIG_PURPOSES = [
  "Approved this document",
  "Created this document",
  "Reviewed this document",
  "Certified this document",
  "Witnessed this document",
  "Acknowledged this document",
];

export default function SignDocument() {
  const [, navigate] = useLocation();
  const [file, setFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [certId, setCertId] = useState("");
  const [reason, setReason] = useState("");
  const [location, setLocation] = useState("");
  const [sigPurpose, setSigPurpose] = useState("Approved this document");
  const [useTimestamp, setUseTimestamp] = useState(true);
  const [documentHash, setDocumentHash] = useState<string | null>(null);
  const [result, setResult] = useState<{
    id: number; signedUrl: string; signatureHash: string; signerName: string | null;
    docHash?: string; algorithm?: string; certSerial?: string; certSubject?: string;
    certIssuer?: string; certNotBefore?: Date; certNotAfter?: Date;
    timestampUsed?: boolean; tsaServer?: string | null;
  } | null>(null);
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [routingResult, setRoutingResult] = useState<{ routingId: number; accessKey: string; toUserName: string | null } | null>(null);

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
    setRoutingResult(null);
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
      sigPurpose: sigPurpose || undefined,
      useTimestamp,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <PenLine className="h-6 w-6 text-primary" />
          Sign Document
        </h1>
        <p className="text-muted-foreground mt-1">Apply a cryptographic PKCS#7 digital signature with optional RFC 3161 timestamp.</p>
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
            {/* PKI Details Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground mb-1">Signer</p>
                <p className="text-sm font-medium text-foreground">{result.signerName ?? "Unknown"}</p>
              </div>
              <div className="rounded-lg bg-muted/30 p-3">
                <div className="flex items-center gap-1 mb-1">
                  <Lock className="h-3 w-3 text-primary" />
                  <p className="text-xs text-muted-foreground">Algorithm</p>
                </div>
                <p className="text-sm font-mono font-medium text-foreground">{result.algorithm ?? "SHA256withRSA"}</p>
              </div>
              <div className="rounded-lg bg-muted/30 p-3">
                <div className="flex items-center gap-1 mb-1">
                  <Clock className="h-3 w-3 text-primary" />
                  <p className="text-xs text-muted-foreground">RFC 3161 Timestamp</p>
                </div>
                {result.timestampUsed ? (
                  <div className="flex items-center gap-1">
                    <Shield className="h-3.5 w-3.5 text-green-400" />
                    <p className="text-xs text-green-400 font-medium">{result.tsaServer ?? "FreeTSA.org"}</p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Not applied</p>
                )}
              </div>
              {result.certSerial && (
                <div className="rounded-lg bg-muted/30 p-3">
                  <div className="flex items-center gap-1 mb-1">
                    <Award className="h-3 w-3 text-primary" />
                    <p className="text-xs text-muted-foreground">Certificate Serial</p>
                  </div>
                  <code className="text-xs font-mono text-foreground">{result.certSerial}</code>
                </div>
              )}
              {result.docHash && (
                <div className="rounded-lg bg-muted/30 p-3 col-span-full">
                  <div className="flex items-center gap-1 mb-1">
                    <Hash className="h-3 w-3 text-primary" />
                    <p className="text-xs text-muted-foreground">Document SHA-256 Hash</p>
                  </div>
                  <code className="text-xs font-mono text-muted-foreground break-all">{result.docHash}</code>
                </div>
              )}
              {result.certSubject && (
                <div className="rounded-lg bg-muted/30 p-3 col-span-full">
                  <p className="text-xs text-muted-foreground mb-1">Certificate Subject DN</p>
                  <p className="text-xs font-mono text-foreground break-all">{result.certSubject}</p>
                </div>
              )}
              {result.certIssuer && (
                <div className="rounded-lg bg-muted/30 p-3 col-span-full">
                  <p className="text-xs text-muted-foreground mb-1">Certificate Issuer DN</p>
                  <p className="text-xs font-mono text-foreground break-all">{result.certIssuer}</p>
                </div>
              )}
              {(result.certNotBefore || result.certNotAfter) && (
                <div className="rounded-lg bg-muted/30 p-3 col-span-full">
                  <p className="text-xs text-muted-foreground mb-1">Certificate Validity</p>
                  <p className="text-xs text-foreground">
                    {result.certNotBefore ? new Date(result.certNotBefore).toLocaleDateString() : "?"} —{" "}
                    {result.certNotAfter ? new Date(result.certNotAfter).toLocaleDateString() : "?"}
                  </p>
                </div>
              )}
              <div className="rounded-lg bg-muted/30 p-3 col-span-full">
                <p className="text-xs text-muted-foreground mb-1">PKCS#7 Signature Hash</p>
                <code className="text-xs font-mono text-muted-foreground break-all">{result.signatureHash.substring(0, 48)}...</code>
              </div>
            </div>

            {/* Routing result banner */}
            {routingResult ? (
              <div className="rounded-lg bg-blue-500/10 border border-blue-500/30 p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Send className="h-4 w-4 text-blue-400" />
                  <p className="text-sm font-semibold text-blue-300">Document sent to {routingResult.toUserName}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Key className="h-3.5 w-3.5 text-blue-400" />
                  <p className="text-xs text-blue-300">
                    Access Key: <code className="font-mono font-bold tracking-widest bg-blue-900/30 px-1.5 py-0.5 rounded">{routingResult.accessKey}</code>
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">Share this access key with the recipient via a secure channel (email, phone, etc.).</p>
              </div>
            ) : (
              <div className="rounded-lg bg-primary/5 border border-primary/20 p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">Route to next reviewer?</p>
                  <p className="text-xs text-muted-foreground">Send this signed document to another employee for review or co-signing.</p>
                </div>
                <Button onClick={() => setShowSendDialog(true)} className="gap-2 shrink-0">
                  <Send className="h-4 w-4" /> Send to Next User
                </Button>
              </div>
            )}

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
            <Button variant="ghost" className="w-full" onClick={() => { setFile(null); setFileBase64(null); setDocumentHash(null); setResult(null); setCertId(""); setRoutingResult(null); }}>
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
              <CardDescription>Select certificate and signature metadata</CardDescription>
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
                <Label className="text-foreground">Commitment Type</Label>
                <Select value={sigPurpose} onValueChange={setSigPurpose}>
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue placeholder="Select commitment type..." />
                  </SelectTrigger>
                  <SelectContent>
                    {SIG_PURPOSES.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-foreground">Reason (optional)</Label>
                <Input placeholder="e.g., Approved for release" value={reason} onChange={(e) => setReason(e.target.value)} className="bg-background border-border" />
              </div>

              <div className="space-y-2">
                <Label className="text-foreground">Location (optional)</Label>
                <Input placeholder="e.g., New York, USA" value={location} onChange={(e) => setLocation(e.target.value)} className="bg-background border-border" />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-muted/30 border border-border p-3">
                <div>
                  <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    RFC 3161 Timestamp
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">Embed a trusted timestamp from FreeTSA.org</p>
                </div>
                <Switch checked={useTimestamp} onCheckedChange={setUseTimestamp} />
              </div>

              <div className="rounded-lg bg-muted/30 border border-border p-3 space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">What happens when you sign</p>
                <ul className="text-xs text-muted-foreground space-y-1">
                  <li>• SHA-256 document hash is computed</li>
                  <li>• RSA/ECDSA signature is applied with your private key</li>
                  <li>• PKCS#7 CMS SignedData package is assembled with cert chain</li>
                  {useTimestamp && <li>• RFC 3161 timestamp token is embedded from FreeTSA.org</li>}
                  <li>• Commitment type and signing time are embedded in authenticated attributes</li>
                </ul>
              </div>

              <Button
                className="w-full"
                onClick={handleSign}
                disabled={!file || !certId || signMutation.isPending}
              >
                {signMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Signing{useTimestamp ? " & Timestamping" : ""}...</>
                ) : (
                  <><PenLine className="h-4 w-4 mr-2" /> Sign Document</>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Send to Next User Dialog */}
      {result && (
        <SendToNextUserDialog
          open={showSendDialog}
          onOpenChange={setShowSendDialog}
          documentId={result.id}
          documentName={file?.name ?? "Signed Document"}
          documentUrl={result.signedUrl}
          stepNumber={1}
          onSent={(routingId, accessKey, toUser) => {
            setRoutingResult({ routingId, accessKey, toUserName: toUser.name });
          }}
        />
      )}
    </div>
  );
}
