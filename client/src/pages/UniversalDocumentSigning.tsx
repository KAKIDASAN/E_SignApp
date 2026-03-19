import { useState, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FileText, Upload, CheckCircle, AlertCircle, Download, Shield,
  FileSpreadsheet, Mail, Wrench, Image, Archive, Video, Music,
  Code, Globe, ChevronDown, ChevronUp, Loader2, Info, Lock,
  ExternalLink, RefreshCw,
} from "lucide-react";

// ─── Format category icons ────────────────────────────────────────────────────
const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  "Office Documents":   <FileText className="w-4 h-4" />,
  "Structured Data":    <Code className="w-4 h-4" />,
  "Email":              <Mail className="w-4 h-4" />,
  "CAD / Engineering":  <Wrench className="w-4 h-4" />,
  "OpenDocument":       <FileText className="w-4 h-4" />,
  "Images":             <Image className="w-4 h-4" />,
  "Video & Audio":      <Video className="w-4 h-4" />,
  "Archives":           <Archive className="w-4 h-4" />,
  "Text & Documents":   <FileSpreadsheet className="w-4 h-4" />,
};

const STANDARD_COLORS: Record<string, string> = {
  PAdES: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  OOXML: "bg-green-500/10 text-green-400 border-green-500/20",
  XAdES: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  SMIME: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  JAdES: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  ODF:   "bg-pink-500/10 text-pink-400 border-pink-500/20",
  CAdES: "bg-slate-500/10 text-slate-400 border-slate-500/20",
};

const LEVEL_COLORS: Record<number, string> = {
  1: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  2: "bg-amber-500/10 text-amber-400 border-amber-500/20",
  3: "bg-red-500/10 text-red-400 border-red-500/20",
};

const WORKING_LEVELS = [
  {
    level: 1,
    title: "Level 1 (Officer)",
    scope: "Up to 10,000 — Petty Cash, Direct Purchase",
  },
  {
    level: 2,
    title: "Level 2 (Manager)",
    scope: "10,001–100,000 — Quotation, LPO, Service",
  },
  {
    level: 3,
    title: "Level 3 (Director)",
    scope: "Above 100,000 — Tender, Contract, CapEx",
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadBlob(base64: string, fileName: string, mimeType: string) {
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  const blob = new Blob([arr], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Format Matrix Panel ──────────────────────────────────────────────────────
function FormatMatrix() {
  const { data: formats, isLoading } = trpc.staffSigning.getFormats.useQuery();
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["Office Documents"]));

  const toggle = (cat: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });
  };

  if (isLoading) return (
    <div className="flex items-center gap-2 text-muted-foreground py-4">
      <Loader2 className="w-4 h-4 animate-spin" /> Loading format registry...
    </div>
  );

  return (
    <div className="space-y-2">
      {(formats ?? []).map((cat) => (
        <div key={cat.category} className="border border-border rounded-lg overflow-hidden">
          <button
            onClick={() => toggle(cat.category)}
            className="w-full flex items-center justify-between px-4 py-3 bg-card hover:bg-accent/30 transition-colors text-left"
          >
            <div className="flex items-center gap-2 font-medium text-sm">
              {CATEGORY_ICONS[cat.category] ?? <FileText className="w-4 h-4" />}
              {cat.category}
              <Badge variant="outline" className="text-xs ml-1">{cat.formats.length} formats</Badge>
            </div>
            {expanded.has(cat.category) ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          {expanded.has(cat.category) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-3 bg-background/50">
              {cat.formats.map((fmt) => (
                <div key={fmt.extension} className="flex items-start gap-2 p-2 rounded-md border border-border/50 bg-card/50">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-bold text-foreground">.{fmt.extension}</span>
                      <Badge variant="outline" className={`text-xs px-1.5 py-0 ${STANDARD_COLORS[fmt.standard] ?? ""}`}>
                        {fmt.standard}
                      </Badge>
                      {fmt.isNativeEmbedded ? (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 bg-green-500/10 text-green-400 border-green-500/20">embedded</Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 bg-slate-500/10 text-slate-400 border-slate-500/20">detached</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{fmt.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Sign Result Panel ────────────────────────────────────────────────────────
interface SignResult {
  success: boolean;
  documentId: number;
  signatureId: string;
  fileName: string;
  fileUrl: string;
  sidecarUrl: string | null;
  manifestUrl: string | null;
  format: string;
  standard: string;
  isDetached: boolean;
  signerSubject: string;
  signerEmail: string;
  documentHash: string;
  signatureHash: string;
  signingTime: Date;
  certificateExpiry: Date;
  algorithm: string;
  level: string;
  verificationNote: string;
  privateKeyPem?: string;
  privateKeyFileName?: string;
}

function SignResultPanel({ result, onReset }: { result: SignResult; onReset: () => void }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 p-4 rounded-lg bg-green-500/10 border border-green-500/20">
        <CheckCircle className="w-6 h-6 text-green-400 shrink-0" />
        <div>
          <p className="font-semibold text-green-400">Document signed successfully</p>
          <p className="text-sm text-muted-foreground">Signature ID: <span className="font-mono text-xs">{result.signatureId}</span></p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="p-3 rounded-md bg-card border border-border">
          <p className="text-xs text-muted-foreground mb-1">Standard</p>
          <Badge variant="outline" className={STANDARD_COLORS[result.standard] ?? ""}>{result.standard}</Badge>
        </div>
        <div className="p-3 rounded-md bg-card border border-border">
          <p className="text-xs text-muted-foreground mb-1">Level</p>
          <p className="font-medium">{result.level}</p>
        </div>
        <div className="p-3 rounded-md bg-card border border-border">
          <p className="text-xs text-muted-foreground mb-1">Algorithm</p>
          <p className="font-medium font-mono text-xs">{result.algorithm}</p>
        </div>
        <div className="p-3 rounded-md bg-card border border-border">
          <p className="text-xs text-muted-foreground mb-1">Signing Time</p>
          <p className="font-medium text-xs">{new Date(result.signingTime).toLocaleString()}</p>
        </div>
      </div>

      <div className="p-3 rounded-md bg-card border border-border space-y-2 text-sm">
        <p className="text-xs text-muted-foreground">Signer</p>
        <p className="font-medium">{result.signerSubject}</p>
        <p className="text-xs text-muted-foreground">{result.signerEmail}</p>
      </div>

      <div className="p-3 rounded-md bg-card border border-border space-y-2 text-xs font-mono">
        <p className="text-muted-foreground">Document Hash (SHA-256)</p>
        <p className="break-all text-foreground/80">{result.documentHash}</p>
        <p className="text-muted-foreground mt-2">Signature Hash</p>
        <p className="break-all text-foreground/80">{result.signatureHash}</p>
      </div>

      {result.isDetached && (
        <div className="flex items-start gap-2 p-3 rounded-md bg-amber-500/10 border border-amber-500/20 text-sm">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-amber-300/90">{result.verificationNote}</p>
        </div>
      )}

      <div className="space-y-2">
        <a href={result.fileUrl} target="_blank" rel="noopener noreferrer">
          <Button className="w-full gap-2" variant="default">
            <Download className="w-4 h-4" />
            Download Signed Document ({result.fileName})
          </Button>
        </a>
        {result.sidecarUrl && (
          <a href={result.sidecarUrl} target="_blank" rel="noopener noreferrer">
            <Button className="w-full gap-2" variant="outline">
              <Download className="w-4 h-4" />
              Download Signature Sidecar (.sig)
            </Button>
          </a>
        )}
      {result.manifestUrl && (
        <a href={result.manifestUrl} target="_blank" rel="noopener noreferrer">
          <Button className="w-full gap-2" variant="outline">
            <Download className="w-4 h-4" />
            Download Signing Manifest (.json)
          </Button>
        </a>
      )}
      {result.privateKeyPem && (
        <Button
          className="w-full gap-2"
          variant="outline"
          onClick={() => downloadBlob(result.privateKeyPem!, result.privateKeyFileName ?? "private-key.pem", "application/x-pem-file")}
        >
          <Download className="w-4 h-4" />
          Download Private Key (.pem)
        </Button>
      )}
      <Button className="w-full gap-2" variant="ghost" onClick={onReset}>
        <RefreshCw className="w-4 h-4" />
        Sign Another Document
      </Button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function UniversalDocumentSigning() {
  // File state
  const [file, setFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [signStep, setSignStep] = useState<1 | 2 | 3>(1);

  // Key source toggle: "staff" = staff certificate, "vault" = Key Vault key
  const [keySource, setKeySource] = useState<"staff" | "vault">("staff");
  const [vaultKeyId, setVaultKeyId] = useState<string>("");

  // Form state
  const [certId, setCertId] = useState<string>("");
  const [reason, setReason] = useState("I approve this document");
  const [location, setLocation] = useState("");
  const [contact, setContact] = useState("");
  const [algorithm, setAlgorithm] = useState<"SHA-256" | "SHA-384" | "SHA-512">("SHA-256");
  const [level, setLevel] = useState<"B" | "B-T" | "B-LT" | "B-LTA">("B");
  const [enforceRules, setEnforceRules] = useState(false);
  const [documentAmount, setDocumentAmount] = useState<string>("");
  const [procurementType, setProcurementType] = useState<string>("");

  // Email options (shown only for EML/MSG)
  const [emailFrom, setEmailFrom] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");

  // Visual stamp options (PDF only)
  const [stampEnabled, setStampEnabled] = useState(true);
  const [stampPosition, setStampPosition] = useState<"top-left"|"top-right"|"bottom-left"|"bottom-right"|"center"|"custom">("bottom-right");
  const [stampPage, setStampPage] = useState("1");
  const [stampOrgName, setStampOrgName] = useState("");
  const [stampRoleName, setStampRoleName] = useState("");
  const [stampIncludeSerial, setStampIncludeSerial] = useState(false);
  const [stampCustomText, setStampCustomText] = useState("");

  // Result state
  const [signResult, setSignResult] = useState<SignResult | null>(null);
  const [rulesCheck, setRulesCheck] = useState<{ authorised: boolean; reason: string } | null>(null);

  // Data queries
  const { data: signers, isLoading: signersLoading } = trpc.staffSigning.getSigners.useQuery();
  const { data: vaultKeys, isLoading: vaultKeysLoading } = trpc.vault.list.useQuery(
    { keyType: "RSA_PRIVATE", status: "active", limit: 100 },
    { enabled: keySource === "vault" }
  );
  const { data: formatInfo } = trpc.staffSigning.detectFormat.useQuery(
    { fileName: file?.name ?? "file.bin" },
    { enabled: !!file }
  );

  // Rules evaluation
  const { data: rulesResult } = trpc.staffSigning.evaluateRules.useQuery(
    {
      amount: parseFloat(documentAmount) || 0,
      procurementType,
      certId: parseInt(certId) || 0,
    },
    {
      enabled: enforceRules && !!certId && !!documentAmount && !!procurementType,
    }
  );

  // Sign with Vault Key mutation
  const signWithVaultMutation = trpc.staffSigning.signWithVaultKey.useMutation({
    onSuccess: (data) => {
      setSignResult(data as unknown as SignResult);
      toast.success("Document signed with Vault key successfully");
    },
    onError: (err) => toast.error(err.message),
  });

  // Sign mutation
  const signMutation = trpc.staffSigning.sign.useMutation({
    onSuccess: (data) => {
      setSignResult(data as SignResult);
      toast.success("Document signed successfully");
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  // Word Signature Line Generator state
  const [showWordSigDialog, setShowWordSigDialog] = useState(false);
  const [wordSigForm, setWordSigForm] = useState({
    signerName: "",
    signerEmail: "",
    signerTitle: "",
    department: "",
    organisation: "",
    commitmentType: "Approved this document",
    purpose: "",
    documentTitle: "",
    documentDescription: "",
  });
  const [wordDocxResult, setWordDocxResult] = useState<string | null>(null);
  const [showStaffPicker, setShowStaffPicker] = useState(false);
  const [staffSearch, setStaffSearch] = useState("");
  const [staffDeptFilter, setStaffDeptFilter] = useState("");

  const { data: staffListData, isLoading: staffListLoading } = trpc.staffPki.list.useQuery(
    { search: staffSearch, department: staffDeptFilter || undefined, pageSize: 20 },
    { enabled: showStaffPicker }
  );

  function applyStaffToForm(staff: { full_name: string; email: string; job_title: string; department: string }) {
    setWordSigForm(f => ({
      ...f,
      signerName: staff.full_name,
      signerEmail: staff.email,
      signerTitle: staff.job_title,
      department: staff.department,
      organisation: f.organisation || "PIH Qatar",
    }));
    setShowStaffPicker(false);
    setStaffSearch("");
    setStaffDeptFilter("");
    toast.success(`Auto-filled from ${staff.full_name}`);
  }

  const wordSigMutation = trpc.wordExport.generateSignatureDocx.useMutation({
    onSuccess: (data) => {
      setWordDocxResult(data.docxBase64);
      toast.success("Word document with signature line ready");
    },
    onError: (e) => toast.error(e.message),
  });

  function downloadWordDoc(base64: string, filename: string) {
    const blob = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  // File handling
  const handleFileSelect = useCallback((selectedFile: File) => {
    if (selectedFile.size > 50 * 1024 * 1024) {
      toast.error("File too large — maximum 50 MB");
      return;
    }
    setFile(selectedFile);
    setSignResult(null);
    setSignStep(1);
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = (e.target?.result as string).split(",")[1];
      setFileBase64(base64);
    };
    reader.readAsDataURL(selectedFile);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFileSelect(f);
  }, [handleFileSelect]);

  const handleSign = () => {
    if (!file || !fileBase64) { toast.error("Please select a file"); return; }

    // Vault key signing path
    if (keySource === "vault") {
      if (!vaultKeyId) { toast.error("Please select a Vault key"); return; }
      const isPdfFile = file.name.toLowerCase().endsWith(".pdf");
      signWithVaultMutation.mutate({
        vaultKeyId: parseInt(vaultKeyId),
        fileBase64,
        fileName: file.name,
        reason: reason || undefined,
        location: location || undefined,
        contact: contact || undefined,
        algorithm,
        level,
        includePrivateKeyPem: true,
        visualStamp: isPdfFile ? {
          enabled: stampEnabled,
          position: stampPosition,
          page: parseInt(stampPage) || 1,
          includeName: true,
          includeDate: true,
          includeReason: true,
          includeRole: true,
          includeOrg: true,
          includeSerial: stampIncludeSerial,
          orgName: stampOrgName || undefined,
          roleName: stampRoleName || undefined,
          text: stampCustomText || undefined,
        } : undefined,
      });
      return;
    }

    if (!certId) { toast.error("Please select a signer certificate"); return; }
    if (enforceRules && rulesResult && !rulesResult.authorised) {
      toast.error("Signing rules violation: " + rulesResult.reason);
      return;
    }

    const isEmail = ["eml", "msg"].includes(file.name.split(".").pop()?.toLowerCase() ?? "");

    const isPdfFile = file.name.toLowerCase().endsWith(".pdf");
    signMutation.mutate({
      certId: parseInt(certId),
      fileBase64,
      fileName: file.name,
      reason: reason || undefined,
      location: location || undefined,
      contact: contact || undefined,
      algorithm,
      level,
      enforceRules,
      documentAmount: enforceRules && documentAmount ? parseFloat(documentAmount) : undefined,
      procurementType: enforceRules && procurementType ? procurementType : undefined,
      emailFrom: isEmail ? emailFrom || undefined : undefined,
      emailTo: isEmail && emailTo ? emailTo.split(",").map(s => s.trim()) : undefined,
      emailSubject: isEmail ? emailSubject || undefined : undefined,
      emailBody: isEmail ? emailBody || undefined : undefined,
      visualStamp: isPdfFile ? {
        enabled: stampEnabled,
        position: stampPosition,
        page: parseInt(stampPage) || 1,
        includeName: true,
        includeDate: true,
        includeReason: true,
        includeRole: true,
        includeOrg: true,
        includeSerial: stampIncludeSerial,
        orgName: stampOrgName || undefined,
        roleName: stampRoleName || selectedSigner?.staffRole || undefined,
        text: stampCustomText || undefined,
      } : undefined,
    });
  };

  const selectedSigner = signers?.find(s => s.id === parseInt(certId));
  const selectedVaultKey = vaultKeys?.entries?.find((k: { id: number }) => k.id === parseInt(vaultKeyId));
  const isEmail = ["eml", "msg"].includes(file?.name.split(".").pop()?.toLowerCase() ?? "");
  const isPdf = file?.name.toLowerCase().endsWith(".pdf") ?? false;
  const canProceedFromStep1 = keySource === "vault" ? !!vaultKeyId : !!certId;

  if (signResult) {
    return (
      <div className="container max-w-2xl py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">Universal Document Signing</h1>
          <p className="text-muted-foreground">Sign any document format with a digital certificate</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-400" />
              Signing Complete
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SignResultPanel result={signResult} onReset={() => { setSignResult(null); setFile(null); setFileBase64(""); setSignStep(1); }} />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container max-w-5xl py-8 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Shield className="w-6 h-6 text-primary" />
            Universal Document Signing
          </h1>
          <p className="text-muted-foreground mt-1">
            Sign any document format using staff certificates — PDF, Word, Excel, CAD, MicroStation, Email, and 30+ more formats
          </p>
        </div>
        <Button
          variant="outline"
          className="shrink-0 border-blue-500/40 text-blue-400 hover:bg-blue-500/10 hover:text-blue-300"
          onClick={() => { setWordDocxResult(null); setShowWordSigDialog(true); }}>
          <FileText className="w-4 h-4 mr-2" />
          Word Signature Line
        </Button>
      </div>

      <Tabs defaultValue="sign">
        <TabsList>
          <TabsTrigger value="sign">Sign Document</TabsTrigger>
          <TabsTrigger value="formats">Supported Formats</TabsTrigger>
          <TabsTrigger value="history">Signing History</TabsTrigger>
        </TabsList>

        {/* ── Sign Tab ── */}
        <TabsContent value="sign" className="space-y-4 mt-4">
          {file && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="outline" className={signStep === 1 ? "border-primary text-primary" : ""}>Step 1</Badge>
              <span className={signStep === 1 ? "text-foreground font-medium" : ""}>Select Signing Key</span>
              <span className="text-muted-foreground">•</span>
              <Badge variant="outline" className={signStep === 2 ? "border-primary text-primary" : ""}>Step 2</Badge>
              <span className={signStep === 2 ? "text-foreground font-medium" : ""}>Working Level</span>
              <span className="text-muted-foreground">•</span>
              <Badge variant="outline" className={signStep === 3 ? "border-primary text-primary" : ""}>Step 3</Badge>
              <span className={signStep === 3 ? "text-foreground font-medium" : ""}>Confirm & Sign</span>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

            {/* Left: File + Options */}
            <div className="lg:col-span-2 space-y-4">

              {/* File Upload */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Upload className="w-4 h-4" /> Select Document
                  </CardTitle>
                  <CardDescription>Drag & drop or click to select any file type</CardDescription>
                </CardHeader>
                <CardContent>
                  <div
                    className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-accent/20"}`}
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); }}
                    />
                    {file ? (
                      <div className="space-y-2">
                        <FileText className="w-10 h-10 mx-auto text-primary" />
                        <p className="font-medium">{file.name}</p>
                        <p className="text-sm text-muted-foreground">{formatFileSize(file.size)}</p>
                        {formatInfo && (
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            <Badge variant="outline" className={STANDARD_COLORS[formatInfo.standard] ?? ""}>
                              {formatInfo.standard}
                            </Badge>
                            <Badge variant="outline" className="text-xs">
                              {formatInfo.description}
                            </Badge>
                            {formatInfo.isNativeEmbedded ? (
                              <Badge variant="outline" className="text-xs bg-green-500/10 text-green-400 border-green-500/20">
                                Embedded signature
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-400 border-amber-500/20">
                                Detached .sig sidecar
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Upload className="w-10 h-10 mx-auto text-muted-foreground" />
                        <p className="text-muted-foreground">Drop any file here, or click to browse</p>
                        <p className="text-xs text-muted-foreground">PDF, DOCX, XLSX, XML, JSON, CSV, EML, DWG, DGN, ODT, PNG, ZIP and 30+ more · Max 50 MB</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Signing Options */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Signing Options</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Algorithm</Label>
                      <Select value={algorithm} onValueChange={(v) => setAlgorithm(v as typeof algorithm)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="SHA-256">SHA-256 (Standard)</SelectItem>
                          <SelectItem value="SHA-384">SHA-384 (Enhanced)</SelectItem>
                          <SelectItem value="SHA-512">SHA-512 (Maximum)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Signature Level</Label>
                      <Select value={level} onValueChange={(v) => setLevel(v as typeof level)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="B">B (Basic)</SelectItem>
                          <SelectItem value="B-T">B-T (with Timestamp)</SelectItem>
                          <SelectItem value="B-LT">B-LT (Long Term)</SelectItem>
                          <SelectItem value="B-LTA">B-LTA (Archival)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Reason for Signing</Label>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. I approve this document" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Location</Label>
                      <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Kuala Lumpur" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Contact</Label>
                      <Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="e.g. +60 12-345 6789" />
                    </div>
                  </div>

                  {/* Email options — only for EML/MSG */}
                  {isEmail && (
                    <>
                      <Separator />
                      <p className="text-sm font-medium text-muted-foreground">Email Signing Options</p>
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <Label>From</Label>
                          <Input value={emailFrom} onChange={(e) => setEmailFrom(e.target.value)} placeholder="sender@example.com" />
                        </div>
                        <div className="space-y-1.5">
                          <Label>To (comma-separated)</Label>
                          <Input value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="recipient1@example.com, recipient2@example.com" />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Subject</Label>
                          <Input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} placeholder="Email subject" />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Body</Label>
                          <Textarea value={emailBody} onChange={(e) => setEmailBody(e.target.value)} placeholder="Email body text" rows={3} />
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* PDF Visual Stamp — only shown for PDF files */}
              {isPdf && (
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <FileText className="w-4 h-4" /> Visual Signature Stamp
                        </CardTitle>
                        <CardDescription>Add a visible DocuSign-style signature box to the PDF</CardDescription>
                      </div>
                      <Switch checked={stampEnabled} onCheckedChange={setStampEnabled} />
                    </div>
                  </CardHeader>
                  {stampEnabled && (
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label>Position</Label>
                          <Select value={stampPosition} onValueChange={(v) => setStampPosition(v as typeof stampPosition)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="bottom-right">Bottom Right (Default)</SelectItem>
                              <SelectItem value="bottom-left">Bottom Left</SelectItem>
                              <SelectItem value="top-right">Top Right</SelectItem>
                              <SelectItem value="top-left">Top Left</SelectItem>
                              <SelectItem value="center">Center</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Page Number</Label>
                          <Input
                            type="number"
                            min="1"
                            value={stampPage}
                            onChange={(e) => setStampPage(e.target.value)}
                            placeholder="1"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label>Organisation Name</Label>
                          <Input
                            value={stampOrgName}
                            onChange={(e) => setStampOrgName(e.target.value)}
                            placeholder="e.g. Acme Corp Sdn Bhd"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Role / Title</Label>
                          <Input
                            value={stampRoleName}
                            onChange={(e) => setStampRoleName(e.target.value)}
                            placeholder="e.g. Director"
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Custom Text (optional)</Label>
                        <Input
                          value={stampCustomText}
                          onChange={(e) => setStampCustomText(e.target.value)}
                          placeholder="e.g. Approved for procurement"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Switch
                          id="include-serial"
                          checked={stampIncludeSerial}
                          onCheckedChange={setStampIncludeSerial}
                        />
                        <Label htmlFor="include-serial" className="text-sm cursor-pointer">
                          Include certificate serial number in stamp
                        </Label>
                      </div>
                      <div className="p-3 rounded-md bg-muted/40 border border-border text-xs text-muted-foreground">
                        <p className="font-medium text-foreground mb-1">Stamp will include:</p>
                        <p>Signer name · Date &amp; time · Reason · Role · Organisation{stampIncludeSerial ? " · Serial number" : ""}</p>
                        {stampCustomText && <p className="mt-1 italic">"{stampCustomText}"</p>}
                      </div>
                    </CardContent>
                  )}
                </Card>
              )}

              {/* Signing Rules Enforcement */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Lock className="w-4 h-4" /> Signing Rules Enforcement
                      </CardTitle>
                      <CardDescription>Enforce procurement amount and type rules</CardDescription>
                    </div>
                    <Switch checked={enforceRules} onCheckedChange={setEnforceRules} />
                  </div>
                </CardHeader>
                {enforceRules && (
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label>Document Amount (RM)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={documentAmount}
                          onChange={(e) => setDocumentAmount(e.target.value)}
                          placeholder="e.g. 25000"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Procurement Type</Label>
                        <Select value={procurementType} onValueChange={setProcurementType}>
                          <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Petty Cash">Petty Cash</SelectItem>
                            <SelectItem value="Direct Purchase">Direct Purchase</SelectItem>
                            <SelectItem value="Quotation">Quotation</SelectItem>
                            <SelectItem value="LPO">LPO (Local Purchase Order)</SelectItem>
                            <SelectItem value="Tender">Tender</SelectItem>
                            <SelectItem value="Contract">Contract</SelectItem>
                            <SelectItem value="All">All Types</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {rulesResult && certId && documentAmount && procurementType && (
                      <div className={`flex items-center gap-2 p-3 rounded-md text-sm ${rulesResult.authorised ? "bg-green-500/10 border border-green-500/20 text-green-400" : "bg-red-500/10 border border-red-500/20 text-red-400"}`}>
                        {rulesResult.authorised ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                        {rulesResult.reason}
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            </div>

            {/* Right: Signer Selection + Summary */}
            <div className="space-y-4">
              {signStep === 1 && (
                <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Shield className="w-4 h-4" /> Select Signing Key
                  </CardTitle>
                  <CardDescription>Choose a staff certificate or a Key Vault key</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Key source toggle */}
                  <div className="flex gap-2 p-1 bg-muted rounded-lg">
                    <button
                      onClick={() => setKeySource("staff")}
                      className={`flex-1 py-1.5 px-3 rounded-md text-sm font-medium transition-colors ${
                        keySource === "staff" ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Staff Certificate
                    </button>
                    <button
                      onClick={() => setKeySource("vault")}
                      className={`flex-1 py-1.5 px-3 rounded-md text-sm font-medium transition-colors ${
                        keySource === "vault" ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Lock className="w-3 h-3 inline mr-1" />Key Vault
                    </button>
                  </div>

                  {/* Staff certificate list */}
                  {keySource === "staff" && (
                    signersLoading ? (
                      <div className="flex items-center gap-2 text-muted-foreground text-sm">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading signers...
                      </div>
                    ) : !signers?.length ? (
                      <div className="text-sm text-muted-foreground p-3 rounded-md bg-amber-500/10 border border-amber-500/20">
                        No active staff certificates found. Go to <strong>Staff Certificates</strong> to issue or import certificates.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {signers.map((s) => (
                          <button
                            key={s.id}
                            onClick={() => setCertId(String(s.id))}
                            className={`w-full text-left p-3 rounded-lg border transition-colors ${certId === String(s.id) ? "border-primary bg-primary/10" : "border-border hover:border-primary/50 hover:bg-accent/20"} ${!s.hasPrivateKey ? "opacity-50 cursor-not-allowed" : ""}`}
                            disabled={!s.hasPrivateKey}
                            title={!s.hasPrivateKey ? "External certificate without private key — cannot sign on server" : ""}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-medium text-sm truncate">{s.staffName}</p>
                                <p className="text-xs text-muted-foreground truncate">{s.staffEmail}</p>
                                {s.staffRole && <p className="text-xs text-muted-foreground">{s.staffRole}</p>}
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <Badge variant="outline" className={`text-xs ${LEVEL_COLORS[s.signingLevel] ?? ""}`}>
                                  Level {s.signingLevel}
                                </Badge>
                                <Badge variant="outline" className="text-xs">
                                  {s.certSource === "internal" ? "Internal CA" : s.externalProvider ?? "External"}
                                </Badge>
                              </div>
                            </div>
                            {!s.hasPrivateKey && (
                              <p className="text-xs text-amber-400 mt-1 flex items-center gap-1">
                                <ExternalLink className="w-3 h-3" /> External cert — no private key on server
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground mt-1">
                              Expires: {new Date(s.notAfter).toLocaleDateString()}
                            </p>
                          </button>
                        ))}
                      </div>
                    )
                  )}

                  {/* Vault key list */}
                  {keySource === "vault" && (
                    vaultKeysLoading ? (
                      <div className="flex items-center gap-2 text-muted-foreground text-sm">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading vault keys...
                      </div>
                    ) : !vaultKeys?.entries?.length ? (
                      <div className="text-sm text-muted-foreground p-3 rounded-md bg-violet-500/10 border border-violet-500/20">
                        No RSA private keys found in the Vault. Generate a key pair and click <strong>"Save to Vault"</strong> on Step 5 of the Key Generator.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {vaultKeys.entries.map((k: { id: number; keyName: string; algorithm: string; keySize?: number; createdAt: Date; status: string }) => (
                          <button
                            key={k.id}
                            onClick={() => setVaultKeyId(String(k.id))}
                            className={`w-full text-left p-3 rounded-lg border transition-colors ${
                              vaultKeyId === String(k.id) ? "border-violet-500 bg-violet-500/10" : "border-border hover:border-violet-500/50 hover:bg-accent/20"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-medium text-sm truncate flex items-center gap-1">
                                  <Lock className="w-3 h-3 text-violet-400" />{k.keyName}
                                </p>
                                <p className="text-xs text-muted-foreground">{k.algorithm}{k.keySize ? ` · ${k.keySize} bits` : ""}</p>
                              </div>
                              <Badge variant="outline" className="text-xs bg-violet-500/10 text-violet-400 border-violet-500/20 shrink-0">
                                Vault
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                              Added: {new Date(k.createdAt).toLocaleDateString()}
                            </p>
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </CardContent>
                </Card>
              )}

              {/* Working Level (informational) */}
              {signStep === 2 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Working Level</CardTitle>
                    <CardDescription>Signing authority overview by level</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {WORKING_LEVELS.map((lvl) => {
                      const isActive = selectedSigner?.signingLevel === lvl.level;
                      return (
                        <div
                          key={lvl.level}
                          className={`flex items-start justify-between gap-2 p-3 rounded-lg border ${
                            isActive ? "border-primary/50 bg-primary/5" : "border-border"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{lvl.title}</p>
                            <p className="text-xs text-muted-foreground">{lvl.scope}</p>
                          </div>
                          <Badge
                            variant="outline"
                            className={`text-xs shrink-0 ${LEVEL_COLORS[lvl.level] ?? ""}`}
                          >
                            Level {lvl.level}
                          </Badge>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              {/* Step Navigation */}
              {file && (
                <Card>
                  <CardContent className="pt-6 space-y-2">
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => setSignStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))}
                        disabled={signStep === 1}
                      >
                        Back
                      </Button>
                      <Button
                        className="w-full"
                        onClick={() => {
                          if (signStep === 1 && !canProceedFromStep1) {
                            toast.error("Please select a signing key first");
                            return;
                          }
                          setSignStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : s));
                        }}
                        disabled={signStep === 3}
                      >
                        Next
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Summary */}
              {file && ((keySource === "vault" && vaultKeyId) || (keySource === "staff" && certId)) && signStep === 3 && (
                <Card className="border-primary/30 bg-primary/5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Signing Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">File</span>
                      <span className="font-medium truncate max-w-[140px]">{file.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Format</span>
                      <Badge variant="outline" className={`text-xs ${STANDARD_COLORS[formatInfo?.standard ?? ""] ?? ""}`}>
                        {formatInfo?.standard ?? "Detecting..."}
                      </Badge>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Signer</span>
                      <span className="font-medium">
                        {keySource === "vault" ? (selectedVaultKey?.keyName ?? "Vault Key") : selectedSigner?.staffName}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Level</span>
                      <span className="font-medium">{level}</span>
                    </div>
                    <Separator />
                    <Button
                      className="w-full gap-2"
                      onClick={handleSign}
                      disabled={
                        signMutation.isPending ||
                        signWithVaultMutation.isPending ||
                        (keySource === "staff" && enforceRules && rulesResult !== undefined && !rulesResult.authorised)
                      }
                    >
                      {(signMutation.isPending || signWithVaultMutation.isPending) ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> Signing...</>
                      ) : keySource === "vault" ? (
                        <><Lock className="w-4 h-4" /> Sign with Vault Key</>
                      ) : (
                        <><Shield className="w-4 h-4" /> Sign Document</>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>

        {/* ── Formats Tab ── */}
        <TabsContent value="formats" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Supported Document Formats</CardTitle>
              <CardDescription>
                Every format is signed using the appropriate international standard.
                Formats marked <strong>embedded</strong> have the signature inside the file.
                Formats marked <strong>detached</strong> produce a separate .sig sidecar file.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FormatMatrix />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── History Tab ── */}
        <TabsContent value="history" className="mt-4">
          <SigningHistoryPanel />
        </TabsContent>
      </Tabs>

      {/* ── Word Signature Line Generator Dialog ── */}
      {showWordSigDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <FileText className="w-5 h-5 text-blue-400" />
                  Word Signature Line Generator
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setShowWordSigDialog(false)} className="h-8 w-8 p-0">×</Button>
              </div>
              <p className="text-sm text-muted-foreground">
                Creates a <strong>.docx</strong> file with a pre-configured signature line. Open it in Word, right-click the signature line, and click <em>Sign</em> — the Commitment Type and Purpose fields will already be filled.
              </p>
              {!wordDocxResult ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-sm">Signer Name *</Label>
                      <Input value={wordSigForm.signerName} onChange={(e) => setWordSigForm(f => ({ ...f, signerName: e.target.value }))} placeholder="Shahul Hameed" className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-sm">Signer Email *</Label>
                      <Input value={wordSigForm.signerEmail} onChange={(e) => setWordSigForm(f => ({ ...f, signerEmail: e.target.value }))} placeholder="shahul@company.com" className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-sm">Job Title</Label>
                      <Input value={wordSigForm.signerTitle} onChange={(e) => setWordSigForm(f => ({ ...f, signerTitle: e.target.value }))} placeholder="IT Security Manager" className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-sm">Department</Label>
                      <Input value={wordSigForm.department} onChange={(e) => setWordSigForm(f => ({ ...f, department: e.target.value }))} placeholder="IT Security" className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1 col-span-2">
                      <Label className="text-sm">Organisation</Label>
                      <Input value={wordSigForm.organisation} onChange={(e) => setWordSigForm(f => ({ ...f, organisation: e.target.value }))} placeholder="PIH Qatar" className="h-8 text-sm" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm">Commitment Type</Label>
                    <select
                      value={wordSigForm.commitmentType}
                      onChange={(e) => setWordSigForm(f => ({ ...f, commitmentType: e.target.value }))}
                      className="w-full h-8 text-sm rounded-md border border-input bg-background px-2">
                      <option>Approved this document</option>
                      <option>Created and approved this document</option>
                      <option>Created this document</option>
                      <option>Approved and accepted this document</option>
                      <option>Signed this document</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm">Purpose for Signing</Label>
                    <Input value={wordSigForm.purpose} onChange={(e) => setWordSigForm(f => ({ ...f, purpose: e.target.value }))} placeholder="e.g. Authorising procurement request #PR-2026-001" className="h-8 text-sm" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-sm">Document Title</Label>
                      <Input value={wordSigForm.documentTitle} onChange={(e) => setWordSigForm(f => ({ ...f, documentTitle: e.target.value }))} placeholder="Procurement Approval" className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-sm">Document Description</Label>
                      <Input value={wordSigForm.documentDescription} onChange={(e) => setWordSigForm(f => ({ ...f, documentDescription: e.target.value }))} placeholder="Q1 2026 budget approval" className="h-8 text-sm" />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" onClick={() => setShowWordSigDialog(false)}>Cancel</Button>
                    <Button
                      onClick={() => wordSigMutation.mutate({ ...wordSigForm })}
                      disabled={wordSigMutation.isPending || !wordSigForm.signerName || !wordSigForm.signerEmail}
                      className="bg-blue-600 hover:bg-blue-700 text-white">
                      {wordSigMutation.isPending ? "Generating..." : "Generate .docx"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
                    <p className="text-green-300 font-medium mb-2">✅ Document ready</p>
                    <p className="text-sm text-muted-foreground">The .docx contains a pre-configured signature line with your name, email, commitment type, and purpose already embedded. Open it in Word and sign.</p>
                  </div>
                  <div className="bg-muted rounded-lg p-3 text-xs text-muted-foreground space-y-1">
                    <p className="font-medium text-foreground">How to sign in Word:</p>
                    <p>1. Open the downloaded .docx in Microsoft Word</p>
                    <p>2. Right-click the signature line → <strong>Sign</strong></p>
                    <p>3. The Commitment Type and Purpose are pre-filled</p>
                    <p>4. Click <strong>Change...</strong> to select your certificate (install it first via Key Vault → Export for Word)</p>
                    <p>5. Click <strong>Sign</strong> — Word embeds the XAdES-compatible signature</p>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => { setWordDocxResult(null); }}>Generate Another</Button>
                    <Button
                      onClick={() => downloadWordDoc(wordDocxResult, `${wordSigForm.documentTitle || "signature-document"}.docx`)}
                      className="bg-blue-600 hover:bg-blue-700 text-white">
                      <Download className="w-4 h-4 mr-2" />
                      Download .docx
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Signing History Panel ────────────────────────────────────────────────────
function SigningHistoryPanel() {
  const { data: history, isLoading } = trpc.staffSigning.getHistory.useQuery();

  if (isLoading) return (
    <Card>
      <CardContent className="py-8 text-center">
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
      </CardContent>
    </Card>
  );

  if (!history?.length) return (
    <Card>
      <CardContent className="py-12 text-center">
        <FileText className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
        <p className="text-muted-foreground">No signed documents yet</p>
        <p className="text-sm text-muted-foreground mt-1">Sign a document to see it here</p>
      </CardContent>
    </Card>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Signing History</CardTitle>
        <CardDescription>{history.length} signed documents</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {history.map((doc: any) => (
            <div key={doc.id} className="flex items-center justify-between p-3 rounded-lg border border-border hover:bg-accent/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate">{doc.originalName ?? doc.filename}</p>
                  <p className="text-xs text-muted-foreground">
                    {doc.signerSubject} · {doc.signingTime ? new Date(doc.signingTime).toLocaleString() : "—"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {doc.signatureFormat && (
                  <Badge variant="outline" className={`text-xs ${STANDARD_COLORS[doc.signatureFormat] ?? ""}`}>
                    {doc.signatureFormat}
                  </Badge>
                )}
                {doc.documentType && (
                  <Badge variant="outline" className="text-xs">{doc.documentType}</Badge>
                )}
                {doc.fileUrl && (
                  <a href={doc.fileUrl} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0">
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
