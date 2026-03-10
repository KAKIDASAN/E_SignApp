/**
 * Certificate Import Page
 * ========================
 * Import certificates from PEM, DER, or PKCS#12/PFX files.
 * Shows full certificate metadata after import.
 * Optionally stores in Application Vault.
 *
 * Alt+F1 = contextual help on every element
 * Alt+F2 = DB & API inspector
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
  Upload, FileKey, CheckCircle2, AlertTriangle, Info,
  Download, Shield, Clock, Key, Building2, Globe,
  RefreshCw, Copy, Award, Lock, Unlock, ChevronDown, ChevronUp
} from "lucide-react";

// ─── Certificate Detail Card ──────────────────────────────────────────────────
function CertDetailCard({ cert, index }: { cert: any; index: number }) {
  const [expanded, setExpanded] = useState(index === 0);
  const isExpired = cert.expiryStatus === "expired";
  const isExpiringSoon = cert.expiryStatus === "expiring_soon";

  return (
    <div className={`border rounded-xl overflow-hidden ${
      isExpired ? "border-red-500/50" : isExpiringSoon ? "border-amber-500/50" : "border-emerald-500/30"
    } bg-slate-800/50`}>
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4 hover:bg-slate-700/30 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${isExpired ? "bg-red-500/20" : isExpiringSoon ? "bg-amber-500/20" : "bg-emerald-500/20"}`}>
            <Award className={`w-4 h-4 ${isExpired ? "text-red-400" : isExpiringSoon ? "text-amber-400" : "text-emerald-400"}`} />
          </div>
          <div className="text-left">
            <p className="font-semibold text-slate-100 text-sm">{cert.subject || "Unknown Subject"}</p>
            <p className="text-xs text-slate-400">{cert.issuer}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cert.isCA && <Badge variant="outline" className="text-xs border-purple-500/50 text-purple-400">CA</Badge>}
          {cert.hasPrivateKey && <Badge variant="outline" className="text-xs border-blue-500/50 text-blue-400">Has Key</Badge>}
          <Badge variant="outline" className={`text-xs ${isExpired ? "border-red-500/50 text-red-400" : isExpiringSoon ? "border-amber-500/50 text-amber-400" : "border-emerald-500/50 text-emerald-400"}`}>
            {isExpired ? "Expired" : isExpiringSoon ? `${cert.daysUntilExpiry}d left` : "Valid"}
          </Badge>
          {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {/* Details */}
      {expanded && (
        <div className="px-4 pb-4 border-t border-slate-700 pt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div><span className="text-slate-400">Serial Number:</span> <span className="text-slate-200 font-mono">{cert.serialNumber}</span></div>
            <div><span className="text-slate-400">Format:</span> <span className="text-slate-200 uppercase">{cert.format}</span></div>
            <div><span className="text-slate-400">Not Before:</span> <span className="text-slate-200">{new Date(cert.notBefore).toLocaleDateString()}</span></div>
            <div><span className="text-slate-400">Not After:</span> <span className={`font-medium ${isExpired ? "text-red-400" : isExpiringSoon ? "text-amber-400" : "text-emerald-400"}`}>{new Date(cert.notAfter).toLocaleDateString()}</span></div>
            <div><span className="text-slate-400">Key Algorithm:</span> <span className="text-slate-200">{cert.publicKeyAlgorithm}</span></div>
            <div><span className="text-slate-400">Key Size:</span> <span className={`font-medium ${cert.publicKeyBits < 2048 ? "text-red-400" : "text-emerald-400"}`}>{cert.publicKeyBits} bits</span></div>
            <div><span className="text-slate-400">Signature Alg:</span> <span className="text-slate-200">{cert.signatureAlgorithm}</span></div>
            <div><span className="text-slate-400">Self-Signed:</span> <span className={cert.isSelfSigned ? "text-amber-400" : "text-emerald-400"}>{cert.isSelfSigned ? "Yes" : "No"}</span></div>
          </div>

          {cert.fingerprint && (
            <div>
              <span className="text-xs text-slate-400">SHA-256 Fingerprint:</span>
              <div className="flex items-center gap-2 mt-1">
                <code className="text-xs bg-slate-900 px-2 py-1 rounded text-slate-300 font-mono flex-1 break-all">{cert.fingerprint}</code>
                <Button size="sm" variant="ghost" className="h-6 px-2 flex-shrink-0" onClick={() => { navigator.clipboard.writeText(cert.fingerprint); toast.success("Copied!"); }}>
                  <Copy className="w-3 h-3" />
                </Button>
              </div>
            </div>
          )}

          {cert.san?.length > 0 && (
            <div>
              <span className="text-xs text-slate-400">Subject Alternative Names:</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {cert.san.map((s: string, i: number) => (
                  <span key={i} className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded font-mono">{s}</span>
                ))}
              </div>
            </div>
          )}

          {cert.keyUsage?.length > 0 && (
            <div>
              <span className="text-xs text-slate-400">Key Usage:</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {cert.keyUsage.map((u: string, i: number) => (
                  <span key={i} className="text-xs bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded">{u}</span>
                ))}
              </div>
            </div>
          )}

          {(cert.warnings?.length > 0 || cert.errors?.length > 0) && (
            <div className="space-y-1">
              {cert.errors?.map((e: string, i: number) => (
                <div key={i} className="flex items-start gap-2 text-xs text-red-300">
                  <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" /> {e}
                </div>
              ))}
              {cert.warnings?.map((w: string, i: number) => (
                <div key={i} className="flex items-start gap-2 text-xs text-amber-300">
                  <Info className="w-3 h-3 mt-0.5 flex-shrink-0" /> {w}
                </div>
              ))}
            </div>
          )}

          {cert.certPem && (
            <div>
              <Label className="text-slate-400 text-xs">Certificate PEM</Label>
              <Textarea value={cert.certPem} readOnly className="mt-1 font-mono text-xs bg-slate-900 border-slate-600 text-slate-300 h-24" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function CertificateImport() {
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState("");
  const [fileBase64, setFileBase64] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);
  const [verifyKeyPem, setVerifyKeyPem] = useState("");
  const [verifyResult, setVerifyResult] = useState<any>(null);

  const importMut = trpc.certImport.import.useMutation();
  const verifyMut = trpc.certImport.verifyPair.useMutation();
  const storeMut = trpc.vault.store.useMutation();

  const handleFile = useCallback((file: File) => {
    setFileName(file.name);
    setImportResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as ArrayBuffer;
      const bytes = new Uint8Array(result);
      let binary = "";
      bytes.forEach(b => binary += String.fromCharCode(b));
      setFileBase64(btoa(binary));
    };
    reader.readAsArrayBuffer(file);
    toast.success(`Loaded: ${file.name}`);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  async function handleImport() {
    if (!fileBase64) { toast.error("Select a certificate file first"); return; }
    try {
      const result = await importMut.mutateAsync({ fileBase64, fileName, password: password || undefined });
      setImportResult(result);
      if (result.success) toast.success(`Imported ${result.certificates.length} certificate(s)`);
      else toast.error("Import failed: " + result.errors.join("; "));
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleVerifyPair() {
    const cert = importResult?.certificates?.[0];
    if (!cert?.certPem || !verifyKeyPem) { toast.error("Need certificate and private key"); return; }
    try {
      const result = await verifyMut.mutateAsync({ certPem: cert.certPem, privateKeyPem: verifyKeyPem });
      setVerifyResult(result);
      if (result.match) toast.success("Certificate and private key match!");
      else toast.error("Certificate and private key do NOT match");
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleStoreInVault() {
    const cert = importResult?.certificates?.[0];
    if (!cert) return;
    try {
      await storeMut.mutateAsync({
        keyName: cert.subject || fileName,
        keyType: "CERTIFICATE",
        algorithm: cert.publicKeyAlgorithm || "RSA",
        publicKeyPem: cert.certPem,
        privateKeyPem: cert.privateKeyPem || undefined,
        description: `Imported from ${fileName}. Subject: ${cert.subject}`,
        subjectDn: cert.subject,
        issuerDn: cert.issuer,
        serialNumber: cert.serialNumber,
        keySize: cert.publicKeyBits,
        expiresAt: cert.notAfter ? new Date(cert.notAfter) : undefined,
      });
      toast.success("Certificate stored in Application Vault!");
    } catch (e: any) { toast.error(e.message); }
  }

  return (
    <AppLayout title="Certificate Import">
      <div className="max-w-3xl mx-auto space-y-6">
        <HelpNode
          id="cert-import-title"
          title="Certificate Import"
          description="Import X.509 certificates from PEM (.pem, .crt, .cer), DER (.der), or PKCS#12/PFX (.p12, .pfx) files. The system automatically detects the format. PKCS#12 files may contain both the certificate and private key."
          standard="Tables: vault_keys, audit_logs | Routes: trpc.certImport.import, trpc.certImport.verifyPair, trpc.vault.store"
        >
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
              <div className="bg-gradient-to-br from-purple-500 to-purple-700 p-2 rounded-lg">
                <FileKey className="w-6 h-6 text-white" />
              </div>
              Certificate Import
            </h1>
            <p className="text-slate-400 mt-1">Import PEM, DER, or PKCS#12 certificates and inspect their metadata</p>
          </div>
        </HelpNode>

        {/* ── Drop Zone ─────────────────────────────────────────────────── */}
        <Card className="bg-slate-900 border-slate-700">
          <CardHeader>
            <CardTitle className="text-slate-100 flex items-center gap-2">
              <Upload className="w-5 h-5 text-purple-400" /> Import Certificate File
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <HelpNode
              id="cert-drop-zone"
              title="Certificate Drop Zone"
              description="Drag and drop a certificate file here, or click to browse. Supported formats: PEM (.pem, .crt, .cer), DER (.der, .cer), PKCS#12 (.p12, .pfx). For PKCS#12 files, you'll need the password used when the file was exported."
            >
              <div
                onDrop={handleDrop}
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onClick={() => document.getElementById("cert-file-input")?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                  dragOver ? "border-purple-400 bg-purple-500/10" : "border-slate-600 hover:border-slate-500 hover:bg-slate-800/50"
                }`}
              >
                <input
                  id="cert-file-input"
                  type="file"
                  accept=".pem,.crt,.cer,.der,.p12,.pfx"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                />
                <FileKey className={`w-10 h-10 mx-auto mb-3 ${dragOver ? "text-purple-400" : "text-slate-500"}`} />
                <p className="text-slate-300 font-medium">
                  {fileName ? fileName : "Drop certificate file here or click to browse"}
                </p>
                <p className="text-slate-500 text-sm mt-1">Supports: .pem, .crt, .cer, .der, .p12, .pfx</p>
              </div>
            </HelpNode>

            {/* PKCS#12 Password */}
            <HelpNode
              id="pkcs12-password"
              title="PKCS#12 Password"
              description="If your file is a PKCS#12/PFX file, enter the password used when it was exported. For PEM and DER files, leave this blank. The password is only used locally to decrypt the file — it is not stored."
            >
              <div>
                <Label className="text-slate-300">PKCS#12 Password (only for .p12/.pfx files)</Label>
                <div className="flex gap-2 mt-1">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Leave blank for PEM/DER files..."
                    className="bg-slate-800 border-slate-600 text-slate-100"
                  />
                  <Button variant="outline" size="icon" onClick={() => setShowPassword(!showPassword)} className="border-slate-600 flex-shrink-0">
                    {showPassword ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </HelpNode>

            <HelpNode
              id="import-btn"
              title="Import Certificate"
              description="Parses the certificate file and extracts all metadata: subject, issuer, serial number, validity dates, key usage, SANs, and fingerprint. No data is sent to external servers."
            >
              <Button
                onClick={handleImport}
                disabled={!fileBase64 || importMut.isPending}
                className="bg-purple-600 hover:bg-purple-700"
              >
                {importMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
                Import & Inspect
              </Button>
            </HelpNode>
          </CardContent>
        </Card>

        {/* ── Import Results ─────────────────────────────────────────────── */}
        {importResult && (
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader>
              <CardTitle className="text-slate-100 flex items-center gap-2">
                {importResult.success
                  ? <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  : <AlertTriangle className="w-5 h-5 text-red-400" />}
                {importResult.success ? `${importResult.certificates.length} Certificate(s) Found` : "Import Failed"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {importResult.errors?.length > 0 && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg space-y-1">
                  {importResult.errors.map((e: string, i: number) => (
                    <p key={i} className="text-xs text-red-300">• {e}</p>
                  ))}
                </div>
              )}
              {importResult.warnings?.length > 0 && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-1">
                  {importResult.warnings.map((w: string, i: number) => (
                    <p key={i} className="text-xs text-amber-300">• {w}</p>
                  ))}
                </div>
              )}

              {importResult.certificates?.map((cert: any, i: number) => (
                <HelpNode
                  key={i}
                  id={`cert-detail-${i}`}
                  title={`Certificate ${i + 1}: ${cert.subject}`}
                  description={`This is certificate #${i + 1} from the imported file. Subject: ${cert.subject}. Issuer: ${cert.issuer}. Valid until: ${new Date(cert.notAfter).toLocaleDateString()}. Key: ${cert.publicKeyBits}-bit ${cert.publicKeyAlgorithm}.`}
                >
                  <CertDetailCard cert={cert} index={i} />
                </HelpNode>
              ))}

              {importResult.success && importResult.certificates?.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-2">
                  <HelpNode
                    id="store-vault-btn"
                    title="Store in Application Vault"
                    description="Saves this certificate (and private key if present) to the encrypted Application Vault. You can then use it for signing documents without re-importing."
                  >
                    <Button onClick={handleStoreInVault} disabled={storeMut.isPending} className="bg-emerald-600 hover:bg-emerald-700">
                      {storeMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Shield className="w-4 h-4 mr-2" />}
                      Store in Vault
                    </Button>
                  </HelpNode>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Verify Key Pair ────────────────────────────────────────────── */}
        {importResult?.success && (
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader>
              <CardTitle className="text-slate-100 flex items-center gap-2">
                <Key className="w-5 h-5 text-blue-400" /> Verify Certificate–Key Pair
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <HelpNode
                id="verify-key-pair"
                title="Certificate–Key Pair Verification"
                description="Paste your private key here to verify it matches the imported certificate. This checks that the public key in the certificate corresponds to the private key — essential before using them together for signing. The private key is only used locally for comparison."
              >
                <div>
                  <Label className="text-slate-300">Private Key (PEM)</Label>
                  <Textarea
                    value={verifyKeyPem}
                    onChange={e => setVerifyKeyPem(e.target.value)}
                    placeholder="-----BEGIN RSA PRIVATE KEY-----&#10;...&#10;-----END RSA PRIVATE KEY-----"
                    className="mt-1 font-mono text-xs bg-slate-800 border-slate-600 text-slate-100 h-28"
                  />
                </div>
              </HelpNode>

              <Button onClick={handleVerifyPair} disabled={!verifyKeyPem || verifyMut.isPending} variant="outline" className="border-slate-600">
                {verifyMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Key className="w-4 h-4 mr-2" />}
                Verify Pair Match
              </Button>

              {verifyResult && (
                <div className={`flex items-center gap-3 p-3 rounded-lg border ${verifyResult.match ? "bg-emerald-500/10 border-emerald-500/30" : "bg-red-500/10 border-red-500/30"}`}>
                  {verifyResult.match
                    ? <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    : <AlertTriangle className="w-5 h-5 text-red-400" />}
                  <span className={`font-medium text-sm ${verifyResult.match ? "text-emerald-300" : "text-red-300"}`}>
                    {verifyResult.match ? "Certificate and private key MATCH — safe to use together" : "MISMATCH — this private key does not correspond to the certificate"}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Format Guide ───────────────────────────────────────────────── */}
        <Card className="bg-slate-900 border-slate-700">
          <CardHeader>
            <CardTitle className="text-slate-100 flex items-center gap-2">
              <Info className="w-5 h-5 text-slate-400" /> Certificate Format Guide
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { format: "PEM", ext: ".pem, .crt, .cer", desc: "Base64-encoded text. Starts with -----BEGIN CERTIFICATE-----. Most common format.", color: "blue" },
                { format: "DER", ext: ".der, .cer", desc: "Binary format. Same as PEM but not Base64-encoded. Used by Java and Windows.", color: "purple" },
                { format: "PKCS#12", ext: ".p12, .pfx", desc: "Bundle containing certificate + private key + chain. Password-protected. Used by browsers and Windows.", color: "amber" },
              ].map(f => (
                <HelpNode key={f.format} id={`format-${f.format}`} title={`${f.format} Format`} description={f.desc}>
                  <div className="p-3 bg-slate-800 rounded-lg border border-slate-700">
                    <div className="font-bold text-slate-100 mb-1">{f.format}</div>
                    <div className="text-xs text-slate-400 font-mono mb-2">{f.ext}</div>
                    <p className="text-xs text-slate-300">{f.desc}</p>
                  </div>
                </HelpNode>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
