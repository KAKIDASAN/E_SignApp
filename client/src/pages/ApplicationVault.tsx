/**
 * Application Key Vault
 * Self-contained encrypted key storage backed by SQL Server.
 * AES-256-GCM encryption, key versioning, rotation, revocation, and audit trail.
 */
import { useState, useRef, useCallback } from "react";
import AppLayout from "@/components/AppLayout";
import { ConfidentialField } from "@/components/ConfidentialField";
import { HelpNode, HelpProvider } from "@/components/HelpSystem";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import {
  Shield, Key, Lock, Unlock, RotateCw, Trash2, Eye, EyeOff,
  Plus, Search, Database, AlertTriangle, CheckCircle2, XCircle,
  Clock, Copy, Download, Upload, RefreshCw, ShieldCheck, ShieldAlert,
  FileKey, KeyRound, Cpu, Server, FileText, Package, Star
} from "lucide-react";

type VaultKeyType = "RSA_PRIVATE" | "RSA_PUBLIC" | "EC_PRIVATE" | "EC_PUBLIC" |
  "ED25519_PRIVATE" | "ED25519_PUBLIC" | "SYMMETRIC" | "CERTIFICATE" | "CSR" | "PKCS12" | "JWK";
type VaultKeyStatus = "active" | "inactive" | "revoked" | "expired" | "pending_rotation";

interface VaultEntry {
  id: number;
  keyId: string;
  keyName: string;
  keyType: VaultKeyType;
  algorithm: string;
  version: number;
  status: VaultKeyStatus;
  description: string;
  tags: Record<string, string>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  expiresAt?: Date;
  fingerprint: string;
  publicKeyPem?: string;
  subjectDn?: string;
  issuerDn?: string;
  serialNumber?: string;
  keySize?: number;
  curve?: string;
  isHsmBacked: boolean;
  hsmKeyId?: string;
  linkedKeyId?: number;
  passphraseHint?: string;
  certPem?: string;
  csrPem?: string;
  caProvider?: string;
  csrStatus?: string;
  isCAKey?: boolean;
}

const KEY_TYPE_LABELS: Record<VaultKeyType, string> = {
  RSA_PRIVATE: "RSA Private Key",
  RSA_PUBLIC: "RSA Public Key",
  EC_PRIVATE: "EC Private Key",
  EC_PUBLIC: "EC Public Key",
  ED25519_PRIVATE: "Ed25519 Private Key",
  ED25519_PUBLIC: "Ed25519 Public Key",
  SYMMETRIC: "Symmetric Key",
  CERTIFICATE: "X.509 Certificate",
  CSR: "Certificate Signing Request",
  PKCS12: "PKCS#12 Bundle",
  JWK: "JSON Web Key",
};

const STATUS_CONFIG: Record<VaultKeyStatus, { label: string; color: string; icon: React.ReactNode }> = {
  active: { label: "Active", color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30", icon: <CheckCircle2 className="w-3 h-3" /> },
  inactive: { label: "Inactive", color: "bg-slate-500/20 text-slate-400 border-slate-500/30", icon: <Clock className="w-3 h-3" /> },
  revoked: { label: "Revoked", color: "bg-red-500/20 text-red-400 border-red-500/30", icon: <XCircle className="w-3 h-3" /> },
  expired: { label: "Expired", color: "bg-orange-500/20 text-orange-400 border-orange-500/30", icon: <AlertTriangle className="w-3 h-3" /> },
  pending_rotation: { label: "Pending Rotation", color: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30", icon: <RotateCw className="w-3 h-3" /> },
};

export default function ApplicationVault() {
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<VaultKeyType | "all">("all");
  const [filterStatus, setFilterStatus] = useState<VaultKeyStatus | "all">("all");
  const [showStoreDialog, setShowStoreDialog] = useState(false);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [showRevokeDialog, setShowRevokeDialog] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<VaultEntry | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");
  const [showWordExportDialog, setShowWordExportDialog] = useState(false);
  const [wordExportForm, setWordExportForm] = useState({ pfxPassword: "", friendlyName: "" });

  // Self-signed cert dialog state
  const [showSelfSignDialog, setShowSelfSignDialog] = useState(false);
  const [selfSignForm, setSelfSignForm] = useState({
    commonName: "",
    organization: "PIH Qatar",
    organizationalUnit: "IT Department",
    country: "QA",
    state: "Doha",
    locality: "Doha",
    email: "",
    validDays: 3650,
    isCA: true,
  });
  const [wordExportResult, setWordExportResult] = useState<{ pfxBase64: string; pfxFileName: string; batScript: string; certSubject: string; caCerBase64: string | null; caCerFileName: string | null; caSubjectDn: string | null } | null>(null);

  // Store form state
  const [storeForm, setStoreForm] = useState({
    keyName: "",
    keyType: "RSA_PRIVATE" as VaultKeyType,
    algorithm: "RSA-2048",
    privateKeyPem: "",
    publicKeyPem: "",
    rawMaterial: "",
    description: "",
    tags: "",
    isHsmBacked: false,
  });
  const [uploadDragging, setUploadDragging] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Detect key type and algorithm from PEM content
  function detectKeyInfo(content: string): { keyType: VaultKeyType; algorithm: string } {
    if (content.includes("BEGIN CERTIFICATE")) return { keyType: "CERTIFICATE", algorithm: "X.509" };
    if (content.includes("BEGIN CERTIFICATE REQUEST") || content.includes("BEGIN NEW CERTIFICATE REQUEST")) return { keyType: "CSR", algorithm: "PKCS#10" };
    if (content.includes("BEGIN EC PRIVATE KEY") || content.includes("BEGIN EC PARAMETERS")) return { keyType: "EC_PRIVATE", algorithm: "ECDSA" };
    if (content.includes("BEGIN RSA PRIVATE KEY") || (content.includes("BEGIN PRIVATE KEY") && !content.includes("EC"))) return { keyType: "RSA_PRIVATE", algorithm: "RSA-2048" };
    if (content.includes("BEGIN PRIVATE KEY")) return { keyType: "RSA_PRIVATE", algorithm: "RSA-2048" };
    if (content.includes("BEGIN RSA PUBLIC KEY") || content.includes("BEGIN PUBLIC KEY")) return { keyType: "RSA_PUBLIC", algorithm: "RSA" };
    if (content.includes("BEGIN EC PUBLIC KEY")) return { keyType: "EC_PUBLIC", algorithm: "ECDSA" };
    try { const j = JSON.parse(content); if (j.kty) return { keyType: "JWK", algorithm: j.alg ?? j.kty }; } catch {}
    return { keyType: "RSA_PRIVATE", algorithm: "RSA-2048" };
  }

  const handleFileUpload = useCallback((file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      if (!content) return;
      setUploadedFileName(file.name);
      const baseName = file.name.replace(/\.[^.]+$/, "");
      if (ext === "p12" || ext === "pfx") {
        // Binary — store as base64 in rawMaterial
        const b64reader = new FileReader();
        b64reader.onload = (ev) => {
          const b64 = (ev.target?.result as string).split(",")[1] ?? "";
          setStoreForm(f => ({ ...f, keyName: f.keyName || baseName, keyType: "PKCS12", algorithm: "PKCS#12", rawMaterial: b64, description: f.description || `Uploaded from ${file.name}` }));
        };
        b64reader.readAsDataURL(file);
        return;
      }
      if (ext === "jwk" || ext === "json") {
        try {
          const j = JSON.parse(content);
          const alg = j.alg ?? j.kty ?? "JWK";
          setStoreForm(f => ({ ...f, keyName: f.keyName || baseName, keyType: "JWK", algorithm: alg, rawMaterial: content, description: f.description || `Uploaded from ${file.name}` }));
        } catch { toast.error("Invalid JSON/JWK file"); }
        return;
      }
      // PEM-based files
      const { keyType, algorithm } = detectKeyInfo(content);
      const isPrivate = keyType.includes("PRIVATE");
      const isCert = keyType === "CERTIFICATE";
      const isCsr = keyType === "CSR";
      setStoreForm(f => ({
        ...f,
        keyName: f.keyName || baseName,
        keyType,
        algorithm,
        privateKeyPem: isPrivate ? content : f.privateKeyPem,
        publicKeyPem: (isCert || isCsr || keyType.includes("PUBLIC")) ? content : f.publicKeyPem,
        description: f.description || `Uploaded from ${file.name}`,
      }));
    };
    if (ext === "p12" || ext === "pfx") { reader.readAsDataURL(file); return; }
    reader.readAsText(file);
  }, []);

  const utils = trpc.useUtils();

  const statsQuery = trpc.vault.stats.useQuery();
  const listQuery = trpc.vault.list.useQuery({
    keyType: filterType !== "all" ? filterType : undefined,
    status: filterStatus !== "all" ? filterStatus : undefined,
    search: search || undefined,
    limit: 100,
  });

  const initMutation = trpc.vault.init.useMutation({
    onSuccess: () => {
      toast.success("Vault schema initialised successfully");
      utils.vault.stats.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const storeMutation = trpc.vault.store.useMutation({
    onSuccess: () => {
      toast.success("Key stored securely in vault");
      setShowStoreDialog(false);
      setStoreForm({ keyName: "", keyType: "RSA_PRIVATE", algorithm: "RSA-2048", privateKeyPem: "", publicKeyPem: "", rawMaterial: "", description: "", tags: "", isHsmBacked: false });
      utils.vault.list.invalidate();
      utils.vault.stats.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const getSecretMutation = trpc.vault.getWithSecret.useMutation({
    onSuccess: (data) => {
      if (data?.privateKeyPem) setRevealedSecret(data.privateKeyPem);
      else if (data?.rawMaterial) setRevealedSecret(data.rawMaterial);
      else setRevealedSecret("No secret material stored for this entry.");
    },
    onError: (e) => toast.error(e.message),
  });

  const revokeMutation = trpc.vault.revoke.useMutation({
    onSuccess: () => {
      toast.success("Key revoked successfully");
      setShowRevokeDialog(false);
      setRevokeReason("");
      utils.vault.list.invalidate();
      utils.vault.stats.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.vault.delete.useMutation({
    onSuccess: () => {
      toast.success("Key permanently deleted from vault");
      utils.vault.list.invalidate();
      utils.vault.stats.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const setAsCAMutation = trpc.vault.setAsCAKey.useMutation({
    onSuccess: () => {
      toast.success("Key designated as Staff PKI CA", { description: "Staff certificates will now be signed by this key." });
      utils.vault.list.invalidate();
    },
    onError: (e) => toast.error("Set as CA failed", { description: e.message }),
  });

  const selfSignCertMutation = trpc.vault.selfSignCert.useMutation({
    onSuccess: (updated) => {
      toast.success("X.509 certificate generated", {
        description: `Self-signed cert stored for "${updated.keyName}". You can now designate it as the Staff PKI CA.`,
      });
      utils.vault.list.invalidate();
      setShowSelfSignDialog(false);
    },
    onError: (e) => toast.error("Self-sign failed", { description: e.message }),
  });

  const wordExportMutation = trpc.wordExport.exportForWord.useMutation({
    onSuccess: (data) => {
      setWordExportResult(data);
      toast.success("PFX bundle generated — download files below");
    },
    onError: (e) => toast.error(e.message),
  });

  function downloadBase64(base64: string, filename: string, mimeType: string) {
    const blob = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  function downloadText(text: string, filename: string) {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  const stats = statsQuery.data;
  const entries = (listQuery.data?.entries ?? []) as VaultEntry[];
  const total = listQuery.data?.total ?? 0;

  function handleStore() {
    let tags: Record<string, string> = {};
    try {
      if (storeForm.tags.trim()) {
        storeForm.tags.split(",").forEach(pair => {
          const [k, v] = pair.split(":").map(s => s.trim());
          if (k && v) tags[k] = v;
        });
      }
    } catch { tags = {}; }

    storeMutation.mutate({
      keyName: storeForm.keyName,
      keyType: storeForm.keyType,
      algorithm: storeForm.algorithm,
      privateKeyPem: storeForm.privateKeyPem || undefined,
      publicKeyPem: storeForm.publicKeyPem || undefined,
      rawMaterial: storeForm.rawMaterial || undefined,
      description: storeForm.description || undefined,
      tags,
      isHsmBacked: storeForm.isHsmBacked,
    });
  }

  function handleRevealSecret(entry: VaultEntry) {
    setRevealedSecret(null);
    setShowSecret(false);
    getSecretMutation.mutate({ id: entry.id });
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  }

  function formatDate(d: Date | string | undefined) {
    if (!d) return "—";
    return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }

  return (
    <HelpProvider>
      <AppLayout>
        <div className="p-6 space-y-6">
          {/* Header */}
          <HelpNode
            id="vault-node-1"
            title="Application Key Vault"
            description="A self-contained, AES-256-GCM encrypted key storage system backed by your SQL Server. All private key material is encrypted at rest using a master key derived via scrypt (NIST SP 800-132). No external HSM or cloud service required for basic operations."
            standard="NIST SP 800-57, NIST SP 800-38D (AES-GCM), FIPS 140-2 Level 1"
            learnMore="Keys are encrypted with a 256-bit Key Encryption Key (KEK) derived from your VAULT_MASTER_PASSWORD environment variable. Each key uses a unique 96-bit IV and 128-bit GCM authentication tag to prevent tampering."
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-violet-500/20 border border-violet-500/30">
                  <Shield className="w-6 h-6 text-violet-400" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-white">Application Key Vault</h1>
                  <p className="text-slate-400 text-sm">AES-256-GCM encrypted key storage · SQL Server backed · NIST SP 800-57 compliant</p>
                </div>
              </div>
              <div className="flex gap-2">
                <HelpNode
            id="vault-node-2" title="Initialise Vault" description="Creates the vault_keys table in your SQL Server database if it does not already exist. Safe to run multiple times — uses IF NOT EXISTS DDL." standard="SQL Server DDL">
                  <Button variant="outline" size="sm" onClick={() => initMutation.mutate()} disabled={initMutation.isPending} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                    <Database className="w-4 h-4 mr-2" />
                    Init Vault
                  </Button>
                </HelpNode>
                <HelpNode
            id="vault-node-3" title="Store New Key" description="Manually import an existing key or certificate into the vault. The private key material will be encrypted with AES-256-GCM before storage. Public keys are stored in plaintext as they are not secret." standard="NIST SP 800-57 Part 1">
                  <Button onClick={() => setShowStoreDialog(true)} className="bg-violet-600 hover:bg-violet-700 text-white">
                    <Plus className="w-4 h-4 mr-2" />
                    Store Key
                  </Button>
                </HelpNode>
              </div>
            </div>
          </HelpNode>

          {/* Stats Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: "Total Keys", value: stats?.totalKeys ?? 0, icon: <Key className="w-4 h-4" />, color: "text-violet-400", help: "Total number of key entries in the vault across all versions and statuses." },
              { label: "Active", value: stats?.activeKeys ?? 0, icon: <CheckCircle2 className="w-4 h-4" />, color: "text-emerald-400", help: "Keys with status 'active' — currently valid and usable for signing or encryption." },
              { label: "Revoked", value: stats?.revokedKeys ?? 0, icon: <XCircle className="w-4 h-4" />, color: "text-red-400", help: "Keys that have been explicitly revoked. Revoked keys cannot be used for new operations." },
              { label: "Expired", value: stats?.expiredKeys ?? 0, icon: <AlertTriangle className="w-4 h-4" />, color: "text-orange-400", help: "Keys whose expiry date has passed. These should be rotated or removed." },
              { label: "Expiring (30d)", value: stats?.expiringWithin30Days ?? 0, icon: <Clock className="w-4 h-4" />, color: "text-yellow-400", help: "Active keys expiring within the next 30 days. Plan rotation before expiry to avoid service disruption." },
            ].map((s) => (
              <HelpNode
            id="vault-node-4" key={s.label} title={s.label} description={s.help} standard="NIST SP 800-57">
                <Card className="bg-slate-800/50 border-slate-700/50">
                  <CardContent className="p-3">
                    <div className={`flex items-center gap-2 ${s.color} mb-1`}>
                      {s.icon}
                      <span className="text-xs font-medium">{s.label}</span>
                    </div>
                    <div className="text-2xl font-bold text-white">{s.value}</div>
                  </CardContent>
                </Card>
              </HelpNode>
            ))}

            {/* By Type mini chart */}
            {stats?.byType && Object.keys(stats.byType).length > 0 && (
              <HelpNode
            id="vault-node-5" title="Key Types Distribution" description="Breakdown of vault entries by cryptographic key type. A healthy vault typically contains paired private/public keys and their corresponding certificates." standard="NIST SP 800-57">
                <Card className="bg-slate-800/50 border-slate-700/50 col-span-2">
                  <CardContent className="p-3">
                    <div className="text-xs font-medium text-slate-400 mb-2">By Type</div>
                    <div className="space-y-1">
                      {Object.entries(stats.byType).slice(0, 4).map(([type, count]) => (
                        <div key={type} className="flex items-center justify-between text-xs">
                          <span className="text-slate-400 truncate">{type.replace("_", " ")}</span>
                          <Badge variant="outline" className="text-xs border-slate-600 text-slate-300">{count}</Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>
            )}
          </div>

          {/* Filters */}
          <HelpNode
            id="vault-node-6" title="Vault Filters" description="Filter vault entries by key type, status, or search by name, subject DN, or algorithm. Filtering is performed server-side against the SQL Server database." standard="NIST SP 800-57">
            <Card className="bg-slate-800/50 border-slate-700/50">
              <CardContent className="p-4">
                <div className="flex flex-wrap gap-3 items-center">
                  <div className="flex items-center gap-2 flex-1 min-w-48">
                    <Search className="w-4 h-4 text-slate-400" />
                    <Input
                      placeholder="Search by name, subject DN, algorithm..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="bg-slate-900 border-slate-700 text-white placeholder:text-slate-500"
                    />
                  </div>
                  <Select value={filterType} onValueChange={(v) => setFilterType(v as VaultKeyType | "all")}>
                    <SelectTrigger className="w-48 bg-slate-900 border-slate-700 text-white">
                      <SelectValue placeholder="All Key Types" />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-slate-700">
                      <SelectItem value="all" className="text-white">All Key Types</SelectItem>
                      {Object.entries(KEY_TYPE_LABELS).map(([v, l]) => (
                        <SelectItem key={v} value={v} className="text-white">{l}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={filterStatus} onValueChange={(v) => setFilterStatus(v as VaultKeyStatus | "all")}>
                    <SelectTrigger className="w-40 bg-slate-900 border-slate-700 text-white">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-slate-700">
                      <SelectItem value="all" className="text-white">All Statuses</SelectItem>
                      {Object.keys(STATUS_CONFIG).map((s) => (
                        <SelectItem key={s} value={s} className="text-white">{STATUS_CONFIG[s as VaultKeyStatus].label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button variant="outline" size="sm" onClick={() => utils.vault.list.invalidate()} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                    <RefreshCw className="w-4 h-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </HelpNode>

          {/* Key Table */}
          <HelpNode
            id="vault-node-7"
            title="Vault Key Registry"
            description="All cryptographic keys stored in the vault. Private key material is never shown here — only metadata is displayed. Click 'View' to access the full entry details, or 'Reveal Secret' to decrypt and display the private key (requires authentication and is audit-logged)."
            standard="NIST SP 800-57 Part 1 Rev 5 — Key Management Lifecycle"
          >
            <Card className="bg-slate-800/50 border-slate-700/50">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-white text-base flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-violet-400" />
                    Key Registry
                  </CardTitle>
                  <span className="text-xs text-slate-400">{total} entries</span>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {listQuery.isLoading ? (
                  <div className="p-8 text-center text-slate-400">Loading vault entries...</div>
                ) : entries.length === 0 ? (
                  <div className="p-12 text-center">
                    <Shield className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                    <p className="text-slate-400 font-medium">Vault is empty</p>
                    <p className="text-slate-500 text-sm mt-1">Store your first key using the "Store Key" button above, or generate a key pair from the Key Pair Generator and save it here.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-slate-700 hover:bg-transparent">
                          <TableHead className="text-slate-400 text-xs">Name</TableHead>
                          <TableHead className="text-slate-400 text-xs">Type</TableHead>
                          <TableHead className="text-slate-400 text-xs">Algorithm</TableHead>
                          <TableHead className="text-slate-400 text-xs">Version</TableHead>
                          <TableHead className="text-slate-400 text-xs">Status</TableHead>
                          <TableHead className="text-slate-400 text-xs">Fingerprint</TableHead>
                          <TableHead className="text-slate-400 text-xs">Created</TableHead>
                          <TableHead className="text-slate-400 text-xs">Expires</TableHead>
                          <TableHead className="text-slate-400 text-xs">HSM</TableHead>
                          <TableHead className="text-slate-400 text-xs">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {entries.map((entry) => {
                          const sc = STATUS_CONFIG[entry.status] ?? STATUS_CONFIG.inactive;
                          return (
                            <TableRow key={entry.id} className="border-slate-700 hover:bg-slate-700/30">
                              <TableCell>
                                <HelpNode
            id="vault-node-8" title="Key Name" description="Human-readable identifier for this vault entry. The key ID (UUID) is stable across rotations; the name is user-defined." standard="NIST SP 800-57">
                                  <div>
                                    <div className="text-white text-sm font-medium">{entry.keyName}</div>
                                    <div className="text-slate-500 text-xs font-mono">{entry.keyId.slice(0, 8)}…</div>
                                  </div>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-9" title="Key Type" description={`${KEY_TYPE_LABELS[entry.keyType]} — indicates whether this is a private key (secret), public key (shareable), symmetric key, or certificate.`} standard="NIST SP 800-57">
                                  <Badge variant="outline" className="text-xs border-violet-500/30 text-violet-300">
                                    {KEY_TYPE_LABELS[entry.keyType] ?? entry.keyType}
                                  </Badge>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-10" title="Algorithm" description="The cryptographic algorithm and key size. RSA-4096 provides 128-bit security; ECDSA P-256 provides 128-bit security with smaller key sizes; Ed25519 provides 128-bit security with the fastest performance." standard="NIST SP 800-57 Table 2">
                                  <span className="text-slate-300 text-xs font-mono">{entry.algorithm}</span>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-11" title="Key Version" description="Version number incremented on each rotation. Old versions are retained as 'inactive' for audit purposes. Only the latest active version should be used for new signing operations." standard="NIST SP 800-57 §5.3">
                                  <Badge variant="outline" className="text-xs border-slate-600 text-slate-400">v{entry.version}</Badge>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-12" title="Key Status" description={`${sc.label}: ${entry.status === "active" ? "Currently valid and usable." : entry.status === "revoked" ? "Explicitly revoked — must not be used for new operations." : entry.status === "expired" ? "Past its expiry date — rotate immediately." : entry.status === "inactive" ? "Superseded by a newer version." : "Awaiting rotation."}`} standard="NIST SP 800-57 §5.3.1">
                                  <Badge variant="outline" className={`text-xs flex items-center gap-1 w-fit ${sc.color}`}>
                                    {sc.icon}
                                    {sc.label}
                                  </Badge>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-13" title="Key Fingerprint" description="SHA-256 hash of the public key or key material. Use this to verify key identity without exposing the private key. Compare fingerprints when auditing certificate chains." standard="RFC 4158, NIST SP 800-57">
                                  <div className="flex items-center gap-1">
                                    <span className="text-slate-400 text-xs font-mono">{entry.fingerprint.slice(0, 12)}…</span>
                                    <Button variant="ghost" size="sm" className="h-5 w-5 p-0 text-slate-500 hover:text-slate-300" onClick={() => copyToClipboard(entry.fingerprint)}>
                                      <Copy className="w-3 h-3" />
                                    </Button>
                                  </div>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <span className="text-slate-400 text-xs">{formatDate(entry.createdAt)}</span>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-14" title="Expiry Date" description="Date after which this key should no longer be used. Plan rotation at least 30 days before expiry. NIST recommends maximum 2-year validity for signing keys." standard="NIST SP 800-57 §5.3.6">
                                  <span className={`text-xs ${entry.expiresAt && new Date(entry.expiresAt) < new Date() ? "text-red-400" : entry.expiresAt && new Date(entry.expiresAt) < new Date(Date.now() + 30 * 86400000) ? "text-yellow-400" : "text-slate-400"}`}>
                                    {formatDate(entry.expiresAt)}
                                  </span>
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <HelpNode
            id="vault-node-15" title="HSM-Backed" description="Indicates whether this key was generated inside a Hardware Security Module (HSM). HSM-backed keys provide FIPS 140-2 Level 3 assurance — the private key never leaves the HSM in plaintext." standard="FIPS 140-2 Level 3, NIST SP 800-57">
                                  {entry.isHsmBacked ? (
                                    <Badge variant="outline" className="text-xs border-emerald-500/30 text-emerald-400 flex items-center gap-1 w-fit">
                                      <Cpu className="w-3 h-3" /> HSM
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-xs border-slate-600 text-slate-500 flex items-center gap-1 w-fit">
                                      <Server className="w-3 h-3" /> SW
                                    </Badge>
                                  )}
                                </HelpNode>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-1">
                                  {(entry.keyType === "RSA_PRIVATE" || entry.keyType === "EC_PRIVATE" || entry.keyType === "ED25519_PRIVATE") && entry.status === "active" && !entry.certPem && (
                                    <HelpNode
            id="vault-node-self-sign" title="Generate Self-Signed X.509 Certificate" description="Creates a self-signed X.509 certificate for this private key using OpenSSL. Once generated, you can designate this key as the Staff PKI CA so all staff certificates are signed by it." standard="RFC 5280, NIST SP 800-57">
                                      <Button variant="ghost" size="sm" className="h-7 px-2 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                                        title="Generate Self-Signed X.509 Certificate"
                                        onClick={() => {
                                          setSelectedEntry(entry);
                                          setSelfSignForm(f => ({ ...f, commonName: entry.keyName }));
                                          setShowSelfSignDialog(true);
                                        }}>
                                        <ShieldCheck className="w-3 h-3" />
                                      </Button>
                                    </HelpNode>
                                  )}
                                  {(entry.keyType === "RSA_PRIVATE" || entry.keyType === "EC_PRIVATE" || entry.keyType === "ED25519_PRIVATE") && entry.status === "active" && (
                                    <HelpNode
            id="vault-node-word-export" title="Export for Word" description="Exports this private key as a PKCS#12 (.pfx) bundle and generates a PowerShell script to install it into Windows Certificate Store, so Microsoft Word can use it for digital signatures." standard="RFC 7292 (PKCS#12), OOXML Part 1 §14.2">
                                      <Button variant="ghost" size="sm" className="h-7 px-2 text-blue-400 hover:text-blue-300 hover:bg-blue-500/10"
                                        onClick={() => {
                                          setSelectedEntry(entry);
                                          setWordExportForm({ pfxPassword: "", friendlyName: entry.keyName });
                                          setWordExportResult(null);
                                          setShowWordExportDialog(true);
                                        }}>
                                        <FileText className="w-3 h-3" />
                                      </Button>
                                    </HelpNode>
                                  )}
                                  <HelpNode
            id="vault-node-16" title="View Key Details" description="Opens the full key detail panel showing all metadata, public key PEM, subject DN, issuer DN, and allows decrypting the private key material (audit-logged)." standard="NIST SP 800-57">
                                    <Button variant="ghost" size="sm" className="h-7 px-2 text-slate-400 hover:text-white hover:bg-slate-700"
                                      onClick={() => { setSelectedEntry(entry); setRevealedSecret(null); setShowSecret(false); setShowViewDialog(true); }}>
                                      <Eye className="w-3 h-3" />
                                    </Button>
                                  </HelpNode>
                                  {entry.status === "active" && entry.certPem && (
                                    <HelpNode
            id="vault-node-set-ca" title="Set as Staff PKI CA" description="Designates this key as the Root CA for Staff PKI. Staff certificates will be signed by this key. Only one key can be the active CA at a time." standard="NIST SP 800-57">
                                      <Button variant="ghost" size="sm"
                                        className={`h-7 px-2 transition-colors ${
                                          entry.isCAKey
                                            ? "text-amber-400 hover:text-amber-300 hover:bg-amber-500/10"
                                            : "text-slate-400 hover:text-amber-400 hover:bg-amber-500/10"
                                        }`}
                                        title={entry.isCAKey ? "Active Staff PKI CA" : "Set as Staff PKI CA"}
                                        onClick={() => {
                                          if (!entry.isCAKey && confirm(`Designate "${entry.keyName}" as the Staff PKI CA?\nAll future staff certificates will be signed by this key.`)) {
                                            setAsCAMutation.mutate({ id: entry.id });
                                          }
                                        }}>
                                        <Star className={`w-3 h-3 ${entry.isCAKey ? "fill-amber-400" : ""}`} />
                                      </Button>
                                    </HelpNode>
                                  )}
                                  {entry.status === "active" && (
                                    <HelpNode
            id="vault-node-17" title="Revoke Key" description="Permanently marks this key as revoked. Revocation is irreversible. Use this when a key is compromised, no longer needed, or being replaced. The revocation is recorded in the audit log." standard="NIST SP 800-57 §5.3.3, RFC 5280">
                                      <Button variant="ghost" size="sm" className="h-7 px-2 text-orange-400 hover:text-orange-300 hover:bg-orange-500/10"
                                        onClick={() => { setSelectedEntry(entry); setShowRevokeDialog(true); }}>
                                        <Lock className="w-3 h-3" />
                                      </Button>
                                    </HelpNode>
                                  )}
                                  <HelpNode
            id="vault-node-18" title="Delete Key" description="Permanently deletes this key entry from the vault. This action is irreversible. The encrypted key material is destroyed. Only delete keys that are no longer needed and have been superseded." standard="NIST SP 800-57 §5.3.7 — Key Destruction">
                                    <Button variant="ghost" size="sm" className="h-7 px-2 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                                      onClick={() => { if (confirm(`Permanently delete "${entry.keyName}"? This cannot be undone.`)) deleteMutation.mutate({ id: entry.id }); }}>
                                      <Trash2 className="w-3 h-3" />
                                    </Button>
                                  </HelpNode>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </HelpNode>

          {/* Security Notice */}
          <HelpNode
            id="vault-node-19"
            title="Vault Security Architecture"
            description="This vault uses envelope encryption: a Master Key (derived from VAULT_MASTER_PASSWORD via scrypt) encrypts a Key Encryption Key (KEK), which encrypts each individual key entry with AES-256-GCM. This follows the NIST SP 800-57 key hierarchy model."
            standard="NIST SP 800-57, NIST SP 800-38D, FIPS 197"
          >
            <Card className="bg-slate-900/50 border-slate-700/50">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-violet-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-slate-300 text-sm font-medium">Vault Security Architecture</p>
                    <p className="text-slate-500 text-xs mt-1">
                      Encryption: <span className="text-slate-300">AES-256-GCM</span> per key · 
                      IV: <span className="text-slate-300">96-bit random per entry</span> · 
                      Auth tag: <span className="text-slate-300">128-bit GCM</span> · 
                      KEK derivation: <span className="text-slate-300">scrypt (N=32768, r=8, p=1)</span> · 
                      Standard: <span className="text-slate-300">NIST SP 800-38D, FIPS 197</span>
                    </p>
                    <p className="text-slate-500 text-xs mt-1">
                      For FIPS 140-2 Level 3 assurance, generate keys inside an HSM and store only the HSM key reference here.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </HelpNode>
        </div>

        {/* Store Key Dialog */}
        <Dialog open={showStoreDialog} onOpenChange={(o) => { setShowStoreDialog(o); if (!o) { setUploadedFileName(null); } }}>
          <DialogContent className="bg-slate-900 border-slate-700 text-white max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-violet-400" />
                Store Key in Vault
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {/* ── File Upload Drop Zone ── */}
              <div
                onDragOver={(e) => { e.preventDefault(); setUploadDragging(true); }}
                onDragLeave={() => setUploadDragging(false)}
                onDrop={(e) => { e.preventDefault(); setUploadDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFileUpload(f); }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ${
                  uploadDragging ? "border-violet-400 bg-violet-500/10" : "border-slate-600 hover:border-violet-500 bg-slate-800/50"
                }`}
              >
                <input ref={fileInputRef} type="file" className="hidden" accept=".pem,.crt,.cer,.key,.p12,.pfx,.jwk,.json,.csr" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileUpload(f); e.target.value = ""; }} />
                <Upload className="w-8 h-8 text-violet-400 mx-auto mb-2" />
                {uploadedFileName ? (
                  <div>
                    <p className="text-emerald-400 font-medium text-sm">✓ {uploadedFileName} loaded</p>
                    <p className="text-slate-400 text-xs mt-1">Fields auto-filled below. Click to replace.</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-slate-300 font-medium text-sm">Drop a key file here or click to browse</p>
                    <p className="text-slate-500 text-xs mt-1">.pem · .crt · .cer · .key · .p12 · .pfx · .jwk · .json</p>
                  </div>
                )}
              </div>

              {/* ── What to upload guide ── */}
              <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                <p className="text-slate-300 text-xs font-semibold mb-2 flex items-center gap-1"><FileKey className="w-3 h-3 text-violet-400" /> What should I upload?</p>
                <div className="grid grid-cols-2 gap-1 text-xs text-slate-400">
                  <div>🔑 <span className="text-slate-300">.pem / .key</span> — Private or public key</div>
                  <div>📜 <span className="text-slate-300">.crt / .cer</span> — X.509 certificate</div>
                  <div>📦 <span className="text-slate-300">.p12 / .pfx</span> — PKCS#12 bundle (cert + key)</div>
                  <div>📋 <span className="text-slate-300">.csr</span> — Certificate signing request</div>
                  <div>🔐 <span className="text-slate-300">.jwk / .json</span> — JSON Web Key</div>
                  <div>🏭 <span className="text-slate-300">Key Generator output</span> — Any downloaded PEM</div>
                </div>
              </div>

              <HelpNode
            id="vault-node-20" title="Key Name" description="A human-readable name for this vault entry. Use a descriptive name like 'prod-signing-key-2025' or 'acme-corp-cert'. The name must be unique within the vault." standard="NIST SP 800-57">
                <div className="space-y-1">
                  <Label className="text-slate-300">Key Name *</Label>
                  <Input value={storeForm.keyName} onChange={(e) => setStoreForm(f => ({ ...f, keyName: e.target.value }))} placeholder="e.g. prod-signing-key-2025" className="bg-slate-800 border-slate-700 text-white" />
                </div>
              </HelpNode>

              <div className="grid grid-cols-2 gap-4">
                <HelpNode
            id="vault-node-21" title="Key Type" description="The type of cryptographic material being stored. RSA_PRIVATE and EC_PRIVATE keys are encrypted at rest. Public keys and certificates are stored in plaintext as they are not secret." standard="NIST SP 800-57">
                  <div className="space-y-1">
                    <Label className="text-slate-300">Key Type *</Label>
                    <Select value={storeForm.keyType} onValueChange={(v) => setStoreForm(f => ({ ...f, keyType: v as VaultKeyType }))}>
                      <SelectTrigger className="bg-slate-800 border-slate-700 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-slate-900 border-slate-700">
                        {Object.entries(KEY_TYPE_LABELS).map(([v, l]) => (
                          <SelectItem key={v} value={v} className="text-white">{l}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </HelpNode>

                <HelpNode
            id="vault-node-22" title="Algorithm" description="The cryptographic algorithm and key size. Examples: RSA-2048, RSA-4096, ECDSA-P-256, ECDSA-P-384, Ed25519, AES-256. This is stored as metadata only — the vault does not validate the algorithm against the key material." standard="NIST SP 800-57 Table 2">
                  <div className="space-y-1">
                    <Label className="text-slate-300">Algorithm *</Label>
                    <Input value={storeForm.algorithm} onChange={(e) => setStoreForm(f => ({ ...f, algorithm: e.target.value }))} placeholder="e.g. RSA-4096, ECDSA-P-256" className="bg-slate-800 border-slate-700 text-white" />
                  </div>
                </HelpNode>
              </div>

              <Tabs defaultValue="private" className="w-full">
                <TabsList className="bg-slate-800 border-slate-700">
                  <TabsTrigger value="private" className="text-slate-400 data-[state=active]:text-white">Private Key / Secret</TabsTrigger>
                  <TabsTrigger value="public" className="text-slate-400 data-[state=active]:text-white">Public Key / Certificate</TabsTrigger>
                </TabsList>
                <TabsContent value="private">
                  <HelpNode
            id="vault-node-23" title="Private Key PEM" description="Paste the PEM-encoded private key here. This will be encrypted with AES-256-GCM before storage. The plaintext private key is never written to disk — only the encrypted ciphertext is persisted in SQL Server." standard="RFC 7468, NIST SP 800-38D">
                    <div className="space-y-1">
                      <Label className="text-slate-300">Private Key PEM (will be encrypted)</Label>
                      <Textarea value={storeForm.privateKeyPem} onChange={(e) => setStoreForm(f => ({ ...f, privateKeyPem: e.target.value }))} placeholder="-----BEGIN PRIVATE KEY-----&#10;...&#10;-----END PRIVATE KEY-----" className="bg-slate-800 border-slate-700 text-white font-mono text-xs h-32" />
                    </div>
                  </HelpNode>
                </TabsContent>
                <TabsContent value="public">
                  <HelpNode
            id="vault-node-24" title="Public Key / Certificate PEM" description="Paste the PEM-encoded public key or X.509 certificate here. Public material is stored in plaintext as it is not sensitive. This is used for fingerprint computation and certificate chain display." standard="RFC 7468, RFC 5280">
                    <div className="space-y-1">
                      <Label className="text-slate-300">Public Key / Certificate PEM</Label>
                      <Textarea value={storeForm.publicKeyPem} onChange={(e) => setStoreForm(f => ({ ...f, publicKeyPem: e.target.value }))} placeholder="-----BEGIN PUBLIC KEY-----&#10;...&#10;-----END PUBLIC KEY-----" className="bg-slate-800 border-slate-700 text-white font-mono text-xs h-32" />
                    </div>
                  </HelpNode>
                </TabsContent>
              </Tabs>

              <HelpNode
            id="vault-node-25" title="Description" description="Optional human-readable description of this key's purpose, usage context, and any relevant notes for future administrators." standard="NIST SP 800-57 §5.1">
                <div className="space-y-1">
                  <Label className="text-slate-300">Description</Label>
                  <Input value={storeForm.description} onChange={(e) => setStoreForm(f => ({ ...f, description: e.target.value }))} placeholder="e.g. Production document signing key for contracts" className="bg-slate-800 border-slate-700 text-white" />
                </div>
              </HelpNode>

              <HelpNode
            id="vault-node-26" title="Tags" description="Key-value pairs for categorisation and filtering. Format: key:value, key2:value2. Examples: env:production, purpose:signing, owner:legal-team." standard="NIST SP 800-57">
                <div className="space-y-1">
                  <Label className="text-slate-300">Tags (key:value, comma-separated)</Label>
                  <Input value={storeForm.tags} onChange={(e) => setStoreForm(f => ({ ...f, tags: e.target.value }))} placeholder="env:production, purpose:signing, owner:legal" className="bg-slate-800 border-slate-700 text-white" />
                </div>
              </HelpNode>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowStoreDialog(false)} className="border-slate-700 text-slate-300">Cancel</Button>
              <Button onClick={handleStore} disabled={storeMutation.isPending || !storeForm.keyName || !storeForm.algorithm} className="bg-violet-600 hover:bg-violet-700 text-white">
                <Lock className="w-4 h-4 mr-2" />
                {storeMutation.isPending ? "Encrypting & Storing..." : "Encrypt & Store"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* View Key Dialog */}
        <Dialog open={showViewDialog} onOpenChange={(o) => { setShowViewDialog(o); if (!o) { setRevealedSecret(null); setShowSecret(false); } }}>
          <DialogContent className="bg-slate-900 border-slate-700 text-white max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileKey className="w-5 h-5 text-violet-400" />
                Key Details: {selectedEntry?.keyName}
              </DialogTitle>
            </DialogHeader>
            {selectedEntry && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    { label: "Key ID", value: selectedEntry.keyId, mono: true },
                    { label: "Version", value: `v${selectedEntry.version}` },
                    { label: "Type", value: KEY_TYPE_LABELS[selectedEntry.keyType] },
                    { label: "Algorithm", value: selectedEntry.algorithm },
                    { label: "Status", value: STATUS_CONFIG[selectedEntry.status]?.label },
                    { label: "HSM-Backed", value: selectedEntry.isHsmBacked ? "Yes (FIPS 140-2 L3)" : "No (Software)" },
                    { label: "Created By", value: selectedEntry.createdBy },
                    { label: "Created At", value: formatDate(selectedEntry.createdAt) },
                    { label: "Expires At", value: formatDate(selectedEntry.expiresAt) },
                    { label: "Fingerprint (SHA-256)", value: selectedEntry.fingerprint, mono: true },
                  ].map(({ label, value, mono }) => (
                    <div key={label}>
                      <div className="text-slate-500 text-xs">{label}</div>
                      <div className={`text-slate-200 text-xs mt-0.5 break-all ${mono ? "font-mono" : ""}`}>{value || "—"}</div>
                    </div>
                  ))}
                </div>

                {selectedEntry.subjectDn && (
                  <div>
                    <div className="text-slate-500 text-xs">Subject DN</div>
                    <div className="text-slate-200 text-xs font-mono mt-0.5 break-all">{selectedEntry.subjectDn}</div>
                  </div>
                )}

                {selectedEntry.publicKeyPem && (
                  <div>
                    <div className="text-slate-500 text-xs mb-1">Public Key PEM</div>
                    <div className="relative">
                      <pre className="bg-slate-800 rounded p-3 text-xs text-emerald-300 font-mono overflow-x-auto max-h-32">{selectedEntry.publicKeyPem}</pre>
                      <Button variant="ghost" size="sm" className="absolute top-1 right-1 h-6 w-6 p-0 text-slate-400 hover:text-white" onClick={() => copyToClipboard(selectedEntry.publicKeyPem!)}>
                        <Copy className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                )}

                {/* Reveal Secret Section */}
                <div className="space-y-2">
                  <p className="text-slate-400 text-xs">Revealing the private key will be recorded in the audit log. Only reveal when absolutely necessary.</p>
                  {!revealedSecret ? (
                    <Button variant="outline" size="sm" onClick={() => handleRevealSecret(selectedEntry)} disabled={getSecretMutation.isPending} className="border-orange-500/50 text-orange-300 hover:bg-orange-500/10">
                      <Unlock className="w-3 h-3 mr-2" />
                      {getSecretMutation.isPending ? "Decrypting..." : "Reveal Private Key (Audit-Logged)"}
                    </Button>
                  ) : (
                    <ConfidentialField
                      value={revealedSecret}
                      label="Private Key PEM"
                      description="Decrypted in memory only — never stored in plaintext. This action is audit-logged."
                      level="CONFIDENTIAL"
                      multiline
                      showCopy
                      showDownload
                      downloadFilename={`${selectedEntry?.keyName ?? "private-key"}.pem`}
                    />
                  )}
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowViewDialog(false); setRevealedSecret(null); setShowSecret(false); }} className="border-slate-700 text-slate-300">Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Revoke Key Dialog */}
        <Dialog open={showRevokeDialog} onOpenChange={setShowRevokeDialog}>
          <DialogContent className="bg-slate-900 border-slate-700 text-white">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-orange-400">
                <Lock className="w-5 h-5" />
                Revoke Key: {selectedEntry?.keyName}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-4">
                <p className="text-orange-300 text-sm">Revoking a key is irreversible. The key will be marked as revoked and cannot be used for new signing operations. Documents signed with this key before revocation remain valid.</p>
              </div>
              <HelpNode
            id="vault-node-27" title="Revocation Reason" description="Document why this key is being revoked. Common reasons: key compromise, employee departure, certificate expiry, algorithm deprecation, or routine rotation. This reason is recorded in the audit log." standard="RFC 5280 §5.3.1 — CRL Reason Codes">
                <div className="space-y-1">
                  <Label className="text-slate-300">Revocation Reason</Label>
                  <Input value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} placeholder="e.g. Key compromise, employee departure, routine rotation" className="bg-slate-800 border-slate-700 text-white" />
                </div>
              </HelpNode>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowRevokeDialog(false)} className="border-slate-700 text-slate-300">Cancel</Button>
              <Button onClick={() => selectedEntry && revokeMutation.mutate({ id: selectedEntry.id, reason: revokeReason })} disabled={revokeMutation.isPending} className="bg-orange-600 hover:bg-orange-700 text-white">
                <Lock className="w-4 h-4 mr-2" />
                {revokeMutation.isPending ? "Revoking..." : "Revoke Key"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── Export for Word Dialog ── */}
        <Dialog open={showWordExportDialog} onOpenChange={(o) => { setShowWordExportDialog(o); if (!o) setWordExportResult(null); }}>
          <DialogContent className="bg-slate-900 border-slate-700 max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-400" />
                Export for Microsoft Word
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 text-sm text-blue-300">
                This creates a <strong>.pfx bundle</strong> and a <strong>PowerShell install script</strong> so Windows Certificate Store recognises your key. Once installed, Microsoft Word will list it in the &quot;Signing as:&quot; picker.
              </div>
              {!wordExportResult ? (
                <>
                  <div className="space-y-2">
                    <Label className="text-slate-300">Friendly Name (shown in Windows CertMgr)</Label>
                    <Input value={wordExportForm.friendlyName} onChange={(e) => setWordExportForm(f => ({ ...f, friendlyName: e.target.value }))} placeholder="e.g. Shahul — Document Signing" className="bg-slate-800 border-slate-700 text-white" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-300">PFX Password (required to install)</Label>
                    <Input type="password" value={wordExportForm.pfxPassword} onChange={(e) => setWordExportForm(f => ({ ...f, pfxPassword: e.target.value }))} placeholder="Min 4 characters" className="bg-slate-800 border-slate-700 text-white" />
                    <p className="text-xs text-slate-500">You will need this password when running the PowerShell script.</p>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3">
                    <p className="text-green-300 text-sm font-medium mb-1">Bundle ready — download both files</p>
                    <p className="text-slate-400 text-xs">Certificate subject: <span className="text-slate-300">{wordExportResult.certSubject}</span></p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Button onClick={() => downloadBase64(wordExportResult.pfxBase64, wordExportResult.pfxFileName, "application/x-pkcs12")} className="bg-blue-600 hover:bg-blue-700 text-white">
                      <Package className="w-4 h-4 mr-2" />
                      Download .pfx
                    </Button>
                    <Button onClick={() => downloadText(wordExportResult.batScript, "Run-Me.bat")} variant="outline" className="border-slate-600 text-slate-300 hover:bg-slate-800">
                      <Download className="w-4 h-4 mr-2" />
                      Download Run-Me.bat
                    </Button>
                  </div>
                  <div className="bg-slate-800 rounded-lg p-3 text-xs text-slate-400 space-y-1">
                    <p className="font-medium text-slate-300">Installation steps:</p>
                    <p>1. Download the .pfx and Run-Me.bat files</p>
                    <p>2. Place both files in the same folder</p>
                    <p>3. Double-click <code className="text-blue-300">Run-Me.bat</code> and click Yes when Windows asks for Administrator permission</p>
                    <p>4. A popup will confirm success</p>
                    <p>5. Open Word → Insert → Signature Line → Sign → the cert appears in &quot;Signing as:&quot;</p>
                  </div>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowWordExportDialog(false)} className="border-slate-700 text-slate-300">Close</Button>
              {!wordExportResult && (
                <Button
                  onClick={() => selectedEntry && wordExportMutation.mutate({ vaultKeyId: selectedEntry.id, pfxPassword: wordExportForm.pfxPassword, friendlyName: wordExportForm.friendlyName })}
                  disabled={wordExportMutation.isPending || !wordExportForm.pfxPassword || !wordExportForm.friendlyName}
                  className="bg-blue-600 hover:bg-blue-700 text-white">
                  <FileText className="w-4 h-4 mr-2" />
                  {wordExportMutation.isPending ? "Generating..." : "Generate Bundle"}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      {/* ── Self-Signed Certificate Dialog ─────────────────────────────── */}
      <Dialog open={showSelfSignDialog} onOpenChange={setShowSelfSignDialog}>
        <DialogContent className="bg-slate-900 border-slate-700 text-white max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              Generate Self-Signed X.509 Certificate
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              Creates a self-signed certificate for <span className="text-white font-medium">{selectedEntry?.keyName}</span> using OpenSSL.
              Once generated, you can designate this key as the Staff PKI CA.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-xs text-emerald-300">
              <p className="font-medium mb-1">What this does</p>
              <p>Generates a real X.509 v3 certificate signed by this key itself (self-signed root CA). Word and Windows will trust certificates issued by this CA once it is installed in the Trusted Root store.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Common Name (CN) *</label>
                <Input value={selfSignForm.commonName} onChange={e => setSelfSignForm(f => ({ ...f, commonName: e.target.value }))}
                  placeholder="e.g. PIH Qatar Internal CA" className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Organization (O)</label>
                <Input value={selfSignForm.organization} onChange={e => setSelfSignForm(f => ({ ...f, organization: e.target.value }))}
                  placeholder="PIH Qatar" className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Org Unit (OU)</label>
                <Input value={selfSignForm.organizationalUnit} onChange={e => setSelfSignForm(f => ({ ...f, organizationalUnit: e.target.value }))}
                  placeholder="IT Department" className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Country (2-letter)</label>
                <Input value={selfSignForm.country} onChange={e => setSelfSignForm(f => ({ ...f, country: e.target.value.toUpperCase().slice(0, 2) }))}
                  placeholder="QA" maxLength={2} className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">State / Province</label>
                <Input value={selfSignForm.state} onChange={e => setSelfSignForm(f => ({ ...f, state: e.target.value }))}
                  placeholder="Doha" className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">City / Locality</label>
                <Input value={selfSignForm.locality} onChange={e => setSelfSignForm(f => ({ ...f, locality: e.target.value }))}
                  placeholder="Doha" className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Email (optional)</label>
                <Input value={selfSignForm.email} onChange={e => setSelfSignForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="pki@pihqatar.com" type="email" className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Validity (days)</label>
                <Input value={selfSignForm.validDays} onChange={e => setSelfSignForm(f => ({ ...f, validDays: parseInt(e.target.value) || 3650 }))}
                  type="number" min={365} max={7300} className="bg-slate-800 border-slate-600 text-white text-sm" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="isCA" checked={selfSignForm.isCA}
                onChange={e => setSelfSignForm(f => ({ ...f, isCA: e.target.checked }))}
                className="accent-emerald-500" />
              <label htmlFor="isCA" className="text-xs text-slate-300">Mark as CA certificate (basicConstraints: CA:TRUE) — required for signing staff certificates</label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSelfSignDialog(false)} className="border-slate-700 text-slate-300">Cancel</Button>
            <Button
              onClick={() => selectedEntry && selfSignCertMutation.mutate({
                id: selectedEntry.id,
                ...selfSignForm,
              })}
              disabled={selfSignCertMutation.isPending || !selfSignForm.commonName.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white">
              <ShieldCheck className="w-4 h-4 mr-2" />
              {selfSignCertMutation.isPending ? "Generating..." : "Generate Certificate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      </AppLayout>
    </HelpProvider>
  );
}
