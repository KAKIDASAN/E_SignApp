import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Shield, Upload, FileCheck, Download, Clock, User, Building2,
  CheckCircle2, AlertTriangle, Lock, Key, FileText, Fingerprint,
  Calendar, Award, Server, Zap
} from "lucide-react";

const COMMITMENT_TYPES = [
  "Approved this document",
  "Reviewed and approved",
  "Authorized for release",
  "Certified correct",
  "Signed on behalf of Power International Holding",
  "Witnessed",
];

export default function StaffSignPortal() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [commitmentType, setCommitmentType] = useState(COMMITMENT_TYPES[0]);
  const [useTimestamp, setUseTimestamp] = useState(true);
  const [signedResult, setSignedResult] = useState<{
    signedUrl: string;
    fileName: string;
    signerName: string;
    organization: string;
    timestamped: boolean;
    algorithm: string;
    fingerprint: string | null;
    certNotAfter: string | null;
  } | null>(null);

  // Load the current user's certificate
  const { data: myCert, isLoading: certLoading } = trpc.staffPki.getMyCertificate.useQuery();

  const signMutation = trpc.staffPki.signWithStoredKey.useMutation({
    onSuccess: (data) => {
      setSignedResult(data);
      toast.success("Document signed successfully with your server-stored certificate!");
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.docx') && !ext.endsWith('.pdf')) {
      toast.error("Only .docx and .pdf files are supported");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      toast.error("File size must be under 50 MB");
      return;
    }
    setSelectedFile(file);
    setSignedResult(null);
  };

  const handleSign = async () => {
    if (!selectedFile) { toast.error("Please select a document to sign"); return; }
    if (!myCert) { toast.error("No certificate found. Contact your administrator."); return; }

    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = (e.target?.result as string).split(',')[1];
      signMutation.mutate({
        fileName: selectedFile.name,
        fileBase64: base64,
        commitmentType,
        useTimestamp,
      });
    };
    reader.readAsDataURL(selectedFile);
  };

  const certExpiry = myCert?.certNotAfter ? new Date(myCert.certNotAfter) : null;
  const isExpired = certExpiry ? certExpiry < new Date() : false;
  const daysUntilExpiry = certExpiry
    ? Math.ceil((certExpiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Server className="h-7 w-7 text-primary" />
            </div>
            Centralized Signing Server
          </h1>
          <p className="text-muted-foreground mt-2 text-base">
            Sign documents using your server-stored X.509 certificate.
            Your private key never leaves the server.
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 bg-green-500/10 border border-green-500/20 rounded-lg">
          <Lock className="h-4 w-4 text-green-500" />
          <span className="text-sm font-medium text-green-600">Key stored server-side</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Certificate Status */}
        <div className="space-y-4">
          <Card className="border-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Award className="h-4 w-4 text-primary" />
                My Certificate
              </CardTitle>
              <CardDescription>Power International Holding PKI</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {certLoading ? (
                <div className="space-y-2">
                  {[1,2,3].map(i => (
                    <div key={i} className="h-4 bg-muted animate-pulse rounded" />
                  ))}
                </div>
              ) : myCert ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Status</span>
                    <Badge variant={isExpired ? "destructive" : "default"} className={!isExpired ? "bg-green-500/10 text-green-600 border-green-500/20" : ""}>
                      {isExpired ? "Expired" : "Active"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
                    <User className="h-4 w-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{myCert.commonName || myCert.fullName}</p>
                      <p className="text-xs text-muted-foreground truncate">{myCert.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
                    <Building2 className="h-4 w-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">Organization</p>
                      <p className="text-sm font-medium truncate">{myCert.organization || "Power International Holding"}</p>
                    </div>
                  </div>
                  {myCert.jobTitle && (
                    <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
                      <Key className="h-4 w-4 text-primary shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">Role / Title</p>
                        <p className="text-sm font-medium truncate">{myCert.jobTitle}</p>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
                    <Calendar className="h-4 w-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">Expires</p>
                      <p className={`text-sm font-medium ${isExpired ? 'text-destructive' : daysUntilExpiry && daysUntilExpiry < 30 ? 'text-yellow-600' : 'text-foreground'}`}>
                        {certExpiry ? certExpiry.toLocaleDateString() : 'N/A'}
                        {daysUntilExpiry !== null && !isExpired && (
                          <span className="text-xs text-muted-foreground ml-1">({daysUntilExpiry}d)</span>
                        )}
                      </p>
                    </div>
                  </div>
                  {myCert.fingerprint && (
                    <div className="p-3 bg-muted/50 rounded-lg">
                      <div className="flex items-center gap-1 mb-1">
                        <Fingerprint className="h-3 w-3 text-muted-foreground" />
                        <p className="text-xs text-muted-foreground">SHA-256 Fingerprint</p>
                      </div>
                      <p className="text-xs font-mono break-all text-foreground/70">
                        {myCert.fingerprint.replace(/:/g, ' ').substring(0, 48)}…
                      </p>
                    </div>
                  )}
                  {myCert.issuerCN && (
                    <div className="p-3 bg-blue-500/5 border border-blue-500/10 rounded-lg">
                      <p className="text-xs text-muted-foreground">Issued by</p>
                      <p className="text-sm font-medium text-blue-600">{myCert.issuerCN}</p>
                      {myCert.issuerO && <p className="text-xs text-muted-foreground">{myCert.issuerO}</p>}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-4 space-y-2">
                  <AlertTriangle className="h-8 w-8 text-yellow-500 mx-auto" />
                  <p className="text-sm font-medium">No certificate found</p>
                  <p className="text-xs text-muted-foreground">
                    Your account hasn't been provisioned yet. Contact your PKI administrator.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Security Info */}
          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="pt-4 space-y-2">
              <div className="flex items-start gap-2">
                <Shield className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">Server-Side Signing</p>
                  <p className="text-xs text-muted-foreground">Your private key is encrypted with AES-256-GCM and stored only on the server. It is decrypted in memory at signing time and never transmitted.</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">RFC 3161 Timestamp</p>
                  <p className="text-xs text-muted-foreground">Every signature includes a trusted timestamp from FreeTSA, proving the exact time of signing independently of your system clock.</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Zap className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">Full X.509 Chain</p>
                  <p className="text-xs text-muted-foreground">The signature embeds the complete certificate chain (Root → Intermediate → User) so Word and Adobe Reader can verify it without installing additional certificates.</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Sign Document */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                Sign a Document
              </CardTitle>
              <CardDescription>
                Upload a DOCX or PDF. The server will sign it with your certificate and return the signed file.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* File Upload */}
              <div>
                <Label className="text-sm font-medium mb-2 block">Document to Sign</Label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all
                    ${selectedFile
                      ? 'border-primary/50 bg-primary/5'
                      : 'border-muted-foreground/25 hover:border-primary/40 hover:bg-muted/30'
                    }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".docx,.pdf"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  {selectedFile ? (
                    <div className="space-y-2">
                      <FileCheck className="h-10 w-10 text-primary mx-auto" />
                      <p className="font-semibold text-foreground">{selectedFile.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {(selectedFile.size / 1024).toFixed(1)} KB · {selectedFile.name.endsWith('.docx') ? 'Word Document' : 'PDF Document'}
                      </p>
                      <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setSelectedFile(null); setSignedResult(null); }}>
                        Change file
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Upload className="h-10 w-10 text-muted-foreground mx-auto" />
                      <p className="font-medium text-foreground">Click to upload or drag & drop</p>
                      <p className="text-sm text-muted-foreground">Supports .docx and .pdf (max 50 MB)</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Commitment Type */}
              <div>
                <Label className="text-sm font-medium mb-2 block">Commitment Type</Label>
                <Select value={commitmentType} onValueChange={setCommitmentType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMMITMENT_TYPES.map(ct => (
                      <SelectItem key={ct} value={ct}>{ct}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Timestamp Toggle */}
              <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                <div className="flex items-center gap-3">
                  <Clock className="h-5 w-5 text-primary" />
                  <div>
                    <p className="text-sm font-medium">RFC 3161 Timestamp</p>
                    <p className="text-xs text-muted-foreground">Embed a trusted timestamp from FreeTSA.org</p>
                  </div>
                </div>
                <button
                  onClick={() => setUseTimestamp(!useTimestamp)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none
                    ${useTimestamp ? 'bg-primary' : 'bg-muted-foreground/30'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                    ${useTimestamp ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              {/* Sign Button */}
              <Button
                onClick={handleSign}
                disabled={!selectedFile || !myCert || isExpired || signMutation.isPending}
                className="w-full h-12 text-base font-semibold"
                size="lg"
              >
                {signMutation.isPending ? (
                  <span className="flex items-center gap-2">
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Signing on server…
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Shield className="h-5 w-5" />
                    Sign Document with My Certificate
                  </span>
                )}
              </Button>

              {!myCert && !certLoading && (
                <p className="text-sm text-center text-yellow-600 flex items-center justify-center gap-1">
                  <AlertTriangle className="h-4 w-4" />
                  No certificate provisioned. Contact your PKI administrator.
                </p>
              )}
              {isExpired && (
                <p className="text-sm text-center text-destructive flex items-center justify-center gap-1">
                  <AlertTriangle className="h-4 w-4" />
                  Your certificate has expired. Contact your PKI administrator to renew.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Signed Result */}
          {signedResult && (
            <Card className="border-green-500/30 bg-green-500/5">
              <CardContent className="pt-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-500/10 rounded-full">
                    <CheckCircle2 className="h-6 w-6 text-green-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-green-700">Document Signed Successfully</p>
                    <p className="text-sm text-muted-foreground">{signedResult.fileName}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="p-3 bg-background rounded-lg border">
                    <p className="text-xs text-muted-foreground">Signed by</p>
                    <p className="font-medium">{signedResult.signerName}</p>
                  </div>
                  <div className="p-3 bg-background rounded-lg border">
                    <p className="text-xs text-muted-foreground">Organization</p>
                    <p className="font-medium">{signedResult.organization}</p>
                  </div>
                  <div className="p-3 bg-background rounded-lg border">
                    <p className="text-xs text-muted-foreground">Algorithm</p>
                    <p className="font-medium font-mono text-xs">{signedResult.algorithm}</p>
                  </div>
                  <div className="p-3 bg-background rounded-lg border">
                    <p className="text-xs text-muted-foreground">RFC 3161 Timestamp</p>
                    <Badge variant={signedResult.timestamped ? "default" : "secondary"}
                      className={signedResult.timestamped ? "bg-green-500/10 text-green-600 border-green-500/20" : ""}>
                      {signedResult.timestamped ? "✓ Present" : "Not included"}
                    </Badge>
                  </div>
                </div>

                <a
                  href={signedResult.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={`signed_${signedResult.fileName}`}
                >
                  <Button className="w-full" size="lg">
                    <Download className="h-5 w-5 mr-2" />
                    Download Signed Document
                  </Button>
                </a>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
