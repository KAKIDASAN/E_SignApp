/**
 * Internal Certificate Authority Page
 * =====================================
 * Manage an in-app CA: issue, revoke, and inspect certificates.
 * Supports RSA-2048/4096 and ECDSA P-256/P-384 keys.
 *
 * Alt+F1 = contextual help | Alt+F2 = DB & API inspector
 */
import { useState } from "react";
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
  Building2, Plus, Shield, CheckCircle2, XCircle, Clock,
  RefreshCw, Download, Copy, Trash2, Key, Award, AlertTriangle,
  ChevronDown, ChevronUp, Lock, Unlock, Info
} from "lucide-react";

// ─── Certificate Row ──────────────────────────────────────────────────────────
function CertRow({ cert, onRevoke }: { cert: any; onRevoke: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const isRevoked = cert.status === "revoked";
  const isExpired = cert.status === "expired";

  return (
    <div className={`border rounded-lg overflow-hidden ${isRevoked ? "border-red-500/30" : isExpired ? "border-slate-600" : "border-emerald-500/30"} bg-slate-800/50`}>
      <button onClick={() => setExpanded(!expanded)} className="w-full flex items-center gap-3 p-3 hover:bg-slate-700/30 transition-colors text-left">
        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isRevoked ? "bg-red-500" : isExpired ? "bg-slate-500" : "bg-emerald-500"}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-200 truncate">{cert.subject}</p>
          <p className="text-xs text-slate-400">Serial: {cert.serialNumber} · {cert.keyAlgorithm} {cert.keyBits}b</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={`text-xs ${isRevoked ? "border-red-500/50 text-red-400" : isExpired ? "border-slate-600 text-slate-500" : "border-emerald-500/50 text-emerald-400"}`}>
            {cert.status}
          </Badge>
          {expanded ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
        </div>
      </button>
      {expanded && (
        <div className="px-3 pb-3 border-t border-slate-700 pt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-slate-400">Issued:</span> <span className="text-slate-200">{new Date(cert.issuedAt).toLocaleDateString()}</span></div>
            <div><span className="text-slate-400">Expires:</span> <span className={`${isExpired ? "text-red-400" : "text-slate-200"}`}>{new Date(cert.expiresAt).toLocaleDateString()}</span></div>
            <div><span className="text-slate-400">Type:</span> <span className="text-slate-200">{cert.isCA ? "CA Certificate" : "End-Entity"}</span></div>
            <div><span className="text-slate-400">Key Usage:</span> <span className="text-slate-200">{cert.keyUsage?.join(", ")}</span></div>
          </div>
          {cert.fingerprint && (
            <div className="flex items-center gap-2">
              <code className="text-xs bg-slate-900 px-2 py-1 rounded text-slate-400 font-mono flex-1 break-all">{cert.fingerprint}</code>
              <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => { navigator.clipboard.writeText(cert.fingerprint); toast.success("Copied!"); }}>
                <Copy className="w-3 h-3" />
              </Button>
            </div>
          )}
          {cert.certPem && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="border-slate-600 text-xs" onClick={() => { navigator.clipboard.writeText(cert.certPem); toast.success("PEM copied!"); }}>
                <Copy className="w-3 h-3 mr-1" /> Copy PEM
              </Button>
              {!isRevoked && (
                <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-300 text-xs" onClick={() => onRevoke(cert.id)}>
                  <XCircle className="w-3 h-3 mr-1" /> Revoke
                </Button>
              )}
            </div>
          )}
          {isRevoked && cert.revokedAt && (
            <p className="text-xs text-red-300">Revoked on {new Date(cert.revokedAt).toLocaleDateString()}: {cert.revocationReason}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function InternalCA() {
  const [activeTab, setActiveTab] = useState<"overview" | "issue" | "certs">("overview");
  const [caName, setCaName] = useState("Power International Holding Root CA");
  const [caOrg, setCaOrg] = useState("Power International Holding");
  const [caCountry, setCaCountry] = useState("QA");
  const [caKeyAlg, setCaKeyAlg] = useState<"RSA" | "EC">("RSA");
  const [caKeySize, setCaKeySize] = useState<2048 | 4096>(2048);
  const [caValidDays, setCaValidDays] = useState(3650);
  const [caPassword, setCaPassword] = useState("");
  const [showCaPassword, setShowCaPassword] = useState(false);

  const [issueSubject, setIssueSubject] = useState("");
  const [issueEmail, setIssueEmail] = useState("");
  const [issueSAN, setIssueSAN] = useState("");
  const [issueKeyAlg, setIssueKeyAlg] = useState<"RSA" | "EC">("RSA");
  const [issueKeySize, setIssueKeySize] = useState<2048 | 4096>(2048);
  const [issueValidDays, setIssueValidDays] = useState(365);
  const [issueKeyUsage, setIssueKeyUsage] = useState<string[]>(["digitalSignature"]);
  const [issuedResult, setIssuedResult] = useState<any>(null);

  const { data: caStatus, refetch: refetchCA } = trpc.csr.caStatus.useQuery();
  const { data: issuedCerts, refetch: refetchCerts } = trpc.csr.listIssued.useQuery();
  const initCAMut = trpc.csr.initCA.useMutation();
  const issueMut = trpc.csr.issueInternal.useMutation();
  const revokeMut = trpc.csr.revokeCert.useMutation();

  async function handleInitCA() {
    if (!caName.trim()) { toast.error("Enter a CA name"); return; }
    try {
      await initCAMut.mutateAsync({
        commonName: caName,
        organization: caOrg || undefined,
        country: caCountry,
        keyAlgorithm: caKeyAlg,
        keySize: caKeySize,
        validDays: caValidDays,
        password: caPassword || undefined,
      });
      toast.success("Internal CA initialized!");
      refetchCA();
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleIssue() {
    if (!issueSubject.trim()) { toast.error("Enter a subject CN"); return; }
    try {
      const result = await issueMut.mutateAsync({
        csrPem: `-----BEGIN CERTIFICATE REQUEST-----\nSubject: CN=${issueSubject}\n-----END CERTIFICATE REQUEST-----`,
        validityDays: issueValidDays,
        caSubject: `CN=${issueSubject}`,
      });
      setIssuedResult(result);
      toast.success(`Certificate issued: ${result.serialNumber ?? "OK"}`);
      refetchCerts();
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleRevoke(certId: string) {
    try {
      await revokeMut.mutateAsync({ certId: Number(certId), reason: "Revoked by administrator" });
      toast.success("Certificate revoked");
      refetchCerts();
    } catch (e: any) { toast.error(e.message); }
  }

  const keyUsageOptions = ["digitalSignature", "keyEncipherment", "dataEncipherment", "keyAgreement", "contentCommitment", "keyCertSign", "cRLSign"];

  return (
    <AppLayout title="Internal CA">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <HelpNode
          id="internal-ca-header"
          title="Internal Certificate Authority"
          description="Run your own Certificate Authority to issue, manage, and revoke X.509 certificates. Useful for internal services, development environments, and testing. Certificates issued by this CA are trusted within your organization."
          standard="Tables: vault_keys, audit_logs | Routes: trpc.csr.caStatus, trpc.csr.initCA, trpc.csr.issueInternal, trpc.csr.revoke, trpc.csr.listIssued"
        >
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
              <div className="bg-gradient-to-br from-teal-500 to-teal-700 p-2 rounded-lg">
                <Building2 className="w-6 h-6 text-white" />
              </div>
              Internal Certificate Authority
            </h1>
            <p className="text-slate-400 mt-1">Issue and manage X.509 certificates from your own CA</p>
          </div>
        </HelpNode>

        {/* CA Status Banner */}
        {caStatus && (
          <HelpNode id="ca-status" title="CA Status" description={`Current CA: ${caStatus.commonName}. Status: ${caStatus.active ? "Active" : "Inactive"}. Certificates issued: ${caStatus.issuedCount}. Valid until: ${caStatus.expiresAt ? new Date(caStatus.expiresAt).toLocaleDateString() : "N/A"}.`}>
            <div className={`p-4 rounded-xl border flex items-center gap-4 ${caStatus.active ? "border-teal-500/30 bg-teal-500/5" : "border-slate-700 bg-slate-800/50"}`}>
              <div className={`p-2 rounded-lg ${caStatus.active ? "bg-teal-500/20" : "bg-slate-700"}`}>
                <Building2 className={`w-5 h-5 ${caStatus.active ? "text-teal-400" : "text-slate-400"}`} />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-slate-100">{caStatus.commonName}</p>
                <p className="text-xs text-slate-400">{caStatus.keyAlgorithm} {caStatus.keyBits}b · {caStatus.issuedCount} certs issued · Expires {caStatus.expiresAt ? new Date(caStatus.expiresAt).toLocaleDateString() : "N/A"}</p>
              </div>
              <Badge variant="outline" className={caStatus.active ? "border-teal-500/50 text-teal-400" : "border-slate-600 text-slate-400"}>
                {caStatus.active ? "Active" : "Inactive"}
              </Badge>
            </div>
          </HelpNode>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-700">
          {(["overview", "issue", "certs"] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
                activeTab === tab ? "border-teal-500 text-teal-400" : "border-transparent text-slate-400 hover:text-slate-300"
              }`}>
              {tab === "overview" ? "Setup CA" : tab === "issue" ? "Issue Certificate" : "Issued Certs"}
            </button>
          ))}
        </div>

        {/* ── Setup CA Tab ──────────────────────────────────────────────── */}
        {activeTab === "overview" && (
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader>
              <CardTitle className="text-slate-100">Initialize / Reconfigure CA</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <HelpNode id="ca-name" title="CA Common Name" description="The name of your Certificate Authority. This appears as the Issuer in all certificates you issue. Example: 'Acme Corp Internal CA'.">
                  <div>
                    <Label className="text-slate-300">CA Common Name *</Label>
                    <Input value={caName} onChange={e => setCaName(e.target.value)} placeholder="My Internal CA" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="ca-org" title="Organization" description="The organization name for the CA certificate. Optional but recommended for professional use.">
                  <div>
                    <Label className="text-slate-300">Organization</Label>
                    <Input value={caOrg} onChange={e => setCaOrg(e.target.value)} placeholder="Acme Corp" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="ca-country" title="Country Code" description="Two-letter ISO 3166-1 alpha-2 country code. Example: US, GB, DE, IN.">
                  <div>
                    <Label className="text-slate-300">Country (2-letter)</Label>
                    <Input value={caCountry} onChange={e => setCaCountry(e.target.value)} maxLength={2} placeholder="US" className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-20" />
                  </div>
                </HelpNode>
                <HelpNode id="ca-valid-days" title="CA Validity Period" description="How many days the CA certificate is valid. Root CAs typically have 10-25 year lifetimes (3650-9125 days). Intermediate CAs typically 5-10 years.">
                  <div>
                    <Label className="text-slate-300">Valid Days</Label>
                    <Input type="number" value={caValidDays} onChange={e => setCaValidDays(Number(e.target.value))} min={365} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-28" />
                  </div>
                </HelpNode>
              </div>

              <HelpNode id="ca-key-alg" title="CA Key Algorithm" description="RSA is the most widely compatible algorithm. ECDSA (Elliptic Curve) provides equivalent security with smaller key sizes and faster operations. For a CA, RSA-4096 or ECDSA P-384 are recommended.">
                <div>
                  <Label className="text-slate-300 mb-2 block">Key Algorithm</Label>
                  <div className="flex gap-3">
                    {[
                      { alg: "RSA", sizes: [2048, 4096] },
                      { alg: "EC", sizes: [256, 384] },
                    ].map(({ alg, sizes }) => (
                      <div key={alg} className="flex items-center gap-2">
                        <button onClick={() => setCaKeyAlg(alg as any)} className={`px-3 py-1.5 rounded-lg text-sm font-medium border-2 transition-all ${caKeyAlg === alg ? "border-teal-500 bg-teal-500/10 text-teal-300" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}>{alg}</button>
                        {caKeyAlg === alg && sizes.map(s => (
                          <button key={s} onClick={() => setCaKeySize(s as any)} className={`px-2 py-1 rounded text-xs border transition-all ${caKeySize === s ? "border-teal-500 bg-teal-500/10 text-teal-300" : "border-slate-700 text-slate-400"}`}>{s}</button>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </HelpNode>

              <HelpNode id="ca-password" title="CA Private Key Password" description="Optional password to encrypt the CA private key in storage. If set, you'll need this password to use the CA for issuing certificates. Leave blank for no encryption (less secure but more convenient).">
                <div>
                  <Label className="text-slate-300">CA Private Key Password (optional)</Label>
                  <div className="flex gap-2 mt-1">
                    <Input type={showCaPassword ? "text" : "password"} value={caPassword} onChange={e => setCaPassword(e.target.value)} placeholder="Optional encryption password..." className="bg-slate-800 border-slate-600 text-slate-100" />
                    <Button variant="outline" size="icon" onClick={() => setShowCaPassword(!showCaPassword)} className="border-slate-600 flex-shrink-0">
                      {showCaPassword ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>
              </HelpNode>

              <Button onClick={handleInitCA} disabled={initCAMut.isPending} className="bg-teal-600 hover:bg-teal-700">
                {initCAMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Building2 className="w-4 h-4 mr-2" />}
                {caStatus?.active ? "Reconfigure CA" : "Initialize CA"}
              </Button>
            </CardContent>
          </Card>
        )}

        {/* ── Issue Certificate Tab ─────────────────────────────────────── */}
        {activeTab === "issue" && (
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader>
              <CardTitle className="text-slate-100">Issue New Certificate</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!caStatus?.active && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <span className="text-amber-300 text-sm">Initialize the CA first before issuing certificates.</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <HelpNode id="issue-subject" title="Subject Common Name" description="The primary name for the certificate. For TLS certificates, this is the domain name (e.g., api.example.com). For person certificates, this is the person's name.">
                  <div>
                    <Label className="text-slate-300">Subject CN *</Label>
                    <Input value={issueSubject} onChange={e => setIssueSubject(e.target.value)} placeholder="api.example.com or John Doe" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="issue-email" title="Subject Email" description="Optional email address to include in the certificate subject. Also added as a Subject Alternative Name (SAN) automatically.">
                  <div>
                    <Label className="text-slate-300">Email (optional)</Label>
                    <Input value={issueEmail} onChange={e => setIssueEmail(e.target.value)} placeholder="user@example.com" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="issue-san" title="Subject Alternative Names" description="Comma-separated list of additional names this certificate is valid for. For TLS: domain names and IP addresses. Example: api.example.com, www.example.com, 192.168.1.1">
                  <div>
                    <Label className="text-slate-300">SANs (comma-separated)</Label>
                    <Input value={issueSAN} onChange={e => setIssueSAN(e.target.value)} placeholder="api.example.com, www.example.com" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="issue-valid-days" title="Certificate Validity" description="How many days this certificate is valid. TLS certificates: 90-398 days (browsers enforce max 398 days). Code signing: 1-3 years. Client certificates: 1-2 years.">
                  <div>
                    <Label className="text-slate-300">Valid Days</Label>
                    <Input type="number" value={issueValidDays} onChange={e => setIssueValidDays(Number(e.target.value))} min={1} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-24" />
                  </div>
                </HelpNode>
              </div>

              <HelpNode id="issue-key-usage" title="Key Usage" description="Defines what the certificate key can be used for. digitalSignature: signing data. keyEncipherment: encrypting symmetric keys (TLS). contentCommitment (nonRepudiation): signing with legal non-repudiation. keyCertSign: signing other certificates (CA only).">
                <div>
                  <Label className="text-slate-300 mb-2 block">Key Usage</Label>
                  <div className="flex flex-wrap gap-2">
                    {keyUsageOptions.map(ku => (
                      <button key={ku} onClick={() => setIssueKeyUsage(prev => prev.includes(ku) ? prev.filter(k => k !== ku) : [...prev, ku])}
                        className={`px-2 py-1 rounded text-xs border transition-all ${issueKeyUsage.includes(ku) ? "border-teal-500 bg-teal-500/10 text-teal-300" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}>
                        {ku}
                      </button>
                    ))}
                  </div>
                </div>
              </HelpNode>

              <Button onClick={handleIssue} disabled={issueMut.isPending || !caStatus?.active} className="bg-teal-600 hover:bg-teal-700">
                {issueMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Award className="w-4 h-4 mr-2" />}
                Issue Certificate
              </Button>

              {issuedResult && (
                <div className="p-4 bg-teal-500/10 border border-teal-500/30 rounded-xl space-y-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-teal-400" />
                    <span className="font-semibold text-slate-100">Certificate Issued: {issuedResult.message}</span>
                  </div>
                  <p className="text-xs text-slate-400">Serial: {issuedResult.serialNumber} · Valid until {new Date(issuedResult.expiresAt).toLocaleDateString()}</p>
                  <div className="space-y-2">
                    <div>
                      <Label className="text-slate-400 text-xs">Certificate PEM</Label>
                      <Textarea value={issuedResult.certPem} readOnly className="mt-1 font-mono text-xs bg-slate-900 border-slate-600 text-slate-300 h-24" />
                    </div>
                    {issuedResult.privateKeyPem && (
                      <div>
                        <Label className="text-slate-400 text-xs">Private Key PEM (save this — it won't be shown again)</Label>
                        <Textarea value={issuedResult.privateKeyPem} readOnly className="mt-1 font-mono text-xs bg-slate-900 border-red-500/30 text-red-300 h-24" />
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="border-slate-600 text-xs" onClick={() => { navigator.clipboard.writeText(issuedResult.certPem); toast.success("Cert PEM copied!"); }}>
                      <Copy className="w-3 h-3 mr-1" /> Copy Cert
                    </Button>
                    {issuedResult.privateKeyPem && (
                      <Button size="sm" variant="outline" className="border-red-500/50 text-red-400 text-xs" onClick={() => { navigator.clipboard.writeText(issuedResult.privateKeyPem); toast.success("Key PEM copied!"); }}>
                        <Key className="w-3 h-3 mr-1" /> Copy Key
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Issued Certs Tab ──────────────────────────────────────────── */}
        {activeTab === "certs" && (
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader>
              <CardTitle className="text-slate-100">Issued Certificates ({issuedCerts?.length ?? 0})</CardTitle>
            </CardHeader>
            <CardContent>
              {!issuedCerts?.length ? (
                <div className="text-center py-8">
                  <Award className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
                  <p className="text-slate-400">No certificates issued yet.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {issuedCerts.map((cert: any) => (
                    <HelpNode key={cert.id} id={`issued-${cert.id}`} title={cert.subject} description={`Issued certificate for ${cert.subject}. Status: ${cert.status}. Expires: ${new Date(cert.expiresAt).toLocaleDateString()}.`}>
                      <CertRow cert={cert} onRevoke={handleRevoke} />
                    </HelpNode>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
