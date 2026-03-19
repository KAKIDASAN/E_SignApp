import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2, XCircle, AlertTriangle, Clock, Shield,
  FileText, Award, Calendar, Hash, Building2, Mail,
  ArrowLeft, Play, Loader2, RefreshCw, PenLine, Key, Timer, Fingerprint
} from "lucide-react";
import { Link, useParams } from "wouter";
import { toast } from "sonner";
import { format } from "date-fns";

function StatusIcon({ status }: { status: string }) {
  if (status === "valid") return <CheckCircle2 className="h-5 w-5 text-emerald-500" />;
  if (status === "invalid") return <XCircle className="h-5 w-5 text-red-500" />;
  if (status === "warning") return <AlertTriangle className="h-5 w-5 text-amber-500" />;
  return <Clock className="h-5 w-5 text-slate-400" />;
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    valid: "bg-emerald-50 text-emerald-700 border-emerald-200",
    invalid: "bg-red-50 text-red-700 border-red-200",
    warning: "bg-amber-50 text-amber-700 border-amber-200",
    pending: "bg-slate-50 text-muted-foreground border-border",
    error: "bg-red-50 text-red-600 border-red-200",
  };
  return (
    <Badge variant="outline" className={`${map[status] ?? map.pending} capitalize text-sm px-3 py-1`}>
      {status}
    </Badge>
  );
}

function InfoRow({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-1 py-2 border-b border-slate-100 last:border-0">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide sm:w-44 flex-shrink-0">{label}</span>
      <span className={`text-sm text-slate-800 break-all ${mono ? "font-mono text-xs" : ""}`}>{value}</span>
    </div>
  );
}

function CheckRow({ label, passed, note }: { label: string; passed: boolean; note?: string }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-slate-100 last:border-0">
      {passed
        ? <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
        : <XCircle className="h-4 w-4 text-red-400 flex-shrink-0" />}
      <div className="flex-1">
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {note && <p className="text-xs text-slate-400">{note}</p>}
      </div>
      <Badge variant="outline" className={passed
        ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
        : "bg-red-50 text-red-600 border-red-200 text-xs"}>
        {passed ? "Passed" : "Failed"}
      </Badge>
    </div>
  );
}

export default function ValidationResult() {
  const params = useParams<{ id: string }>();
  const docId = parseInt(params.id ?? "0", 10);
  const utils = trpc.useUtils();

  const { data: doc, isLoading: docLoading } = trpc.documents.get.useQuery({ id: docId });
  const { data: validation, isLoading: valLoading } = trpc.validations.getByDocument.useQuery({ documentId: docId });

  const validateMutation = trpc.documents.validate.useMutation({
    onSuccess: () => {
      utils.documents.get.invalidate({ id: docId });
      utils.validations.getByDocument.invalidate({ documentId: docId });
      toast.success("Validation complete.");
    },
    onError: (err) => toast.error(`Validation failed: ${err.message}`),
  });

  const isLoading = docLoading || valLoading;

  if (isLoading) {
    return (
      <AppLayout title="Validation Result">
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 text-blue-500 animate-spin" />
        </div>
      </AppLayout>
    );
  }

  if (!doc) {
    return (
      <AppLayout title="Document Not Found">
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <FileText className="h-12 w-12 mb-3 opacity-30" />
          <p className="font-medium">Document not found</p>
          <Link href="/documents">
            <Button variant="outline" size="sm" className="mt-4">Back to Documents</Button>
          </Link>
        </div>
      </AppLayout>
    );
  }

  const errors: string[] = validation?.errorMessages ? JSON.parse(validation.errorMessages) : [];
  const warnings: string[] = validation?.warningMessages ? JSON.parse(validation.warningMessages) : [];

  return (
    <AppLayout title={`Validation: ${doc.originalName}`}>
      <div className="space-y-5 max-w-4xl">
        {/* Back + Actions */}
        <div className="flex items-center justify-between">
          <Link href="/documents">
            <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground">
              <ArrowLeft className="h-4 w-4" />
              Back to Documents
            </Button>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/sign">
              <Button size="sm" variant="outline" className="gap-2 text-purple-600 border-purple-200 hover:bg-purple-50">
                <PenLine className="h-4 w-4" />
                Sign Document
              </Button>
            </Link>
            {(doc.status === "pending" || doc.status === "error") && (
              <Button
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
                disabled={validateMutation.isPending}
                onClick={() => validateMutation.mutate({ id: docId })}
              >
                {validateMutation.isPending
                  ? <><Loader2 className="h-4 w-4 animate-spin" />Validating...</>
                  : <><Play className="h-4 w-4" />Run Validation</>}
              </Button>
            )}
            {((doc.status as string) === "valid" || (doc.status as string) === "invalid" || (doc.status as string) === "warning") && (
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                disabled={validateMutation.isPending}
                onClick={() => validateMutation.mutate({ id: docId })}
              >
                <RefreshCw className="h-4 w-4" />
                Re-validate
              </Button>
            )}
          </div>
        </div>

        {/* Overall Status Banner */}
        <Card className={`border-2 ${
          (doc.status as string) === "valid" ? "border-emerald-200 bg-emerald-50" :
          (doc.status as string) === "invalid" ? "border-red-200 bg-red-50" :
          (doc.status as string) === "warning" ? "border-amber-200 bg-amber-50" :
          "border-border bg-slate-50"
        }`}>
          <CardContent className="p-5">
            <div className="flex items-center gap-4">
              <div className={`rounded-full p-3 ${
                (doc.status as string) === "valid" ? "bg-emerald-100" :
                (doc.status as string) === "invalid" ? "bg-red-100" :
                (doc.status as string) === "warning" ? "bg-amber-100" : "bg-slate-100"
              }`}>
                <StatusIcon status={doc.status} />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <h2 className="text-lg font-bold text-foreground">{doc.originalName}</h2>
                  <StatusBadge status={doc.status} />
                  {doc.signatureFormat && (
                    <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                      {doc.signatureFormat}
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  {(doc.status as string) === "valid" && "All signature checks passed. The document is authentic and unmodified."}
                  {(doc.status as string) === "invalid" && "Signature validation failed. The document may be tampered or the certificate is invalid."}
                  {(doc.status as string) === "warning" && "Validation completed with warnings. Review the details below."}
                  {(doc.status as string) === "pending" && "This document has not been validated yet. Click 'Run Validation' to proceed."}
                  {(doc.status as string) === "error" && "An error occurred during validation. Please try again."}
                  {(doc.status as string) === "validating" && "Validation is currently in progress..."}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {validation && (
          <div className="grid lg:grid-cols-2 gap-5">
            {/* Validation Checks */}
            <Card className="border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                  <Shield className="h-4 w-4 text-blue-600" />
                  Validation Checks
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <CheckRow
                  label="Signature Integrity"
                  passed={Boolean(validation.signatureValid)}
                  note="Cryptographic signature matches document content"
                />
                <CheckRow
                  label="Certificate Chain"
                  passed={Boolean(validation.certificateValid)}
                  note="Certificate is trusted and chain is valid"
                />
                <CheckRow
                  label="Timestamp Validity"
                  passed={Boolean(validation.timestampValid)}
                  note="Trusted timestamp authority verification"
                />
                <CheckRow
                  label="Revocation Status"
                  passed={validation.revocationStatus === "good"}
                  note={`OCSP: ${validation.ocspStatus ?? "N/A"} | CRL: ${validation.crlStatus ?? "N/A"}`}
                />
              </CardContent>
            </Card>

            {/* Signer Information */}
            <Card className="border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                  <Award className="h-4 w-4 text-blue-600" />
                  Signer Information
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <InfoRow label="Name" value={validation.signerName} />
                <InfoRow label="Email" value={validation.signerEmail} />
                <InfoRow label="Organization" value={validation.signerOrganization} />
                <InfoRow
                  label="Signed At"
                  value={validation.signatureTimestamp
                    ? format(new Date(validation.signatureTimestamp), "PPpp")
                    : null}
                />
                {!validation.signerName && !validation.signerEmail && (
                  <p className="text-xs text-slate-400 py-4 text-center">No signer information available</p>
                )}
              </CardContent>
            </Card>
            {/* Certificate Details */}
            <Card className="border-border lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                  <Award className="h-4 w-4 text-blue-600" />
                  Certificate Details (X.509)
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="grid sm:grid-cols-2 gap-x-8">
                  <div>
                    <InfoRow label="Signed By" value={validation.signerName} />
                    <InfoRow label="Issued By" value={validation.certificateIssuer} />
                    <InfoRow label="Subject" value={validation.certificateSubject} />
                    <InfoRow label="Serial Number" value={validation.certificateSerial} mono />
                    <InfoRow label="Algorithm" value={(validation as any).sigAlgorithm ?? null} />
                    <InfoRow label="Key Size" value={(validation as any).keySize ? `${(validation as any).keySize} bits` : null} />
                  </div>
                  <div>
                    <InfoRow label="SHA-256 Thumbprint" value={validation.certificateThumbprint} mono />
                    <InfoRow
                      label="Valid From"
                      value={validation.certificateNotBefore
                        ? format(new Date(validation.certificateNotBefore), "PPpp")
                        : null}
                    />
                    <InfoRow
                      label="Valid Until"
                      value={validation.certificateNotAfter
                        ? format(new Date(validation.certificateNotAfter), "PPpp")
                        : null}
                    />
                    {/* Trust status badge */}
                    <div className="py-2">
                      {validation.certificateIssuer && validation.certificateSubject &&
                        validation.certificateIssuer === validation.certificateSubject ? (
                        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">
                          <AlertTriangle className="h-3 w-3 mr-1" />
                          Untrusted (Internal CA)
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          Certificate Authority Signed
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                {!validation.certificateSubject && (
                  <p className="text-xs text-slate-400 py-4 text-center">No certificate details available</p>
                )}
              </CardContent>
            </Card>

            {/* Timestamp Section */}
            <Card className="border-border lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                  <Timer className="h-4 w-4 text-blue-600" />
                  Timestamp (RFC 3161)
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                {validation.timestampValid ? (
                  <div className="grid sm:grid-cols-2 gap-x-8">
                    <div>
                      <InfoRow
                        label="Signed At"
                        value={validation.signatureTimestamp
                          ? format(new Date(validation.signatureTimestamp), "PPpp")
                          : null}
                      />
                      <InfoRow label="Timestamp Authority" value={(validation as any).tsaName ?? null} />
                    </div>
                    <div className="flex items-center gap-2 py-2">
                      <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        RFC 3161 Valid
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 py-3">
                    <AlertTriangle className="h-5 w-5 text-amber-500" />
                    <div>
                      <p className="text-sm font-medium text-amber-700">Timestamp not present</p>
                      <p className="text-xs text-slate-500">Signing time is from the signer's local clock and cannot be independently verified. Consider using a TSA (e.g., FreeTSA, DigiCert) for long-term validity.</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Errors & Warnings */}
            {(errors.length > 0 || warnings.length > 0) && (
              <Card className="border-border lg:col-span-2">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-muted-foreground">Messages</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 space-y-2">
                  {errors.map((e, i) => (
                    <div key={i} className="flex gap-2 p-2.5 bg-red-50 rounded-lg border border-red-100">
                      <XCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-red-700">{e}</p>
                    </div>
                  ))}
                  {warnings.map((w, i) => (
                    <div key={i} className="flex gap-2 p-2.5 bg-amber-50 rounded-lg border border-amber-100">
                      <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-amber-700">{w}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* No validation yet */}
        {!validation && doc.status === "pending" && (
          <Card className="border-border">
            <CardContent className="py-12 flex flex-col items-center gap-3 text-slate-400">
              <Clock className="h-10 w-10 opacity-30" />
              <p className="font-medium">Not yet validated</p>
              <p className="text-sm">Click "Run Validation" above to start the PKI validation process.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
