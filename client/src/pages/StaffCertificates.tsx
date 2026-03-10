/**
 * StaffCertificates.tsx
 *
 * Unified Staff Certificate Management page:
 *   Tab 1 — Certificate Roster (list all staff certs, revoke, download)
 *   Tab 2 — Issue via Internal CA (instant, free, for Shahul/Nasrin/Rish)
 *   Tab 3 — Import External Certificate (PEM or PFX from DigiCert, Sectigo, GlobalSign, etc.)
 *   Tab 4 — External CA Providers (guide + links to buy from commercial CAs)
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  ShieldCheck,
  Upload,
  Plus,
  Trash2,
  RefreshCw,
  Download,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Clock,
  XCircle,
  Building2,
  User,
  Award,
  Globe,
} from "lucide-react";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string) {
  switch (status) {
    case "active":   return <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30"><CheckCircle2 className="w-3 h-3 mr-1" />Active</Badge>;
    case "expired":  return <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30"><Clock className="w-3 h-3 mr-1" />Expired</Badge>;
    case "revoked":  return <Badge className="bg-red-500/15 text-red-400 border-red-500/30"><XCircle className="w-3 h-3 mr-1" />Revoked</Badge>;
    case "pending":  return <Badge className="bg-blue-500/15 text-blue-400 border-blue-500/30"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
    default:         return <Badge variant="outline">{status}</Badge>;
  }
}

function levelBadge(level: number) {
  const map: Record<number, { label: string; cls: string }> = {
    1: { label: "L1 Officer",  cls: "bg-sky-500/15 text-sky-400 border-sky-500/30" },
    2: { label: "L2 Manager",  cls: "bg-violet-500/15 text-violet-400 border-violet-500/30" },
    3: { label: "L3 Director", cls: "bg-amber-500/15 text-amber-400 border-amber-500/30" },
  };
  const m = map[level] ?? { label: `Level ${level}`, cls: "" };
  return <Badge className={m.cls}>{m.label}</Badge>;
}

function sourceBadge(source: string, provider?: string | null) {
  if (source === "internal") return <Badge variant="outline" className="text-xs"><Building2 className="w-3 h-3 mr-1" />Internal CA</Badge>;
  return <Badge variant="outline" className="text-xs border-blue-500/40 text-blue-400"><Globe className="w-3 h-3 mr-1" />{provider ?? "External"}</Badge>;
}

function fmtDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function daysUntil(d: Date | string | null | undefined) {
  if (!d) return null;
  const diff = Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
  return diff;
}

// ─── External CA Providers Guide ─────────────────────────────────────────────

const CA_PROVIDERS = [
  {
    name: "DigiCert",
    country: "USA",
    type: "Individual / Org Document Signing",
    price: "USD 199 – 499 / year",
    trust: "Adobe, Microsoft, eIDAS",
    url: "https://www.digicert.com/signing/document-signing-certificates",
    recommended: true,
    notes: "Industry gold standard. Used by enterprises and governments worldwide.",
  },
  {
    name: "GlobalSign",
    country: "Belgium / UK",
    type: "PersonalSign / OrganisationSign",
    price: "USD 149 – 399 / year",
    trust: "Adobe, Microsoft, eIDAS Qualified",
    url: "https://www.globalsign.com/en/personal-trust/",
    recommended: true,
    notes: "Offers eIDAS Qualified certificates — legally equivalent to handwritten signatures in the EU.",
  },
  {
    name: "Sectigo",
    country: "USA",
    type: "Personal Authentication / Document Signing",
    price: "USD 99 – 299 / year",
    trust: "Adobe, Microsoft, eIDAS",
    url: "https://sectigo.com/ssl-certificates-tls/document-signing",
    recommended: false,
    notes: "Largest CA by volume. Cost-effective for small teams (3 staff ≈ USD 300–450/year).",
  },
  {
    name: "Entrust",
    country: "USA / Canada",
    type: "Document Signing",
    price: "USD 299 – 699 / year",
    trust: "Adobe, Microsoft, ESIGN, PIPEDA",
    url: "https://www.entrust.com/digital-security/certificate-solutions/products/digital-signing/",
    recommended: false,
    notes: "Preferred by US federal agencies and financial institutions.",
  },
  {
    name: "IdenTrust",
    country: "USA",
    type: "Document Signing",
    price: "USD 149 – 349 / year",
    trust: "ESIGN, UETA, HIPAA",
    url: "https://www.identrust.com/certificates/document",
    recommended: false,
    notes: "Widely used in US healthcare and legal sectors.",
  },
  {
    name: "Certum (Asseco)",
    country: "Poland",
    type: "Qualified Electronic Signature (QES)",
    price: "EUR 80 – 200 / year",
    trust: "eIDAS Qualified, Adobe",
    url: "https://www.certum.eu/en/cert_offer_en/qualified-certificates/",
    recommended: false,
    notes: "Most affordable option with eIDAS Qualified status. SimplySign app for mobile signing.",
  },
  {
    name: "SwissSign",
    country: "Switzerland",
    type: "Qualified Electronic Signature (QES)",
    price: "CHF 150 – 400 / year",
    trust: "ZertES, eIDAS, Adobe",
    url: "https://www.swisssign.com/en/",
    recommended: false,
    notes: "Swiss-law qualified signatures. Highest legal standing in Switzerland.",
  },
];

// ─── Issue Internal Cert Form ─────────────────────────────────────────────────

function IssueInternalForm({ onSuccess }: { onSuccess: () => void }) {
  const [form, setForm] = useState({
    staffName: "",
    staffEmail: "",
    staffRole: "",
    department: "",
    signingLevel: "1",
    validityDays: "730",
    notes: "",
  });

  const issue = trpc.staffCerts.issueInternal.useMutation({
    onSuccess: (data) => {
      toast.success(`Certificate ID: ${data.id} issued successfully.`);
      setForm({ staffName: "", staffEmail: "", staffRole: "", department: "", signingLevel: "1", validityDays: "730", notes: "" });
      onSuccess();
    },
    onError: (err) => toast.error(err.message),
  });

  const presets = [
    { name: "Shahul",  email: "shahul@organisation.com",  role: "Director",        dept: "Management",  level: "3" },
    { name: "Nasrin",  email: "nasrin@organisation.com",  role: "Manager",         dept: "Procurement", level: "2" },
    { name: "Rish",    email: "rish@organisation.com",    role: "Junior Officer",  dept: "Procurement", level: "1" },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Presets */}
      <div>
        <p className="text-sm text-muted-foreground mb-3">Quick fill for your staff:</p>
        <div className="flex gap-2 flex-wrap">
          {presets.map((p) => (
            <Button
              key={p.name}
              variant="outline"
              size="sm"
              onClick={() => setForm(f => ({ ...f, staffName: p.name, staffEmail: p.email, staffRole: p.role, department: p.dept, signingLevel: p.level }))}
            >
              <User className="w-3 h-3 mr-1" /> {p.name}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Full Name *</Label>
          <Input placeholder="e.g. Shahul" value={form.staffName} onChange={e => setForm(f => ({ ...f, staffName: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Email Address *</Label>
          <Input type="email" placeholder="shahul@org.com" value={form.staffEmail} onChange={e => setForm(f => ({ ...f, staffEmail: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Job Role / Title</Label>
          <Input placeholder="e.g. Director" value={form.staffRole} onChange={e => setForm(f => ({ ...f, staffRole: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Department</Label>
          <Input placeholder="e.g. Procurement" value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Signing Authority Level *</Label>
          <Select value={form.signingLevel} onValueChange={v => setForm(f => ({ ...f, signingLevel: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Level 1 — Officer (up to QAR 10,000)</SelectItem>
              <SelectItem value="2">Level 2 — Manager (QAR 10,001 – 100,000)</SelectItem>
              <SelectItem value="3">Level 3 — Director (above QAR 100,000)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Certificate Validity</Label>
          <Select value={form.validityDays} onValueChange={v => setForm(f => ({ ...f, validityDays: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="365">1 Year (365 days)</SelectItem>
              <SelectItem value="730">2 Years (730 days)</SelectItem>
              <SelectItem value="1095">3 Years (1095 days)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label>Notes (optional)</Label>
          <Textarea placeholder="Any additional notes about this certificate..." value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} />
        </div>
      </div>

      <div className="bg-muted/30 rounded-lg p-4 text-sm text-muted-foreground space-y-1">
        <p className="font-medium text-foreground">What happens when you issue:</p>
        <p>• A 2048-bit RSA key pair is generated using Node.js 18 crypto</p>
        <p>• A self-signed X.509 certificate is created with your staff member's details embedded in the Subject DN</p>
        <p>• The certificate and private key are securely stored in S3 (encrypted at rest)</p>
        <p>• The certificate is immediately available for document signing</p>
      </div>

      <Button
        className="w-full"
        disabled={!form.staffName || !form.staffEmail || issue.isPending}
        onClick={() => issue.mutate({
          staffName: form.staffName,
          staffEmail: form.staffEmail,
          staffRole: form.staffRole || undefined,
          department: form.department || undefined,
          signingLevel: parseInt(form.signingLevel),
          validityDays: parseInt(form.validityDays),
          notes: form.notes || undefined,
        })}
      >
        {issue.isPending ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Generating Certificate...</> : <><ShieldCheck className="w-4 h-4 mr-2" />Issue Certificate via Internal CA</>}
      </Button>
    </div>
  );
}

// ─── Import External Cert Form ────────────────────────────────────────────────

function ImportExternalForm({ onSuccess }: { onSuccess: () => void }) {
  const [form, setForm] = useState({
    staffName: "",
    staffEmail: "",
    staffRole: "",
    department: "",
    signingLevel: "1",
    externalProvider: "",
    importType: "pem",
    certPem: "",
    pfxBase64: "",
    pfxPassword: "",
    notes: "",
  });

  const importMut = trpc.staffCerts.importExternal.useMutation({
    onSuccess: (data) => {
      toast.success(`External certificate ID: ${data.id} imported successfully.`);
      setForm({ staffName: "", staffEmail: "", staffRole: "", department: "", signingLevel: "1", externalProvider: "", importType: "pem", certPem: "", pfxBase64: "", pfxPassword: "", notes: "" });
      onSuccess();
    },
    onError: (err) => toast.error(err.message),
  });

  function handlePfxFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const b64 = (ev.target?.result as string).split(",")[1] ?? "";
      setForm(f => ({ ...f, pfxBase64: b64 }));
    };
    reader.readAsDataURL(file);
  }

  function handlePemFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setForm(f => ({ ...f, certPem: ev.target?.result as string ?? "" }));
    reader.readAsText(file);
  }

  return (
    <div className="space-y-6">
      <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-4 text-sm">
        <p className="font-medium text-blue-400 mb-1">Supported certificate formats</p>
        <p className="text-muted-foreground">Upload a <strong>PEM certificate</strong> (.pem, .crt, .cer) or a <strong>PFX/P12 bundle</strong> (.pfx, .p12) purchased from DigiCert, Sectigo, GlobalSign, Entrust, IdenTrust, Certum, or any trusted CA.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Staff Full Name *</Label>
          <Input placeholder="e.g. Shahul" value={form.staffName} onChange={e => setForm(f => ({ ...f, staffName: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Staff Email *</Label>
          <Input type="email" placeholder="shahul@org.com" value={form.staffEmail} onChange={e => setForm(f => ({ ...f, staffEmail: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Job Role</Label>
          <Input placeholder="e.g. Director" value={form.staffRole} onChange={e => setForm(f => ({ ...f, staffRole: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Department</Label>
          <Input placeholder="e.g. Procurement" value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Certificate Authority (Provider) *</Label>
          <Select value={form.externalProvider} onValueChange={v => setForm(f => ({ ...f, externalProvider: v }))}>
            <SelectTrigger><SelectValue placeholder="Select CA provider..." /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DigiCert">DigiCert</SelectItem>
              <SelectItem value="GlobalSign">GlobalSign</SelectItem>
              <SelectItem value="Sectigo">Sectigo</SelectItem>
              <SelectItem value="Entrust">Entrust</SelectItem>
              <SelectItem value="IdenTrust">IdenTrust</SelectItem>
              <SelectItem value="Certum">Certum (Asseco)</SelectItem>
              <SelectItem value="SwissSign">SwissSign</SelectItem>
              <SelectItem value="Other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Signing Authority Level *</Label>
          <Select value={form.signingLevel} onValueChange={v => setForm(f => ({ ...f, signingLevel: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Level 1 — Officer (up to QAR 10,000)</SelectItem>
              <SelectItem value="2">Level 2 — Manager (QAR 10,001 – 100,000)</SelectItem>
              <SelectItem value="3">Level 3 — Director (above QAR 100,000)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Import type selector */}
      <div className="space-y-2">
        <Label>Certificate Format</Label>
        <div className="flex gap-3">
          <Button variant={form.importType === "pem" ? "default" : "outline"} size="sm" onClick={() => setForm(f => ({ ...f, importType: "pem" }))}>PEM / CRT / CER</Button>
          <Button variant={form.importType === "pfx" ? "default" : "outline"} size="sm" onClick={() => setForm(f => ({ ...f, importType: "pfx" }))}>PFX / P12 Bundle</Button>
        </div>
      </div>

      {form.importType === "pem" ? (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Upload PEM Certificate File</Label>
            <Input type="file" accept=".pem,.crt,.cer" onChange={handlePemFile} />
          </div>
          <div className="space-y-2">
            <Label>Or paste PEM content directly</Label>
            <Textarea
              placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
              value={form.certPem}
              onChange={e => setForm(f => ({ ...f, certPem: e.target.value }))}
              rows={6}
              className="font-mono text-xs"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Upload PFX / P12 Bundle File *</Label>
            <Input type="file" accept=".pfx,.p12" onChange={handlePfxFile} />
            {form.pfxBase64 && <p className="text-xs text-emerald-400">✓ File loaded ({Math.round(form.pfxBase64.length * 0.75 / 1024)} KB)</p>}
          </div>
          <div className="space-y-2">
            <Label>PFX Password (if protected)</Label>
            <Input type="password" placeholder="Leave empty if no password" value={form.pfxPassword} onChange={e => setForm(f => ({ ...f, pfxPassword: e.target.value }))} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label>Notes (optional)</Label>
        <Textarea placeholder="e.g. Purchased from DigiCert, order #12345, expires 2027-03-01" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} />
      </div>

      <Button
        className="w-full"
        disabled={!form.staffName || !form.staffEmail || !form.externalProvider || (!form.certPem && !form.pfxBase64) || importMut.isPending}
        onClick={() => importMut.mutate({
          staffName: form.staffName,
          staffEmail: form.staffEmail,
          staffRole: form.staffRole || undefined,
          department: form.department || undefined,
          signingLevel: parseInt(form.signingLevel),
          externalProvider: form.externalProvider,
          certPem: form.certPem || undefined,
          pfxBase64: form.pfxBase64 || undefined,
          pfxPassword: form.pfxPassword || undefined,
          notes: form.notes || undefined,
        })}
      >
        {importMut.isPending ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Importing...</> : <><Upload className="w-4 h-4 mr-2" />Import External Certificate</>}
      </Button>
    </div>
  );
}

// ─── Certificate Roster ───────────────────────────────────────────────────────

function CertRoster({ refresh }: { refresh: number }) {
  const { data: certs, refetch, isLoading } = trpc.staffCerts.list.useQuery(undefined, {
    refetchInterval: false,
  });

  // refetch when parent signals
  const [prev, setPrev] = useState(refresh);
  if (refresh !== prev) { setPrev(refresh); refetch(); }

  const revoke = trpc.staffCerts.revoke.useMutation({
    onSuccess: () => { toast.success("Certificate revoked"); refetch(); },
    onError: (err) => toast.error(err.message),
  });

  const del = trpc.staffCerts.delete.useMutation({
    onSuccess: () => { toast.success("Certificate deleted"); refetch(); },
    onError: (err) => toast.error(err.message),
  });

  if (isLoading) return <div className="flex items-center justify-center py-12"><RefreshCw className="w-5 h-5 animate-spin text-muted-foreground" /></div>;
  if (!certs?.length) return (
    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
      <ShieldCheck className="w-12 h-12 opacity-20" />
      <p className="text-sm">No staff certificates yet. Issue or import one to get started.</p>
    </div>
  );

  return (
    <div className="rounded-md border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Staff Member</TableHead>
            <TableHead>Source</TableHead>
            <TableHead>Level</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>Fingerprint</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {certs.map((cert) => {
            const days = daysUntil(cert.notAfter);
            const expiringSoon = days !== null && days > 0 && days <= 60;
            return (
              <TableRow key={cert.id}>
                <TableCell>
                  <div>
                    <p className="font-medium">{cert.staffName}</p>
                    <p className="text-xs text-muted-foreground">{cert.staffEmail}</p>
                    {cert.staffRole && <p className="text-xs text-muted-foreground">{cert.staffRole}{cert.department ? ` · ${cert.department}` : ""}</p>}
                  </div>
                </TableCell>
                <TableCell>{sourceBadge(cert.certSource, cert.externalProvider)}</TableCell>
                <TableCell>{levelBadge(cert.signingLevel)}</TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    {statusBadge(cert.status)}
                    {expiringSoon && <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 text-xs"><AlertTriangle className="w-3 h-3 mr-1" />Expires in {days}d</Badge>}
                  </div>
                </TableCell>
                <TableCell>
                  <div>
                    <p className="text-sm">{fmtDate(cert.notAfter)}</p>
                    {days !== null && days > 0 && <p className="text-xs text-muted-foreground">{days} days left</p>}
                    {days !== null && days <= 0 && <p className="text-xs text-red-400">Expired {Math.abs(days)}d ago</p>}
                  </div>
                </TableCell>
                <TableCell>
                  <span className="font-mono text-xs text-muted-foreground">{cert.fingerprint ? cert.fingerprint.slice(0, 20) + "…" : "—"}</span>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    {cert.certPem && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Download PEM"
                        onClick={() => {
                          const blob = new Blob([cert.certPem!], { type: "application/x-pem-file" });
                          const a = document.createElement("a");
                          a.href = URL.createObjectURL(blob);
                          a.download = `${cert.staffName.replace(/\s+/g, "_")}_cert.pem`;
                          a.click();
                        }}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                    )}
                    {cert.status === "active" && (
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="ghost" size="icon" title="Revoke certificate" className="text-amber-400 hover:text-amber-300">
                            <AlertTriangle className="w-4 h-4" />
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Revoke Certificate</DialogTitle>
                            <DialogDescription>
                              Revoking <strong>{cert.staffName}</strong>'s certificate will prevent them from signing new documents. This action cannot be undone.
                            </DialogDescription>
                          </DialogHeader>
                          <DialogFooter>
                            <Button variant="outline">Cancel</Button>
                            <Button
                              variant="destructive"
                              onClick={() => revoke.mutate({ id: cert.id, reason: "Revoked by admin" })}
                              disabled={revoke.isPending}
                            >
                              {revoke.isPending ? "Revoking…" : "Revoke Certificate"}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="ghost" size="icon" title="Delete" className="text-red-400 hover:text-red-300">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Delete Certificate Record</DialogTitle>
                          <DialogDescription>
                            This permanently deletes the certificate record for <strong>{cert.staffName}</strong>. The certificate itself will no longer be accessible.
                          </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <Button variant="outline">Cancel</Button>
                          <Button variant="destructive" onClick={() => del.mutate({ id: cert.id })} disabled={del.isPending}>
                            {del.isPending ? "Deleting…" : "Delete"}
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

// ─── External CA Providers Guide ─────────────────────────────────────────────

function ExternalCAGuide() {
  return (
    <div className="space-y-6">
      <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-4 text-sm">
        <p className="font-medium text-amber-400 mb-1 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />Important: Let's Encrypt cannot sign documents</p>
        <p className="text-muted-foreground">Let's Encrypt issues <strong>TLS/SSL certificates</strong> for websites only. They do not include the <code>digitalSignature</code> / <code>nonRepudiation</code> key usage required for document signing. Adobe Acrobat and all compliant validators will reject them.</p>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-3 text-muted-foreground uppercase tracking-wider">Trusted Western Certificate Authorities for Document Signing</h3>
        <div className="grid grid-cols-1 gap-3">
          {CA_PROVIDERS.map((ca) => (
            <Card key={ca.name} className={`border ${ca.recommended ? "border-emerald-500/30 bg-emerald-500/5" : "border-border"}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold">{ca.name}</span>
                      <Badge variant="outline" className="text-xs">{ca.country}</Badge>
                      {ca.recommended && <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-xs"><Award className="w-3 h-3 mr-1" />Recommended</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground mb-1">{ca.type}</p>
                    <p className="text-xs text-muted-foreground">{ca.notes}</p>
                    <div className="flex gap-4 mt-2 text-xs">
                      <span className="text-emerald-400 font-medium">{ca.price}</span>
                      <span className="text-muted-foreground">Trusted by: {ca.trust}</span>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <a href={ca.url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="w-3 h-3 mr-1" /> Buy
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <div className="bg-muted/30 rounded-lg p-4 text-sm space-y-2">
        <p className="font-medium">After purchasing, come back and use the <strong>Import External Certificate</strong> tab to upload your PFX/P12 or PEM file.</p>
        <p className="text-muted-foreground">The platform supports all standard certificate formats from any trusted CA. Your certificate will be stored securely and immediately available for document signing.</p>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffCertificates() {
  const [refreshCount, setRefreshCount] = useState(0);
  const { user } = useAuth();

  return (
    <div className="p-6 space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            Staff Certificate Management
          </h1>
          <p className="text-muted-foreground mt-1">
            Issue digital certificates for Shahul, Nasrin, and Rish via the Internal CA, or import externally purchased certificates from DigiCert, Sectigo, GlobalSign, and others.
          </p>
        </div>
      </div>

      <Tabs defaultValue="roster">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="roster"><ShieldCheck className="w-4 h-4 mr-1" />Certificate Roster</TabsTrigger>
          <TabsTrigger value="issue"><Plus className="w-4 h-4 mr-1" />Issue (Internal CA)</TabsTrigger>
          <TabsTrigger value="import"><Upload className="w-4 h-4 mr-1" />Import External Cert</TabsTrigger>
          <TabsTrigger value="buy"><Globe className="w-4 h-4 mr-1" />Buy from CA</TabsTrigger>
        </TabsList>

        <TabsContent value="roster" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Active Staff Certificates</CardTitle>
              <CardDescription>All certificates issued to your staff members. Download PEM files, revoke, or delete records.</CardDescription>
            </CardHeader>
            <CardContent>
              <CertRoster refresh={refreshCount} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="issue" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Issue Certificate via Internal CA</CardTitle>
              <CardDescription>
                Generate a free, instant digital certificate for any staff member using the built-in Certificate Authority. Certificates are cryptographically valid and can be used immediately for document signing within your organisation.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <IssueInternalForm onSuccess={() => setRefreshCount(c => c + 1)} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="import" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Import External Certificate</CardTitle>
              <CardDescription>
                Upload a certificate purchased from DigiCert, Sectigo, GlobalSign, Entrust, IdenTrust, Certum, or any trusted CA. Supports PEM (.pem, .crt, .cer) and PFX/P12 bundles (.pfx, .p12).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ImportExternalForm onSuccess={() => setRefreshCount(c => c + 1)} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="buy" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Purchase from a Trusted Certificate Authority</CardTitle>
              <CardDescription>
                Compare Western commercial CAs that issue document signing certificates recognised globally by Adobe, Microsoft, and legal frameworks (eIDAS, ESIGN/UETA).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ExternalCAGuide />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
