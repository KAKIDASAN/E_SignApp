import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { format } from "date-fns";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  Download,
  FileText,
  Hash,
  Loader2,
  PenLine,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useLocation, useParams } from "wouter";

const statusConfig: Record<string, { label: string; className: string; icon: React.ElementType }> = {
  pending: { label: "Pending", className: "bg-yellow-100 text-yellow-800 border-yellow-200", icon: AlertCircle },
  verified: { label: "Verified", className: "bg-blue-100 text-blue-800 border-blue-200", icon: CheckCircle },
  signed: { label: "Signed", className: "bg-emerald-100 text-emerald-800 border-emerald-200", icon: ShieldCheck },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800 border-red-200", icon: XCircle },
};

export default function DocumentDetail() {
  return (
    <DashboardLayout>
      <DocumentDetailContent />
    </DashboardLayout>
  );
}

function DocumentDetailContent() {
  const params = useParams<{ id: string }>();
  const docId = parseInt(params.id ?? "0");
  const [, setLocation] = useLocation();
  const { user } = useAuth();

  const { data: doc, isLoading, refetch } = trpc.documents.get.useQuery({ id: docId });

  const [verifyFile, setVerifyFile] = useState<File | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ isIntact: boolean; storedHash: string; currentHash: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const verifyMutation = trpc.documents.verify.useMutation({
    onSuccess: (data) => {
      setVerifyResult(data);
      if (data.isIntact) toast.success("Document integrity verified — hashes match");
      else toast.error("Integrity check failed — document may have been tampered");
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const signMutation = trpc.signatures.sign.useMutation({
    onSuccess: () => {
      toast.success("Document signed successfully");
      refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = trpc.documents.delete.useMutation({
    onSuccess: () => {
      toast.success("Document deleted");
      setLocation("/documents");
    },
    onError: (err) => toast.error(err.message),
  });

  const handleVerifyFile = (f: File) => {
    setVerifyFile(f);
    setVerifyResult(null);
  };

  const handleVerify = () => {
    if (!verifyFile) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = (e.target?.result as string).split(",")[1];
      verifyMutation.mutate({ id: docId, fileBase64: base64 });
    };
    reader.readAsDataURL(verifyFile);
  };

  const handleSign = () => {
    if (!doc) return;
    if (doc.status === "pending") {
      toast.error("Please verify the document integrity before signing");
      return;
    }
    if (confirm("Sign this document with your digital certificate?")) {
      signMutation.mutate({ documentId: docId });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Document not found</p>
        <Button className="mt-4" onClick={() => setLocation("/documents")}>Back to Documents</Button>
      </div>
    );
  }

  const sc = statusConfig[doc.status] ?? statusConfig.pending;
  const StatusIcon = sc.icon;
  const isOwner = doc.uploadedBy === user?.id;
  const isAdmin = user?.role === "admin";
  const canSign = doc.status === "verified" && (isOwner || isAdmin);
  const alreadySigned = doc.status === "signed";

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/documents")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold truncate max-w-[400px]">{doc.title}</h1>
            <p className="text-muted-foreground text-sm mt-0.5">{doc.originalName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge className={`${sc.className} border gap-1`}>
            <StatusIcon className="h-3 w-3" />
            {sc.label}
          </Badge>
          {(isOwner || isAdmin) && (
            <Button
              variant="ghost"
              size="icon"
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => {
                if (confirm("Delete this document?")) deleteMutation.mutate({ id: docId });
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Document Info */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                Document Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {doc.description && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Description</p>
                  <p className="text-sm">{doc.description}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">File Type</p>
                  <p className="text-sm font-medium">{doc.mimeType ?? "Unknown"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">File Size</p>
                  <p className="text-sm font-medium">
                    {doc.fileSize ? `${(doc.fileSize / 1024).toFixed(1)} KB` : "Unknown"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Uploaded</p>
                  <p className="text-sm font-medium">{format(new Date(doc.createdAt), "PPP")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Last Updated</p>
                  <p className="text-sm font-medium">{format(new Date(doc.updatedAt), "PPP")}</p>
                </div>
              </div>
              <Separator />
              <div>
                <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                  <Hash className="h-3 w-3" /> SHA-256 Hash
                </p>
                <div className="p-3 rounded-lg bg-muted/50 border">
                  <code className="text-xs font-mono text-foreground break-all">
                    {doc.hashValue ?? "Not yet hashed"}
                  </code>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="gap-2" asChild>
                  <a href={doc.fileUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="h-4 w-4" />
                    Download Original
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Signatures */}
          {doc.signatures && doc.signatures.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <PenLine className="h-4 w-4 text-primary" />
                  Digital Signatures ({doc.signatures.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {doc.signatures.map((sig) => (
                  <div key={sig.id} className="p-4 rounded-lg border bg-muted/20">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        <span className="text-sm font-medium">Signature #{sig.id}</span>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(sig.signatureTime), "PPp")}
                      </span>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Signature Hash</p>
                      <code className="text-xs font-mono text-foreground break-all">
                        {sig.signatureHash.substring(0, 64)}...
                      </code>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Actions Panel */}
        <div className="space-y-4">
          {/* Sign Action */}
          <Card className={alreadySigned ? "border-emerald-200 bg-emerald-50/30" : ""}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <PenLine className="h-4 w-4 text-primary" />
                Digital Signature
              </CardTitle>
            </CardHeader>
            <CardContent>
              {alreadySigned ? (
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle className="h-5 w-5" />
                  <span className="text-sm font-medium">Document is signed</span>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {doc.status === "pending"
                      ? "Verify document integrity before signing"
                      : "Sign this document with your RSA certificate"}
                  </p>
                  <Button
                    className="w-full gap-2"
                    onClick={handleSign}
                    disabled={!canSign || signMutation.isPending}
                  >
                    {signMutation.isPending ? (
                      <><Loader2 className="h-4 w-4 animate-spin" /> Signing...</>
                    ) : (
                      <><PenLine className="h-4 w-4" /> Sign Document</>
                    )}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Verify Integrity */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Verify Integrity
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Upload the original file to verify its SHA-256 hash matches the stored value
              </p>
              <div
                className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
                  isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
                }`}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleVerifyFile(f); }}
                onClick={() => document.getElementById("verify-input")?.click()}
              >
                {verifyFile ? (
                  <p className="text-xs font-medium truncate">{verifyFile.name}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Drop file or click to select</p>
                )}
                <input id="verify-input" type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleVerifyFile(f); }} />
              </div>

              {verifyResult && (
                <div className={`p-3 rounded-lg border ${verifyResult.isIntact ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"}`}>
                  <div className="flex items-center gap-2 mb-2">
                    {verifyResult.isIntact ? (
                      <><CheckCircle className="h-4 w-4 text-emerald-600" /><span className="text-xs font-semibold text-emerald-700">Integrity Verified</span></>
                    ) : (
                      <><XCircle className="h-4 w-4 text-red-600" /><span className="text-xs font-semibold text-red-700">Integrity Failed</span></>
                    )}
                  </div>
                </div>
              )}

              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={handleVerify}
                disabled={!verifyFile || verifyMutation.isPending}
              >
                {verifyMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Verifying...</>
                ) : (
                  <><ShieldCheck className="h-4 w-4" /> Verify Hash</>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
