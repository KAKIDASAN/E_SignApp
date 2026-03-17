import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";
import {
  PenLine, Upload, CheckCircle, AlertCircle, Loader2, FileText,
  ShieldCheck, Hash, Send, Key, Clock, Shield, Award, Lock,
  User, Building2, ChevronRight, Info, Fingerprint, Calendar, Cpu
} from "lucide-react";
import { SendToNextUserDialog } from "@/components/SendToNextUserDialog";
import { useAuth } from "@/hooks/useAuth";

const SIG_PURPOSES = [
  "Approved this document",
  "Created this document",
  "Reviewed this document",
  "Certified this document",
  "Witnessed this document",
  "Acknowledged this document",
];

// ── Certificate Details Panel ────────────────────────────────────────────────
function CertDetailRow({ label, value, mono = false }: { label: string; value: string | null | undefined; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="grid grid-cols-2 gap-x-4 py-1.5 border-b border-border/40 last:border-0">
      <span className="text-xs text-muted-foreground font-medium">{label}</span>
      <span className={`text-xs text-foreground break-all ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

function CertStatusBadge({ pkiStatus, certNotAfter }: { pkiStatus: string; certNotAfter?: string | null }) {
  const expired = certNotAfter ? new Date(certNotAfter) < new Date() : false;
  if (expired) return <Badge className="bg-red-500/20 text-red-400 border-red-500/30 text-xs">Expired</Badge>;
  if (pkiStatus === "provisioned") return <Badge className="bg-green-500/20 text-green-400 border-green-500/30 text-xs">Active</Badge>;
  if (pkiStatus === "revoked") return <Badge className="bg-red-500/20 text-red-400 border-red-500/30 text-xs">Revoked</Badge>;
  return <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/30 text-xs">Pending</Badge>;
}

type StaffCert = {
  id: number; staffId: string; fullName: string; email: string;
  department: string | null; jobTitle: string | null; pkiStatus: string;
  certSerial: string | null; fingerprint: string | null;
  certNotBefore: string | null; certNotAfter: string | null;
  cn: string | null; certEmail: string | null; org: string | null;
  ou: string | null; country: string | null; state: string | null;
  locality: string | null; issuerCN: string | null; issuerOrg: string | null;
  keyUsage: string | null; extKeyUsage: string | null; algorithm: string | null;
  commitmentType: string | null; purposeForSigning: string | null;
};

function CertificateDetailsPanel({ cert }: { cert: StaffCert }) {
  const formatDate = (d: string | null | undefined) => {
    if (!d) return null;
    try { return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); } catch { return d; }
  };
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-1">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Certificate Details
        </p>
        <CertStatusBadge pkiStatus={cert.pkiStatus} certNotAfter={cert.certNotAfter} />
      </div>
      <CertDetailRow label="Common Name (CN)" value={cert.cn} />
      <CertDetailRow label="Email (E)" value={cert.certEmail} />
      <CertDetailRow label="Organisation (O)" value={cert.org} />
      <CertDetailRow label="Org Unit (OU)" value={cert.ou} />
      <CertDetailRow label="Country (C)" value={cert.country} />
      <CertDetailRow label="State (ST)" value={cert.state} />
      <CertDetailRow label="Location (L)" value={cert.locality} />
      <div className="my-1.5 border-t border-border/40" />
      <CertDetailRow label="Issuer (CA)" value={cert.issuerCN} />
      <CertDetailRow label="Issuer Org" value={cert.issuerOrg} />
      <div className="my-1.5 border-t border-border/40" />
      <CertDetailRow label="Serial Number" value={cert.certSerial} mono />
      <CertDetailRow label="Algorithm" value={cert.algorithm} />
      <CertDetailRow label="Valid From" value={formatDate(cert.certNotBefore)} />
      <CertDetailRow label="Valid Until" value={formatDate(cert.certNotAfter)} />
      <CertDetailRow label="Key Usage" value={cert.keyUsage} />
      <CertDetailRow label="Ext Key Usage" value={cert.extKeyUsage} />
      {cert.fingerprint && (
        <div className="mt-2 pt-2 border-t border-border/40">
          <p className="text-xs text-muted-foreground font-medium mb-1 flex items-center gap-1">
            <Fingerprint className="h-3 w-3" /> SHA-256 Fingerprint
          </p>
          <p className="text-[10px] font-mono text-primary break-all leading-relaxed">{cert.fingerprint}</p>
        </div>
      )}
      <div className="my-1.5 border-t border-border/40" />
      <CertDetailRow label="Commitment Type" value={cert.commitmentType} />
      <CertDetailRow label="Purpose" value={cert.purposeForSigning} />
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function SignDocument() {
  const [, navigate] = useLocation();
  const { user } = useAuth();

  const [file, setFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [documentHash, setDocumentHash] = useState<string | null>(null);

  const [keyTab, setKeyTab] = useState<"staff" | "vault">("staff");
  const [selectedDept, setSelectedDept] = useState<string>("");
  const [selectedStaffId, setSelectedStaffId] = useState<number | null>(null);
  const [certId, setCertId] = useState("");

  const [reason, setReason] = useState("");
  const [sigLocation, setSigLocation] = useState("");
  const [sigPurpose, setSigPurpose] = useState("Approved this document");
  const [useTimestamp, setUseTimestamp] = useState(true);

  const [result, setResult] = useState<{
    id: number; signedUrl: string; signatureHash: string; signerName: string | null;
    docHash?: string; algorithm?: string; certSerial?: string; certSubject?: string;
    certIssuer?: string; certNotBefore?: Date; certNotAfter?: Date;
    timestampUsed?: boolean; tsaServer?: string | null;
  } | null>(null);
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [routingResult, setRoutingResult] = useState<{ routingId: number; accessKey: string; toUserName: string | null } | null>(null);

  // Queries
  const { data: departments = [] } = trpc.staffPki.departments.useQuery();
  const { data: staffList = [], isLoading: staffLoading } = trpc.staffPki.listByDepartment.useQuery(
    { department: selectedDept || undefined },
    { enabled: keyTab === "staff" }
  );
  const { data: staffCert, isLoading: certLoading } = trpc.staffPki.getStaffCert.useQuery(
    { staffId: selectedStaffId! },
    { enabled: keyTab === "staff" && selectedStaffId !== null }
  );
  const { data: certs = [] } = trpc.certificates.list.useQuery();
  const activeCerts = certs.filter((c) => c.status === "active" && !c.isCA);

  // Auto-select current user's staff cert
  useEffect(() => {
    if (keyTab === "staff" && user && staffList.length > 0 && !selectedStaffId) {
      const match = staffList.find((s) => s.email === user.email && s.pkiStatus === "provisioned");
      if (match) setSelectedStaffId(match.id);
    }
  }, [keyTab, user, staffList, selectedStaffId]);

  // Mutations
  const computeHashMutation = trpc.signing.computeHash.useMutation({
    onSuccess: (data) => setDocumentHash(data.sha256),
  });

  const isTransientErr = (err: unknown) => {
    const msg = (err as Error)?.message ?? "";
    return msg.includes("Unexpected token") || msg.includes("<!doctype") || msg.includes("502") || msg.includes("Failed to fetch") || msg.includes("NetworkError");
  };

  const signMutation = trpc.signing.sign.useMutation({
    onSuccess: (data) => { setResult(data); toast.success("Document signed successfully"); },
    onError: (err) => {
      if (!isTransientErr(err)) toast.error(`Signing failed: ${err.message}`);
      else toast.info("Server is restarting, retrying...");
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
    if (!fileBase64 || !file) return;
    if (keyTab === "staff" && !selectedStaffId) { toast.error("Please select a staff member"); return; }
    if (keyTab === "vault" && !certId) { toast.error("Please select a certificate"); return; }
    signMutation.mutate({
      fileBase64,
      fileName: file.name,
      fileSize: file.size,
      certId: keyTab === "vault" ? parseInt(certId) : undefined,
      staffMemberId: keyTab === "staff" ? selectedStaffId! : undefined,
      reason: reason || undefined,
      location: sigLocation || undefined,
      sigPurpose: sigPurpose || undefined,
      useTimestamp,
    });
  };

  const isSignReady = !!file && (
    (keyTab === "staff" && selectedStaffId !== null && staffCert?.pkiStatus === "provisioned") ||
    (keyTab === "vault" && !!certId)
  );

  // Result view
  if (result) {
    const fmtDate = (d?: Date | null) => d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <PenLine className="h-6 w-6 text-primary" /> Sign Document
          </h1>
        </div>
        <Card className="border-green-500/30 bg-green-500/5">
          <CardHeader>
            <CardTitle className="text-green-400 flex items-center gap-2">
              <CheckCircle className="h-5 w-5" /> Document Signed Successfully
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                { icon: Hash, label: "Document Hash (SHA-256)", value: result.docHash ?? result.signatureHash, mono: true },
                { icon: Cpu, label: "Algorithm", value: result.algorithm ?? "RSA-SHA256" },
                { icon: Award, label: "Certificate Serial", value: result.certSerial, mono: true },
                { icon: User, label: "Signer", value: result.certSubject ?? result.signerName },
                { icon: Shield, label: "Issuer", value: result.certIssuer },
                { icon: Calendar, label: "Valid From", value: fmtDate(result.certNotBefore) },
                { icon: Calendar, label: "Valid Until", value: fmtDate(result.certNotAfter) },
                { icon: Clock, label: "RFC 3161 Timestamp", value: result.timestampUsed ? `Embedded (${result.tsaServer ?? "FreeTSA.org"})` : "Not used" },
              ].filter((r) => r.value).map(({ icon: Icon, label, value, mono }) => (
                <div key={label} className="rounded-lg bg-muted/30 border border-border p-3">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 mb-1"><Icon className="h-3 w-3" />{label}</p>
                  <p className={`text-xs font-semibold text-foreground break-all ${mono ? "font-mono" : ""}`}>{value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button asChild size="sm">
                <a href={result.signedUrl} download>
                  <Upload className="h-3.5 w-3.5 mr-1.5" /> Download Signed Document
                </a>
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowSendDialog(true)}>
                <Send className="h-3.5 w-3.5 mr-1.5" /> Send to Next User
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { setResult(null); setFile(null); setFileBase64(null); setDocumentHash(null); }}>
                Sign Another Document
              </Button>
            </div>
            {routingResult && (
              <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-3 text-xs text-blue-300">
                <p className="font-semibold mb-1">Document routed to {routingResult.toUserName ?? "next user"}</p>
                <p>Access Key: <span className="font-mono">{routingResult.accessKey}</span></p>
              </div>
            )}
          </CardContent>
        </Card>
        {showSendDialog && (
          <SendToNextUserDialog
            documentId={result.id}
            onClose={() => setShowSendDialog(false)}
            onSent={(r) => { setRoutingResult(r); setShowSendDialog(false); toast.success(`Document sent to ${r.toUserName ?? "next user"}`); }}
          />
        )}
      </div>
    );
  }

  // Main form
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <PenLine className="h-6 w-6 text-primary" /> Sign Document
        </h1>
        <p className="text-muted-foreground mt-1">Apply a cryptographic PKCS#7 digital signature with optional RFC 3161 timestamp.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Upload + Signing Key */}
        <div className="space-y-4">
          {/* Upload */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-foreground text-base flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" /> Upload Document
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <label className={`flex flex-col items-center justify-center w-full h-28 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${file ? "border-primary/50 bg-primary/5" : "border-border hover:border-primary/40 hover:bg-muted/20"}`}>
                <div className="flex flex-col items-center gap-1.5">
                  {file ? (
                    <>
                      <CheckCircle className="h-6 w-6 text-green-400" />
                      <p className="text-sm font-medium text-foreground">{file.name}</p>
                      <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                    </>
                  ) : (
                    <>
                      <Upload className="h-6 w-6 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">Click to upload document</p>
                      <p className="text-xs text-muted-foreground">PDF, DOCX, XML, or any file</p>
                    </>
                  )}
                </div>
                <input type="file" className="hidden" onChange={handleFileChange} />
              </label>
              {documentHash && (
                <div className="rounded-lg bg-muted/30 border border-border p-2.5">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 mb-1">
                    <Hash className="h-3 w-3" /> SHA-256 Hash
                  </p>
                  <p className="text-[10px] font-mono text-primary break-all">{documentHash}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Select Signing Key */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-foreground text-base flex items-center gap-2">
                <Key className="h-4 w-4 text-primary" /> Select Signing Key
              </CardTitle>
              <CardDescription>Choose a staff certificate or a Key Vault key</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Tabs value={keyTab} onValueChange={(v) => setKeyTab(v as "staff" | "vault")}>
                <TabsList className="w-full grid grid-cols-2">
                  <TabsTrigger value="staff" className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" /> Staff Certificate
                  </TabsTrigger>
                  <TabsTrigger value="vault" className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" /> Key Vault
                  </TabsTrigger>
                </TabsList>

                {/* Staff Certificate Tab */}
                <TabsContent value="staff" className="space-y-4 mt-4">
                  <div className="space-y-2">
                    <Label className="text-foreground text-xs font-semibold uppercase tracking-wide flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-primary" /> Step 1 — Department
                    </Label>
                    <Select value={selectedDept} onValueChange={(v) => { setSelectedDept(v); setSelectedStaffId(null); }}>
                      <SelectTrigger className="bg-background border-border">
                        <SelectValue placeholder="Select department..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">All Departments</SelectItem>
                        {departments.map((d) => (
                          <SelectItem key={d} value={d}>{d}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-foreground text-xs font-semibold uppercase tracking-wide flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-primary" /> Step 2 — Staff Member
                    </Label>
                    {staffLoading ? (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading staff...
                      </div>
                    ) : staffList.length === 0 ? (
                      <div className="flex items-start gap-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 p-3">
                        <AlertCircle className="h-4 w-4 text-yellow-400 mt-0.5 shrink-0" />
                        <p className="text-xs text-yellow-300">No provisioned staff certificates found. Go to Staff PKI Management to provision certificates.</p>
                      </div>
                    ) : (
                      <Select
                        value={selectedStaffId !== null ? String(selectedStaffId) : ""}
                        onValueChange={(v) => setSelectedStaffId(parseInt(v))}
                      >
                        <SelectTrigger className="bg-background border-border">
                          <SelectValue placeholder="Select staff member..." />
                        </SelectTrigger>
                        <SelectContent>
                          {staffList.map((s) => (
                            <SelectItem key={s.id} value={String(s.id)}>
                              <div className="flex items-center gap-2">
                                <ShieldCheck className={`h-3 w-3 ${s.pkiStatus === "provisioned" ? "text-green-400" : "text-muted-foreground"}`} />
                                <span>{s.fullName}</span>
                                {s.jobTitle && <span className="text-muted-foreground text-xs">— {s.jobTitle}</span>}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  {certLoading && selectedStaffId !== null && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading certificate...
                    </div>
                  )}
                  {staffCert && <CertificateDetailsPanel cert={staffCert as StaffCert} />}
                  {selectedStaffId !== null && staffCert && staffCert.pkiStatus !== "provisioned" && (
                    <div className="flex items-start gap-2 rounded-lg bg-red-500/10 border border-red-500/20 p-3">
                      <AlertCircle className="h-4 w-4 text-red-400 mt-0.5 shrink-0" />
                      <p className="text-xs text-red-300">This staff member does not have an active certificate. Provision one first in Staff PKI Management.</p>
                    </div>
                  )}
                </TabsContent>

                {/* Key Vault Tab */}
                <TabsContent value="vault" className="space-y-4 mt-4">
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
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>

        {/* Right: Signature Options + Sign Button */}
        <div className="space-y-4">
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-foreground text-base flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" /> Signature Options
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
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
                <Input placeholder="e.g., Doha, Qatar" value={sigLocation} onChange={(e) => setSigLocation(e.target.value)} className="bg-background border-border" />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-muted/30 border border-border p-3">
                <div>
                  <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-primary" /> RFC 3161 Timestamp
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">Embed a trusted timestamp from FreeTSA.org</p>
                </div>
                <Switch checked={useTimestamp} onCheckedChange={setUseTimestamp} />
              </div>

              <Separator />

              <div className="rounded-lg bg-muted/20 border border-border/50 p-3 space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Info className="h-3 w-3" /> What happens when you sign
                </p>
                <div className="space-y-1">
                  {[
                    "SHA-256 document hash is computed",
                    "RSA/ECDSA signature is applied with your private key",
                    "PKCS#7 CMS SignedData package is assembled with cert chain",
                    useTimestamp ? "RFC 3161 timestamp token is embedded from FreeTSA.org" : null,
                    "Commitment type and signing time are embedded in authenticated attributes",
                  ].filter(Boolean).map((step) => (
                    <div key={step} className="flex items-start gap-1.5">
                      <ChevronRight className="h-3 w-3 text-primary mt-0.5 shrink-0" />
                      <p className="text-xs text-muted-foreground">{step}</p>
                    </div>
                  ))}
                </div>
              </div>

              <Button className="w-full" size="lg" onClick={handleSign} disabled={!isSignReady || signMutation.isPending}>
                {signMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Signing...</>
                ) : (
                  <><PenLine className="h-4 w-4 mr-2" /> Sign Document</>
                )}
              </Button>
              {!file && <p className="text-xs text-center text-muted-foreground">Upload a document first</p>}
              {file && keyTab === "staff" && !selectedStaffId && <p className="text-xs text-center text-muted-foreground">Select a staff member to continue</p>}
              {file && keyTab === "vault" && !certId && <p className="text-xs text-center text-muted-foreground">Select a certificate to continue</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
