/**
 * Dashboard — PhD-level overview with comprehensive Alt+F1 contextual help
 * Every metric card, chart, table row, button, status badge, and data field
 * is wrapped in HelpNode for instant plain-language explanation.
 */
import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { HelpNode, HelpButton } from "@/components/HelpSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import PendingDocumentsCard from "@/components/secureAccess/PendingDocumentsCard";
import {
  FileText, CheckCircle2, XCircle, Clock, Shield, TrendingUp,
  ArrowRight, Upload, Search, FileSignature, Lock, BookOpen,
  Activity, AlertTriangle
} from "lucide-react";
import { Link } from "wouter";
import { formatDistanceToNow } from "date-fns";
import {
  AreaChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from "recharts";

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    valid:      { label: "Valid",      className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    signed:     { label: "Signed",     className: "bg-purple-50 text-purple-700 border-purple-200" },
    invalid:    { label: "Invalid",    className: "bg-red-50 text-red-700 border-red-200" },
    warning:    { label: "Warning",    className: "bg-amber-50 text-amber-700 border-amber-200" },
    pending:    { label: "Pending",    className: "bg-slate-50 text-muted-foreground border-border" },
    validating: { label: "Validating", className: "bg-blue-50 text-blue-700 border-blue-200" },
    pending_access: { label: "Pending Access", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    accessed:  { label: "Accessed",  className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    error:      { label: "Error",      className: "bg-red-50 text-red-600 border-red-200" },
  };
  const s = map[status] ?? map.pending;
  return <Badge variant="outline" className={s.className}>{s.label}</Badge>;
}

// ─── Trend data (illustrative — replace with live audit-log aggregation) ──────

const trendData = [
  { day: "Mon", validations: 12, signed: 4 },
  { day: "Tue", validations: 19, signed: 7 },
  { day: "Wed", validations: 8,  signed: 2 },
  { day: "Thu", validations: 23, signed: 9 },
  { day: "Fri", validations: 15, signed: 5 },
  { day: "Sat", validations: 6,  signed: 1 },
  { day: "Sun", validations: 10, signed: 3 },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { data: docStats }    = trpc.documents.stats.useQuery();
  const { data: valStats }    = trpc.validations.stats.useQuery();
  const { data: recentDocs }  = trpc.documents.list.useQuery({ limit: 5, offset: 0 });
  const { data: activeProvider } = trpc.caProvider.getActive.useQuery();

  const pieData = docStats ? [
    { name: "Valid",   value: docStats.valid,   color: "#22c55e" },
    { name: "Invalid", value: docStats.invalid, color: "#ef4444" },
    { name: "Pending", value: docStats.pending, color: "#3b82f6" },
    { name: "Error",   value: docStats.error,   color: "#6b7280" },
  ].filter(d => d.value > 0) : [];

  return (
    <AppLayout title="Dashboard">
      <div className="space-y-6">

        {/* ── Welcome Banner ── */}
        <HelpNode
          id="dash-banner"
          title="Platform Overview Banner"
          description="This banner identifies the system as a PKI-based Digital Signature Validation Platform. It supports three ETSI Advanced Electronic Signature formats: PAdES (PDF Advanced Electronic Signatures, ETSI EN 319 122-1), CAdES (CMS Advanced Electronic Signatures, ETSI EN 319 122-1), and XAdES (XML Advanced Electronic Signatures, ETSI EN 319 132-1). Use the 'Upload Document' button to begin a validation immediately."
          standard="ETSI EN 319 122-1 / EN 319 132-1"
          category="general"
        >
          <div className="bg-gradient-to-r from-blue-600 to-blue-700 rounded-xl p-5 text-white flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold">Digital Signature Validation Platform</h2>
              <p className="text-blue-100 text-sm mt-0.5">
                PKI-based validation for PAdES · CAdES · XAdES · JAdES · W3C VC
              </p>
            </div>
            <div className="flex gap-2">
              <HelpNode
                id="banner-sign-btn"
                title="Sign Document Button"
                description="Opens the guided 6-step Document Signing Workflow. You will: (1) upload a document, (2) select a certificate/key pair, (3) choose a signature format, (4) configure parameters such as signature level (B, T, LT, LTA) and hash algorithm, (5) apply the cryptographic signature using node-forge, and (6) download the signed file. The signed document is automatically saved to history."
                standard="ETSI EN 319 102-1 / RFC 5652"
                category="signature"
              >
                <Link href="/sign">
                  <Button variant="secondary" size="sm" className="bg-white/20 text-white hover:bg-white/30 border-white/30 gap-2">
                    <FileSignature className="h-4 w-4" />
                    Sign
                  </Button>
                </Link>
              </HelpNode>
              <HelpNode
                id="banner-validate-btn"
                title="Upload & Validate Button"
                description="Opens the document upload interface. After uploading, the platform runs a 7-stage validation pipeline: (1) auto-detect signature format, (2) extract signature bytes, (3) build the X.509 certificate chain, (4) query OCSP for real-time revocation status, (5) fall back to CRL if OCSP is unavailable, (6) verify the RFC 3161 timestamp token, (7) compute a 0–100 risk score and ETSI compliance level."
                standard="RFC 5280 / RFC 6960 / RFC 3161"
                category="signature"
              >
                <Link href="/validate">
                  <Button variant="secondary" size="sm" className="bg-card text-blue-700 hover:bg-blue-50 gap-2">
                    <Upload className="h-4 w-4" />
                    Upload Document
                  </Button>
                </Link>
              </HelpNode>
            </div>
          </div>
        </HelpNode>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">

          <HelpNode
            id="kpi-total"
            title="Total Documents"
            description="The cumulative count of all documents ever processed — both signed (outgoing) and validated (incoming). Each document is stored permanently in SQL Server with its filename, file size, MIME type, S3 URL, status, signature format, signer identity, risk score, and compliance level."
            category="general"
          >
            <Card className="border-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="bg-blue-50 rounded-lg p-2">
                    <FileText className="h-4 w-4 text-blue-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-foreground">{docStats?.total ?? 0}</p>
                <p className="text-xs text-slate-500 mt-0.5">Total Documents</p>
              </CardContent>
            </Card>
          </HelpNode>

          <HelpNode
            id="kpi-valid"
            title="Valid Signatures"
            description="Documents where ALL checks passed: (1) cryptographic signature integrity verified (hash match), (2) certificate chain validated to a trusted root CA, (3) certificate not expired at time of signing, (4) certificate not revoked per OCSP or CRL, and (5) RFC 3161 timestamp within the certificate's validity window. All five must pass for a 'Valid' result."
            standard="ETSI EN 319 102-1 §5.2"
            category="signature"
          >
            <Card className="border-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="bg-emerald-50 rounded-lg p-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-emerald-600">{docStats?.valid ?? 0}</p>
                <p className="text-xs text-slate-500 mt-0.5">Valid Signatures</p>
              </CardContent>
            </Card>
          </HelpNode>

          <HelpNode
            id="kpi-invalid"
            title="Invalid / Failed Signatures"
            description="Documents that failed one or more validation checks. The most common failure reasons are: (1) document modified after signing — the SHA-256 hash of the document no longer matches the hash stored in the signature, (2) certificate revoked by the CA — the OCSP responder or CRL returned a 'revoked' status, (3) certificate expired — the signing certificate was not valid at the time of signing, (4) broken certificate chain — the issuer certificate could not be found in the trust store."
            standard="RFC 5280 §6.1 / RFC 6960 §2.2"
            category="signature"
          >
            <Card className="border-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="bg-red-50 rounded-lg p-2">
                    <XCircle className="h-4 w-4 text-red-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-red-600">
                  {(docStats?.invalid ?? 0) + (docStats?.error ?? 0)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">Invalid / Failed</p>
              </CardContent>
            </Card>
          </HelpNode>

          <HelpNode
            id="kpi-pending"
            title="Pending / In Progress"
            description="Documents currently being processed by the validation pipeline. The pipeline has 7 sequential stages: format detection → signature extraction → certificate chain building → OCSP query → CRL fallback → timestamp verification → risk scoring. A document stays in 'pending' or 'validating' state until all stages complete. Large PDF files may take a few seconds longer due to byte-range extraction."
            category="general"
          >
            <Card className="border-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="bg-amber-50 rounded-lg p-2">
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-amber-600">{docStats?.pending ?? 0}</p>
                <p className="text-xs text-slate-500 mt-0.5">Pending Review</p>
              </CardContent>
            </Card>
          </HelpNode>
        </div>

        {/* ── Pending Documents (Private Key Gated) ── */}
        <PendingDocumentsCard />

        {/* ── Charts + Right Column ── */}
        <div className="grid lg:grid-cols-3 gap-6">

          {/* ── Left: Recent Docs + Trend Chart ── */}
          <div className="lg:col-span-2 space-y-4">

            {/* Trend Chart */}
            <HelpNode
              id="chart-trend"
              title="Weekly Validation & Signing Trend"
              description="A 7-day area chart showing daily validation activity (blue) and document signing activity (purple). Use this to identify peak usage days, spot anomalies (e.g., a sudden spike in invalid signatures may indicate a certificate expiry event or a targeted document tampering attempt), and plan certificate renewal schedules. This chart currently shows illustrative data; it will be driven by live audit log aggregation in a future release."
              category="general"
            >
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-blue-600" />
                    Weekly Activity Trend
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={trendData}>
                      <defs>
                        <linearGradient id="valGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="signGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#a855f7" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="day" tick={{ fill: "#94a3b8", fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 11, color: "#64748b" }} />
                      <Area type="monotone" dataKey="validations" stroke="#3b82f6" fill="url(#valGrad)" strokeWidth={2} name="Validations" />
                      <Area type="monotone" dataKey="signed"      stroke="#a855f7" fill="url(#signGrad)" strokeWidth={2} name="Signed" />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </HelpNode>

            {/* Recent Documents */}
            <HelpNode
              id="recent-docs-table"
              title="Recent Documents"
              description="The 5 most recently processed documents. Each row shows the document name, detected signature format, time since processing, and current validation status. Click any row to open the full validation report, which includes the certificate chain, OCSP response details, timestamp token, risk score breakdown, and ETSI EN 319 102-1 compliance level."
              category="signature"
            >
              <Card className="border-border">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-semibold text-muted-foreground">Recent Documents</CardTitle>
                    <HelpNode
                      id="recent-view-all-btn"
                      title="View All Documents"
                      description="Navigates to the Document History page, which shows every signed and validated document with advanced filters for direction (signed out / validated in), status, format, and date range. All records are stored permanently in SQL Server."
                      category="general"
                    >
                      <Link href="/history">
                        <Button variant="ghost" size="sm" className="text-xs text-blue-600 gap-1 h-7">
                          View all <ArrowRight className="h-3 w-3" />
                        </Button>
                      </Link>
                    </HelpNode>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {!recentDocs || recentDocs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                      <FileText className="h-8 w-8 mb-2 opacity-40" />
                      <p className="text-sm">No documents yet</p>
                      <Link href="/validate">
                        <Button variant="outline" size="sm" className="mt-3 text-xs">Validate your first document</Button>
                      </Link>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {recentDocs.map((doc) => (
                        <HelpNode
                          key={doc.id}
                          id={`doc-row-${doc.id}`}
                          title="Document Row"
                          description="Each row represents one document in the system. The filename is the original name of the uploaded file. The format badge (PAdES/CAdES/XAdES) is auto-detected from the file structure. The status badge shows the current validation state. Click the row to view the full cryptographic report."
                          standard="ETSI EN 319 102-1"
                          category="signature"
                        >
                          <Link href={`/documents/${doc.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer">
                              <div className="bg-slate-100 rounded-lg p-2 flex-shrink-0">
                                <FileText className="h-4 w-4 text-slate-500" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <HelpNode
                                  id={`doc-name-${doc.id}`}
                                  title="Document Filename"
                                  description="The original filename of the uploaded document. The file is stored in S3 (cloud object storage) and referenced by a unique key. The filename is preserved exactly as uploaded for audit trail purposes."
                                  category="general"
                                >
                                  <p className="text-sm font-medium text-slate-800 truncate">{doc.originalName}</p>
                                </HelpNode>
                                <div className="flex items-center gap-2 mt-0.5">
                                  {doc.signatureFormat && (
                                    <HelpNode
                                      id={`doc-format-${doc.id}`}
                                      title="Signature Format Badge"
                                      description="The auto-detected ETSI signature format. PAdES = PDF Advanced Electronic Signature (embedded in PDF byte-range). CAdES = CMS Advanced Electronic Signature (PKCS#7/CMS structure). XAdES = XML Advanced Electronic Signature (XML-DSIG enveloped/enveloping). JAdES = JSON Advanced Electronic Signature. VC = W3C Verifiable Credential (JSON-LD)."
                                      standard="ETSI EN 319 122-1 / EN 319 132-1"
                                      category="signature"
                                    >
                                      <span className="text-xs font-medium text-blue-600">{doc.signatureFormat}</span>
                                    </HelpNode>
                                  )}
                                  <HelpNode
                                    id={`doc-time-${doc.id}`}
                                    title="Processing Time"
                                    description="How long ago this document was uploaded and processed. The timestamp is stored in UTC in SQL Server. For compliance purposes, the document's own embedded signature timestamp (from a Timestamp Authority per RFC 3161) is shown in the full validation report."
                                    standard="RFC 3161"
                                    category="general"
                                  >
                                    <span className="text-xs text-slate-400">
                                      {formatDistanceToNow(new Date(doc.createdAt), { addSuffix: true })}
                                    </span>
                                  </HelpNode>
                                </div>
                              </div>
                              <HelpNode
                                id={`doc-status-${doc.id}`}
                                title="Document Status Badge"
                                description="Valid = all PKI checks passed. Signed = document was signed by this platform (outgoing). Invalid = one or more checks failed (see full report for details). Warning = valid but with advisory issues. Pending = queued for processing. Validating = currently running through the 7-stage pipeline. Error = system error during processing."
                                standard="ETSI EN 319 102-1 §5.2"
                                category="signature"
                              >
                                <StatusBadge status={doc.status} />
                              </HelpNode>
                          </Link>
                        </HelpNode>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </HelpNode>
          </div>

          {/* ── Right Column ── */}
          <div className="space-y-4">

            {/* Status Pie */}
            <HelpNode
              id="chart-status-pie"
              title="Validation Status Distribution"
              description="A donut chart showing the proportion of documents in each validation state. A healthy platform should have a large green (Valid) segment. A growing red (Invalid) segment may indicate certificate expiry issues, CA trust problems, or document tampering attempts. The amber (Pending) segment should be small and transient — if it grows, check the validation pipeline for bottlenecks."
              category="signature"
            >
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                    <Activity className="h-4 w-4 text-blue-600" />
                    Status Distribution
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {pieData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={160}>
                      <PieChart>
                        <Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={65} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false} fontSize={9}>
                          {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                        </Pie>
                        <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-[160px] flex items-center justify-center text-slate-400 text-xs text-center">
                      No data yet.<br />Upload a document to begin.
                    </div>
                  )}
                </CardContent>
              </Card>
            </HelpNode>

            {/* Active CA Provider */}
            <HelpNode
              id="ca-provider-card"
              title="Active Certificate Authority Provider"
              description="Shows the currently active CA provider used for certificate issuance and OCSP queries. The platform uses a Strategy Pattern abstraction layer — you can switch between ZeroSSL (free, instant DV), DigiCert (enterprise, <5 min), SSL.com (document signing specialist), or Self-Hosted (EJBCA/Vault) without any code changes. The switch takes effect immediately for all new validation requests."
              standard="RFC 5280 / RFC 6960"
              category="certificate"
            >
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                    <Shield className="h-4 w-4 text-blue-600" />
                    Active CA Provider
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  {activeProvider ? (
                    <div className="space-y-2">
                      <HelpNode
                        id="ca-name"
                        title="CA Provider Name"
                        description="The name of the Certificate Authority currently handling certificate operations. ZeroSSL and Let's Encrypt are free DV (Domain Validation) CAs suitable for TLS. For document signing, SSL.com or DigiCert provide OV (Organisation Validation) and EV (Extended Validation) certificates with legal standing under eIDAS and ESIGN Act."
                        standard="CAB Forum Baseline Requirements"
                        category="certificate"
                      >
                        <div className="flex items-center justify-between">
                          <p className="font-semibold text-foreground">{activeProvider.info.displayName}</p>
                          <HelpNode
                            id="ca-tier"
                            title="Pricing Tier Badge"
                            description="Free = no cost, automated issuance (ZeroSSL, Let's Encrypt). Professional = paid, faster support, OV certificates. Enterprise = SLA-backed, EV certificates, dedicated support (DigiCert, Entrust). Self-Hosted = zero external cost, full control, but certificates are not publicly trusted by default."
                            category="certificate"
                          >
                            <Badge variant="outline" className={
                              activeProvider.info.pricingTier === "free"       ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                              activeProvider.info.pricingTier === "enterprise" ? "bg-purple-50 text-purple-700 border-purple-200" :
                              "bg-blue-50 text-blue-700 border-blue-200"
                            }>
                              {activeProvider.info.pricingTier}
                            </Badge>
                          </HelpNode>
                        </div>
                      </HelpNode>
                      <HelpNode
                        id="ca-speed"
                        title="Certificate Issuance Speed"
                        description="How quickly this CA issues new certificates after a request is submitted. Instant = fully automated ACME protocol (ZeroSSL, Let's Encrypt). Minutes = automated with email/DNS validation (SSL.com). Hours = manual review required for OV/EV. Enterprise CAs like DigiCert can issue DV certificates in under 5 minutes."
                        category="certificate"
                      >
                        <p className="text-xs text-slate-500">{activeProvider.info.issuanceSpeed}</p>
                      </HelpNode>
                      <div className="flex gap-2 mt-2">
                        {activeProvider.info.eIDASCompliant && (
                          <HelpNode
                            id="ca-eidas"
                            title="eIDAS Compliant Badge"
                            description="This CA is recognised as a Qualified Trust Service Provider (QTSP) under the EU eIDAS Regulation (EU 910/2014). Certificates issued by this CA can be used for Qualified Electronic Signatures (QES), which have the same legal effect as handwritten signatures across all 27 EU member states."
                            standard="EU Regulation 910/2014 (eIDAS)"
                            category="compliance"
                          >
                            <Badge variant="outline" className="text-[10px] bg-green-50 text-green-700 border-green-200">eIDAS</Badge>
                          </HelpNode>
                        )}
                        {activeProvider.info.supportsQualifiedSignatures && (
                          <HelpNode
                            id="ca-qes"
                            title="Qualified Electronic Signature Support"
                            description="This CA supports Qualified Electronic Signatures (QES) — the highest level of electronic signature under eIDAS. QES requires a Qualified Certificate issued by a QTSP and a Qualified Signature Creation Device (QSCD). QES has the same legal standing as a handwritten signature in all EU member states."
                            standard="eIDAS Art. 25 / ETSI EN 319 411-2"
                            category="compliance"
                          >
                            <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">QES</Badge>
                          </HelpNode>
                        )}
                      </div>
                      <HelpNode
                        id="ca-manage-btn"
                        title="Manage CA Provider Button"
                        description="Opens the CA Provider Settings page where you can switch between ZeroSSL, DigiCert, SSL.com, and Self-Hosted providers. The switch uses the Strategy Pattern — no code changes required, only a configuration update. The new provider takes effect immediately for all subsequent certificate operations."
                        category="certificate"
                      >
                        <Link href="/ca-provider">
                          <Button variant="outline" size="sm" className="w-full mt-2 text-xs">
                            Manage Provider
                          </Button>
                        </Link>
                      </HelpNode>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Loading CA provider...</p>
                  )}
                </CardContent>
              </Card>
            </HelpNode>

            {/* Validation Summary Bars */}
            <HelpNode
              id="val-summary-card"
              title="Validation Summary Progress Bars"
              description="A breakdown of all validation results by outcome category. Each bar shows the count and percentage of validations in that category. Valid = all PKI checks passed. Invalid = one or more checks failed. Warning = valid but with advisory issues (e.g., weak algorithm, approaching expiry). Error = system error during validation (e.g., network timeout during OCSP query)."
              standard="ETSI EN 319 102-1"
              category="signature"
            >
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-blue-600" />
                    Validation Summary
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 space-y-2">
                  {[
                    { label: "Valid",   value: valStats?.valid   ?? 0, color: "bg-emerald-500",
                      help: "Signatures that passed all 5 PKI checks: integrity, chain, expiry, revocation, and timestamp." },
                    { label: "Invalid", value: valStats?.invalid ?? 0, color: "bg-red-500",
                      help: "Signatures that failed at least one check. See individual reports for the specific failure reason." },
                    { label: "Warning", value: valStats?.warning ?? 0, color: "bg-amber-500",
                      help: "Signatures that are technically valid but have advisory issues, such as a SHA-1 algorithm (deprecated) or a certificate expiring within 30 days." },
                    { label: "Error",   value: valStats?.error   ?? 0, color: "bg-slate-400",
                      help: "Validations that could not complete due to a system error, such as a network timeout during the OCSP query or an unreadable file format." },
                  ].map((item) => {
                    const total = valStats?.total ?? 1;
                    const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                    return (
                      <HelpNode
                        key={item.label}
                        id={`val-bar-${item.label.toLowerCase()}`}
                        title={`${item.label} Validations`}
                        description={item.help}
                        standard="ETSI EN 319 102-1 §5.2"
                        category="signature"
                      >
                        <div>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-muted-foreground">{item.label}</span>
                            <span className="font-medium text-slate-800">{item.value} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full ${item.color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </HelpNode>
                    );
                  })}
                  {(!valStats || valStats.total === 0) && (
                    <p className="text-xs text-slate-400 text-center py-2">No validations yet</p>
                  )}
                </CardContent>
              </Card>
            </HelpNode>

            {/* Quick Nav */}
            <HelpNode
              id="quick-nav"
              title="Quick Navigation Panel"
              description="Shortcuts to the most frequently used sections of the platform. Each button links to a specific workflow or management page. The full document lifecycle is: Sign → Validate → History → Audit Logs → Compliance Reports → Certificate Manager."
              category="general"
            >
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-muted-foreground">Quick Access</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 grid grid-cols-2 gap-2">
                  {[
                    { href: "/sign",        icon: FileSignature, label: "Sign",        color: "text-purple-600", bg: "bg-purple-50 hover:bg-purple-100",
                      id: "qn-sign", help: "Start the guided document signing workflow (PAdES/CAdES/XAdES/JAdES).", std: "ETSI EN 319 102-1" },
                    { href: "/validate",    icon: Search,        label: "Validate",    color: "text-blue-600",   bg: "bg-blue-50 hover:bg-blue-100",
                      id: "qn-validate", help: "Run the full 7-stage PKI validation pipeline on a signed document.", std: "RFC 5280 / RFC 6960" },
                    { href: "/history",     icon: FileText,      label: "History",     color: "text-green-600",  bg: "bg-green-50 hover:bg-green-100",
                      id: "qn-history", help: "View all signed and validated documents with full metadata and filters.", std: "ISO 27001 A.12.4" },
                    { href: "/certificates",icon: Lock,          label: "Certs",       color: "text-amber-600",  bg: "bg-amber-50 hover:bg-amber-100",
                      id: "qn-certs", help: "Manage X.509 certificates: chain details, expiry, issuer, revocation status.", std: "RFC 5280 / X.509 v3" },
                    { href: "/audit",       icon: BookOpen,      label: "Audit",       color: "text-muted-foreground",  bg: "bg-slate-50 hover:bg-slate-100",
                      id: "qn-audit", help: "View the tamper-evident audit log of all platform actions for compliance reporting.", std: "ISO 27001 A.12.4" },
                    { href: "/compliance",  icon: AlertTriangle, label: "Compliance",  color: "text-red-600",    bg: "bg-red-50 hover:bg-red-100",
                      id: "qn-compliance", help: "View the eIDAS 2.0, ESIGN Act, GDPR, ETSI, and NIST compliance matrix with exportable reports.", std: "eIDAS / ESIGN Act" },
                  ].map(({ href, icon: Icon, label, color, bg, id, help, std }) => (
                    <HelpNode key={id} id={id} title={label} description={help} standard={std} category="general">
                      <Link href={href}>
                        <div className={`${bg} border border-border rounded-lg p-3 flex flex-col items-center gap-1.5 cursor-pointer transition-colors`}>
                          <Icon className={`w-4 h-4 ${color}`} />
                          <span className="text-xs text-muted-foreground font-medium">{label}</span>
                        </div>
                      </Link>
                    </HelpNode>
                  ))}
                </CardContent>
              </Card>
            </HelpNode>
          </div>
        </div>
      </div>

      {/* Floating Alt+F1 help button */}
      <HelpButton />
    </AppLayout>
  );
}
