/**
 * StaffPKI.tsx
 * Staff PKI Management — clean module using pki_staff + pki_certificates tables.
 * Provisioning runs entirely server-side; the frontend polls provisioningStatus.
 */

import { useState, useCallback, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  Shield, Users, CheckCircle, Clock, XCircle, AlertTriangle,
  Search, Download, RefreshCw, Key, Eye, EyeOff, ChevronLeft,
  ChevronRight, Lock, Fingerprint, Calendar, Building2, Mail,
  UserCheck, Loader2, Copy, Check, Play, Package, MapPin, Save,
  Upload, FileText, X, Info, ShieldCheck
} from "lucide-react";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface StaffMember {
  id: number;
  staff_id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  department: string;
  job_title: string;
  hire_date: string;
  status: string;
  pki_status: string;
  cert_serial: string | null;
  fingerprint: string | null;
  cert_not_before: string | null;
  cert_not_after: string | null;
  p12_password: string | null;
  public_key_pem: string | null;
  certificate_pem: string | null;
  provisioned_at: string | null;
  // Word Additional Signing Information
  signer_role_title: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postal_code: string | null;
  state_province: string | null;
  country_region: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function formatDate(d: string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function shortFingerprint(fp: string | null | undefined): string {
  if (!fp) return "—";
  const parts = fp.split(":");
  if (parts.length < 4) return fp.substring(0, 20) + "…";
  return parts.slice(0, 4).join(":") + "…";
}

function pkiStatusColor(status: string): string {
  switch (status) {
    case "provisioned": return "text-emerald-400 bg-emerald-400/10 border-emerald-400/30";
    case "pending":     return "text-yellow-400 bg-yellow-400/10 border-yellow-400/30";
    case "revoked":     return "text-red-400 bg-red-400/10 border-red-400/30";
    default:            return "text-zinc-400 bg-zinc-400/10 border-zinc-400/30";
  }
}

function pkiStatusIcon(status: string) {
  switch (status) {
    case "provisioned": return <CheckCircle className="w-3 h-3" />;
    case "pending":     return <Clock className="w-3 h-3" />;
    case "revoked":     return <XCircle className="w-3 h-3" />;
    default:            return <Clock className="w-3 h-3" />;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Copy button
// ─────────────────────────────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button onClick={copy} className="text-zinc-500 hover:text-zinc-300 transition-colors ml-1">
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Provisioning Progress Banner
// ─────────────────────────────────────────────────────────────────────────────

interface JobStatus {
  running: boolean;
  total: number;
  provisioned: number;
  failed: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  error: string | null;
}

function ProvisioningBanner({ status, onDone }: { status: JobStatus; onDone: () => void }) {
  const pct = status.total > 0 ? Math.round((status.provisioned / status.total) * 100) : 0;

  useEffect(() => {
    if (!status.running && status.finishedAt && status.provisioned > 0) {
      onDone();
    }
  }, [status.running, status.finishedAt, status.provisioned, onDone]);

  if (!status.running && !status.finishedAt) return null;

  return (
    <div className={`mx-6 mb-4 rounded-xl border p-4 ${
      status.running
        ? "bg-blue-950/40 border-blue-700/40"
        : status.error
          ? "bg-red-950/40 border-red-700/40"
          : "bg-emerald-950/40 border-emerald-700/40"
    }`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          {status.running
            ? <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />
            : status.error
              ? <XCircle className="w-4 h-4 text-red-400" />
              : <CheckCircle className="w-4 h-4 text-emerald-400" />
          }
          <span className={`text-sm font-medium ${
            status.running ? "text-blue-300" : status.error ? "text-red-300" : "text-emerald-300"
          }`}>
            {status.running
              ? `Provisioning in progress — running entirely on the server`
              : status.error
                ? `Provisioning stopped with error`
                : `Provisioning complete`
            }
          </span>
        </div>
        <span className="text-zinc-400 text-xs">
          {status.provisioned} / {status.total} provisioned
          {status.failed > 0 && ` · ${status.failed} failed`}
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            status.running ? "bg-blue-500" : status.error ? "bg-red-500" : "bg-emerald-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {status.error && (
        <p className="mt-2 text-red-400 text-xs">{status.error}</p>
      )}

      {!status.running && status.finishedAt && (
        <p className="mt-2 text-zinc-500 text-xs">
          Finished at {new Date(status.finishedAt).toLocaleTimeString()}.
          {status.provisioned > 0 && ` ${status.provisioned} certificates generated.`}
        </p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Employee Detail Dialog
// ─────────────────────────────────────────────────────────────────────────────

function StaffDetailDialog({
  staff,
  onClose,
}: {
  staff: StaffMember;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"info" | "cert">("info");
  const [showPassword, setShowPassword] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // Alt+F3 keyboard shortcut: toggle .p12 password visibility
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "F3") {
        e.preventDefault();
        setShowPassword(v => !v);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [localStaff, setLocalStaff] = useState(staff);

  const utils = trpc.useUtils();

  const [isExportingBundle, setIsExportingBundle] = useState(false);

  const exportBundleMut = trpc.staffPki.exportBundle.useMutation({
    onSuccess: async (data) => {
      try {
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();

        // Staff PFX
        const pfxBytes = Uint8Array.from(atob(data.pfxBase64), c => c.charCodeAt(0));
        zip.file(data.pfxFileName, pfxBytes);

        // CA .cer (if available)
        if (data.caCerBase64 && data.caCerFileName) {
          const cerBytes = Uint8Array.from(atob(data.caCerBase64), c => c.charCodeAt(0));
          zip.file(data.caCerFileName, cerBytes);
        }

        // BAT launcher (self-contained — embeds PFX+CA as base64, double-click to run)
        if (data.batScript) {
          zip.file("Run-Me.bat", data.batScript);
        }

        // README
        const readme = [
          `Staff Certificate Bundle`,
          `========================`,
          `Staff ID : ${localStaff.staff_id}`,
          `Name     : ${localStaff.full_name}`,
          `Email    : ${localStaff.email}`,
          ``,
          `Files in this bundle:`,
          `  Run-Me.bat              — DOUBLE-CLICK THIS to install (easiest option)`,
          `  ${data.pfxFileName}  — Personal certificate (.pfx). Password: ${data.pfxPassword}`,
          data.caCerFileName ? `  ${data.caCerFileName}  — PIH Qatar Root CA certificate (safe to share)` : ``,
          ``,
          `QUICK INSTALL (recommended):`,
          `  1. Extract this zip to any folder`,
          `  2. Double-click Run-Me.bat`,
          `  3. Click Yes when Windows asks for Administrator permission`,
          `  4. A popup will confirm success`,
          `  5. Open Word → Insert → Signature Line → Sign → your name appears in the picker`,
        ].filter(Boolean).join("\n");
        zip.file("README.txt", readme);

        const blob = await zip.generateAsync({ type: "blob" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${localStaff.staff_id}-bundle.zip`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Bundle downloaded: ${localStaff.staff_id}-bundle.zip`, {
          description: `PFX password: ${data.pfxPassword}`,
        });
      } catch (e: any) {
        toast.error("Bundle creation failed", { description: e.message });
      } finally {
        setIsExportingBundle(false);
      }
    },
    onError: (err) => {
      toast.error("Export failed", { description: err.message });
      setIsExportingBundle(false);
    },
  });

  const downloadP12Mut = trpc.staffPki.downloadP12.useMutation({
    onSuccess: (data) => {
      const bytes = Uint8Array.from(atob(data.p12Base64), c => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "application/x-pkcs12" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = data.filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Download started: ${data.filename}`, { description: `Password: ${data.p12Password}` });
      setIsDownloading(false);
    },
    onError: (err) => {
      toast.error("Download failed", { description: err.message });
      setIsDownloading(false);
    },
  });

  const provisionMut = trpc.staffPki.provision.useMutation({
    onSuccess: (data) => {
      toast.success("Certificate provisioned", { description: `Serial: ${data.certSerial}` });
      setIsProvisioning(false);
      utils.staffPki.list.invalidate();
      utils.staffPki.stats.invalidate();
      setLocalStaff(prev => ({
        ...prev,
        pki_status: "provisioned",
        cert_serial: data.certSerial,
        fingerprint: data.fingerprint,
        cert_not_before: data.notBefore?.toString() ?? null,
        cert_not_after: data.notAfter?.toString() ?? null,
      }));
    },
    onError: (err) => {
      toast.error("Provisioning failed", { description: err.message });
      setIsProvisioning(false);
    },
  });

  // ── Signing Info state ────────────────────────────────────────────────────
  const [signingInfo, setSigningInfo] = useState({
    signerRoleTitle:   staff.signer_role_title ?? "",
    addressLine1:      staff.address_line1 ?? "",
    addressLine2:      staff.address_line2 ?? "",
    city:              staff.city ?? "",
    postalCode:        staff.postal_code ?? "",
    stateProvince:     staff.state_province ?? "",
    countryRegion:     staff.country_region ?? "",
    commitmentType:    (staff as any).commitment_type ?? "Approved this document",
    purposeForSigning: (staff as any).purpose_for_signing ?? "Official document authorization - PIH Qatar",
  });
  const [isSavingSigningInfo, setIsSavingSigningInfo] = useState(false);

  const updateSigningInfoMut = trpc.staffPki.updateSigningInfo.useMutation({
    onSuccess: () => {
      toast.success("Signing information saved", {
        description: "Changes will be embedded in the next certificate provisioning.",
      });
      setIsSavingSigningInfo(false);
      utils.staffPki.list.invalidate();
    },
    onError: (err) => {
      toast.error("Save failed", { description: err.message });
      setIsSavingSigningInfo(false);
    },
  });

  const revokeMut = trpc.staffPki.revoke.useMutation({
    onSuccess: () => {
      toast.success("Certificate revoked", { description: `${localStaff.full_name}'s certificate has been revoked.` });
      setIsRevoking(false);
      utils.staffPki.list.invalidate();
      utils.staffPki.stats.invalidate();
      setLocalStaff(prev => ({ ...prev, pki_status: "revoked" }));
    },
    onError: (err) => {
      toast.error("Revocation failed", { description: err.message });
      setIsRevoking(false);
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="bg-zinc-900 border border-zinc-700 rounded-xl w-full max-w-2xl mx-4 shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
              <span className="text-blue-400 font-bold text-sm">
                {localStaff.first_name[0]}{localStaff.last_name[0]}
              </span>
            </div>
            <div>
              <div className="text-white font-semibold">{localStaff.full_name}</div>
              <div className="text-zinc-500 text-xs">{localStaff.staff_id}</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border font-medium ${pkiStatusColor(localStaff.pki_status)}`}>
              {pkiStatusIcon(localStaff.pki_status)}
              {localStaff.pki_status}
            </span>
            <button onClick={onClose} className="text-zinc-500 hover:text-zinc-200 text-xl leading-none">×</button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-zinc-800">
          <button
            onClick={() => setActiveTab("info")}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === "info"
                ? "text-blue-400 border-b-2 border-blue-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <span className="flex items-center gap-2"><UserCheck className="w-4 h-4" /> Staff Info</span>
          </button>
          <button
            onClick={() => setActiveTab("cert")}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === "cert"
                ? "text-emerald-400 border-b-2 border-emerald-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <span className="flex items-center gap-2"><Key className="w-4 h-4" /> Certificate & .p12</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 space-y-4">

          {/* ── Tab 1: Staff Info ─────────────────────────────────────────── */}
          {activeTab === "info" && (
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500 text-xs mb-1">Staff ID</div>
                <div className="text-white text-sm font-mono">{localStaff.staff_id}</div>
              </div>
              <div className="bg-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500 text-xs mb-1">Email</div>
                <div className="text-white text-sm flex items-center gap-1">
                  <Mail className="w-3 h-3 text-zinc-500" />
                  {localStaff.email}
                </div>
              </div>
              <div className="bg-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500 text-xs mb-1">Department</div>
                <div className="text-white text-sm flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-zinc-500" />
                  {localStaff.department}
                </div>
              </div>
              <div className="bg-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500 text-xs mb-1">Job Title</div>
                <div className="text-white text-sm">{localStaff.job_title}</div>
              </div>
              <div className="bg-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500 text-xs mb-1">Hire Date</div>
                <div className="text-white text-sm flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-zinc-500" />
                  {formatDate(localStaff.hire_date)}
                </div>
              </div>
              <div className="bg-zinc-800 rounded-lg p-3">
                <div className="text-zinc-500 text-xs mb-1">PKI Status</div>
                <div className={`inline-flex items-center gap-1 text-sm font-medium ${pkiStatusColor(localStaff.pki_status).split(" ")[0]}`}>
                  {pkiStatusIcon(localStaff.pki_status)}
                  {localStaff.pki_status}
                </div>
              </div>
            </div>
          )}

          {/* ── Signing Information (Word Additional Signing Info) ─────── */}
          {activeTab === "info" && (
            <div className="mt-4 border border-zinc-700 rounded-lg overflow-hidden">
              <div className="bg-zinc-800/60 px-4 py-2 flex items-center gap-2 border-b border-zinc-700">
                <MapPin className="w-4 h-4 text-blue-400" />
                <span className="text-sm font-medium text-zinc-200">Word Additional Signing Information</span>
                <span className="ml-auto text-zinc-500 text-xs">Embedded in X.509 certificate</span>
              </div>
              <div className="p-4 grid grid-cols-2 gap-3">

                {/* Word Sign dialog fields */}
                <div className="col-span-2 bg-blue-950/30 border border-blue-800/40 rounded-lg p-3 mb-1">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-blue-400 text-xs font-semibold uppercase tracking-wide">Word Sign Dialog Fields</span>
                    <span className="text-zinc-500 text-xs">— auto-passed when signing Word documents</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <div>
                      <label className="text-zinc-400 text-xs block mb-1">Commitment Type</label>
                      <select
                        className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                        value={signingInfo.commitmentType}
                        onChange={e => setSigningInfo(p => ({ ...p, commitmentType: e.target.value }))}
                      >
                        <option value="Created and approved this document">Created and approved this document</option>
                        <option value="Approved this document">Approved this document</option>
                        <option value="Reviewed this document">Reviewed this document</option>
                        <option value="Authored this document">Authored this document</option>
                        <option value="Witnessed this document">Witnessed this document</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-zinc-400 text-xs block mb-1">Purpose for Signing</label>
                      <input
                        className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                        value={signingInfo.purposeForSigning}
                        onChange={e => setSigningInfo(p => ({ ...p, purposeForSigning: e.target.value }))}
                        placeholder="e.g. Financial authorization and approval"
                      />
                    </div>
                  </div>
                </div>

                <div className="col-span-2">
                  <label className="text-zinc-500 text-xs block mb-1">Signer Role / Title</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.signerRoleTitle}
                    onChange={e => setSigningInfo(p => ({ ...p, signerRoleTitle: e.target.value }))}
                    placeholder={localStaff.job_title ?? "e.g. Senior Engineer"}
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-zinc-500 text-xs block mb-1">Address</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.addressLine1}
                    onChange={e => setSigningInfo(p => ({ ...p, addressLine1: e.target.value }))}
                    placeholder="e.g. PIH Qatar Tower, West Bay"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-zinc-500 text-xs block mb-1">Address (2)</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.addressLine2}
                    onChange={e => setSigningInfo(p => ({ ...p, addressLine2: e.target.value }))}
                    placeholder="Floor / Suite (optional)"
                  />
                </div>
                <div>
                  <label className="text-zinc-500 text-xs block mb-1">City</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.city}
                    onChange={e => setSigningInfo(p => ({ ...p, city: e.target.value }))}
                    placeholder="Doha"
                  />
                </div>
                <div>
                  <label className="text-zinc-500 text-xs block mb-1">ZIP / Postal Code</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.postalCode}
                    onChange={e => setSigningInfo(p => ({ ...p, postalCode: e.target.value }))}
                    placeholder="e.g. 24444"
                  />
                </div>
                <div>
                  <label className="text-zinc-500 text-xs block mb-1">State / Province</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.stateProvince}
                    onChange={e => setSigningInfo(p => ({ ...p, stateProvince: e.target.value }))}
                    placeholder="Ad Dawhah"
                  />
                </div>
                <div>
                  <label className="text-zinc-500 text-xs block mb-1">Country / Region</label>
                  <input
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    value={signingInfo.countryRegion}
                    onChange={e => setSigningInfo(p => ({ ...p, countryRegion: e.target.value }))}
                    placeholder="QA"
                    maxLength={2}
                  />
                </div>
                <div className="col-span-2 flex justify-end pt-1">
                  <button
                    onClick={() => {
                      setIsSavingSigningInfo(true);
                      updateSigningInfoMut.mutate({
                        staffId: localStaff.staff_id,
                        ...signingInfo,
                      });
                    }}
                    disabled={isSavingSigningInfo}
                    className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
                  >
                    {isSavingSigningInfo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save Signing Info
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── Tab 2: Certificate & .p12 ─────────────────────────────────── */}
          {activeTab === "cert" && (
            <div className="space-y-3">
              {localStaff.pki_status === "provisioned" ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-zinc-800 rounded-lg p-3">
                      <div className="text-zinc-500 text-xs mb-1 flex items-center gap-1">
                        <Fingerprint className="w-3 h-3" /> Fingerprint
                      </div>
                      <div className="text-white text-xs font-mono break-all">{localStaff.fingerprint ?? "—"}</div>
                    </div>
                    <div className="bg-zinc-800 rounded-lg p-3">
                      <div className="text-zinc-500 text-xs mb-1">Serial Number</div>
                      <div className="text-white text-xs font-mono">{localStaff.cert_serial ?? "—"}</div>
                    </div>
                    <div className="bg-zinc-800 rounded-lg p-3">
                      <div className="text-zinc-500 text-xs mb-1 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Valid From
                      </div>
                      <div className="text-white text-sm">{formatDate(localStaff.cert_not_before)}</div>
                    </div>
                    <div className="bg-zinc-800 rounded-lg p-3">
                      <div className="text-zinc-500 text-xs mb-1 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Valid Until
                      </div>
                      <div className="text-white text-sm">{formatDate(localStaff.cert_not_after)}</div>
                    </div>
                  </div>

                  {/* .p12 Password */}
                  <div className="bg-zinc-800 rounded-lg p-3">
                    <div className="text-zinc-500 text-xs mb-1 flex items-center gap-1 justify-between">
                      <span className="flex items-center gap-1"><Lock className="w-3 h-3" /> .p12 Bundle Password</span>
                      <span className="text-zinc-600 text-[10px] font-mono">Alt+F3 to reveal</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-white text-sm font-mono flex-1 break-all">
                        {showPassword
                          ? (localStaff.p12_password ?? <span className="text-zinc-500 italic text-xs">No password stored</span>)
                          : "••••••••••••••••"}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPassword(v => !v)}
                        className="p-1.5 rounded-md bg-zinc-700 hover:bg-zinc-600 text-zinc-300 hover:text-white transition-colors flex-shrink-0"
                        title={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      {showPassword && localStaff.p12_password && (
                        <CopyButton text={localStaff.p12_password} />
                      )}
                    </div>
                  </div>

                  {/* Provisioned at */}
                  {localStaff.provisioned_at && (
                    <div className="text-zinc-600 text-xs">
                      Provisioned: {new Date(localStaff.provisioned_at).toLocaleString()}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-8">
                  <Key className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
                  <div className="text-zinc-400 text-sm">No certificate yet.</div>
                  <div className="text-zinc-600 text-xs mt-1">Click "Provision Certificate" to generate an RSA-2048 certificate.</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-zinc-800">
          {localStaff.pki_status === "pending" && (
            <button
              onClick={() => {
                setIsProvisioning(true);
                provisionMut.mutate({ staffId: localStaff.staff_id });
              }}
              disabled={isProvisioning}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              {isProvisioning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
              Provision Certificate
            </button>
          )}

          {localStaff.pki_status === "provisioned" && (
            <>
              <button
                onClick={() => {
                  if (!confirm("Revoke this certificate?")) return;
                  setIsRevoking(true);
                  revokeMut.mutate({ staffId: localStaff.staff_id });
                }}
                disabled={isRevoking}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-900/60 hover:bg-red-900 text-red-300 text-sm font-medium transition-colors disabled:opacity-50"
              >
                {isRevoking ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                Revoke
              </button>
              <button
                onClick={() => {
                  setIsDownloading(true);
                  downloadP12Mut.mutate({ staffId: localStaff.staff_id });
                }}
                disabled={isDownloading}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {isDownloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Download .p12
              </button>
              <button
                onClick={() => {
                  setIsExportingBundle(true);
                  exportBundleMut.mutate({ staffId: localStaff.staff_id });
                }}
                disabled={isExportingBundle}
                title="Download ZIP: PFX + CA cert + PowerShell install script"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {isExportingBundle ? <Loader2 className="w-4 h-4 animate-spin" /> : <Package className="w-4 h-4" />}
                Export Bundle
              </button>
              <a
                href="https://d2xsxph8kpxj0f.cloudfront.net/310419663029699435/3xkmiFapbGuEjPV8Jn9TaS/PIHQatar-WordSignHelper_078792a3.zip"
                download="PIHQatar-WordSignHelper.zip"
                title="Download the Word COM add-in that auto-fills the Sign dialog from registry values"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
              >
                <Package className="w-4 h-4" />
                Word Add-in
              </a>
            </>
          )}

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────────────────────

export default function StaffPKI() {
  const utils = trpc.useUtils();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);

  const PAGE_SIZE = 50;

  // ── Queries ──────────────────────────────────────────────────────────────
  const statsQuery = trpc.staffPki.stats.useQuery(undefined, { refetchInterval: pollEnabled ? 3000 : 10000 });
  const deptQuery  = trpc.staffPki.departments.useQuery();
  const listQuery  = trpc.staffPki.list.useQuery({
    page,
    pageSize: PAGE_SIZE,
    search: search || undefined,
    department: deptFilter || undefined,
    pkiStatus: statusFilter || undefined,
  }, {
    refetchInterval: pollEnabled ? 5000 : false,
    staleTime: pollEnabled ? 0 : 30_000,
    gcTime: 60_000,
  });

  // Poll provisioning status from the server
  const jobStatusQuery = trpc.staffPki.provisioningStatus.useQuery(undefined, {
    refetchInterval: pollEnabled ? 2000 : false,
  });

  const jobStatus = jobStatusQuery.data as JobStatus | undefined;

  // Enable polling when job is running; disable when finished
  useEffect(() => {
    if (jobStatus?.running) {
      setPollEnabled(true);
    } else if (pollEnabled && jobStatus && !jobStatus.running) {
      // Job just finished — do one final refresh then stop polling
      utils.staffPki.stats.invalidate();
      utils.staffPki.list.invalidate();
      setPollEnabled(false);
    }
  }, [jobStatus?.running]);

  // ── Mutations ─────────────────────────────────────────────────────────────
  const seedMut = trpc.staffPki.seed.useMutation({
    onMutate: () => setIsSeeding(true),
    onSuccess: (data) => {
      toast.success("Staff seeded", { description: `${data.inserted} inserted, ${data.skipped} already existed.` });
      setIsSeeding(false);
      utils.staffPki.list.invalidate();
      utils.staffPki.stats.invalidate();
    },
    onError: (err) => { toast.error("Seeding failed", { description: err.message }); setIsSeeding(false); },
  });

  const startProvisioningMut = trpc.staffPki.startProvisioning.useMutation({
    onSuccess: (data) => {
      if (data.alreadyRunning) {
        toast.info("Provisioning already running", { description: "Check the progress bar below." });
      } else {
        toast.success("Provisioning started", { description: "Running server-side — you can close this tab safely." });
      }
      setPollEnabled(true);
    },
    onError: (err) => {
      toast.error("Failed to start provisioning", { description: err.message });
    },
  });

  const handleProvisionAll = useCallback(() => {
    const pending = statsQuery.data?.pending ?? 0;
    if (pending === 0) {
      toast.info("No pending staff", { description: "All staff are already provisioned." });
      return;
    }
    if (!confirm(`Provision certificates for ${pending} pending staff?\n\nThis runs entirely on the server — you can safely close this tab.`)) return;
    startProvisioningMut.mutate();
  }, [statsQuery.data?.pending, startProvisioningMut]);

  const stats = statsQuery.data;
  const staff = (listQuery.data?.staff ?? []) as StaffMember[];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const handleSearch = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
  }, []);

  const isJobRunning = jobStatus?.running ?? false;

  // ── CSV Import state ───────────────────────────────────────────────────────
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvContent, setCsvContent] = useState("");
  const [csvPreview, setCsvPreview] = useState<Array<{ row: number; email: string; status: string; reason?: string }>>([]);
  const [isDryRunDone, setIsDryRunDone] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const templateQuery = trpc.staffPki.getCsvTemplate.useQuery(undefined, { enabled: showCsvImport });
  const bulkImportMut = trpc.staffPki.bulkImportCsv.useMutation({
    onSuccess: (data) => {
      if (data.dryRun) {
        setCsvPreview(data.results);
        setIsDryRunDone(true);
        toast.info(`Preview: ${data.imported} will be imported, ${data.skipped} already exist, ${data.errors} errors`);
      } else {
        toast.success(`Import complete: ${data.imported} imported, ${data.skipped} skipped, ${data.errors} errors`);
        setShowCsvImport(false);
        setCsvContent("");
        setCsvPreview([]);
        setIsDryRunDone(false);
        utils.staffPki.list.invalidate();
        utils.staffPki.stats.invalidate();
      }
    },
    onError: (err) => toast.error("Import failed", { description: err.message }),
  });

  const handleCsvFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      setCsvContent(text);
      setIsDryRunDone(false);
      setCsvPreview([]);
    };
    reader.readAsText(file);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.csv')) handleCsvFile(file);
    else toast.error("Please drop a .csv file");
  }, [handleCsvFile]);

  // ── Download Root CA ───────────────────────────────────────────────────────
  const rootCaQuery = trpc.ca.downloadRootCa.useQuery(undefined, { enabled: false });
  const handleDownloadRootCa = useCallback(async () => {
    try {
      const data = await rootCaQuery.refetch();
      if (!data.data) { toast.error("No Root CA found", { description: "Please create a Root CA in the CA Registry first." }); return; }
      const ca = data.data;
      // Download as .cer (DER format)
      const derBytes = Uint8Array.from(atob(ca.certDerBase64), c => c.charCodeAt(0));
      const blob = new Blob([derBytes], { type: "application/x-x509-ca-cert" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = ca.filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded: ${ca.filename}`, { description: `Double-click to install on Windows. Subject: ${ca.subject}` });
    } catch (err: any) {
      toast.error("Download failed", { description: err.message });
    }
  }, [rootCaQuery]);

  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="bg-zinc-900 border-b border-zinc-800 px-6 py-5">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
              <Shield className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Staff PKI Management</h1>
              <p className="text-zinc-500 text-sm">RSA-2048 certificates · PKCS#12 bundles · Power International Holding</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => seedMut.mutate()}
              disabled={seedMut.isPending || isSeeding}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium border border-zinc-700 transition-colors disabled:opacity-50"
            >
              {(seedMut.isPending || isSeeding) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
              Seed from Users
            </button>

            <button
              onClick={() => setShowCsvImport(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium border border-zinc-700 transition-colors"
            >
              <Upload className="w-4 h-4" />
              Import CSV
            </button>

            <button
              onClick={handleDownloadRootCa}
              disabled={rootCaQuery.isFetching}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-800/60 hover:bg-emerald-700/60 text-emerald-300 text-sm font-medium border border-emerald-700/40 transition-colors disabled:opacity-50"
              title="Download Root CA certificate for IT admins to install on Windows machines"
            >
              {rootCaQuery.isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Download Root CA
            </button>

            <button
              onClick={handleProvisionAll}
              disabled={startProvisioningMut.isPending || isJobRunning}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              {(startProvisioningMut.isPending || isJobRunning)
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Provisioning…</>
                : <><Play className="w-4 h-4" /> Provision All Pending</>
              }
            </button>

            <button
              onClick={() => { utils.staffPki.list.invalidate(); utils.staffPki.stats.invalidate(); jobStatusQuery.refetch(); }}
              className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 border border-zinc-700 transition-colors"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Provisioning Progress Banner ────────────────────────────────────── */}
      {jobStatus && (
        <div className="pt-4">
          <ProvisioningBanner
            status={jobStatus}
            onDone={() => {
              utils.staffPki.stats.invalidate();
              utils.staffPki.list.invalidate();
            }}
          />
        </div>
      )}

      {/* ── Stats ──────────────────────────────────────────────────────────── */}
      <div className="px-6 py-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Total Staff",    value: stats?.total ?? 0,        icon: Users,       color: "text-blue-400" },
          { label: "Provisioned",    value: stats?.provisioned ?? 0,  icon: CheckCircle, color: "text-emerald-400" },
          { label: "Pending",        value: stats?.pending ?? 0,      icon: Clock,       color: "text-yellow-400" },
          { label: "Revoked",        value: stats?.revoked ?? 0,      icon: XCircle,     color: "text-red-400" },
          { label: "Expiring Soon",  value: stats?.expiringSoon ?? 0, icon: AlertTriangle, color: "text-orange-400" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-1">
              <Icon className={`w-4 h-4 ${color}`} />
              <span className="text-zinc-500 text-xs">{label}</span>
            </div>
            <div className={`text-2xl font-bold ${color}`}>{value.toLocaleString()}</div>
          </div>
        ))}
      </div>

      {/* ── Filters ────────────────────────────────────────────────────────── */}
      <div className="px-6 pb-4 flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Search name, email, staff ID…"
            value={search}
            onChange={handleSearch}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500"
          />
        </div>

        <select
          value={deptFilter}
          onChange={e => { setDeptFilter(e.target.value); setPage(1); }}
          className="bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
        >
          <option value="">All Departments</option>
          {(deptQuery.data ?? []).map(d => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
          className="bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
        >
          <option value="">All PKI Status</option>
          <option value="pending">Pending</option>
          <option value="provisioned">Provisioned</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="px-6 pb-6">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500 text-xs uppercase tracking-wide">
                  <th className="text-left px-4 py-3">Staff</th>
                  <th className="text-left px-4 py-3">Department</th>
                  <th className="text-left px-4 py-3">PKI Status</th>
                  <th className="text-left px-4 py-3">Fingerprint</th>
                  <th className="text-left px-4 py-3">Cert Expiry</th>
                  <th className="text-left px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {listQuery.isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="border-b border-zinc-800/50">
                      {Array.from({ length: 6 }).map((_, j) => (
                        <td key={j} className="px-4 py-3">
                          <div className="h-4 bg-zinc-800 rounded animate-pulse" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : staff.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <Shield className="w-12 h-12 text-zinc-700 mx-auto mb-3" />
                      <div className="text-zinc-500 text-sm">
                        {total === 0
                          ? 'No staff found. Click "Seed 500 Staff" to populate.'
                          : "No staff match the current filters."}
                      </div>
                    </td>
                  </tr>
                ) : (
                  staff.map((s) => (
                    <tr
                      key={s.staff_id}
                      onClick={() => setSelectedStaff(s)}
                      className="border-b border-zinc-800/50 hover:bg-zinc-800/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-blue-600/20 border border-blue-500/20 flex items-center justify-center flex-shrink-0">
                            <span className="text-blue-400 text-xs font-bold">
                              {s.first_name[0]}{s.last_name[0]}
                            </span>
                          </div>
                          <div>
                            <div className="text-white font-medium">{s.full_name}</div>
                            <div className="text-zinc-500 text-xs">{s.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-zinc-400 text-xs">{s.department}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border font-medium ${pkiStatusColor(s.pki_status)}`}>
                          {pkiStatusIcon(s.pki_status)}
                          {s.pki_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-500 text-xs font-mono">
                        {shortFingerprint(s.fingerprint)}
                      </td>
                      <td className="px-4 py-3 text-zinc-400 text-xs">
                        {formatDate(s.cert_not_after)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={(e) => { e.stopPropagation(); setSelectedStaff(s); }}
                          className="text-xs text-blue-400 hover:text-blue-300 underline"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-800">
              <div className="text-zinc-500 text-xs">
                Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()} staff
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400 disabled:opacity-30 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-zinc-400 text-xs px-2">Page {page} of {totalPages}</span>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400 disabled:opacity-30 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── IT Admin Root CA Info Banner ────────────────────────────────────── */}
      <div className="px-6 pb-4">
        <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-xl p-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="text-emerald-300 text-sm font-medium mb-1">IT Administrator: Install Root CA on Windows</div>
            <div className="text-zinc-400 text-xs leading-relaxed">
              Click <strong className="text-white">Download Root CA</strong> above to get the PIH Root CA certificate (.cer file).
              Double-click the file on any Windows machine and select <em>Install Certificate &rarr; Local Machine &rarr; Trusted Root Certification Authorities</em>.
              This makes all staff certificates trusted in Word, Outlook, and Windows.
              Distribute via Group Policy (GPO) for enterprise-wide deployment.
            </div>
          </div>
          <button
            onClick={handleDownloadRootCa}
            disabled={rootCaQuery.isFetching}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700/50 hover:bg-emerald-700 text-emerald-200 text-xs font-medium border border-emerald-600/40 transition-colors disabled:opacity-50 flex-shrink-0"
          >
            {rootCaQuery.isFetching ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
            Download .cer
          </button>
        </div>
      </div>

      {/* ── Detail Dialog ────────────────────────────────────────────────────── */}
      {selectedStaff && (
        <StaffDetailDialog
          staff={selectedStaff}
          onClose={() => setSelectedStaff(null)}
        />
      )}

      {/* ── CSV Import Modal ─────────────────────────────────────────────────── */}
      {showCsvImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl w-full max-w-2xl mx-4 shadow-2xl flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
                  <Upload className="w-4 h-4 text-blue-400" />
                </div>
                <div>
                  <div className="text-white font-semibold">Bulk Staff Import</div>
                  <div className="text-zinc-500 text-xs">Import up to 500 staff members from a CSV file</div>
                </div>
              </div>
              <button onClick={() => { setShowCsvImport(false); setCsvContent(""); setCsvPreview([]); setIsDryRunDone(false); }} className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {/* Template download */}
              <div className="flex items-center justify-between bg-zinc-800/60 rounded-lg px-4 py-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-zinc-400" />
                  <span className="text-zinc-300 text-sm">Download CSV Template</span>
                  <span className="text-zinc-500 text-xs">(staffId, fullName, firstName, lastName, email, department, jobTitle, hireDate)</span>
                </div>
                <button
                  onClick={() => {
                    if (!templateQuery.data) return;
                    const blob = new Blob([templateQuery.data.csv], { type: "text/csv" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a"); a.href = url; a.download = "staff-import-template.csv"; a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-zinc-300 text-xs font-medium transition-colors"
                >
                  <Download className="w-3 h-3" /> Template
                </button>
              </div>

              {/* Drop zone */}
              <div
                onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
                  isDragOver ? "border-blue-500 bg-blue-500/10" : "border-zinc-700 hover:border-zinc-500"
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleCsvFile(f); }}
                />
                {csvContent ? (
                  <div className="flex items-center justify-center gap-2 text-emerald-400">
                    <CheckCircle className="w-5 h-5" />
                    <span className="text-sm font-medium">CSV loaded — {csvContent.split('\n').length - 1} data rows</span>
                  </div>
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                    <div className="text-zinc-400 text-sm">Drop your CSV file here, or click to browse</div>
                    <div className="text-zinc-600 text-xs mt-1">Supports .csv files up to 10,000 rows</div>
                  </>
                )}
              </div>

              {/* Paste CSV */}
              {!csvContent && (
                <div>
                  <label className="text-zinc-500 text-xs block mb-1">Or paste CSV content directly:</label>
                  <textarea
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-500 resize-none"
                    rows={5}
                    placeholder="staffId,fullName,firstName,lastName,email,department,jobTitle,hireDate&#10;EMP-0001,Ahmed Al-Rashidi,Ahmed,Al-Rashidi,ahmed@powerholding.com,Finance,Manager,2024-01-15"
                    onChange={e => { setCsvContent(e.target.value); setIsDryRunDone(false); setCsvPreview([]); }}
                  />
                </div>
              )}

              {/* Preview results */}
              {isDryRunDone && csvPreview.length > 0 && (
                <div>
                  <div className="text-zinc-400 text-xs mb-2 flex items-center gap-1">
                    <Info className="w-3 h-3" /> Preview (dry run) — no data has been saved yet
                  </div>
                  <div className="bg-zinc-800 rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-zinc-700 text-zinc-500">
                          <th className="text-left px-3 py-2">Row</th>
                          <th className="text-left px-3 py-2">Email</th>
                          <th className="text-left px-3 py-2">Status</th>
                          <th className="text-left px-3 py-2">Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreview.slice(0, 50).map((r) => (
                          <tr key={r.row} className="border-b border-zinc-700/50">
                            <td className="px-3 py-1.5 text-zinc-500">{r.row}</td>
                            <td className="px-3 py-1.5 text-white">{r.email}</td>
                            <td className="px-3 py-1.5">
                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                r.status === 'imported' ? 'bg-emerald-500/20 text-emerald-300' :
                                r.status === 'skipped' ? 'bg-yellow-500/20 text-yellow-300' :
                                'bg-red-500/20 text-red-300'
                              }`}>{r.status}</span>
                            </td>
                            <td className="px-3 py-1.5 text-zinc-500">{r.reason ?? ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {csvPreview.length > 50 && (
                      <div className="px-3 py-2 text-zinc-500 text-xs">...and {csvPreview.length - 50} more rows</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-800">
              <div className="text-zinc-500 text-xs">
                {csvContent ? `${csvContent.split('\n').filter(l => l.trim()).length - 1} rows ready` : "No file selected"}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { setShowCsvImport(false); setCsvContent(""); setCsvPreview([]); setIsDryRunDone(false); }}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                {!isDryRunDone ? (
                  <button
                    onClick={() => { if (csvContent) bulkImportMut.mutate({ csvContent, dryRun: true }); }}
                    disabled={!csvContent || bulkImportMut.isPending}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-white text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    {bulkImportMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                    Preview Import
                  </button>
                ) : (
                  <button
                    onClick={() => { if (csvContent) bulkImportMut.mutate({ csvContent, dryRun: false }); }}
                    disabled={bulkImportMut.isPending}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    {bulkImportMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Confirm Import
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}