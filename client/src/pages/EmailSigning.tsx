import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { HelpNode } from "@/components/HelpSystem";
import {
  Mail, Key, Shield, Download, CheckCircle2, Loader2,
  ChevronRight, ChevronLeft, User, Globe,
  Lock, Info, Send, Award, RefreshCw
} from "lucide-react";

const STEPS = [
  { id: 1, title: "User Identity", icon: User },
  { id: 2, title: "Key Generation", icon: Key },
  { id: 3, title: "CA Issuance", icon: Shield },
  { id: 4, title: "Sign Email", icon: Mail },
  { id: 5, title: "Export & Deploy", icon: Download },
] as const;

const KEY_ALGOS = ["RSA-2048", "RSA-4096", "ECDSA-P256", "ECDSA-P384"] as const;
type KeyAlgo = typeof KEY_ALGOS[number];

export default function EmailSigning() {
  const [step, setStep] = useState(1);

  // Generated key data (held in memory for the session)
  const [privateKeyPem, setPrivateKeyPem] = useState("");
  const [publicKeyPem, setPublicKeyPem] = useState("");
  const [csrPem, setCsrPem] = useState("");
  const [certPem, setCertPem] = useState("");
  const [vaultEntryId, setVaultEntryId] = useState<number | null>(null);
  const [signedEml, setSignedEml] = useState("");

  // Step 1 — Identity
  const [identity, setIdentity] = useState({
    email: "",
    commonName: "",
    organization: "",
    country: "US",
    validityDays: 365,
  });

  // Step 2 — Key generation
  const [keyAlgo, setKeyAlgo] = useState<KeyAlgo>("RSA-2048");
  const [keyPassword, setKeyPassword] = useState("");
  const [generatedKeyInfo, setGeneratedKeyInfo] = useState<any>(null);

  // Step 3 — CA Issuance
  const [caProvider, setCaProvider] = useState("internal");
  const [issuedCert, setIssuedCert] = useState<any>(null);

  // Step 4 — Sign Email
  const [emailFrom, setEmailFrom] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("Test Signed Email");
  const [emailBody, setEmailBody] = useState("This email is digitally signed using S/MIME.\r\n\r\nThe signature proves this email was sent by the owner of the certificate and has not been tampered with.");

  // ─── tRPC mutations ──────────────────────────────────────────────────────────
  const generateKeyMutation = trpc.keys.generate.useMutation({
    onSuccess: (result: any) => {
      setPrivateKeyPem(result.privateKeyPem ?? "");
      setPublicKeyPem(result.publicKeyPem ?? "");
      setCsrPem(result.csr ?? "");
      setGeneratedKeyInfo(result);
      toast.success("Key pair generated");
    },
    onError: (err: any) => toast.error("Key generation failed", { description: err.message }),
  });

  const storeVaultMutation = trpc.vault.store.useMutation({
    onSuccess: (entry: any) => {
      setVaultEntryId(entry.id);
      toast.success(`Key stored in Vault (ID #${entry.id})`);
    },
    onError: (err: any) => toast.error("Vault storage failed", { description: err.message }),
  });

  const issueCertMutation = trpc.csr.issueInternal.useMutation({
    onSuccess: (result: any) => {
      setIssuedCert(result);
      setCertPem(result.certificatePem ?? "");
      toast.success("Certificate issued by Internal CA");
    },
    onError: (err: any) => toast.error("Certificate issuance failed", { description: err.message }),
  });

  const signEmailMutation = trpc.advancedSigning.sign.useMutation({
    onSuccess: (result: any) => {
      setSignedEml(result.signedBase64 ?? "");
      toast.success("Email signed with S/MIME");
    },
    onError: (err: any) => toast.error("Email signing failed", { description: err.message }),
  });

  // ─── Step handlers ───────────────────────────────────────────────────────────
  const handleGenerateKey = () => {
    if (!identity.email.trim()) { toast.error("Complete Step 1 first"); return; }
    generateKeyMutation.mutate({
      algorithm: keyAlgo as any,
      passphrase: keyPassword || undefined,
      generateCert: false,
      generateCsr: true,
      subject: {
        commonName: identity.commonName || identity.email,
        organization: identity.organization || undefined,
        country: identity.country || undefined,
        email: identity.email,
      },
    });
  };

  const handleStoreInVault = () => {
    if (!privateKeyPem) { toast.error("Generate a key first"); return; }
    storeVaultMutation.mutate({
      keyName: `${identity.email} S/MIME Key`,
      keyType: keyAlgo.startsWith("ECDSA") ? "EC_PRIVATE" : "RSA_PRIVATE",
      algorithm: keyAlgo,
      privateKeyPem,
      publicKeyPem,
      description: `S/MIME signing key for ${identity.email}`,
      tags: { purpose: "smime", email: identity.email },
      subjectDn: identity.commonName || identity.email,
    });
  };

  const handleIssueCert = () => {
    if (!csrPem) { toast.error("Generate a key with CSR first"); return; }
    issueCertMutation.mutate({
      csrPem,
      validityDays: identity.validityDays,
    });
  };

  const handleSignEmail = () => {
    if (!privateKeyPem || !certPem) { toast.error("Complete key generation and cert issuance first"); return; }
    if (!emailFrom.trim() || !emailBody.trim()) { toast.error("From address and body are required"); return; }

    // Build a minimal .eml as base64
    const eml = [
      `From: ${identity.commonName ? `"${identity.commonName}" <${emailFrom}>` : emailFrom}`,
      `To: ${emailTo || "recipient@example.com"}`,
      `Subject: ${emailSubject}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=utf-8`,
      ``,
      emailBody,
    ].join("\r\n");
    const emlBase64 = btoa(unescape(encodeURIComponent(eml)));

    signEmailMutation.mutate({
      fileBase64: emlBase64,
      fileName: "email.eml",
      mimeType: "message/rfc822",
      format: "SMIME",
      level: "B",
      algorithm: "SHA-256",
      certPem,
      privateKeyPem,
      reason: "Email authentication",
      location: "",
      emailFrom,
      emailTo: emailTo ? [emailTo] : [],
      emailSubject,
      emailBody,
    });
  };

  const downloadSignedEml = () => {
    if (!signedEml) return;
    try {
      const content = atob(signedEml);
      const blob = new Blob([content], { type: "message/rfc822" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "signed-email.eml";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // If not base64, treat as raw text
      const blob = new Blob([signedEml], { type: "message/rfc822" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "signed-email.eml";
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const downloadPrivateKey = () => {
    if (!privateKeyPem) return;
    const blob = new Blob([privateKeyPem], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${identity.email.replace("@", "_")}_private.pem`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCert = () => {
    if (!certPem) return;
    const blob = new Blob([certPem], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${identity.email.replace("@", "_")}_cert.pem`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const progress = ((step - 1) / (STEPS.length - 1)) * 100;

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <HelpNode
          id="email-signing-title"
          title="In-House Email Signing (S/MIME)"
          description="This wizard provisions a complete in-house S/MIME email signing setup: generate a per-user RSA/ECDSA key pair, issue a certificate from your Internal CA, sign emails with S/MIME (PKCS#7 CMS), and export the key/cert for use in Outlook, Thunderbird, or Apple Mail."
          standard="RFC 5751 — S/MIME v3.2; RFC 5652 — CMS SignedData; RFC 5280 — X.509 PKI"
        >
          <h1 className="text-2xl font-bold text-white">In-House Email Signing (S/MIME)</h1>
        </HelpNode>
        <p className="text-slate-400 mt-1">Generate keys, issue certificates, sign emails, and export for Outlook/Thunderbird</p>
      </div>

      {/* Progress */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center justify-between mb-3">
            {STEPS.map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                onClick={() => id < step && setStep(id)}
                className={`flex flex-col items-center gap-1 transition-all ${
                  id === step ? "opacity-100" : id < step ? "opacity-70 cursor-pointer hover:opacity-90" : "opacity-30"
                }`}
              >
                <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-colors ${
                  id < step ? "bg-emerald-600 border-emerald-500" :
                  id === step ? "bg-blue-600 border-blue-400" :
                  "bg-slate-700 border-slate-600"
                }`}>
                  {id < step ? (
                    <CheckCircle2 className="h-4 w-4 text-white" />
                  ) : (
                    <Icon className="h-4 w-4 text-white" />
                  )}
                </div>
                <span className="text-xs text-slate-400 hidden sm:block">{title}</span>
              </button>
            ))}
          </div>
          <Progress value={progress} className="h-1.5 bg-slate-700" />
          <p className="text-xs text-slate-500 mt-1">Step {step} of {STEPS.length}: {STEPS[step - 1].title}</p>
        </CardContent>
      </Card>

      {/* Step 1 — User Identity */}
      {step === 1 && (
        <Card className="bg-slate-800/50 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white flex items-center gap-2">
              <User className="h-5 w-5 text-blue-400" />
              User Identity
            </CardTitle>
            <CardDescription className="text-slate-400">
              Enter the identity that will be bound to the certificate. The email address is embedded as a Subject Alternative Name (SAN) and must match the From: header exactly.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <HelpNode id="email-addr" title="Email Address" description="Embedded in the certificate's SAN as rfc822Name. Must exactly match the From: address used when sending signed emails.">
                  <Label className="text-slate-300">Email Address *</Label>
                </HelpNode>
                <Input
                  value={identity.email}
                  onChange={e => { setIdentity(i => ({ ...i, email: e.target.value })); setEmailFrom(e.target.value); }}
                  placeholder="alice@company.com"
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-300">Common Name (display name)</Label>
                <Input
                  value={identity.commonName}
                  onChange={e => setIdentity(i => ({ ...i, commonName: e.target.value }))}
                  placeholder="Alice Smith"
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-300">Organisation</Label>
                <Input
                  value={identity.organization}
                  onChange={e => setIdentity(i => ({ ...i, organization: e.target.value }))}
                  placeholder="Acme Corp"
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-300">Country (2-letter ISO)</Label>
                <Input
                  value={identity.country}
                  onChange={e => setIdentity(i => ({ ...i, country: e.target.value.toUpperCase().slice(0, 2) }))}
                  placeholder="US"
                  maxLength={2}
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2">
                <HelpNode id="validity" title="Certificate Validity" description="How many days the certificate will be valid. After expiry, signed emails will show a warning. Typical: 365 (1 year), 730 (2 years).">
                  <Label className="text-slate-300">Validity (days)</Label>
                </HelpNode>
                <Input
                  type="number"
                  value={identity.validityDays}
                  onChange={e => setIdentity(i => ({ ...i, validityDays: Number(e.target.value) }))}
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 flex gap-2">
              <Info className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
              <p className="text-blue-300 text-sm">
                The email address is embedded in the certificate as a Subject Alternative Name (SAN rfc822Name). The recipient's email client verifies that the SAN matches the From: header of the email.
              </p>
            </div>

            <div className="flex justify-end">
              <Button
                onClick={() => {
                  if (!identity.email.trim()) { toast.error("Email address is required"); return; }
                  setStep(2);
                }}
                className="bg-blue-600 hover:bg-blue-700"
              >
                Next: Generate Key <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2 — Key Generation */}
      {step === 2 && (
        <Card className="bg-slate-800/50 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white flex items-center gap-2">
              <Key className="h-5 w-5 text-blue-400" />
              Key Pair Generation
            </CardTitle>
            <CardDescription className="text-slate-400">
              Generate a cryptographic key pair for <strong className="text-slate-300">{identity.email}</strong>. The private key is generated in memory and can optionally be stored in the Vault.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <HelpNode id="key-algo" title="Key Algorithm" description="RSA-2048 is most widely compatible. ECDSA-P256 is fast and modern — supported by Outlook 2016+ and Apple Mail.">
                  <Label className="text-slate-300">Key Algorithm</Label>
                </HelpNode>
                <Select value={keyAlgo} onValueChange={v => setKeyAlgo(v as KeyAlgo)}>
                  <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-800 border-slate-700">
                    {KEY_ALGOS.map(a => (
                      <SelectItem key={a} value={a} className="text-slate-200">
                        {a}{a === "RSA-2048" ? " (recommended)" : a === "ECDSA-P256" ? " (modern)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <HelpNode id="key-password" title="Key Passphrase (optional)" description="If provided, the exported private key PEM will be encrypted with this passphrase. Leave blank for unencrypted PEM.">
                  <Label className="text-slate-300">Key Passphrase (optional)</Label>
                </HelpNode>
                <Input
                  type="password"
                  value={keyPassword}
                  onChange={e => setKeyPassword(e.target.value)}
                  placeholder="Leave blank for unencrypted"
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
            </div>

            {generatedKeyInfo && (
              <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  <p className="text-emerald-300 font-medium">Key pair generated</p>
                  {vaultEntryId && <Badge className="bg-blue-500/20 text-blue-300 text-xs">Vault ID #{vaultEntryId}</Badge>}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><span className="text-slate-400">Algorithm:</span> <span className="text-white">{generatedKeyInfo.algorithm}</span></div>
                  <div><span className="text-slate-400">Key Size:</span> <span className="text-white">{generatedKeyInfo.keySize} bits</span></div>
                  <div><span className="text-slate-400">CSR:</span> <span className="text-white">{csrPem ? "Generated ✓" : "—"}</span></div>
                  <div><span className="text-slate-400">Fingerprint:</span> <span className="text-white font-mono">{generatedKeyInfo.fingerprint?.slice(0, 20)}…</span></div>
                </div>
              </div>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)} className="border-slate-600 text-slate-300">
                <ChevronLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <div className="flex gap-2 flex-wrap">
                <Button
                  onClick={handleGenerateKey}
                  disabled={generateKeyMutation.isPending}
                  variant="outline"
                  className="border-blue-500/50 text-blue-300 hover:bg-blue-500/10"
                >
                  {generateKeyMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Key className="h-4 w-4 mr-2" />}
                  Generate Key Pair
                </Button>
                {generatedKeyInfo && !vaultEntryId && (
                  <Button
                    onClick={handleStoreInVault}
                    disabled={storeVaultMutation.isPending}
                    variant="outline"
                    className="border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/10"
                  >
                    {storeVaultMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Lock className="h-4 w-4 mr-2" />}
                    Store in Vault
                  </Button>
                )}
                <Button
                  onClick={() => {
                    if (!generatedKeyInfo) { toast.error("Generate a key pair first"); return; }
                    setStep(3);
                  }}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  Next: Issue Certificate <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3 — CA Issuance */}
      {step === 3 && (
        <Card className="bg-slate-800/50 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white flex items-center gap-2">
              <Shield className="h-5 w-5 text-blue-400" />
              Certificate Issuance
            </CardTitle>
            <CardDescription className="text-slate-400">
              Issue an S/MIME certificate for <strong className="text-slate-300">{identity.email}</strong> using your Internal CA. The CSR from Step 2 is submitted to the CA.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <HelpNode id="ca-provider" title="CA Provider" description="'internal' uses your platform's built-in CA (free, instant). 'selfsigned' creates a self-signed cert (testing only — not trusted by external recipients).">
                <Label className="text-slate-300">CA Provider</Label>
              </HelpNode>
              <Select value={caProvider} onValueChange={setCaProvider}>
                <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="internal" className="text-slate-200">Internal CA (recommended)</SelectItem>
                  <SelectItem value="selfsigned" className="text-slate-200">Self-Signed (testing only)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Summary */}
            <div className="p-3 rounded-lg bg-slate-700/50 border border-slate-600 space-y-1 text-sm">
              <p className="text-slate-300 font-medium">Certificate will contain:</p>
              <div className="grid grid-cols-2 gap-1 text-xs mt-2">
                <div><span className="text-slate-400">CN:</span> <span className="text-white">{identity.commonName || identity.email}</span></div>
                <div><span className="text-slate-400">Email (SAN):</span> <span className="text-white">{identity.email}</span></div>
                <div><span className="text-slate-400">Org:</span> <span className="text-white">{identity.organization || "—"}</span></div>
                <div><span className="text-slate-400">Country:</span> <span className="text-white">{identity.country || "—"}</span></div>
                <div><span className="text-slate-400">Valid for:</span> <span className="text-white">{identity.validityDays} days</span></div>
                <div><span className="text-slate-400">CSR:</span> <span className="text-white">{csrPem ? "Ready ✓" : "Missing — go back to Step 2"}</span></div>
              </div>
            </div>

            {issuedCert && (
              <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-emerald-400" />
                  <p className="text-emerald-300 font-medium">Certificate issued successfully</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><span className="text-slate-400">Serial:</span> <span className="text-white font-mono">{issuedCert.serialNumber?.slice(0, 20)}…</span></div>
                  <div><span className="text-slate-400">Status:</span> <span className="text-white">{issuedCert.status}</span></div>
                </div>
                {certPem && (
                  <details className="mt-2">
                    <summary className="text-slate-400 text-xs cursor-pointer hover:text-slate-300">View certificate PEM</summary>
                    <pre className="text-xs text-slate-300 mt-1 bg-slate-900 p-2 rounded overflow-auto max-h-32 font-mono">{certPem}</pre>
                  </details>
                )}
              </div>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)} className="border-slate-600 text-slate-300">
                <ChevronLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <div className="flex gap-2">
                <Button
                  onClick={handleIssueCert}
                  disabled={issueCertMutation.isPending || !csrPem}
                  variant="outline"
                  className="border-blue-500/50 text-blue-300 hover:bg-blue-500/10"
                >
                  {issueCertMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Shield className="h-4 w-4 mr-2" />}
                  Issue Certificate
                </Button>
                <Button
                  onClick={() => {
                    if (!issuedCert && !certPem) { toast.error("Issue a certificate first"); return; }
                    setStep(4);
                  }}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  Next: Sign Email <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4 — Sign Email */}
      {step === 4 && (
        <Card className="bg-slate-800/50 border-slate-700">
          <CardHeader>
            <CardTitle className="text-white flex items-center gap-2">
              <Mail className="h-5 w-5 text-blue-400" />
              Sign Email (S/MIME)
            </CardTitle>
            <CardDescription className="text-slate-400">
              Compose an email and sign it with S/MIME using the key and certificate from the previous steps.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-slate-300">From (must match certificate)</Label>
                <Input
                  value={emailFrom}
                  onChange={e => setEmailFrom(e.target.value)}
                  placeholder={identity.email}
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-300">To</Label>
                <Input
                  value={emailTo}
                  onChange={e => setEmailTo(e.target.value)}
                  placeholder="recipient@example.com"
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label className="text-slate-300">Subject</Label>
                <Input
                  value={emailSubject}
                  onChange={e => setEmailSubject(e.target.value)}
                  className="bg-slate-700 border-slate-600 text-white"
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label className="text-slate-300">Body</Label>
                <Textarea
                  value={emailBody}
                  onChange={e => setEmailBody(e.target.value)}
                  className="bg-slate-700 border-slate-600 text-white resize-none"
                  rows={4}
                />
              </div>
            </div>

            {signedEml && (
              <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    <p className="text-emerald-300 font-medium">Email signed successfully</p>
                  </div>
                  <Button size="sm" onClick={downloadSignedEml} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                    <Download className="h-3 w-3 mr-1" /> Download .eml
                  </Button>
                </div>
                <p className="text-slate-400 text-xs">
                  The signed .eml contains a <code className="bg-slate-700 px-1 rounded">multipart/signed</code> MIME structure with your email body and a <code className="bg-slate-700 px-1 rounded">signature.p7s</code> attachment (CMS SignedData).
                </p>
              </div>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(3)} className="border-slate-600 text-slate-300">
                <ChevronLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <div className="flex gap-2">
                <Button
                  onClick={handleSignEmail}
                  disabled={signEmailMutation.isPending}
                  variant="outline"
                  className="border-blue-500/50 text-blue-300 hover:bg-blue-500/10"
                >
                  {signEmailMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                  Sign Email
                </Button>
                <Button onClick={() => setStep(5)} className="bg-blue-600 hover:bg-blue-700">
                  Next: Export & Deploy <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5 — Export & Deploy */}
      {step === 5 && (
        <div className="space-y-4">
          {/* Export Keys */}
          <Card className="bg-slate-800/50 border-slate-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center gap-2">
                <Download className="h-5 w-5 text-blue-400" />
                Export Key & Certificate
              </CardTitle>
              <CardDescription className="text-slate-400">
                Download the private key and certificate PEM files. Import them into your email client or use the Import page to create a .p12 bundle.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-slate-700/50 border border-slate-600 space-y-3">
                  <div className="flex items-center gap-2">
                    <Key className="h-4 w-4 text-yellow-400" />
                    <p className="text-white text-sm font-medium">Private Key (.pem)</p>
                  </div>
                  <p className="text-slate-400 text-xs">Keep this file secure. Never share it. It is the only file that can sign emails as {identity.email}.</p>
                  <Button
                    onClick={downloadPrivateKey}
                    disabled={!privateKeyPem}
                    size="sm"
                    className="bg-yellow-600 hover:bg-yellow-700 text-white w-full"
                  >
                    <Download className="h-3 w-3 mr-1" /> Download Private Key
                  </Button>
                </div>
                <div className="p-4 rounded-lg bg-slate-700/50 border border-slate-600 space-y-3">
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-blue-400" />
                    <p className="text-white text-sm font-medium">Certificate (.pem)</p>
                  </div>
                  <p className="text-slate-400 text-xs">Share this with recipients so they can verify your signatures and encrypt emails back to you.</p>
                  <Button
                    onClick={downloadCert}
                    disabled={!certPem}
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700 text-white w-full"
                  >
                    <Download className="h-3 w-3 mr-1" /> Download Certificate
                  </Button>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 flex gap-2">
                <Info className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
                <p className="text-blue-300 text-sm">
                  To create a .p12 bundle (required by Outlook and Thunderbird), go to the <strong>Certificate Import</strong> page and use the "Create .p12 Bundle" feature with the private key and certificate downloaded above.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Trust Distribution Guide */}
          <Card className="bg-slate-800/50 border-slate-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center gap-2">
                <Globe className="h-5 w-5 text-emerald-400" />
                Trust Distribution Guide
              </CardTitle>
              <CardDescription className="text-slate-400">
                For recipients to see a green "Trusted" seal, they must trust your Internal CA Root Certificate.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="windows" className="space-y-3">
                <TabsList className="bg-slate-700 border border-slate-600">
                  <TabsTrigger value="windows" className="data-[state=active]:bg-slate-600 text-xs">Windows</TabsTrigger>
                  <TabsTrigger value="macos" className="data-[state=active]:bg-slate-600 text-xs">macOS</TabsTrigger>
                  <TabsTrigger value="android" className="data-[state=active]:bg-slate-600 text-xs">Android</TabsTrigger>
                  <TabsTrigger value="ios" className="data-[state=active]:bg-slate-600 text-xs">iOS</TabsTrigger>
                  <TabsTrigger value="gpo" className="data-[state=active]:bg-slate-600 text-xs">Group Policy</TabsTrigger>
                </TabsList>
                {[
                  { key: "windows", title: "Windows (Outlook)", steps: ["Export the Internal CA Root Certificate from the Internal CA page as a .cer file", "Double-click the .cer file → Install Certificate", "Select 'Local Machine' → Place all certificates in the following store", "Browse → Trusted Root Certification Authorities → OK → Finish", "Restart Outlook — signed emails will now show a green seal"] },
                  { key: "macos", title: "macOS (Apple Mail)", steps: ["Export the Internal CA Root Certificate as a .cer file", "Double-click the file → Keychain Access opens", "Select 'System' keychain → Add", "Find the certificate → double-click → Trust → Always Trust", "Restart Apple Mail — the certificate is now trusted system-wide"] },
                  { key: "android", title: "Android (Gmail)", steps: ["Export the Root CA certificate as a .cer file and email it to the device", "Settings → Security → Encryption & credentials → Install a certificate", "Select 'CA certificate' → Install anyway", "Select the .cer file — installed as a trusted CA", "Gmail and Samsung Email will now trust your Internal CA signatures"] },
                  { key: "ios", title: "iOS (Apple Mail)", steps: ["Email the Root CA certificate to the device as a .cer attachment", "Tap the attachment → Install Profile appears", "Settings → General → VPN & Device Management → tap the profile → Install", "Settings → General → About → Certificate Trust Settings → enable the CA", "Apple Mail will now show a blue seal for Internal CA-signed emails"] },
                  { key: "gpo", title: "Enterprise (Group Policy)", steps: ["In Group Policy Management, create or edit a GPO linked to your domain", "Computer Configuration → Windows Settings → Security Settings → Public Key Policies", "Right-click 'Trusted Root Certification Authorities' → Import", "Select the Internal CA Root Certificate .cer file → Finish", "All domain-joined machines will automatically trust your Internal CA on next GPO refresh (gpupdate /force)"] },
                ].map(({ key, title, steps }) => (
                  <TabsContent key={key} value={key}>
                    <div className="space-y-2">
                      <p className="text-slate-300 text-sm font-medium">{title}</p>
                      {steps.map((s, i) => (
                        <div key={i} className="flex gap-2">
                          <div className="w-5 h-5 rounded-full bg-slate-700 flex items-center justify-center text-xs text-slate-400 shrink-0">{i + 1}</div>
                          <p className="text-slate-400 text-sm">{s}</p>
                        </div>
                      ))}
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            </CardContent>
          </Card>

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(4)} className="border-slate-600 text-slate-300">
              <ChevronLeft className="h-4 w-4 mr-1" /> Back
            </Button>
            <Button
              onClick={() => {
                setStep(1);
                setPrivateKeyPem(""); setPublicKeyPem(""); setCsrPem(""); setCertPem("");
                setVaultEntryId(null); setSignedEml(""); setGeneratedKeyInfo(null); setIssuedCert(null);
                setIdentity({ email: "", commonName: "", organization: "", country: "US", validityDays: 365 });
                toast.success("Wizard reset — ready for next user");
              }}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <RefreshCw className="h-4 w-4 mr-2" /> Provision Another User
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
