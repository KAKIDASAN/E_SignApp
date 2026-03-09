import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import {
  AlertCircle,
  CheckCircle,
  FileCheck,
  Fingerprint,
  Key,
  Loader2,
  RefreshCw,
  Shield,
} from "lucide-react";
import { toast } from "sonner";

export default function Certificates() {
  return (
    <DashboardLayout>
      <CertificatesContent />
    </DashboardLayout>
  );
}

function CertificatesContent() {
  const utils = trpc.useUtils();
  const { data: cert, isLoading } = trpc.certificates.getMine.useQuery();

  const generateMutation = trpc.certificates.generate.useMutation({
    onSuccess: () => {
      toast.success("Certificate generated successfully");
      utils.certificates.getMine.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleGenerate = () => {
    if (cert) {
      if (!confirm("This will replace your existing certificate. All previous signatures will remain valid but new signatures will use the new certificate. Continue?")) return;
    }
    generateMutation.mutate();
  };

  const certData = cert?.certificateData ? (() => {
    try { return JSON.parse(cert.certificateData); } catch { return null; }
  })() : null;

  const isExpired = cert?.expiresAt ? new Date(cert.expiresAt) < new Date() : false;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <FileCheck className="h-6 w-6 text-primary" />
          Digital Certificate
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Your RSA-2048 certificate used for document signing
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : !cert ? (
        <Card className="border-dashed">
          <CardContent className="p-10 text-center space-y-4">
            <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-muted mx-auto">
              <Key className="h-8 w-8 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold text-foreground">No Certificate Found</p>
              <p className="text-sm text-muted-foreground mt-1">
                Generate your RSA-2048 certificate to start signing documents
              </p>
            </div>
            <Button onClick={handleGenerate} disabled={generateMutation.isPending} className="gap-2">
              {generateMutation.isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Generating...</>
              ) : (
                <><Shield className="h-4 w-4" /> Generate Certificate</>
              )}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className={isExpired ? "border-red-200" : "border-emerald-200"}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary" />
                  Certificate Status
                </CardTitle>
                <Badge
                  className={
                    isExpired
                      ? "bg-red-100 text-red-800 border-red-200 border"
                      : "bg-emerald-100 text-emerald-800 border-emerald-200 border"
                  }
                >
                  {isExpired ? (
                    <><AlertCircle className="h-3 w-3 mr-1" />Expired</>
                  ) : (
                    <><CheckCircle className="h-3 w-3 mr-1" />Active</>
                  )}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Certificate ID</p>
                  <p className="text-sm font-medium">#{cert.id}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Algorithm</p>
                  <p className="text-sm font-medium">RSA-2048 / SHA-256</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Issued</p>
                  <p className="text-sm font-medium">{format(new Date(cert.createdAt), "PPP")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Expires</p>
                  <p className={`text-sm font-medium ${isExpired ? "text-red-600" : ""}`}>
                    {cert.expiresAt ? format(new Date(cert.expiresAt), "PPP") : "—"}
                  </p>
                </div>
              </div>

              <Separator />

              <div>
                <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                  <Fingerprint className="h-3 w-3" /> Certificate Fingerprint
                </p>
                <div className="p-3 rounded-lg bg-muted/50 border">
                  <code className="text-xs font-mono text-foreground break-all">
                    {cert.fingerprint ?? "—"}
                  </code>
                </div>
              </div>

              <div>
                <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                  <Key className="h-3 w-3" /> Public Key (PEM)
                </p>
                <div className="p-3 rounded-lg bg-muted/50 border max-h-32 overflow-y-auto">
                  <code className="text-xs font-mono text-foreground whitespace-pre-wrap break-all">
                    {cert.publicKey}
                  </code>
                </div>
              </div>

              {certData && (
                <>
                  <Separator />
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Certificate Details</p>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Issuer</p>
                        <p className="font-medium">{certData.issuer}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Serial Number</p>
                        <code className="text-xs font-mono">{certData.serialNumber}</code>
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div className="flex gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={handleGenerate}
                  disabled={generateMutation.isPending}
                  className="gap-2"
                >
                  {generateMutation.isPending ? (
                    <><Loader2 className="h-4 w-4 animate-spin" /> Regenerating...</>
                  ) : (
                    <><RefreshCw className="h-4 w-4" /> Regenerate Certificate</>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold text-muted-foreground">
                About Your Certificate
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>Your digital certificate contains an RSA-2048 key pair. The private key is securely encrypted and stored on the server. When you sign a document, the private key is used to create a cryptographic signature of the document's SHA-256 hash.</p>
              <p>Anyone with your public key can verify that the signature was created by you and that the document has not been modified since signing.</p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
