/**
 * Document Signing Workflow
 * ==========================
 * A 6-step guided wizard for applying a digital signature to a document.
 *
 * Steps:
 *   1. Upload Document       â€” drag-and-drop, preview, hash preview
 *   2. Select Signing Key    â€” Staff certificate, self upload, or Key Vault
 *   3. Choose Format         â€” PAdES / CAdES / XAdES / JAdES with explainer
 *   4. Signature Parameters  â€” reason, location, contact, policy OID, algorithm
 *   5. Sign & Download       â€” progress, signed file download
 *   6. Submit for Approval   â€” optional blockchain / audit submission
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "@/components/HelpSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Upload, FileText, Award, Settings, PenTool, CheckCircle2,
  ChevronRight, ChevronLeft, Shield, Lock, Clock, Hash,
  AlertTriangle, Info, Download, Eye, Cpu, Globe, Code,
  FileCheck, Key, RefreshCw, FileSpreadsheet, Send, Users,
} from "lucide-react";
import AppLayout from "@/components/AppLayout";

// â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

type SignatureFormat = "PAdES" | "CAdES" | "XAdES" | "JAdES" | "OOXML";
type SignatureLevel = "B" | "B-T" | "B-LT" | "B-LTA";
type HashAlgorithm = "SHA-256" | "SHA-384" | "SHA-512" | "SHA3-256";

interface StepState {
  // Step 1
  file: File | null;
  fileHash: string;
  // Step 2
  certFile: File | null;
  certPassword: string;
  useVaultKey: boolean;
  vaultKeyId: string;
  vaultKeyName: string;
  useStaffCert: boolean;
  staffCertId: string;
  staffCertName: string;
  staffCertHasPrivateKey: boolean;
  staffDepartment: string;
  // Step 3
  format: SignatureFormat;
  level: SignatureLevel;
  // Step 4
  reason: string;
  location: string;
  contact: string;
  policyOid: string;
  algorithm: HashAlgorithm;
  // Step 5
  signedFileUrl: string;
  signedFileName: string;
  signatureId: string;
  documentId: number | null;
  documentHash: string;
  signerSubject: string;
  signerEmail: string;
  signerIssuer: string;
  signingTime: Date | null;
  privateKeyPem?: string;
  privateKeyFileName?: string;
  // RFC 3161 timestamp metadata
  tsaEmbedded: boolean;
  tsaName: string | null;
  tsaUrl: string | null;
  tsaGenTime: Date | null;
  tsaTokenSize: number | null;
  // Step 6
  submitToAudit: boolean;
  auditSubmitted: boolean;
  sendToUserId?: number | null;
  sendToUserName?: string | null;
  sendToDepartment?: string | null;
}

// â”€â”€â”€ Step definitions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const STEPS = [
  { id: 1, label: "Upload Document", icon: Upload, color: "text-blue-400" },
  { id: 2, label: "Select Certificate", icon: Key, color: "text-purple-400" },
  { id: 3, label: "Choose Format", icon: Cpu, color: "text-cyan-400" },
  { id: 4, label: "Parameters", icon: Settings, color: "text-yellow-400" },
  { id: 5, label: "Sign & Download", icon: PenTool, color: "text-green-400" },
  { id: 6, label: "Submit", icon: CheckCircle2, color: "text-emerald-400" },
];

const FORMAT_INFO: Record<SignatureFormat, { desc: string; use: string; standard: string; color: string }> = {
  OOXML: {
    desc: "Office Open XML Digital Signatures â€” embeds the signature natively inside .docx, .xlsx, or .pptx files without any PDF conversion.",
    use: "Word documents, Excel spreadsheets, PowerPoint presentations â€” any Office Open XML file.",
    standard: "ECMA-376 Part 2 / ISO/IEC 29500-2",
    color: "border-indigo-600/50 bg-indigo-950/20",
  },
  PAdES: {
    desc: "PDF Advanced Electronic Signatures â€” embeds the signature directly inside the PDF byte range.",
    use: "Contracts, invoices, legal documents, any PDF workflow.",
    standard: "ETSI EN 319 122-1 / ISO 32000-2",
    color: "border-red-600/50 bg-red-950/20",
  },
  CAdES: {
    desc: "CMS Advanced Electronic Signatures â€” a detached or enveloping signature over any binary content.",
    use: "Software releases, binary files, EDI messages.",
    standard: "ETSI EN 319 122-1",
    color: "border-blue-600/50 bg-blue-950/20",
  },
  XAdES: {
    desc: "XML Advanced Electronic Signatures â€” signs XML documents with enveloped, enveloping, or detached transforms.",
    use: "XML invoices (e.g., UBL, EDIFACT), SOAP messages, government e-forms.",
    standard: "ETSI EN 319 132-1",
    color: "border-green-600/50 bg-green-950/20",
  },
  JAdES: {
    desc: "JSON Advanced Electronic Signatures â€” signs JSON payloads using JWS (JSON Web Signature) with AdES extensions.",
    use: "REST APIs, financial transactions, W3C Verifiable Credentials.",
    standard: "ETSI TS 119 182-1",
    color: "border-yellow-600/50 bg-yellow-950/20",
  },
};

const LEVEL_INFO: Record<SignatureLevel, { desc: string; ltv: boolean }> = {
  "B":     { desc: "Baseline â€” cryptographic signature only. No timestamp.", ltv: false },
  "B-T":   { desc: "Baseline with Timestamp â€” adds an RFC 3161 trusted timestamp.", ltv: false },
  "B-LT":  { desc: "Long-Term â€” embeds revocation data (OCSP/CRL) for offline validation.", ltv: true },
  "B-LTA": { desc: "Long-Term Archive â€” adds archive timestamp for indefinite preservation.", ltv: true },
};

// â”€â”€â”€ Step Progress Bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function StepBar({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((step, idx) => {
        const Icon = step.icon;
        const done = current > step.id;
        const active = current === step.id;
        return (
          <div key={step.id} className="flex items-center flex-1 last:flex-none">
            <div className={`flex flex-col items-center gap-1 ${active ? "opacity-100" : done ? "opacity-80" : "opacity-40"}`}>
              <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                done ? "bg-green-600 border-green-500" : active ? "bg-blue-600 border-blue-400 shadow-lg shadow-blue-500/30" : "bg-slate-800 border-slate-700"
              }`}>
                {done ? <CheckCircle2 className="w-4 h-4 text-white" /> : <Icon className={`w-4 h-4 ${active ? "text-white" : "text-slate-500"}`} />}
              </div>
              <span className={`text-[10px] font-medium hidden sm:block ${active ? "text-blue-300" : done ? "text-green-400" : "text-muted-foreground"}`}>
                {step.label}
              </span>
            </div>
            {idx < STEPS.length - 1 && (
              <div className={`flex-1 h-0.5 mx-1 mb-5 transition-all ${done ? "bg-green-600" : "bg-slate-800"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// â”€â”€â”€ Step 1: Upload Document â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Step1({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  const [dragging, setDragging] = useState(false);

  const handleFile = useCallback(async (file: File) => {
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    const hashHex = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, "0")).join("");
    const ext = file.name.toLowerCase().split(".").pop() || "";
    const autoFormat: SignatureFormat =
      ["docx", "xlsx", "pptx"].includes(ext) ? "OOXML" :
      ext === "pdf" ? "PAdES" :
      ext === "xml" ? "XAdES" :
      ["json"].includes(ext) ? "JAdES" : "CAdES";
    setState({ file, fileHash: hashHex, format: autoFormat });
  }, [setState]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, [handleFile]);

  return (
    <HelpNode
      id="SIGN-STEP1"
      title="Step 1: Upload Document"
      description="Upload the document you want to sign. The platform computes a SHA-256 hash of the file locally in your browser â€” the raw file bytes are never sent to the server until you proceed to signing. Any file type is accepted; PDF/XML/JSON/OOXML auto-map to their native formats, everything else defaults to CAdES."
      category="signature"
      standard="ETSI EN 319 102-1 Â§ 5.1"
    >
      <div className="space-y-4">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`border-2 border-dashed rounded-xl p-10 text-center transition-all cursor-pointer ${
            dragging ? "border-blue-500 bg-blue-950/30" : state.file ? "border-green-600 bg-green-950/20" : "border-slate-700 hover:border-slate-500 bg-slate-900/50"
          }`}
          onClick={() => document.getElementById("sign-file-input")?.click()}
        >
          <input
            id="sign-file-input"
            type="file"
            className="hidden"
            accept="*/*"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
          {state.file ? (
            <div className="flex flex-col items-center gap-3">
              <FileCheck className="w-12 h-12 text-green-400" />
              <p className="text-green-300 font-semibold">{state.file.name}</p>
              <p className="text-slate-500 text-sm">{(state.file.size / 1024).toFixed(1)} KB Â· Click to replace</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <Upload className="w-12 h-12 text-muted-foreground" />
              <p className="text-slate-300 font-medium">Drag & drop your document here</p>
              <p className="text-slate-500 text-sm">
                Supported: PDF, XML, JSON, DOCX/XLSX/PPTX, CAD (DWG/DXF/STEP/IGES), Photoshop (PSD/PSB),
                and code files (JS/TS/PY/JAVA/C/CPP/CS/GO/RS/PHP/RB/SQL/YML). Others default to CAdES.
              </p>
              <Button variant="outline" size="sm" className="border-slate-600 text-slate-300 mt-2">
                Browse Files
              </Button>
            </div>
          )}
        </div>

        {/* â”€â”€ Sample Templates â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {!state.file && (
          <div className="border border-slate-700 rounded-xl p-4 bg-slate-900/40">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3 flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-blue-400" /> Sample Templates â€” Download &amp; Try
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  label: "PDF Document",
                  ext: "PDF",
                  icon: FileText,
                  color: "text-red-400",
                  bg: "bg-red-950/20 border-red-800/40 hover:border-red-600/60",
                  url: "https://d2xsxph8kpxj0f.cloudfront.net/310419663029699435/3xkmiFapbGuEjPV8Jn9TaS/sample-document_2ea40f8f.pdf",
                  filename: "sample-document.pdf",
                },
                {
                  label: "Word Document",
                  ext: "DOCX",
                  icon: FileText,
                  color: "text-blue-400",
                  bg: "bg-blue-950/20 border-blue-800/40 hover:border-blue-600/60",
                  url: "https://d2xsxph8kpxj0f.cloudfront.net/310419663029699435/3xkmiFapbGuEjPV8Jn9TaS/sample-document_6741923a.docx",
                  filename: "sample-document.docx",
                },
                {
                  label: "Excel Spreadsheet",
                  ext: "XLSX",
                  icon: FileSpreadsheet,
                  color: "text-green-400",
                  bg: "bg-green-950/20 border-green-800/40 hover:border-green-600/60",
                  url: "https://d2xsxph8kpxj0f.cloudfront.net/310419663029699435/3xkmiFapbGuEjPV8Jn9TaS/sample-spreadsheet_68230864.xlsx",
                  filename: "sample-spreadsheet.xlsx",
                },
                {
                  label: "PowerPoint",
                  ext: "PPTX",
                  icon: FileText,
                  color: "text-orange-400",
                  bg: "bg-orange-950/20 border-orange-800/40 hover:border-orange-600/60",
                  url: "https://d2xsxph8kpxj0f.cloudfront.net/310419663029699435/3xkmiFapbGuEjPV8Jn9TaS/sample-presentation_3a7537a5.pptx",
                  filename: "sample-presentation.pptx",
                },
              ].map(({ label, ext, icon: Icon, color, bg, url, filename }) => (
                <a
                  key={ext}
                  href={url}
                  download={filename}
                  className={`flex flex-col items-center gap-2 p-3 rounded-lg border transition-all cursor-pointer ${bg}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon className={`w-7 h-7 ${color}`} />
                  <span className="text-xs font-semibold text-slate-300">{label}</span>
                  <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${color} bg-slate-800`}>{ext}</span>
                </a>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-2">Download a template, then drag it into the upload area above to test signing.</p>
          </div>
        )}

        {state.file && state.fileHash && (
          <div className="bg-slate-900 border border-slate-700 rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs text-slate-400 font-medium uppercase tracking-wide">
              <Hash className="w-3.5 h-3.5 text-blue-400" /> Document Integrity Hash
            </div>
            <div className="font-mono text-xs text-green-300 break-all bg-slate-800 rounded px-3 py-2">
              SHA-256: {state.fileHash}
            </div>
            <p className="text-xs text-muted-foreground">
              This hash is computed locally. It will be embedded in the signature to cryptographically bind the signature to this exact document content.
            </p>
          </div>
        )}
      </div>
    </HelpNode>
  );
}

// â”€â”€â”€ Step 2: Select Certificate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Step2({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  const { data: vaultKeys, isLoading: vaultLoading } = trpc.vault.list.useQuery(
    { keyType: "RSA_PRIVATE", status: "active", limit: 100 },
  );
  const { data: staffSigners, isLoading: staffLoading, error: staffError } = trpc.staffSigning.getSigners.useQuery();
  const selectedStaff = (staffSigners ?? []).find((s: any) => String(s.id) === state.staffCertId);

  const normaliseDept = (d: string | null | undefined) => (d ?? "Unassigned").trim() || "Unassigned";
  const departments = Array.from(new Set((staffSigners ?? []).map((s: any) => normaliseDept(s.department)))).sort((a, b) => a.localeCompare(b));
  const activeDept = state.staffDepartment || (departments[0] ?? "");
  const staffInDept = activeDept
    ? (staffSigners ?? []).filter((s: any) => normaliseDept(s.department) === activeDept)
    : (staffSigners ?? []);

  const parseDn = (dn?: string | null) => {
    if (!dn) return {};
    const trimmed = dn.trim();
    if (trimmed.startsWith("{")) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, string>;
        return obj;
      } catch {
        return {};
      }
    }
    const parts: Record<string, string> = {};
    trimmed.split(",").forEach((chunk) => {
      const [k, ...rest] = chunk.split("=");
      if (!k || rest.length === 0) return;
      parts[k.trim()] = rest.join("=").trim();
    });
    return parts;
  };

  const subjectDn = parseDn((selectedStaff as any)?.subjectDN);
  const issuerDn = parseDn((selectedStaff as any)?.issuerDN);

  useEffect(() => {
    if (!state.useStaffCert) return;
    if (!state.staffDepartment) {
      if (departments.length) {
        setState({ staffDepartment: departments[0] });
      }
      return;
    }
    if (state.staffCertId) return;
    const first = staffInDept.find((s: any) => s.hasPrivateKey) ?? staffInDept[0];
    if (first) {
      setState({ staffCertId: String(first.id), staffCertName: first.staffName, staffCertHasPrivateKey: !!first.hasPrivateKey });
    }
  }, [state.useStaffCert, state.staffCertId, state.staffDepartment, staffInDept, departments, setState]);

  return (
    <HelpNode
      id="SIGN-STEP2"
      title="Step 2: Select Signing Key"
      description="Choose a Staff Certificate (self-signed from this platform), upload a PKCS#12 (.p12/.pfx), or select a Key Vault key for server-side signing."
      category="certificate"
      standard="RFC 7292 (PKCS#12) Â· X.509 ITU-T"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Self certificate */}
          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${!state.useVaultKey && !state.useStaffCert ? "border-blue-500 bg-blue-950/20" : "border-slate-700 hover:border-slate-600 bg-slate-900/50"}`}
            onClick={() => setState({ useVaultKey: false, useStaffCert: false, vaultKeyId: "", vaultKeyName: "", staffCertId: "", staffCertName: "", staffCertHasPrivateKey: false, staffDepartment: "" })}
          >
            <div className="flex items-center gap-3 mb-3">
              <Key className="w-6 h-6 text-blue-400" />
              <div>
                <p className="text-sm font-semibold text-slate-200">Self Certificate</p>
                <p className="text-xs text-slate-500">Upload your .p12 / .pfx</p>
              </div>
            </div>
            {!state.useVaultKey && !state.useStaffCert && (
              <div className="space-y-3 mt-4">
                <div>
                  <Label className="text-xs text-slate-400">Certificate file (.p12 / .pfx)</Label>
                  <Input
                    type="file"
                    accept=".p12,.pfx,.pem"
                    className="mt-1 bg-slate-800 border-slate-700 text-slate-300 text-xs"
                    onChange={(e) => setState({ certFile: e.target.files?.[0] ?? null })}
                  />
                  {state.certFile && (
                    <p className="text-xs text-green-400 mt-1">âœ“ {state.certFile.name}</p>
                  )}
                </div>
                <div>
                  <Label className="text-xs text-slate-400">Certificate password</Label>
                  <Input
                    type="password"
                    placeholder="Enter PKCS#12 password"
                    className="mt-1 bg-slate-800 border-slate-700 text-slate-300"
                    value={state.certPassword}
                    onChange={(e) => setState({ certPassword: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Staff certificate */}
          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${state.useStaffCert ? "border-emerald-500 bg-emerald-950/20" : "border-slate-700 hover:border-slate-600 bg-slate-900/50"}`}
            onClick={() => setState({ useStaffCert: true, useVaultKey: false, certFile: null, certPassword: "", vaultKeyId: "", vaultKeyName: "", staffCertHasPrivateKey: false })}
          >
            <div className="flex items-center gap-3 mb-3">
              <Users className="w-6 h-6 text-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-slate-200">Staff Certificate</p>
                <p className="text-xs text-slate-500">Self-signed from this platform</p>
              </div>
            </div>
            {state.useStaffCert && (
              <div className="mt-3">
                {staffLoading ? (
                  <div className="text-xs text-slate-400">Loading staff certificates...</div>
                ) : staffError ? (
                  <div className="text-xs text-rose-300">
                    Failed to load staff certificates. Please refresh or check the server logs.
                  </div>
                ) : !staffSigners?.length ? (
                  <div className="text-xs text-slate-400 space-y-2">
                    <div>No active staff certificates found.</div>
                    <a href="/staff-certificates" className="inline-block text-xs text-emerald-300 hover:text-emerald-200 underline">
                      Issue a self-signed staff certificate
                    </a>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-[1fr,1.2fr] gap-4">
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-400">STEP 1 — DEPARTMENT</Label>
                        <select
                          value={activeDept}
                          onChange={(e) => setState({ staffDepartment: e.target.value, staffCertId: "", staffCertName: "", staffCertHasPrivateKey: false })}
                          className="w-full h-9 text-xs rounded-md border border-slate-700 bg-slate-900 text-slate-200 px-2"
                        >
                          {departments.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-400">STEP 2 — STAFF MEMBER</Label>
                        <select
                          value={state.staffCertId}
                          onChange={(e) => {
                            const id = e.target.value;
                            const s = staffInDept.find((x: any) => String(x.id) === id);
                            setState({
                              staffCertId: id,
                              staffCertName: s?.staffName ?? "",
                              staffCertHasPrivateKey: !!s?.hasPrivateKey,
                            });
                          }}
                          className="w-full h-9 text-xs rounded-md border border-slate-700 bg-slate-900 text-slate-200 px-2"
                        >
                          <option value="">Select staff member...</option>
                          {staffInDept.map((s: any) => (
                            <option key={s.id} value={String(s.id)}>
                              {s.staffName}{s.staffRole ? ` — ${s.staffRole}` : ""}{s.hasPrivateKey ? "" : " (no private key)"}
                            </option>
                          ))}
                        </select>
                        {selectedStaff && !selectedStaff.hasPrivateKey && (
                          <div className="text-[11px] text-amber-400">Private key missing — view only.</div>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-800/60 border border-slate-700 rounded-lg p-3 text-[11px] text-slate-400">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-slate-200">Certificate Details</span>
                        {selectedStaff?.status === "active" && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/40 text-emerald-300 border border-emerald-700/40">Active</span>
                        )}
                      </div>
                      {selectedStaff ? (
                        <div className="grid grid-cols-2 gap-2">
                          <div><span className="text-slate-500">Common Name (CN):</span> {subjectDn.CN || selectedStaff.staffName}</div>
                          <div><span className="text-slate-500">Email:</span> {subjectDn.E || subjectDn.emailAddress || selectedStaff.staffEmail}</div>
                          <div><span className="text-slate-500">Organisation (O):</span> {subjectDn.O || "—"}</div>
                          <div><span className="text-slate-500">Org Unit (OU):</span> {subjectDn.OU || selectedStaff.department || "—"}</div>
                          <div><span className="text-slate-500">Country (C):</span> {subjectDn.C || "—"}</div>
                          <div><span className="text-slate-500">State (ST):</span> {subjectDn.ST || "—"}</div>
                          <div><span className="text-slate-500">Location (L):</span> {subjectDn.L || "—"}</div>
                          <div><span className="text-slate-500">Issuer (CA):</span> {issuerDn.CN || issuerDn.commonName || (selectedStaff.certSource === "external" ? (selectedStaff.externalProvider ?? "External CA") : "Internal CA")}</div>
                          <div><span className="text-slate-500">Issuer Org:</span> {issuerDn.O || issuerDn.organization || (selectedStaff.externalProvider ?? "Internal CA")}</div>
                          <div><span className="text-slate-500">Serial Number:</span> {(selectedStaff as any).serialNumber ?? "—"}</div>
                          <div><span className="text-slate-500">Algorithm:</span> {(selectedStaff as any).keyAlgorithm ?? "—"}</div>
                          <div><span className="text-slate-500">Valid From:</span> {(selectedStaff as any).notBefore ? new Date((selectedStaff as any).notBefore).toLocaleDateString() : "—"}</div>
                          <div><span className="text-slate-500">Valid Until:</span> {selectedStaff.notAfter ? new Date(selectedStaff.notAfter).toLocaleDateString() : "—"}</div>
                          <div className="col-span-2"><span className="text-slate-500">SHA-256 Fingerprint:</span> {(selectedStaff as any).fingerprint ?? "—"}</div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500">Select a staff member to view details.</div>
                      )}
                      {selectedStaff && !selectedStaff.hasPrivateKey && (
                        <div className="mt-2 text-[11px] text-amber-400">This certificate has no private key, so it cannot be used to sign.</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Use Key Vault */}
          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${state.useVaultKey ? "border-indigo-500 bg-indigo-950/20" : "border-slate-700 hover:border-slate-600 bg-slate-900/50"}`}
            onClick={() => setState({ useVaultKey: true, useStaffCert: false, staffCertId: "", staffCertName: "", staffCertHasPrivateKey: false, staffDepartment: "", certFile: null, certPassword: "" })}
          >
            <div className="flex items-center gap-3 mb-3">
              <Lock className="w-6 h-6 text-indigo-400" />
              <div>
                <p className="text-sm font-semibold text-slate-200">Key Vault</p>
                <p className="text-xs text-slate-500">Select a vault key</p>
              </div>
            </div>
            {state.useVaultKey && (
              <div className="space-y-2 mt-3">
                {vaultLoading ? (
                  <div className="text-xs text-slate-400">Loading vault keys...</div>
                ) : !vaultKeys?.entries?.length ? (
                  <div className="text-xs text-slate-400">No RSA private keys found in Vault.</div>
                ) : (
                  <div className="space-y-2">
                    {vaultKeys.entries.map((k: { id: number; keyName: string; algorithm: string; keySize?: number }) => (
                      <button
                        key={k.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setState({ vaultKeyId: String(k.id), vaultKeyName: k.keyName });
                        }}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition-all ${
                          state.vaultKeyId === String(k.id) ? "border-indigo-500 bg-indigo-950/30 text-indigo-200" : "border-slate-700 text-slate-400 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{k.keyName}</span>
                          <span className="text-[10px] text-slate-500">{k.algorithm}{k.keySize ? ` Â· ${k.keySize}b` : ""}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 flex gap-2 text-xs text-slate-400">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>Staff Certificates are self-signed and stored server-side for internal workflows. For PKCS#12 uploads, your private key is used only during signing and is not stored on the server. For Key Vault signing, the key remains in the Vault and is used server-side.</span>
        </div>
      </div>
    </HelpNode>
  );
}

// â”€â”€â”€ Step 3: Choose Format â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Step3({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  return (
    <HelpNode
      id="SIGN-STEP3"
      title="Step 3: Choose Signature Format"
      description="Select the AdES (Advanced Electronic Signature) format appropriate for your document type and use case. Each format is standardized by ETSI and recognized under eIDAS 2.0. The format determines how the signature is embedded in or attached to the document."
      category="signature"
      standard="ETSI EN 319 102-1 Â· eIDAS 2.0 Art. 26"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(Object.keys(FORMAT_INFO) as SignatureFormat[]).map((fmt) => {
            const info = FORMAT_INFO[fmt];
            const active = state.format === fmt;
            return (
              <div
                key={fmt}
                className={`border-2 rounded-xl p-4 cursor-pointer transition-all ${active ? info.color + " border-opacity-100" : "border-slate-700 bg-slate-900/50 hover:border-slate-600"}`}
                onClick={() => setState({ format: fmt })}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-100">{fmt}</span>
                  {active && <Badge className="bg-blue-600 text-white text-xs">Selected</Badge>}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed mb-2">{info.desc}</p>
                <div className="space-y-1">
                  <div className="flex gap-1.5 text-xs text-slate-500">
                    <Eye className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>{info.use}</span>
                  </div>
                  <div className="flex gap-1.5 text-xs text-muted-foreground">
                    <Code className="w-3 h-3 shrink-0 mt-0.5" />
                    <span className="font-mono">{info.standard}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Signature Level */}
        <div className="space-y-2">
          <Label className="text-sm text-slate-300 font-medium">Signature Level (ETSI AdES Profile)</Label>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {(Object.keys(LEVEL_INFO) as SignatureLevel[]).map((lvl) => {
              const info = LEVEL_INFO[lvl];
              const active = state.level === lvl;
              return (
                <div
                  key={lvl}
                  className={`border rounded-lg p-3 cursor-pointer transition-all text-center ${active ? "border-blue-500 bg-blue-950/30" : "border-slate-700 bg-slate-900/50 hover:border-slate-600"}`}
                  onClick={() => setState({ level: lvl })}
                >
                  <div className="font-mono text-sm font-bold text-slate-200 mb-1">{lvl}</div>
                  <div className="text-xs text-slate-500 leading-tight">{info.desc.split(" â€” ")[0]}</div>
                  {info.ltv && (
                    <div className="mt-1.5">
                      <Badge className="text-[10px] bg-green-900/50 text-green-300 border border-green-700">LTV</Badge>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{LEVEL_INFO[state.level].desc}</p>
        </div>
      </div>
    </HelpNode>
  );
}

// â”€â”€â”€ Step 4: Signature Parameters â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Step4({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  return (
    <HelpNode
      id="SIGN-STEP4"
      title="Step 4: Signature Parameters"
      description="Configure metadata embedded in the signature. These fields are optional but recommended for legal and compliance purposes. The reason, location, and contact fields are visible in PDF signature panels. The policy OID references a formal signature policy document per ETSI TS 119 172."
      category="signature"
      standard="ETSI TS 119 172 (Signature Policies) Â· RFC 3161 (Timestamps)"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Signing Reason</Label>
            <Input
              placeholder="e.g., Approved for payment, Reviewed and accepted"
              className="bg-slate-800 border-slate-700 text-slate-200"
              value={state.reason}
              onChange={(e) => setState({ reason: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Describes why the document is being signed.</p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Signing Location</Label>
            <Input
              placeholder="e.g., London, UK"
              className="bg-slate-800 border-slate-700 text-slate-200"
              value={state.location}
              onChange={(e) => setState({ location: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Geographic location where the signature was applied.</p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Contact Information</Label>
            <Input
              placeholder="e.g., signer@company.com"
              className="bg-slate-800 border-slate-700 text-slate-200"
              value={state.contact}
              onChange={(e) => setState({ contact: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Email or phone of the signer for verification purposes.</p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Signature Policy OID <span className="text-muted-foreground">(optional)</span></Label>
            <Input
              placeholder="e.g., 1.3.6.1.4.1.12345.1.1"
              className="bg-slate-800 border-slate-700 text-slate-200 font-mono text-sm"
              value={state.policyOid}
              onChange={(e) => setState({ policyOid: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">OID referencing a formal signature policy per ETSI TS 119 172.</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-slate-400">Hash Algorithm</Label>
          <div className="flex gap-2 flex-wrap">
            {(["SHA-256", "SHA-384", "SHA-512", "SHA3-256"] as HashAlgorithm[]).map((alg) => (
              <button
                key={alg}
                onClick={() => setState({ algorithm: alg })}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium border transition-all ${
                  state.algorithm === alg
                    ? "bg-blue-600 border-blue-500 text-white"
                    : "bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-500"
                }`}
              >
                {alg}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            SHA-256 is the minimum recommended by ETSI. SHA3-256 provides post-quantum resistance per NIST SP 800-208.
          </p>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 flex gap-2 text-xs text-slate-400">
          <Clock className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>
            If you selected level B-T or higher, an RFC 3161 timestamp token will be automatically requested from a trusted TSA (Time Stamp Authority) and embedded in the signature.
          </span>
        </div>
      </div>
    </HelpNode>
  );
}

// â”€â”€â”€ Step 5: Sign & Download â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Step5({
  state, setState, onSign,
}: {
  state: StepState;
  setState: (s: Partial<StepState>) => void;
  onSign: () => void;
}) {
  return (
    <HelpNode
      id="SIGN-STEP5"
      title="Step 5: Sign & Download"
      description="The platform applies the digital signature to your document using the selected certificate and parameters. For PAdES, the signature is embedded in the PDF byte range. For CAdES/XAdES/JAdES, a detached or enveloping signature container is created. The signed file is returned for download."
      category="signature"
      standard="ETSI EN 319 122-1 Â· ISO 32000-2 (PAdES)"
    >
      <div className="space-y-6">
        {/* Summary */}
        <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-400" /> Signing Summary
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { label: "Document", value: state.file?.name ?? "â€”" },
              { label: "Format", value: `${state.format} (${state.level})` },
              { label: "Algorithm", value: state.algorithm },
              {
                label: "Certificate",
                value: state.useStaffCert
                  ? `Staff: ${state.staffCertName || "Selected Staff"}`
                  : state.useVaultKey
                    ? `Key Vault: ${state.vaultKeyName || "Selected Key"}`
                    : state.certFile?.name ?? "â€”",
              },
              { label: "Reason", value: state.reason || "Not specified" },
              { label: "Location", value: state.location || "Not specified" },
            ].map(({ label, value }) => (
              <div key={label}>
                <span className="text-slate-500">{label}: </span>
                <span className="text-slate-300">{value}</span>
              </div>
            ))}
          </div>
        </div>

        {state.signedFileUrl ? (
          <div className="space-y-4">
            <div className="bg-green-950/30 border border-green-700 rounded-xl p-5 flex items-center gap-4">
              <CheckCircle2 className="w-10 h-10 text-green-400 shrink-0" />
              <div>
                <p className="text-green-300 font-semibold">Document Signed Successfully</p>
                <p className="text-green-600 text-xs mt-0.5">Signature ID: {state.signatureId}</p>
              </div>
            </div>
            <a href={state.signedFileUrl} download={state.signedFileName}>
              <Button className="w-full bg-green-600 hover:bg-green-700 text-white gap-2">
                <Download className="w-4 h-4" /> Download Signed Document ({state.signedFileName})
              </Button>
            </a>
            {/* RFC 3161 Timestamp Badge */}
            {state.tsaEmbedded && state.tsaName ? (
              <div className="bg-blue-950/40 border border-blue-700/50 rounded-lg p-3 text-xs space-y-1">
                <p className="text-blue-300 font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  RFC 3161 Trusted Timestamp Embedded â€” PAdES-B-T
                </p>
                <div className="grid grid-cols-2 gap-1 mt-1">
                  <span className="text-slate-500">TSA:</span><span className="text-slate-300">{state.tsaName}</span>
                  {state.tsaGenTime && (<><span className="text-slate-500">Time:</span><span className="text-slate-300">{new Date(state.tsaGenTime).toLocaleString()}</span></>)}
                  {state.tsaTokenSize && (<><span className="text-slate-500">Token size:</span><span className="text-slate-300">{state.tsaTokenSize.toLocaleString()} bytes</span></>)}
                  {state.tsaUrl && (<><span className="text-slate-500">TSA URL:</span><span className="text-blue-400 break-all text-[10px]">{state.tsaUrl}</span></>)}
                </div>
              </div>
            ) : (state.level === "B-T" || state.level === "B-LT" || state.level === "B-LTA") ? (
              <div className="bg-yellow-950/30 border border-yellow-700/50 rounded-lg p-3 text-xs">
                <p className="text-yellow-400 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> TSA server was unavailable â€” signature saved as PAdES-B. Retry to attempt PAdES-B-T.</p>
              </div>
            ) : null}
          </div>
        ) : (
          <Button
            className="w-full bg-blue-600 hover:bg-blue-700 text-white gap-2 py-6 text-base"
            onClick={onSign}
          >
            <PenTool className="w-5 h-5" />
            Apply Digital Signature
          </Button>
        )}
      </div>
    </HelpNode>
  );
}

// â”€â”€â”€ Step 6: Submit â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Step6({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  const [sendOpen, setSendOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState<string>("All Departments");
  const { data: directoryUsers, isLoading } = trpc.directory.users.useQuery();
  const exportPfxMutation = trpc.wordExport.exportForWord.useMutation();
  const submitAuditMutation = trpc.signing.submitAuditTrail.useMutation({
    onSuccess: (res) => {
      if (res.alreadySubmitted) {
        toast.info("Already submitted to audit trail.");
      } else {
        toast.success("Submitted to audit trail.");
      }
      setState({ auditSubmitted: true, submitToAudit: true });
    },
    onError: (err: { message: string }) => {
      toast.error(`Audit submission failed: ${err.message}`);
    },
  });

  const filteredUsers = (directoryUsers ?? []).filter((u) => {
    const query = search.trim().toLowerCase();
    const department = (u.department ?? "Unassigned").trim() || "Unassigned";
    if (deptFilter !== "All Departments" && department !== deptFilter) return false;
    if (!query) return true;
    return [
      u.name,
      u.email,
      u.employeeId,
      u.designation,
      u.roleName,
      department,
    ].some((v) => (v ?? "").toLowerCase().includes(query));
  });

  const departments = Array.from(
    new Set((directoryUsers ?? []).map((u) => (u.department ?? "Unassigned").trim() || "Unassigned"))
  ).sort((a, b) => a.localeCompare(b));

  const grouped = filteredUsers.reduce<Record<string, typeof filteredUsers>>((acc, user) => {
    const dept = (user.department ?? "Unassigned").trim() || "Unassigned";
    if (!acc[dept]) acc[dept] = [];
    acc[dept].push(user);
    return acc;
  }, {});

  const triggerDownload = () => {
    if (!state.signedFileUrl) return;
    const a = document.createElement('a');
    a.href = state.signedFileUrl;
    a.download = state.signedFileName || 'signed-document';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };
  const triggerPrivateKeyDownload = () => {
    if (!state.privateKeyPem) return;
    const blob = new Blob([state.privateKeyPem], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = state.privateKeyFileName || "private-key.pem";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
  const downloadBase64 = (b64: string, filename: string, mime: string) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
  const triggerP12Download = async () => {
    try {
      if (state.useVaultKey) {
        if (!state.vaultKeyId) {
          toast.error("Please select a Key Vault key first.");
          return;
        }
        const pwd = window.prompt("Enter a password for the .p12/.pfx file (min 4 chars):");
        if (!pwd || pwd.trim().length < 4) {
          toast.error("A password with at least 4 characters is required.");
          return;
        }
        const friendlyName = state.vaultKeyName || "vault-key";
        const res = await exportPfxMutation.mutateAsync({
          vaultKeyId: Number(state.vaultKeyId),
          pfxPassword: pwd.trim(),
          friendlyName,
        });
        downloadBase64(res.pfxBase64, res.pfxFileName, "application/x-pkcs12");
        toast.success(`Download started: ${res.pfxFileName}`);
        return;
      }
      if (state.certFile) {
        const url = URL.createObjectURL(state.certFile);
        const a = document.createElement("a");
        a.href = url;
        a.download = state.certFile.name || "certificate.p12";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success(`Download started: ${state.certFile.name}`);
        return;
      }
      toast.error("No certificate available to download.");
    } catch (err: unknown) {
      toast.error((err as Error).message || "Failed to export .p12/.pfx file.");
    }
  };
  const canDownloadP12 = state.useVaultKey ? !!state.vaultKeyId : !!state.certFile;
  const handleSubmitAudit = () => {
    if (state.auditSubmitted || submitAuditMutation.isPending) return;
    if (!state.documentId) {
      toast.error("No signed document to submit. Please sign the document first.");
      return;
    }
    submitAuditMutation.mutate({
      documentId: state.documentId,
      signatureId: state.signatureId || undefined,
      documentHash: state.documentHash || undefined,
      format: state.format,
      level: state.level,
      algorithm: state.algorithm,
      signerSubject: state.signerSubject || undefined,
      signerEmail: state.signerEmail || undefined,
      signerIssuer: state.signerIssuer || undefined,
      signingTime: state.signingTime ?? undefined,
    });
  };
  return (
    <HelpNode
      id="SIGN-STEP6"
      title="Step 6: Submit for Audit"
      description="Optionally submit the signed document to the platform's audit trail and validation queue. This creates an immutable audit log entry and makes the document available for validation workflows. The document hash and signature metadata are recorded â€” the file itself is stored in S3."
      category="compliance"
      standard="ETSI EN 319 102-1 Â§ 5.6 (Audit Trail)"
    >
      <div className="space-y-5">
        <div className="bg-green-950/30 border border-green-700 rounded-xl p-5 flex items-center gap-4">
          <CheckCircle2 className="w-10 h-10 text-green-400 shrink-0" />
          <div>
            <p className="text-green-300 font-semibold text-lg">Signing Complete!</p>
            <p className="text-green-600 text-sm mt-0.5">
              Your document has been digitally signed with a {state.format}-{state.level} signature.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${state.submitToAudit ? "border-blue-500 bg-blue-950/20" : "border-slate-700 bg-slate-900/50 hover:border-slate-600"}`}
            onClick={() => { setState({ submitToAudit: true }); handleSubmitAudit(); }}
          >
            <Shield className="w-6 h-6 text-blue-400 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Submit to Audit Trail</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Record this signing event in the immutable audit log with timestamp, signer identity, document hash, and signature metadata.
            </p>
            <div className="mt-3">
              <Button
                size="sm"
                className="bg-blue-600 hover:bg-blue-700"
                disabled={!state.documentId || submitAuditMutation.isPending || state.auditSubmitted}
                onClick={(e) => { e.stopPropagation(); handleSubmitAudit(); }}
              >
                {state.auditSubmitted ? "Submitted" : submitAuditMutation.isPending ? "Submittingâ€¦" : "Submit Now"}
              </Button>
            </div>
          </div>

          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${!state.submitToAudit ? "border-green-600 bg-green-950/20" : "border-slate-700 bg-slate-900/50 hover:border-slate-600"}`}
            onClick={() => { setState({ submitToAudit: false }); triggerDownload(); }}
          >
            <Download className="w-6 h-6 text-green-400 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Download Only</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Download the signed document now without recording it in the platform's audit trail.
            </p>
          </div>

          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${state.privateKeyPem ? "border-indigo-600 bg-indigo-950/20 hover:border-indigo-500" : "border-slate-700 bg-slate-900/40 opacity-60 cursor-not-allowed"}`}
            onClick={() => { if (state.privateKeyPem) triggerPrivateKeyDownload(); }}
          >
            <Key className="w-6 h-6 text-indigo-400 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Download Key (PEM)</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Download the private encryption key used for this signature.
            </p>
          </div>

          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${canDownloadP12 ? "border-amber-600 bg-amber-950/20 hover:border-amber-500" : "border-slate-700 bg-slate-900/40 opacity-60 cursor-not-allowed"}`}
            onClick={() => { if (canDownloadP12) void triggerP12Download(); }}
          >
            <Lock className="w-6 h-6 text-amber-400 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Download Key (P12)</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Download the certificate bundle used for signing (.p12/.pfx).
            </p>
          </div>

          <div
            className="border-2 rounded-xl p-5 cursor-pointer transition-all border-slate-700 bg-slate-900/50 hover:border-slate-600"
            onClick={() => setSendOpen(true)}
          >
            <Send className="w-6 h-6 text-cyan-400 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Send To</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Select a user by department and send the signed document for review or distribution.
            </p>
          </div>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 flex gap-2 text-xs text-slate-400">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>
            Submitting to the audit trail enables future validation workflows, compliance reporting, and certificate revocation monitoring for this document.
          </span>
        </div>

        {state.sendToUserId ? (
          <div className="bg-cyan-950/30 border border-cyan-700/50 rounded-lg p-3 text-xs text-cyan-200 flex items-center gap-2">
            <Users className="w-4 h-4" />
            <span>
              Send To: <span className="font-semibold">{state.sendToUserName}</span>
              {state.sendToDepartment ? ` (${state.sendToDepartment})` : ""}
            </span>
          </div>
        ) : null}

        <Dialog open={sendOpen} onOpenChange={setSendOpen}>
          <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-3xl">
            <DialogHeader>
              <DialogTitle className="text-white flex items-center gap-2">
                <Send className="h-4 w-4 text-cyan-400" />
                Send To
              </DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-1 space-y-3">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search users..."
                  className="bg-slate-800 border-slate-700 text-slate-100"
                />
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  <button
                    className={`w-full text-left text-xs px-3 py-2 rounded-lg border ${deptFilter === "All Departments" ? "border-cyan-500 bg-cyan-950/30 text-cyan-200" : "border-slate-700 text-slate-400 hover:border-slate-600"}`}
                    onClick={() => setDeptFilter("All Departments")}
                  >
                    All Departments
                  </button>
                  {departments.map((dept) => (
                    <button
                      key={dept}
                      className={`w-full text-left text-xs px-3 py-2 rounded-lg border ${deptFilter === dept ? "border-cyan-500 bg-cyan-950/30 text-cyan-200" : "border-slate-700 text-slate-400 hover:border-slate-600"}`}
                      onClick={() => setDeptFilter(dept)}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
              </div>
              <div className="md:col-span-2">
                <div className="max-h-80 overflow-y-auto space-y-4 pr-1">
                  {isLoading ? (
                    <div className="text-xs text-slate-400">Loading users...</div>
                  ) : filteredUsers.length === 0 ? (
                    <div className="text-xs text-slate-400">No users found.</div>
                  ) : (
                    Object.entries(grouped).map(([dept, users]) => (
                      <div key={dept}>
                        <div className="text-xs text-slate-400 uppercase tracking-wide mb-2">{dept}</div>
                        <div className="space-y-2">
                          {users.map((u) => (
                            <div key={u.id} className="flex items-center justify-between border border-slate-700 rounded-lg p-3 bg-slate-800/40">
                              <div className="text-xs">
                                <div className="text-slate-100 font-medium">{u.name ?? "Unknown"}</div>
                                <div className="text-slate-400">{u.email ?? "No email"}</div>
                                <div className="text-slate-500 mt-1">
                                  {u.designation ?? "Role"}{u.roleName ? ` â€¢ ${u.roleName}` : ""}{u.employeeId ? ` â€¢ ${u.employeeId}` : ""}
                                </div>
                              </div>
                              <Button
                                size="sm"
                                className="bg-cyan-600 hover:bg-cyan-700"
                                onClick={() => {
                                  setState({
                                    sendToUserId: u.id,
                                    sendToUserName: u.name ?? u.email ?? "User",
                                    sendToDepartment: dept,
                                  });
                                  toast.success(`Selected ${u.name ?? u.email ?? "user"} (${dept})`);
                                  setSendOpen(false);
                                }}
                              >
                                Select
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
            <DialogFooter className="mt-2">
              <Button variant="ghost" className="text-slate-400" onClick={() => setSendOpen(false)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </HelpNode>
  );
}

// â”€â”€â”€ Main Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const DEFAULT_STATE: StepState = {
  file: null, fileHash: "",
  certFile: null, certPassword: "",
  useVaultKey: false, vaultKeyId: "", vaultKeyName: "",
  useStaffCert: false, staffCertId: "", staffCertName: "", staffCertHasPrivateKey: false, staffDepartment: "",
  format: "PAdES", level: "B-T",
  reason: "", location: "", contact: "", policyOid: "", algorithm: "SHA-256",
  signedFileUrl: "", signedFileName: "", signatureId: "",
  documentId: null, documentHash: "", signerSubject: "", signerEmail: "", signerIssuer: "", signingTime: null,
  privateKeyPem: undefined, privateKeyFileName: undefined,
  tsaEmbedded: false, tsaName: null, tsaUrl: null, tsaGenTime: null, tsaTokenSize: null,
  submitToAudit: true,
  auditSubmitted: false,
  sendToUserId: null,
  sendToUserName: null,
  sendToDepartment: null,
};

export default function SigningWorkflow() {
  const [step, setStep] = useState(1);
  const [state, setStateRaw] = useState<StepState>(DEFAULT_STATE);
  const [signing, setSigning] = useState(false);

  const setState = (partial: Partial<StepState>) => setStateRaw((prev) => ({ ...prev, ...partial }));

  const signMutation = trpc.signing.signDocument.useMutation({
    onSuccess: (data) => {
      setState({
        signedFileUrl: data.downloadUrl,
        signedFileName: data.fileName,
        signatureId: data.signatureId,
        documentId: data.documentId ?? null,
        documentHash: data.documentHash ?? "",
        signerSubject: data.signerSubject ?? "",
        signerEmail: data.signerEmail ?? "",
        signerIssuer: data.issuer ?? "",
        signingTime: data.signingTime ? new Date(data.signingTime as unknown as string) : null,
        auditSubmitted: false,
        privateKeyPem: data.privateKeyPem ?? undefined,
        privateKeyFileName: data.privateKeyFileName ?? undefined,
        tsaEmbedded: data.tsaEmbedded ?? false,
        tsaName: data.tsaName ?? null,
        tsaUrl: data.tsaUrl ?? null,
        tsaGenTime: data.tsaGenTime ? new Date(data.tsaGenTime as unknown as string) : null,
        tsaTokenSize: data.tsaTokenSize ?? null,
      });
      setSigning(false);
      toast.success("Document signed successfully!");
    },
    onError: (err: { message: string }) => {
      setSigning(false);
      toast.error(`Signing failed: ${err.message}`);
    },
  });

  const signWithStaffMutation = trpc.staffSigning.sign.useMutation({
    onSuccess: (data) => {
      setState({
        signedFileUrl: (data as any).fileUrl ?? "",
        signedFileName: (data as any).fileName ?? "",
        signatureId: (data as any).signatureId ?? "",
        documentId: (data as any).documentId ?? null,
        documentHash: (data as any).documentHash ?? "",
        signerSubject: (data as any).signerSubject ?? "",
        signerEmail: (data as any).signerEmail ?? "",
        signerIssuer: (data as any).signerIssuer ?? "",
        signingTime: (data as any).signingTime ? new Date((data as any).signingTime) : null,
        auditSubmitted: false,
        privateKeyPem: (data as any).privateKeyPem ?? undefined,
        privateKeyFileName: (data as any).privateKeyFileName ?? undefined,
        tsaEmbedded: false,
        tsaName: null,
        tsaUrl: null,
        tsaGenTime: null,
        tsaTokenSize: null,
      });
      setSigning(false);
      toast.success("Document signed with Staff Certificate successfully!");
    },
    onError: (err: { message: string }) => {
      setSigning(false);
      toast.error(`Signing failed: ${err.message}`);
    },
  });

  const signWithVaultMutation = trpc.staffSigning.signWithVaultKey.useMutation({
    onSuccess: (data) => {
      setState({
        signedFileUrl: (data as any).fileUrl ?? "",
        signedFileName: (data as any).fileName ?? "",
        signatureId: (data as any).signatureId ?? "",
        documentId: (data as any).documentId ?? null,
        documentHash: (data as any).documentHash ?? "",
        signerSubject: (data as any).signerSubject ?? "",
        signerEmail: (data as any).signerEmail ?? "",
        signerIssuer: "",
        signingTime: (data as any).signingTime ? new Date((data as any).signingTime) : null,
        auditSubmitted: false,
        privateKeyPem: (data as any).privateKeyPem ?? undefined,
        privateKeyFileName: (data as any).privateKeyFileName ?? undefined,
        tsaEmbedded: false,
        tsaName: null,
        tsaUrl: null,
        tsaGenTime: null,
        tsaTokenSize: null,
      });
      setSigning(false);
      toast.success("Document signed with Vault key successfully!");
    },
    onError: (err: { message: string }) => {
      setSigning(false);
      toast.error(`Signing failed: ${err.message}`);
    },
  });

  const handleSign = async () => {
    if (!state.file) return;
    setSigning(true);
    const buf = await state.file.arrayBuffer();
    const arr = new Uint8Array(buf);
    const base64 = btoa(Array.from(arr, (b) => String.fromCharCode(b)).join(""));
    if (state.useStaffCert) {
      if (!state.staffCertId) {
        setSigning(false);
        toast.error("Please select a Staff Certificate");
        return;
      }
      // Do not block on cached flag; server will enforce private key presence
      const staffAlg = state.algorithm === "SHA3-256" ? "SHA-256" : state.algorithm;
      if (state.algorithm === "SHA3-256") {
        toast.warning("SHA3-256 is not supported for Staff signing — using SHA-256.");
      }
      signWithStaffMutation.mutate({
        certId: parseInt(state.staffCertId),
        fileBase64: base64,
        fileName: state.file.name,
        reason: state.reason || undefined,
        location: state.location || undefined,
        contact: state.contact || undefined,
        algorithm: staffAlg as any,
        level: state.level as any,
        includePrivateKeyPem: true,
      });
      return;
    }
    if (state.useVaultKey) {
      if (!state.vaultKeyId) {
        setSigning(false);
        toast.error("Please select a Key Vault key");
        return;
      }
      const vaultAlg = state.algorithm === "SHA3-256" ? "SHA-256" : state.algorithm;
      if (state.algorithm === "SHA3-256") {
        toast.warning("SHA3-256 is not supported for Vault signing Ã¢â‚¬â€ using SHA-256.");
      }
      signWithVaultMutation.mutate({
        vaultKeyId: parseInt(state.vaultKeyId),
        fileBase64: base64,
        fileName: state.file.name,
        reason: state.reason || undefined,
        location: state.location || undefined,
        contact: state.contact || undefined,
        algorithm: vaultAlg as any,
        level: state.level as any,
        includePrivateKeyPem: true,
      });
      return;
    }
    let certBase64 = "";
    if (state.certFile) {
      const cbuf = await state.certFile.arrayBuffer();
      const carr = new Uint8Array(cbuf);
      certBase64 = btoa(Array.from(carr, (b) => String.fromCharCode(b)).join(""));
    }
    if (!certBase64) {
      setSigning(false);
      toast.error("Please upload a PKCS#12 (.p12/.pfx) certificate to continue.");
      return;
    }
    const ext = state.file.name.split(".").pop()?.toLowerCase() || "";
    const isOoxml = ["docx", "xlsx", "pptx"].includes(ext);
    const format = state.format === "OOXML" && !isOoxml ? "CAdES" : state.format;
    if (state.format === "OOXML" && !isOoxml) {
      toast.warning("OOXML signatures require .docx/.xlsx/.pptx â€” using CAdES for this file.");
    }

    signMutation.mutate({
      fileName: state.file.name,
      fileBase64: base64,
      mimeType: state.file.type || "application/octet-stream",
      format,
      level: state.level,
      algorithm: state.algorithm,
      certBase64,
      certPassword: state.certPassword || undefined,
      reason: state.reason || undefined,
      location: state.location || undefined,
      contact: state.contact || undefined,
      policyOid: state.policyOid || undefined,
      includePrivateKeyPem: true,
    });
  };

  const canProceed = () => {
    if (step === 1) return !!state.file;
    if (step === 2) return (!!state.certFile) || (state.useVaultKey && !!state.vaultKeyId) || (state.useStaffCert && !!state.staffCertId);
    if (step === 3) return !!state.format;
    if (step === 4) return true;
    if (step === 5) return !!state.signedFileUrl;
    return true;
  };

  return (
    <AppLayout title="Document Signing Workflow">
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        <HelpNode
          id="SIGNING-WORKFLOW"
          title="Document Signing Workflow"
          description="A 6-step guided wizard for applying a PKI-based digital signature to any document. The workflow follows ETSI EN 319 102-1 AdES signing procedures and supports PAdES (PDF), CAdES (binary), XAdES (XML), and JAdES (JSON) formats."
      category="signature"
      standard="ETSI EN 319 102-1 Â· eIDAS 2.0 Art. 26 Â· NIST SP 800-89"
        >
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
              <PenTool className="w-6 h-6 text-blue-400" />
              Document Signing Workflow
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Apply a cryptographic digital signature following ETSI AdES standards
            </p>
          </div>
        </HelpNode>

        <StepBar current={step} />

        <Card className="bg-slate-900 border-slate-700">
          <CardHeader className="pb-4 border-b border-slate-800">
            <CardTitle className="text-slate-200 flex items-center gap-2 text-base">
              {(() => { const Icon = STEPS[step - 1].icon; return <Icon className={`w-5 h-5 ${STEPS[step - 1].color}`} />; })()}
              Step {step}: {STEPS[step - 1].label}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            {step === 1 && <Step1 state={state} setState={setState} />}
            {step === 2 && <Step2 state={state} setState={setState} />}
            {step === 3 && <Step3 state={state} setState={setState} />}
            {step === 4 && <Step4 state={state} setState={setState} />}
            {step === 5 && <Step5 state={state} setState={setState} onSign={handleSign} />}
            {step === 6 && <Step6 state={state} setState={setState} />}
          </CardContent>
        </Card>

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <Button
            variant="outline"
            className="border-slate-700 text-slate-300 hover:bg-slate-800"
            disabled={step === 1}
            onClick={() => setStep((s) => s - 1)}
          >
            <ChevronLeft className="w-4 h-4 mr-1" /> Back
          </Button>

          <div className="flex items-center gap-1">
            {STEPS.map((s) => (
              <div
                key={s.id}
                className={`w-2 h-2 rounded-full transition-all ${step === s.id ? "bg-blue-500 w-4" : step > s.id ? "bg-green-500" : "bg-slate-700"}`}
              />
            ))}
          </div>

          {step < 6 ? (
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white"
              disabled={!canProceed() || signing}
              onClick={() => setStep((s) => s + 1)}
            >
              {signing ? "Signingâ€¦" : "Continue"} <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <div className="flex gap-2">
              {state.signedFileUrl && (
                <a href={state.signedFileUrl} download={state.signedFileName || 'signed-document'}>
                  <Button className="bg-green-600 hover:bg-green-700 text-white gap-2">
                    <Download className="w-4 h-4" /> Download Signed File
                  </Button>
                </a>
              )}
              <Button
                variant="outline"
                className="border-slate-600 text-slate-300 hover:bg-slate-800"
                onClick={() => { setStep(1); setStateRaw(DEFAULT_STATE); toast.success("Workflow reset. Ready for next document."); }}
              >
                <RefreshCw className="w-4 h-4 mr-1" /> Sign Another
              </Button>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}


