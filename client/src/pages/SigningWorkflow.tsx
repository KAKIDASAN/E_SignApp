/**
 * Document Signing Workflow
 * ==========================
 * A 6-step guided wizard for applying a digital signature to a document.
 *
 * Steps:
 *   1. Upload Document       — drag-and-drop, preview, hash preview
 *   2. Select Certificate    — PKCS#12 upload or generate test cert
 *   3. Choose Format         — PAdES / CAdES / XAdES / JAdES with explainer
 *   4. Signature Parameters  — reason, location, contact, policy OID, algorithm
 *   5. Sign & Download       — progress, signed file download
 *   6. Submit for Approval   — optional blockchain / audit submission
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "@/components/HelpSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Upload, FileText, Award, Settings, PenTool, CheckCircle2,
  ChevronRight, ChevronLeft, Shield, Lock, Clock, Hash,
  AlertTriangle, Info, Download, Eye, Cpu, Globe, Code,
  FileCheck, Key, RefreshCw, FileSpreadsheet, Users, Building2,
  UserPlus, ListChecks, CheckSquare,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import AppLayout from "@/components/AppLayout";

// ─── Types ────────────────────────────────────────────────────────────────────

type SignatureFormat = "PAdES" | "CAdES" | "XAdES" | "JAdES" | "OOXML";
type SignatureLevel = "B" | "B-T" | "B-LT" | "B-LTA";
type HashAlgorithm = "SHA-256" | "SHA-384" | "SHA-512" | "SHA3-256";

interface StepState {
  // Step 1
  file: File | null;
  fileHash: string;
  // Step 2
  certMode: "upload" | "test" | "staff";
  certFile: File | null;
  certPassword: string;
  useTestCert: boolean;
  staffMemberId: number | null;
  staffMemberIds: number[];   // multi-select
  staffDept: string;
  staffMemberName: string;
  // multi-sign results
  multiSignResults: { staffId: number; signerName: string; status: 'signed' | 'failed'; error?: string; certSerial?: string | null; certSubject?: string | null; signatureId?: string }[];
  multiSignDownloadUrl: string;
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
  // RFC 3161 timestamp metadata
  tsaEmbedded: boolean;
  tsaName: string | null;
  tsaUrl: string | null;
  tsaGenTime: Date | null;
  tsaTokenSize: number | null;
  // Signature details returned by backend
  docHash: string | null;
  certSerial: string | null;
  certSubject: string | null;
  certIssuer: string | null;
  certNotBefore: Date | null;
  certNotAfter: Date | null;
  sigAlgorithm: string | null;
  // Step 6
  submitToAudit: boolean;
}

// ─── Step definitions ─────────────────────────────────────────────────────────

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
    desc: "Office Open XML Digital Signatures — embeds the signature natively inside .docx, .xlsx, or .pptx files without any PDF conversion.",
    use: "Word documents, Excel spreadsheets, PowerPoint presentations — any Office Open XML file.",
    standard: "ECMA-376 Part 2 / ISO/IEC 29500-2",
    color: "border-indigo-600/50 bg-indigo-950/20",
  },
  PAdES: {
    desc: "PDF Advanced Electronic Signatures — embeds the signature directly inside the PDF byte range.",
    use: "Contracts, invoices, legal documents, any PDF workflow.",
    standard: "ETSI EN 319 122-1 / ISO 32000-2",
    color: "border-red-600/50 bg-red-950/20",
  },
  CAdES: {
    desc: "CMS Advanced Electronic Signatures — a detached or enveloping signature over any binary content.",
    use: "Software releases, binary files, EDI messages.",
    standard: "ETSI EN 319 122-1",
    color: "border-blue-600/50 bg-blue-950/20",
  },
  XAdES: {
    desc: "XML Advanced Electronic Signatures — signs XML documents with enveloped, enveloping, or detached transforms.",
    use: "XML invoices (e.g., UBL, EDIFACT), SOAP messages, government e-forms.",
    standard: "ETSI EN 319 132-1",
    color: "border-green-600/50 bg-green-950/20",
  },
  JAdES: {
    desc: "JSON Advanced Electronic Signatures — signs JSON payloads using JWS (JSON Web Signature) with AdES extensions.",
    use: "REST APIs, financial transactions, W3C Verifiable Credentials.",
    standard: "ETSI TS 119 182-1",
    color: "border-yellow-600/50 bg-yellow-950/20",
  },
};

const LEVEL_INFO: Record<SignatureLevel, { desc: string; ltv: boolean }> = {
  "B":     { desc: "Baseline — cryptographic signature only. No timestamp.", ltv: false },
  "B-T":   { desc: "Baseline with Timestamp — adds an RFC 3161 trusted timestamp.", ltv: false },
  "B-LT":  { desc: "Long-Term — embeds revocation data (OCSP/CRL) for offline validation.", ltv: true },
  "B-LTA": { desc: "Long-Term Archive — adds archive timestamp for indefinite preservation.", ltv: true },
};

// ─── Step Progress Bar ────────────────────────────────────────────────────────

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

// ─── Step 1: Upload Document ──────────────────────────────────────────────────

function Step1({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  const [dragging, setDragging] = useState(false);

  const handleFile = useCallback(async (file: File) => {
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    const hashHex = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, "0")).join("");
    const ext = file.name.toLowerCase().split(".").pop() || "";
    const autoFormat: SignatureFormat | undefined =
      ["docx", "xlsx", "pptx"].includes(ext) ? "OOXML" :
      ext === "pdf" ? "PAdES" :
      ext === "xml" ? "XAdES" :
      ["json"].includes(ext) ? "JAdES" : undefined;
    if (autoFormat) setState({ file, fileHash: hashHex, format: autoFormat });
    else setState({ file, fileHash: hashHex });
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
      description="Upload the document you want to sign. The platform computes a SHA-256 hash of the file locally in your browser — the raw file bytes are never sent to the server until you proceed to signing. Supported formats: PDF (PAdES), XML (XAdES), any binary (CAdES), JSON (JAdES)."
      category="signature"
      standard="ETSI EN 319 102-1 § 5.1"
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
            accept=".pdf,.xml,.json,.p7m,.p7s,.cms,.docx,.xlsx,.pptx"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
          {state.file ? (
            <div className="flex flex-col items-center gap-3">
              <FileCheck className="w-12 h-12 text-green-400" />
              <p className="text-green-300 font-semibold">{state.file.name}</p>
              <p className="text-slate-500 text-sm">{(state.file.size / 1024).toFixed(1)} KB · Click to replace</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <Upload className="w-12 h-12 text-muted-foreground" />
              <p className="text-slate-300 font-medium">Drag & drop your document here</p>
              <p className="text-slate-500 text-sm">PDF · XML · JSON · CMS · P7M · P7S · DOCX · XLSX · PPTX</p>
              <Button variant="outline" size="sm" className="border-slate-600 text-slate-300 mt-2">
                Browse Files
              </Button>
            </div>
          )}
        </div>

        {/* ── Sample Templates ─────────────────────────────────────────── */}
        {!state.file && (
          <div className="border border-slate-700 rounded-xl p-4 bg-slate-900/40">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3 flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-blue-400" /> Sample Templates — Download &amp; Try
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

// ─── StaffCertCard — multi-select + quick-add popover ───────────────────────

function StaffCertCard({
  state, setState, isStaff, depts, staffList,
}: {
  state: StepState;
  setState: (s: Partial<StepState>) => void;
  isStaff: boolean;
  depts: string[];
  staffList: { id: number; fullName: string; jobTitle?: string | null; pkiStatus: string }[];
}) {
  const [showAddPopover, setShowAddPopover] = useState(false);
  const [popoverDept, setPopoverDept] = useState('');
  const [popoverSearch, setPopoverSearch] = useState('');
  // Staff list for the popover (all departments or filtered)
  const popoverStaffQuery = trpc.staffPki.listByDepartment.useQuery(
    { department: popoverDept },
    { enabled: showAddPopover && !!popoverDept }
  );
  const popoverStaffList = (popoverStaffQuery.data as { id: number; fullName: string; jobTitle?: string | null; pkiStatus: string }[] | undefined) ?? [];
  const filteredPopoverStaff = popoverSearch
    ? popoverStaffList.filter(s => s.fullName.toLowerCase().includes(popoverSearch.toLowerCase()))
    : popoverStaffList;

  const toggleMemberFromPopover = (id: number, fullName: string) => {
    const ids = state.staffMemberIds;
    if (ids.includes(id)) {
      setState({ staffMemberIds: ids.filter(x => x !== id), staffMemberId: ids.filter(x => x !== id)[0] ?? null });
    } else {
      setState({ staffMemberIds: [...ids, id], staffMemberId: id, staffMemberName: fullName });
      // Auto-set department if not set
      if (!state.staffDept && popoverDept) setState({ staffDept: popoverDept });
    }
  };

  const toggleMember = (id: number, fullName: string) => {
    const ids = state.staffMemberIds;
    if (ids.includes(id)) {
      setState({ staffMemberIds: ids.filter(x => x !== id), staffMemberId: ids.filter(x => x !== id)[0] ?? null });
    } else {
      setState({ staffMemberIds: [...ids, id], staffMemberId: id, staffMemberName: fullName });
    }
  };

  const provisionedList = staffList.filter(s => s.pkiStatus === 'provisioned');
  const unprovisionedList = staffList.filter(s => s.pkiStatus !== 'provisioned');

  return (
    <>
      <div
        className={`border-2 rounded-xl p-4 cursor-pointer transition-all ${
          isStaff ? 'border-emerald-500 bg-emerald-950/20' : 'border-slate-700 hover:border-slate-600 bg-slate-900/50'
        }`}
        onClick={() => setState({ certMode: 'staff', useTestCert: false })}
      >
        <div className="flex items-center gap-3 mb-2">
          <Users className="w-5 h-5 text-emerald-400" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-200">Staff Certificate</p>
            <p className="text-xs text-slate-500">PKI directory / provisioned</p>
          </div>
          {isStaff && (
            <Popover open={showAddPopover} onOpenChange={setShowAddPopover}>
              <PopoverTrigger asChild>
                <button
                  className="flex items-center gap-1 text-xs text-emerald-400 border border-emerald-700 rounded-lg px-2 py-1 hover:bg-emerald-900/40 transition-colors"
                  onClick={(e) => e.stopPropagation()}
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add Staff
                </button>
              </PopoverTrigger>
              <PopoverContent
                className="w-72 bg-slate-900 border-slate-700 p-3 shadow-xl"
                align="end"
                onClick={(e) => e.stopPropagation()}
              >
                <p className="text-xs font-semibold text-slate-200 mb-2 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-emerald-400" /> Add Staff to Signing List
                </p>
                {/* Department dropdown */}
                <div className="mb-2">
                  <Label className="text-[10px] text-slate-400 flex items-center gap-1 mb-1">
                    <Building2 className="w-3 h-3" /> Department
                  </Label>
                  <Select value={popoverDept} onValueChange={(v) => { setPopoverDept(v); setPopoverSearch(''); }}>
                    <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 text-xs h-7">
                      <SelectValue placeholder="Select department…" />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      {depts.map((d: string) => (
                        <SelectItem key={d} value={d} className="text-slate-200 text-xs">{d}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* Staff checklist */}
                {popoverDept && (
                  <div>
                    <Label className="text-[10px] text-slate-400 flex items-center gap-1 mb-1">
                      <Users className="w-3 h-3" /> Staff Members
                    </Label>
                    <Input
                      className="bg-slate-800 border-slate-700 text-slate-200 text-xs h-7 mb-1.5"
                      placeholder="Search by name…"
                      value={popoverSearch}
                      onChange={e => setPopoverSearch(e.target.value)}
                    />
                    <div className="max-h-40 overflow-y-auto space-y-0.5">
                      {popoverStaffQuery.isLoading && (
                        <p className="text-[10px] text-slate-500 py-2 text-center">Loading…</p>
                      )}
                      {!popoverStaffQuery.isLoading && filteredPopoverStaff.length === 0 && (
                        <p className="text-[10px] text-slate-500 py-2 text-center">No staff found.</p>
                      )}
                      {filteredPopoverStaff.map(s => (
                        <div
                          key={s.id}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                            state.staffMemberIds.includes(s.id)
                              ? 'bg-emerald-900/30 border border-emerald-700/50'
                              : s.pkiStatus === 'provisioned' ? 'hover:bg-slate-800' : 'opacity-40 cursor-not-allowed'
                          }`}
                          onClick={() => s.pkiStatus === 'provisioned' && toggleMemberFromPopover(s.id, s.fullName)}
                        >
                          <Checkbox
                            checked={state.staffMemberIds.includes(s.id)}
                            disabled={s.pkiStatus !== 'provisioned'}
                            onCheckedChange={() => s.pkiStatus === 'provisioned' && toggleMemberFromPopover(s.id, s.fullName)}
                            className="border-emerald-600 data-[state=checked]:bg-emerald-600"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-slate-200 truncate">{s.fullName}</p>
                            {s.jobTitle && <p className="text-[10px] text-slate-500 truncate">{s.jobTitle}</p>}
                          </div>
                          {s.pkiStatus === 'provisioned'
                            ? <span className="text-[10px] text-emerald-400 shrink-0">● Active</span>
                            : <span className="text-[10px] text-slate-500 shrink-0">No cert</span>
                          }
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {state.staffMemberIds.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-700">
                    <p className="text-[10px] text-emerald-400 font-semibold">{state.staffMemberIds.length} signer{state.staffMemberIds.length > 1 ? 's' : ''} selected</p>
                    <Button
                      size="sm"
                      className="w-full mt-1.5 h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => setShowAddPopover(false)}
                    >
                      Done
                    </Button>
                  </div>
                )}
              </PopoverContent>
            </Popover>
          )}
        </div>
        {isStaff && (
          <div className="space-y-3 mt-3" onClick={(e) => e.stopPropagation()}>
            {/* Department selector */}
            <div>
              <Label className="text-xs text-slate-400 flex items-center gap-1 mb-1">
                <Building2 className="w-3 h-3" /> STEP 1 — DEPARTMENT
              </Label>
              <Select
                value={state.staffDept}
                onValueChange={(v) => setState({ staffDept: v, staffMemberId: null, staffMemberIds: [], staffMemberName: '' })}
              >
                <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200 text-xs h-8">
                  <SelectValue placeholder="Select department…" />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  {depts.map((d: string) => (
                    <SelectItem key={d} value={d} className="text-slate-200 text-xs">{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Multi-select staff checklist */}
            {state.staffDept && (
              <div>
                <Label className="text-xs text-slate-400 flex items-center gap-1 mb-2">
                  <ListChecks className="w-3 h-3" /> STEP 2 — SELECT SIGNERS
                  {state.staffMemberIds.length > 0 && (
                    <span className="ml-auto text-emerald-400 font-semibold">{state.staffMemberIds.length} selected</span>
                  )}
                </Label>
                <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                  {staffList.length === 0 && (
                    <p className="text-xs text-slate-500 py-2 text-center">No staff in this department yet.</p>
                  )}
                  {provisionedList.map(s => (
                    <div
                      key={s.id}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                        state.staffMemberIds.includes(s.id) ? 'bg-emerald-900/30 border border-emerald-700/50' : 'hover:bg-slate-800'
                      }`}
                      onClick={() => toggleMember(s.id, s.fullName)}
                    >
                      <Checkbox
                        checked={state.staffMemberIds.includes(s.id)}
                        onCheckedChange={() => toggleMember(s.id, s.fullName)}
                        className="border-emerald-600 data-[state=checked]:bg-emerald-600"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-slate-200 font-medium truncate">{s.fullName}</p>
                        {s.jobTitle && <p className="text-[10px] text-slate-500 truncate">{s.jobTitle}</p>}
                      </div>
                      <span className="text-[10px] text-emerald-400 shrink-0">● Active</span>
                    </div>
                  ))}
                  {unprovisionedList.map(s => (
                    <div key={s.id} className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg opacity-40 cursor-not-allowed">
                      <Checkbox checked={false} disabled className="border-slate-600" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-slate-400 truncate">{s.fullName}</p>
                        {s.jobTitle && <p className="text-[10px] text-slate-500 truncate">{s.jobTitle}</p>}
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">No cert</span>
                    </div>
                  ))}
                </div>
                {state.staffMemberIds.length > 1 && (
                  <p className="text-[10px] text-emerald-400 mt-1.5 flex items-center gap-1">
                    <CheckSquare className="w-3 h-3" />
                    Multi-sign: document will be signed by all {state.staffMemberIds.length} selected signers in sequence.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

    </>
  );
}

// ─── Step 2: Select Certificate ───────────────────────────────────────────────

function Step2({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  // Staff cert data
  const deptsQuery = trpc.staffPki.departments.useQuery(undefined, { enabled: state.certMode === "staff" });
  const staffQuery = trpc.staffPki.listByDepartment.useQuery(
    { department: state.staffDept },
    { enabled: state.certMode === "staff" && !!state.staffDept }
  );
  const certQuery = trpc.staffPki.getStaffCert.useQuery(
    { staffId: state.staffMemberId! },
    { enabled: state.certMode === "staff" && !!state.staffMemberId }
  );

  const depts: string[] = (deptsQuery.data as string[] | undefined) ?? [];
  const staffList = (staffQuery.data as { id: number; fullName: string; jobTitle?: string | null; pkiStatus: string }[] | undefined) ?? [];
  const cert = certQuery.data as {
    commonName: string; email: string; organization: string; orgUnit: string;
    country: string; state: string; locality: string;
    issuerCN: string; issuerOrg: string; serialNumber: string;
    algorithm: string; validFrom: string; validTo: string;
    keyUsage: string; extKeyUsage: string; fingerprint: string;
    pkiStatus: string;
  } | undefined;

  const isUpload = state.certMode === "upload";
  const isTest   = state.certMode === "test";
  const isStaff  = state.certMode === "staff";

  return (
    <HelpNode
      id="SIGN-STEP2"
      title="Step 2: Select Signing Certificate"
      description="Choose a signing certificate: upload your own PKCS#12 bundle, use a server-generated test certificate, or select a provisioned staff certificate from the PKI directory."
      category="certificate"
      standard="RFC 7292 (PKCS#12) · X.509 ITU-T · ETSI EN 319 412"
    >
      <div className="space-y-4">
        {/* ── Three option cards ─────────────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

          {/* Card 1 — Upload PKCS#12 */}
          <div
            className={`border-2 rounded-xl p-4 cursor-pointer transition-all ${
              isUpload ? "border-blue-500 bg-blue-950/20" : "border-slate-700 hover:border-slate-600 bg-slate-900/50"
            }`}
            onClick={() => setState({ certMode: "upload", useTestCert: false, staffMemberId: null })}
          >
            <div className="flex items-center gap-3 mb-2">
              <Key className="w-5 h-5 text-blue-400" />
              <div>
                <p className="text-sm font-semibold text-slate-200">Upload PKCS#12</p>
                <p className="text-xs text-slate-500">Production / real signing</p>
              </div>
            </div>
            {isUpload && (
              <div className="space-y-2 mt-3">
                <div>
                  <Label className="text-xs text-slate-400">Certificate file (.p12 / .pfx)</Label>
                  <Input
                    type="file" accept=".p12,.pfx,.pem"
                    className="mt-1 bg-slate-800 border-slate-700 text-slate-300 text-xs"
                    onChange={(e) => setState({ certFile: e.target.files?.[0] ?? null })}
                  />
                  {state.certFile && <p className="text-xs text-green-400 mt-1">✓ {state.certFile.name}</p>}
                </div>
                <div>
                  <Label className="text-xs text-slate-400">Certificate password</Label>
                  <Input
                    type="password" placeholder="Enter PKCS#12 password"
                    className="mt-1 bg-slate-800 border-slate-700 text-slate-300"
                    value={state.certPassword}
                    onChange={(e) => setState({ certPassword: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Card 2 — Generate Test Certificate */}
          <div
            className={`border-2 rounded-xl p-4 cursor-pointer transition-all ${
              isTest ? "border-yellow-500 bg-yellow-950/20" : "border-slate-700 hover:border-slate-600 bg-slate-900/50"
            }`}
            onClick={() => setState({ certMode: "test", useTestCert: true, staffMemberId: null })}
          >
            <div className="flex items-center gap-3 mb-2">
              <RefreshCw className="w-5 h-5 text-yellow-400" />
              <div>
                <p className="text-sm font-semibold text-slate-200">Generate Test Certificate</p>
                <p className="text-xs text-slate-500">Development / demo only</p>
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              The server generates a self-signed RSA-2048 certificate for testing. The resulting signature is cryptographically valid but will show as "untrusted" since the CA is not in any public trust store.
            </p>
            {isTest && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-yellow-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                For testing only — not for production use
              </div>
            )}
          </div>

          {/* Card 3 — Staff Certificate */}
          <StaffCertCard state={state} setState={setState} isStaff={isStaff} depts={depts} staffList={staffList} />
        </div>

        {/* ── Certificate Details Panel (Staff mode only) ────────────── */}
        {isStaff && cert && (
          <div className="border border-emerald-700/40 rounded-xl bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-400" /> Certificate Details
              </p>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                cert.pkiStatus === "active" ? "bg-emerald-900/60 text-emerald-300 border border-emerald-700" :
                cert.pkiStatus === "expired" ? "bg-red-900/60 text-red-300 border border-red-700" :
                "bg-yellow-900/60 text-yellow-300 border border-yellow-700"
              }`}>
                {cert.pkiStatus?.charAt(0).toUpperCase() + cert.pkiStatus?.slice(1)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
              {[
                ["Common Name (CN)", cert.commonName],
                ["Email (E)", cert.email],
                ["Organisation (O)", cert.organization],
                ["Org Unit (OU)", cert.orgUnit],
                ["Country (C)", cert.country],
                ["State (ST)", cert.state],
                ["Location (L)", cert.locality],
                ["Issuer (CA)", cert.issuerCN],
                ["Issuer Org", cert.issuerOrg],
                ["Serial Number", cert.serialNumber],
                ["Algorithm", cert.algorithm],
                ["Valid From", cert.validFrom ? new Date(cert.validFrom).toLocaleDateString() : "—"],
                ["Valid Until", cert.validTo ? new Date(cert.validTo).toLocaleDateString() : "—"],
                ["Key Usage", cert.keyUsage],
                ["Ext Key Usage", cert.extKeyUsage],
              ].map(([label, value]) => (
                <div key={label} className="flex gap-1">
                  <span className="text-slate-500 shrink-0 w-32">{label}</span>
                  <span className="text-slate-300 font-medium truncate">{value || "—"}</span>
                </div>
              ))}
            </div>
            {cert.fingerprint && (
              <div className="pt-2 border-t border-slate-700">
                <p className="text-xs text-slate-500 mb-0.5">SHA-256 Fingerprint</p>
                <p className="text-[10px] font-mono text-emerald-400 break-all">{cert.fingerprint}</p>
              </div>
            )}
          </div>
        )}

        {isStaff && state.staffMemberId && !cert && certQuery.isLoading && (
          <div className="text-xs text-slate-400 flex items-center gap-2 py-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Loading certificate details…
          </div>
        )}

        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 flex gap-2 text-xs text-slate-400">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>Your private key is used only during the signing operation and is never stored on the server. All cryptographic operations use Node.js built-in crypto (FIPS 140-2 compliant).</span>
        </div>
      </div>
    </HelpNode>
  );
}

// ─── Step 3: Choose Format ────────────────────────────────────────────────────

function Step3({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  return (
    <HelpNode
      id="SIGN-STEP3"
      title="Step 3: Choose Signature Format"
      description="Select the AdES (Advanced Electronic Signature) format appropriate for your document type and use case. Each format is standardized by ETSI and recognized under eIDAS 2.0. The format determines how the signature is embedded in or attached to the document."
      category="signature"
      standard="ETSI EN 319 102-1 · eIDAS 2.0 Art. 26"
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
                  <div className="text-xs text-slate-500 leading-tight">{info.desc.split(" — ")[0]}</div>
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

// ─── Step 4: Signature Parameters ────────────────────────────────────────────

function Step4({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  return (
    <HelpNode
      id="SIGN-STEP4"
      title="Step 4: Signature Parameters"
      description="Configure metadata embedded in the signature. These fields are optional but recommended for legal and compliance purposes. The reason, location, and contact fields are visible in PDF signature panels. The policy OID references a formal signature policy document per ETSI TS 119 172."
      category="signature"
      standard="ETSI TS 119 172 (Signature Policies) · RFC 3161 (Timestamps)"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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

// ─── Step 5: Sign & Download ──────────────────────────────────────────────────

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
      standard="ETSI EN 319 122-1 · ISO 32000-2 (PAdES)"
    >
      <div className="space-y-6">
        {/* Summary */}
        <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-400" /> Signing Summary
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { label: "Document", value: state.file?.name ?? "—" },
              { label: "Format", value: `${state.format} (${state.level})` },
              { label: "Algorithm", value: state.algorithm },
              { label: "Certificate", value: state.useTestCert ? "Test Certificate (self-signed)" : state.certFile?.name ?? "—" },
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

            {/* Multi-sign per-signer results table */}
            {state.multiSignResults.length > 1 && (
              <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide flex items-center gap-1.5 mb-3">
                  <Users className="w-3.5 h-3.5 text-emerald-400" /> Multi-Signer Results
                </h4>
                <div className="space-y-1.5">
                  {state.multiSignResults.map((r, i) => (
                    <div key={r.staffId} className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs ${
                      r.status === 'signed' ? 'bg-emerald-950/30 border border-emerald-700/40' : 'bg-red-950/30 border border-red-700/40'
                    }`}>
                      <span className="text-slate-500 w-4 shrink-0">{i + 1}.</span>
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        r.status === 'signed' ? 'bg-emerald-400' : 'bg-red-400'
                      }`} />
                      <span className="text-slate-200 font-medium flex-1 truncate">{r.signerName}</span>
                      {r.status === 'signed' ? (
                        <span className="text-emerald-400 shrink-0">Signed ✓</span>
                      ) : (
                        <span className="text-red-400 shrink-0 truncate max-w-[120px]" title={r.error}>{r.error ?? 'Failed'}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Signature Details Panel */}
            <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-2">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide flex items-center gap-1.5 mb-3">
                <Shield className="w-3.5 h-3.5 text-blue-400" /> Signature Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                {[
                  { label: "Signature ID", value: state.signatureId, mono: true },
                  { label: "Algorithm", value: state.sigAlgorithm ?? state.algorithm },
                  { label: "Signer (CN)", value: state.certSubject },
                  { label: "Issuer (CA)", value: state.certIssuer },
                  { label: "Certificate Serial", value: state.certSerial, mono: true },
                  { label: "Valid From", value: state.certNotBefore ? new Date(state.certNotBefore).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : null },
                  { label: "Valid Until", value: state.certNotAfter ? new Date(state.certNotAfter).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : null },
                  { label: "Document Hash (SHA-256)", value: state.docHash, mono: true },
                ].filter(r => r.value).map(({ label, value, mono }) => (
                  <div key={label} className="flex flex-col gap-0.5">
                    <span className="text-slate-500 text-[10px] uppercase tracking-wide">{label}</span>
                    <span className={`text-slate-200 break-all ${mono ? "font-mono text-[10px]" : "text-xs font-medium"}`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* RFC 3161 Timestamp Badge */}
            {state.tsaEmbedded && state.tsaName ? (
              <div className="bg-blue-950/40 border border-blue-700/50 rounded-lg p-3 text-xs space-y-1">
                <p className="text-blue-300 font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  RFC 3161 Trusted Timestamp Embedded — PAdES-B-T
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
                <p className="text-yellow-400 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> TSA server was unavailable — signature saved as PAdES-B. Retry to attempt PAdES-B-T.</p>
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

// ─── Step 6: Submit ───────────────────────────────────────────────────────────

function Step6({ state, setState }: { state: StepState; setState: (s: Partial<StepState>) => void }) {
  const triggerDownload = () => {
    if (!state.signedFileUrl) return;
    const a = document.createElement('a');
    a.href = state.signedFileUrl;
    a.download = state.signedFileName || 'signed-document';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };
  return (
    <HelpNode
      id="SIGN-STEP6"
      title="Step 6: Submit for Audit"
      description="Optionally submit the signed document to the platform's audit trail and validation queue. This creates an immutable audit log entry and makes the document available for validation workflows. The document hash and signature metadata are recorded — the file itself is stored in S3."
      category="compliance"
      standard="ETSI EN 319 102-1 § 5.6 (Audit Trail)"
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${state.submitToAudit ? "border-blue-500 bg-blue-950/20" : "border-slate-700 bg-slate-900/50 hover:border-slate-600"}`}
            onClick={() => setState({ submitToAudit: true })}
          >
            <Shield className="w-6 h-6 text-blue-400 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Submit to Audit Trail</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Record this signing event in the immutable audit log with timestamp, signer identity, document hash, and signature metadata.
            </p>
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
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 flex gap-2 text-xs text-slate-400">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>
            Submitting to the audit trail enables future validation workflows, compliance reporting, and certificate revocation monitoring for this document.
          </span>
        </div>
      </div>
    </HelpNode>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const DEFAULT_STATE: StepState = {
  file: null, fileHash: "",
  certMode: "test", certFile: null, certPassword: "", useTestCert: true,
  staffMemberId: null, staffMemberIds: [], staffDept: "", staffMemberName: "",
  multiSignResults: [], multiSignDownloadUrl: "",
  format: "PAdES", level: "B-T",
  reason: "", location: "", contact: "", policyOid: "", algorithm: "SHA-256",
  signedFileUrl: "", signedFileName: "", signatureId: "",
  tsaEmbedded: false, tsaName: null, tsaUrl: null, tsaGenTime: null, tsaTokenSize: null,
  docHash: null, certSerial: null, certSubject: null, certIssuer: null, certNotBefore: null, certNotAfter: null, sigAlgorithm: null,
  submitToAudit: true,
};

export default function SigningWorkflow() {
  const [step, setStep] = useState(1);
  const [state, setStateRaw] = useState<StepState>(DEFAULT_STATE);
  const [signing, setSigning] = useState(false);

  const setState = (partial: Partial<StepState>) => setStateRaw((prev) => ({ ...prev, ...partial }));

  const multiSignMutation = trpc.signing.multiSignDocument.useMutation({
    onSuccess: (data) => {
      setState({
        multiSignResults: data.results as StepState['multiSignResults'],
        multiSignDownloadUrl: data.downloadUrl,
        signedFileUrl: data.downloadUrl,
        signedFileName: data.fileName,
        signatureId: `MULTI-${data.signedCount}/${data.totalCount}`,
      });
      setSigning(false);
      toast.success(`Multi-sign complete: ${data.signedCount}/${data.totalCount} signers applied.`);
    },
    onError: (err: { message: string }) => {
      setSigning(false);
      toast.error(`Multi-sign failed: ${err.message}`);
    },
  });

  const signMutation = trpc.signing.signDocument.useMutation({
    onSuccess: (data) => {
      setState({
        signedFileUrl: data.downloadUrl,
        signedFileName: data.fileName,
        signatureId: data.signatureId,
        tsaEmbedded: data.tsaEmbedded ?? false,
        tsaName: data.tsaName ?? null,
        tsaUrl: data.tsaUrl ?? null,
        tsaGenTime: data.tsaGenTime ? new Date(data.tsaGenTime as unknown as string) : null,
        tsaTokenSize: data.tsaTokenSize ?? null,
        docHash: (data as any).docHash ?? null,
        certSerial: (data as any).certSerial ?? null,
        certSubject: (data as any).certSubject ?? null,
        certIssuer: (data as any).certIssuer ?? null,
        certNotBefore: (data as any).certNotBefore ? new Date((data as any).certNotBefore) : null,
        certNotAfter: (data as any).certNotAfter ? new Date((data as any).certNotAfter) : null,
        sigAlgorithm: (data as any).algorithm ?? null,
      });
      setSigning(false);
      toast.success("Document signed successfully!");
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
    // Multi-sign path: if staff mode and multiple signers selected
    if (state.certMode === 'staff' && state.staffMemberIds.length > 1) {
      multiSignMutation.mutate({
        fileName: state.file.name,
        fileBase64: base64,
        mimeType: state.file.type || 'application/octet-stream',
        format: state.format,
        level: state.level,
        algorithm: state.algorithm,
        staffMemberIds: state.staffMemberIds,
        reason: state.reason || undefined,
        location: state.location || undefined,
        contact: state.contact || undefined,
      });
      return;
    }
    let certBase64 = "";
    if (state.certFile) {
      const cbuf = await state.certFile.arrayBuffer();
      const carr = new Uint8Array(cbuf);
      certBase64 = btoa(Array.from(carr, (b) => String.fromCharCode(b)).join(""));
    }
    signMutation.mutate({
      fileName: state.file.name,
      fileBase64: base64,
      mimeType: state.file.type || "application/octet-stream",
      format: state.format,
      level: state.level,
      algorithm: state.algorithm,
      useTestCert: state.certMode === "test",
      certBase64: certBase64 || undefined,
      certPassword: state.certPassword || undefined,
      staffMemberId: state.certMode === "staff" ? (state.staffMemberId ?? undefined) : undefined,
      reason: state.reason || undefined,
      location: state.location || undefined,
      contact: state.contact || undefined,
      policyOid: state.policyOid || undefined,
    });
  };

  const canProceed = () => {
    if (step === 1) return !!state.file;
    if (step === 2) {
      if (state.certMode === "test") return true;
      if (state.certMode === "upload") return !!state.certFile;
      if (state.certMode === "staff") return state.staffMemberIds.length > 0;
      return false;
    }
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
      standard="ETSI EN 319 102-1 · eIDAS 2.0 Art. 26 · NIST SP 800-89"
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
              {signing ? "Signing…" : "Continue"} <ChevronRight className="w-4 h-4 ml-1" />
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
