import { useState, useMemo } from "react";
import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Award, Loader2, CheckCircle2, XCircle, AlertTriangle,
  Calendar, Hash, Search, Users, ShieldCheck, Building2,
  Mail, Key, Fingerprint, Info, Lock,
} from "lucide-react";
import { format, isPast, isAfter, addDays } from "date-fns";

type RouterOutput = inferRouterOutputs<AppRouter>;
type ValidationRecord = RouterOutput["validations"]["recent"][number];
type StaffRecord = RouterOutput["staffPki"]["list"]["staff"][number];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function certStatus(notAfter: Date | null): "expired" | "expiring" | "active" {
  if (!notAfter) return "active";
  if (isPast(notAfter)) return "expired";
  if (isAfter(addDays(new Date(), 30), notAfter)) return "expiring";
  return "active";
}

function StatusBadge({ status }: { status: "expired" | "expiring" | "active" }) {
  if (status === "expired")
    return <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 text-xs flex-shrink-0">Expired</Badge>;
  if (status === "expiring")
    return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-xs flex-shrink-0">Expiring Soon</Badge>;
  return <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs flex-shrink-0">Active</Badge>;
}

// ─── Detail row helper ────────────────────────────────────────────────────────

function DetailRow({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="grid grid-cols-[140px_1fr] gap-2 py-1.5 border-b border-border/50 last:border-0">
      <span className="text-xs text-muted-foreground font-medium">{label}</span>
      <span className={`text-xs text-foreground break-all ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

function ConfidentialRow({ label }: { label: string }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-2 py-1.5 border-b border-border/50 last:border-0">
      <span className="text-xs text-muted-foreground font-medium">{label}</span>
      <span className="text-xs flex items-center gap-1.5 text-slate-400 italic">
        <Lock className="h-3 w-3" /> Confidential — hidden for security
      </span>
    </div>
  );
}

// ─── Validation cert detail dialog ───────────────────────────────────────────

function ValidationCertDetail({ v, open, onClose }: { v: ValidationRecord; open: boolean; onClose: () => void }) {
  const notAfter = v.certificateNotAfter ? new Date(v.certificateNotAfter) : null;
  const notBefore = v.certificateNotBefore ? new Date(v.certificateNotBefore) : null;
  const status = certStatus(notAfter);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-blue-600" />
            <DialogTitle>{v.signerName ?? v.certificateSubject ?? "Certificate Details"}</DialogTitle>
            <StatusBadge status={status} />
          </div>
          <DialogDescription>Certificate extracted from a validated document.</DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh] pr-2">
          <div className="space-y-4">
            {/* Identity */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Identity</p>
              <DetailRow label="Common Name" value={v.signerName ?? v.certificateSubject} />
              <DetailRow label="Organisation" value={v.signerOrganization} />
              <DetailRow label="Subject DN" value={v.certificateSubject} mono />
              <DetailRow label="Issuer DN" value={v.certificateIssuer} mono />
            </section>

            {/* Validity */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Validity</p>
              <DetailRow label="Not Before" value={notBefore ? format(notBefore, "PPP HH:mm:ss 'UTC'") : undefined} />
              <DetailRow label="Not After" value={notAfter ? format(notAfter, "PPP HH:mm:ss 'UTC'") : undefined} />
            </section>

            {/* Identifiers */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Identifiers</p>
              <DetailRow label="Serial Number" value={v.certificateSerial} mono />
            </section>

            {/* Trust */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Trust Status</p>
              <div className="grid grid-cols-[140px_1fr] gap-2 py-1.5 border-b border-border/50">
                <span className="text-xs text-muted-foreground font-medium">Signature</span>
                <span className="flex items-center gap-1.5 text-xs">
                  {v.signatureValid
                    ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span className="text-emerald-600">Valid</span></>
                    : <><XCircle className="h-3.5 w-3.5 text-red-400" /><span className="text-red-500">Invalid</span></>}
                </span>
              </div>
              <div className="grid grid-cols-[140px_1fr] gap-2 py-1.5 border-b border-border/50 last:border-0">
                <span className="text-xs text-muted-foreground font-medium">Revocation</span>
                <span className="flex items-center gap-1.5 text-xs">
                  {v.revocationStatus === "good"
                    ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span className="text-emerald-600">Not revoked</span></>
                    : v.revocationStatus === "revoked"
                    ? <><XCircle className="h-3.5 w-3.5 text-red-400" /><span className="text-red-500">Revoked</span></>
                    : <><AlertTriangle className="h-3.5 w-3.5 text-amber-400" /><span className="text-amber-600">Unknown (no OCSP/CRL endpoint)</span></>}
                </span>
              </div>
            </section>

            {/* Confidential notice */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Confidential Fields</p>
              <ConfidentialRow label="Private Key" />
              <ConfidentialRow label="Certificate PEM" />
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ─── Staff cert detail dialog ─────────────────────────────────────────────────

function StaffCertDetail({ s, open, onClose }: { s: StaffRecord; open: boolean; onClose: () => void }) {
  const notAfter = s.cert_not_after ? new Date(s.cert_not_after) : null;
  const notBefore = s.cert_not_before ? new Date(s.cert_not_before) : null;
  const status = certStatus(notAfter);
  const revoked = s.pki_status === "revoked";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-500" />
            <DialogTitle>{s.full_name ?? `${s.first_name} ${s.last_name}`}</DialogTitle>
            <StatusBadge status={status} />
          </div>
          <DialogDescription>Staff PKI certificate issued by the Internal CA.</DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh] pr-2">
          <div className="space-y-4">
            {/* Identity */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Identity</p>
              <DetailRow label="Full Name" value={s.full_name ?? `${s.first_name} ${s.last_name}`} />
              <DetailRow label="Email" value={s.email} />
              <DetailRow label="Department" value={s.department} />
              <DetailRow label="Staff ID" value={s.staff_id} mono />
            </section>

            {/* Certificate */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Certificate</p>
              <DetailRow label="Serial Number" value={s.cert_serial} mono />
              <DetailRow label="Fingerprint" value={s.fingerprint} mono />
              <DetailRow label="Issuer" value="CN=ACME Internal CA, O=ACME Corporation, C=US" mono />
              <DetailRow label="Algorithm" value="RSA-2048, SHA-256" />
            </section>

            {/* Validity */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Validity</p>
              <DetailRow label="Not Before" value={notBefore ? format(notBefore, "PPP HH:mm:ss 'UTC'") : undefined} />
              <DetailRow label="Not After" value={notAfter ? format(notAfter, "PPP HH:mm:ss 'UTC'") : undefined} />
            </section>

            {/* Trust */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Trust Status</p>
              <div className="grid grid-cols-[140px_1fr] gap-2 py-1.5 border-b border-border/50">
                <span className="text-xs text-muted-foreground font-medium">CA Signature</span>
                <span className="flex items-center gap-1.5 text-xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-emerald-600">Internal CA signed</span>
                </span>
              </div>
              <div className="grid grid-cols-[140px_1fr] gap-2 py-1.5 border-b border-border/50 last:border-0">
                <span className="text-xs text-muted-foreground font-medium">Revocation</span>
                <span className="flex items-center gap-1.5 text-xs">
                  {revoked
                    ? <><XCircle className="h-3.5 w-3.5 text-red-400" /><span className="text-red-500">Revoked</span></>
                    : <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span className="text-emerald-600">Not revoked</span></>}
                </span>
              </div>
            </section>

            {/* Confidential fields */}
            <section>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Confidential Fields</p>
              <ConfidentialRow label="Private Key PEM" />
              <ConfidentialRow label="Certificate PEM" />
              <ConfidentialRow label="P12 Bundle" />
              <ConfidentialRow label="P12 Password" />
            </section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ─── Validation-derived cert card ────────────────────────────────────────────

function ValidationCertCard({ v, onClick }: { v: ValidationRecord; onClick: () => void }) {
  const notAfter = v.certificateNotAfter ? new Date(v.certificateNotAfter) : null;
  const notBefore = v.certificateNotBefore ? new Date(v.certificateNotBefore) : null;
  const status = certStatus(notAfter);

  return (
    <Card
      className="border-border cursor-pointer hover:border-blue-400 hover:shadow-md transition-all duration-150"
      onClick={onClick}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-blue-600 flex-shrink-0" />
            <CardTitle className="text-sm font-semibold text-slate-800 truncate">
              {v.signerName ?? v.certificateSubject ?? "Unknown Signer"}
            </CardTitle>
          </div>
          <StatusBadge status={status} />
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-1.5 text-xs">
        {v.certificateIssuer && (
          <div className="flex gap-2">
            <span className="text-slate-400 w-16 flex-shrink-0">Issuer</span>
            <span className="text-muted-foreground truncate">{v.certificateIssuer}</span>
          </div>
        )}
        {v.signerOrganization && (
          <div className="flex gap-2">
            <span className="text-slate-400 w-16 flex-shrink-0">Org</span>
            <span className="text-muted-foreground">{v.signerOrganization}</span>
          </div>
        )}
        {notBefore && (
          <div className="flex gap-2 items-center">
            <Calendar className="h-3 w-3 text-slate-400 flex-shrink-0" />
            <span className="text-slate-500">
              {format(notBefore, "MMM d, yyyy")} — {notAfter ? format(notAfter, "MMM d, yyyy") : "N/A"}
            </span>
          </div>
        )}
        {v.certificateSerial && (
          <div className="flex gap-2 items-center">
            <Hash className="h-3 w-3 text-slate-400 flex-shrink-0" />
            <span className="text-slate-500 font-mono truncate">{v.certificateSerial}</span>
          </div>
        )}
        <div className="flex items-center gap-2 pt-1 flex-wrap">
          {v.signatureValid
            ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span className="text-emerald-600">Signature valid</span></>
            : <><XCircle className="h-3.5 w-3.5 text-red-400" /><span className="text-red-500">Signature invalid</span></>}
          {v.revocationStatus === "good" ? (
            <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 ml-2" /><span className="text-emerald-600">Not revoked</span></>
          ) : v.revocationStatus === "revoked" ? (
            <><XCircle className="h-3.5 w-3.5 text-red-400 ml-2" /><span className="text-red-500">Revoked</span></>
          ) : (
            <><AlertTriangle className="h-3.5 w-3.5 text-amber-400 ml-2" /><span className="text-amber-600">Unknown</span></>
          )}
        </div>
        <div className="flex items-center gap-1 pt-1 text-blue-500 opacity-60">
          <Info className="h-3 w-3" />
          <span className="text-[10px]">Click for details</span>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Staff PKI cert card ──────────────────────────────────────────────────────

function StaffCertCard({ s, onClick }: { s: StaffRecord; onClick: () => void }) {
  const notAfter = s.cert_not_after ? new Date(s.cert_not_after) : null;
  const notBefore = s.cert_not_before ? new Date(s.cert_not_before) : null;
  const status = certStatus(notAfter);
  const revoked = s.pki_status === "revoked";

  return (
    <Card
      className="border-border cursor-pointer hover:border-indigo-400 hover:shadow-md transition-all duration-150"
      onClick={onClick}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-500 flex-shrink-0" />
            <CardTitle className="text-sm font-semibold text-slate-800 truncate">
              {s.full_name ?? `${s.first_name} ${s.last_name}`}
            </CardTitle>
          </div>
          <StatusBadge status={status} />
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-1.5 text-xs">
        <div className="flex gap-2">
          <span className="text-slate-400 w-16 flex-shrink-0">Email</span>
          <span className="text-muted-foreground truncate">{s.email}</span>
        </div>
        {s.department && (
          <div className="flex gap-2">
            <Building2 className="h-3 w-3 text-slate-400 flex-shrink-0 mt-0.5" />
            <span className="text-slate-500">{s.department}</span>
          </div>
        )}
        {notBefore && (
          <div className="flex gap-2 items-center">
            <Calendar className="h-3 w-3 text-slate-400 flex-shrink-0" />
            <span className="text-slate-500">
              {format(notBefore, "MMM d, yyyy")} — {notAfter ? format(notAfter, "MMM d, yyyy") : "N/A"}
            </span>
          </div>
        )}
        {s.cert_serial && (
          <div className="flex gap-2 items-center">
            <Hash className="h-3 w-3 text-slate-400 flex-shrink-0" />
            <span className="text-slate-500 font-mono truncate">{s.cert_serial}</span>
          </div>
        )}
        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span className="text-emerald-600">Internal CA signed</span>
          {revoked ? (
            <><XCircle className="h-3.5 w-3.5 text-red-400 ml-2" /><span className="text-red-500">Revoked</span></>
          ) : (
            <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 ml-2" /><span className="text-emerald-600">Not revoked</span></>
          )}
        </div>
        <div className="flex items-center gap-1 pt-1 text-indigo-400 opacity-60">
          <Info className="h-3 w-3" />
          <span className="text-[10px]">Click for details</span>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Filter bar ──────────────────────────────────────────────────────────────

function FilterBar({
  search, onSearch,
  statusFilter, onStatusFilter,
}: {
  search: string; onSearch: (v: string) => void;
  statusFilter: string; onStatusFilter: (v: string) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row gap-2">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
        <Input
          className="pl-9"
          placeholder="Search by name, serial, org…"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>
      <Select value={statusFilter} onValueChange={onStatusFilter}>
        <SelectTrigger className="w-full sm:w-44">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          <SelectItem value="active">Active</SelectItem>
          <SelectItem value="expiring">Expiring Soon</SelectItem>
          <SelectItem value="expired">Expired</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CertificateManager() {
  const [valSearch, setValSearch] = useState("");
  const [valStatus, setValStatus] = useState("all");
  const [staffSearch, setStaffSearch] = useState("");
  const [staffStatus, setStaffStatus] = useState("all");

  // Selected cert for detail dialog
  const [selectedValCert, setSelectedValCert] = useState<ValidationRecord | null>(null);
  const [selectedStaffCert, setSelectedStaffCert] = useState<StaffRecord | null>(null);

  const { data: validations, isLoading: valLoading } = trpc.validations.recent.useQuery({ limit: 50 });
  const { data: staffData, isLoading: staffLoading } = trpc.staffPki.list.useQuery(
    { page: 1, pageSize: 500, pkiStatus: "provisioned" },
    { staleTime: 30_000, gcTime: 60_000 }
  );

  // ── Validation certs: deduplicate by serial, filter ──────────────────────
  const filteredValCerts = useMemo(() => {
    const seen = new Set<string>();
    return (validations ?? [])
      .filter((v) => v.certificateSubject || v.signerName)
      .filter((v) => {
        const key = v.certificateSerial ?? `${v.signerName}::${v.certificateSubject}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .filter((v) => {
        const q = valSearch.toLowerCase();
        if (q) {
          const name = (v.signerName ?? v.certificateSubject ?? "").toLowerCase();
          const org = (v.signerOrganization ?? "").toLowerCase();
          const serial = (v.certificateSerial ?? "").toLowerCase();
          if (!name.includes(q) && !org.includes(q) && !serial.includes(q)) return false;
        }
        if (valStatus !== "all") {
          const notAfter = v.certificateNotAfter ? new Date(v.certificateNotAfter) : null;
          if (certStatus(notAfter) !== valStatus) return false;
        }
        return true;
      });
  }, [validations, valSearch, valStatus]);

  // ── Staff certs: exclude James Smith, filter ─────────────────────────────
  const filteredStaffCerts = useMemo(() => {
    return (staffData?.staff ?? [])
      .filter((s) => {
        const full = `${s.first_name} ${s.last_name}`.toLowerCase();
        return !full.includes("james smith");
      })
      .filter((s) => {
        const q = staffSearch.toLowerCase();
        if (q) {
          const name = `${s.first_name} ${s.last_name}`.toLowerCase();
          const email = (s.email ?? "").toLowerCase();
          const serial = (s.cert_serial ?? "").toLowerCase();
          const dept = (s.department ?? "").toLowerCase();
          if (!name.includes(q) && !email.includes(q) && !serial.includes(q) && !dept.includes(q)) return false;
        }
        if (staffStatus !== "all") {
          const notAfter = s.cert_not_after ? new Date(s.cert_not_after) : null;
          if (certStatus(notAfter) !== staffStatus) return false;
        }
        return true;
      });
  }, [staffData, staffSearch, staffStatus]);

  return (
    <AppLayout title="Certificate Manager">
      <Tabs defaultValue="validation" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="validation" className="flex items-center gap-1.5">
            <Award className="h-3.5 w-3.5" />
            Validation
            <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">{filteredValCerts.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="staff" className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Staff PKI
            <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">{filteredStaffCerts.length}</Badge>
          </TabsTrigger>
        </TabsList>

        {/* ── Validation Certs Tab ── */}
        <TabsContent value="validation" className="space-y-4">
          <p className="text-sm text-slate-500">
            Certificates extracted from validated documents. Deduplicated by serial number. Click a card to view details.
          </p>
          <FilterBar
            search={valSearch} onSearch={setValSearch}
            statusFilter={valStatus} onStatusFilter={setValStatus}
          />
          {valLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 text-blue-500 animate-spin" />
            </div>
          ) : filteredValCerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              <Award className="h-12 w-12 mb-3 opacity-30" />
              <p className="font-medium">No certificates found</p>
              <p className="text-sm mt-1">Validate signed documents to extract certificate information.</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredValCerts.map((v) => (
                <ValidationCertCard key={v.id} v={v} onClick={() => setSelectedValCert(v)} />
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── Staff PKI Tab ── */}
        <TabsContent value="staff" className="space-y-4">
          <p className="text-sm text-slate-500">
            All provisioned staff certificates issued by the Internal CA. Click a card to view details.
          </p>
          <FilterBar
            search={staffSearch} onSearch={setStaffSearch}
            statusFilter={staffStatus} onStatusFilter={setStaffStatus}
          />
          {staffLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 text-indigo-500 animate-spin" />
            </div>
          ) : filteredStaffCerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              <Users className="h-12 w-12 mb-3 opacity-30" />
              <p className="font-medium">No staff certificates found</p>
              <p className="text-sm mt-1">Run the Staff PKI provisioning job to generate certificates.</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredStaffCerts.map((s) => (
                <StaffCertCard key={s.staff_id} s={s} onClick={() => setSelectedStaffCert(s)} />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* ── Detail dialogs ── */}
      {selectedValCert && (
        <ValidationCertDetail
          v={selectedValCert}
          open={!!selectedValCert}
          onClose={() => setSelectedValCert(null)}
        />
      )}
      {selectedStaffCert && (
        <StaffCertDetail
          s={selectedStaffCert}
          open={!!selectedStaffCert}
          onClose={() => setSelectedStaffCert(null)}
        />
      )}
    </AppLayout>
  );
}
