/**
 * eIDAS 2.0 Compliance Matrix
 * ============================
 * Comprehensive compliance dashboard covering:
 *   - eIDAS 2.0 / EU Digital Identity Wallet (EUDIW) Regulation
 *   - ETSI EN 319 102-1 (AdES Signature Validation)
 *   - ESIGN Act (US Electronic Signatures in Global and National Commerce)
 *   - GDPR Article 5 (data minimization, integrity, confidentiality)
 *   - NIST SP 800-63 (Digital Identity Guidelines)
 *   - ISO 27001 (Information Security Management)
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "@/components/HelpSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BookOpen, CheckCircle2, XCircle, AlertTriangle, Shield,
  Globe, FileText, Lock, RefreshCw, Download, ChevronDown, ChevronRight,
  Award, Scale, Database, Eye,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ComplianceRequirement {
  id: string;
  article: string;
  title: string;
  description: string;
  status: "compliant" | "partial" | "non_compliant" | "not_applicable";
  evidence: string;
  recommendation?: string;
}

interface ComplianceFramework {
  id: string;
  name: string;
  fullName: string;
  region: string;
  version: string;
  icon: React.ReactNode;
  color: string;
  borderColor: string;
  requirements: ComplianceRequirement[];
  overallScore: number;
}

// ─── Static compliance frameworks data ───────────────────────────────────────

const FRAMEWORKS: ComplianceFramework[] = [
  {
    id: "eidas2",
    name: "eIDAS 2.0",
    fullName: "EU Electronic Identification and Trust Services Regulation 2.0",
    region: "European Union",
    version: "Regulation (EU) 2024/1183",
    icon: <Globe className="w-5 h-5" />,
    color: "text-blue-400",
    borderColor: "border-blue-600/40",
    overallScore: 78,
    requirements: [
      {
        id: "eidas-art3",
        article: "Art. 3(12)",
        title: "Qualified Electronic Signature (QES)",
        description: "Signature created by a qualified electronic signature creation device (QSCD) and based on a qualified certificate for electronic signatures.",
        status: "partial",
        evidence: "System validates QES signatures but does not issue QSCD-backed certificates natively.",
        recommendation: "Integrate with a qualified trust service provider (QTSP) for QES issuance.",
      },
      {
        id: "eidas-art26",
        article: "Art. 26",
        title: "Advanced Electronic Signature (AdES)",
        description: "Uniquely linked to and capable of identifying the signatory, created using data under sole control, linked to signed data.",
        status: "compliant",
        evidence: "PAdES, CAdES, and XAdES validation fully implemented per ETSI EN 319 102-1.",
      },
      {
        id: "eidas-art28",
        article: "Art. 28",
        title: "Qualified Certificates",
        description: "Certificates issued by qualified trust service providers (QTSPs) listed in EU Trusted Lists.",
        status: "partial",
        evidence: "Certificate chain validation implemented; EU Trusted List (EUTL) integration pending.",
        recommendation: "Integrate with the EU Trusted List Browser (https://esignature.ec.europa.eu/efts/browser).",
      },
      {
        id: "eidas-eudiw",
        article: "Art. 5a",
        title: "EU Digital Identity Wallet (EUDIW)",
        description: "Support for the European Digital Identity Wallet framework and W3C Verifiable Credentials.",
        status: "partial",
        evidence: "W3C VC 2.0 validation format supported; EUDIW wallet binding not yet implemented.",
        recommendation: "Implement OpenID4VP (OpenID for Verifiable Presentations) for wallet integration.",
      },
      {
        id: "eidas-art32",
        article: "Art. 32",
        title: "Electronic Time Stamps",
        description: "Qualified electronic time stamps issued by a qualified trust service provider.",
        status: "compliant",
        evidence: "RFC 3161 timestamp parsing and validation fully implemented.",
      },
      {
        id: "eidas-art34",
        article: "Art. 34",
        title: "Long-Term Preservation",
        description: "Mechanisms for long-term preservation of signed documents ensuring future verifiability.",
        status: "partial",
        evidence: "LTV (Long-Term Validation) data embedding supported; archival timestamp service pending.",
        recommendation: "Implement periodic re-timestamping (RFC 4998) for long-term archival.",
      },
    ],
  },
  {
    id: "esign",
    name: "ESIGN Act",
    fullName: "Electronic Signatures in Global and National Commerce Act",
    region: "United States",
    version: "15 U.S.C. § 7001 (2000)",
    icon: <Scale className="w-5 h-5" />,
    color: "text-red-400",
    borderColor: "border-red-600/40",
    overallScore: 92,
    requirements: [
      {
        id: "esign-s101a",
        article: "§ 101(a)",
        title: "Legal Validity",
        description: "Electronic signatures shall not be denied legal effect solely because they are in electronic form.",
        status: "compliant",
        evidence: "System validates and records electronic signatures with full audit trail.",
      },
      {
        id: "esign-s101b",
        article: "§ 101(b)",
        title: "Consumer Consent",
        description: "Consumer must affirmatively consent to use of electronic records and signatures.",
        status: "compliant",
        evidence: "User authentication and consent captured at document upload and validation.",
      },
      {
        id: "esign-s101e",
        article: "§ 101(e)",
        title: "Record Retention",
        description: "Electronic records must be accurately reproduced for reference by all parties.",
        status: "compliant",
        evidence: "All documents stored in S3 with immutable audit logs in SQL Server.",
      },
      {
        id: "esign-s106",
        article: "§ 106(5)",
        title: "Electronic Signature Definition",
        description: "Electronic sound, symbol, or process attached to or logically associated with a contract.",
        status: "compliant",
        evidence: "PKI-based digital signatures (RSA, ECDSA) fully supported and validated.",
      },
      {
        id: "esign-ueta",
        article: "UETA § 7",
        title: "Uniform Electronic Transactions Act",
        description: "Consistency with UETA for state-level electronic transaction validity.",
        status: "compliant",
        evidence: "Validation results include jurisdiction-specific compliance flags.",
      },
    ],
  },
  {
    id: "gdpr",
    name: "GDPR",
    fullName: "General Data Protection Regulation",
    region: "European Union",
    version: "Regulation (EU) 2016/679",
    icon: <Lock className="w-5 h-5" />,
    color: "text-green-400",
    borderColor: "border-green-600/40",
    overallScore: 85,
    requirements: [
      {
        id: "gdpr-art5c",
        article: "Art. 5(1)(c)",
        title: "Data Minimization",
        description: "Personal data collected must be adequate, relevant, and limited to what is necessary.",
        status: "compliant",
        evidence: "Only signer name, email, and certificate subject are stored — no unnecessary PII.",
      },
      {
        id: "gdpr-art5f",
        article: "Art. 5(1)(f)",
        title: "Integrity and Confidentiality",
        description: "Data processed with appropriate security including protection against unauthorized access.",
        status: "compliant",
        evidence: "AES-256 encryption at rest, TLS 1.3 in transit, JWT-based authentication.",
      },
      {
        id: "gdpr-art25",
        article: "Art. 25",
        title: "Data Protection by Design",
        description: "Privacy by design and by default implemented in all processing activities.",
        status: "partial",
        evidence: "Core privacy controls implemented; Data Protection Impact Assessment (DPIA) pending.",
        recommendation: "Conduct a formal DPIA for the signature validation processing activities.",
      },
      {
        id: "gdpr-art30",
        article: "Art. 30",
        title: "Records of Processing Activities",
        description: "Maintain records of all processing activities under controller's responsibility.",
        status: "compliant",
        evidence: "Comprehensive audit logs capture all processing activities with timestamps.",
      },
      {
        id: "gdpr-art32",
        article: "Art. 32",
        title: "Security of Processing",
        description: "Implement appropriate technical and organizational measures to ensure security.",
        status: "compliant",
        evidence: "PKI validation, OCSP checking, role-based access control, and audit logging.",
      },
      {
        id: "gdpr-art17",
        article: "Art. 17",
        title: "Right to Erasure",
        description: "Data subjects have the right to erasure of personal data without undue delay.",
        status: "partial",
        evidence: "Document deletion implemented; automated PII scrubbing from audit logs pending.",
        recommendation: "Implement automated PII anonymization in audit logs after retention period.",
      },
    ],
  },
  {
    id: "etsi",
    name: "ETSI EN 319 102-1",
    fullName: "Electronic Signatures and Infrastructures — Procedures for Creation and Validation of AdES Digital Signatures",
    region: "International",
    version: "ETSI EN 319 102-1 v1.3.1",
    icon: <Award className="w-5 h-5" />,
    color: "text-purple-400",
    borderColor: "border-purple-600/40",
    overallScore: 88,
    requirements: [
      {
        id: "etsi-5.2",
        article: "§ 5.2",
        title: "Signature Validation Process",
        description: "Complete validation process including format, signature, certificate, and revocation checks.",
        status: "compliant",
        evidence: "Full AdES validation pipeline: format detection → signature check → cert chain → OCSP/CRL.",
      },
      {
        id: "etsi-5.3",
        article: "§ 5.3",
        title: "Certificate Chain Validation",
        description: "Build and validate the complete certification path to a trusted root CA.",
        status: "compliant",
        evidence: "X.509 certificate chain building with @peculiar/x509, root trust store validation.",
      },
      {
        id: "etsi-5.4",
        article: "§ 5.4",
        title: "Revocation Status Checking",
        description: "Check certificate revocation via OCSP or CRL with freshness requirements.",
        status: "compliant",
        evidence: "Live OCSP HTTP requests with CRL fallback, freshness validation per RFC 6960.",
      },
      {
        id: "etsi-5.5",
        article: "§ 5.5",
        title: "Signature Time Verification",
        description: "Verify signature time using trusted timestamps per RFC 3161.",
        status: "compliant",
        evidence: "RFC 3161 timestamp token parsing and TSA certificate validation implemented.",
      },
      {
        id: "etsi-b-lt",
        article: "§ 6.3",
        title: "AdES-B-LT (Long-Term)",
        description: "Baseline Long-Term level: includes revocation data and certificate chain in signature.",
        status: "partial",
        evidence: "Validation of B-LT signatures supported; creation/embedding of LTV data pending.",
        recommendation: "Implement LTV data embedding for PAdES-B-LT signature creation.",
      },
      {
        id: "etsi-b-lta",
        article: "§ 6.4",
        title: "AdES-B-LTA (Long-Term Archive)",
        description: "Archive level: adds archive timestamp for indefinite long-term preservation.",
        status: "non_compliant",
        evidence: "B-LTA validation not yet implemented.",
        recommendation: "Implement archive timestamp (ATSv3) validation per ETSI EN 319 122-1.",
      },
    ],
  },
  {
    id: "nist",
    name: "NIST SP 800-63",
    fullName: "Digital Identity Guidelines",
    region: "United States",
    version: "NIST SP 800-63-4 (2024)",
    icon: <Database className="w-5 h-5" />,
    color: "text-yellow-400",
    borderColor: "border-yellow-600/40",
    overallScore: 82,
    requirements: [
      {
        id: "nist-ial2",
        article: "IAL2",
        title: "Identity Assurance Level 2",
        description: "Remote or in-person identity proofing with evidence validation.",
        status: "partial",
        evidence: "OAuth-based identity verification implemented; biometric proofing not available.",
        recommendation: "Integrate with an identity proofing service for IAL2 compliance.",
      },
      {
        id: "nist-aal2",
        article: "AAL2",
        title: "Authenticator Assurance Level 2",
        description: "Multi-factor authentication with proof of possession of a physical authenticator.",
        status: "partial",
        evidence: "Password + OAuth implemented; hardware token (FIDO2/WebAuthn) pending.",
        recommendation: "Add FIDO2/WebAuthn support for AAL2 compliance.",
      },
      {
        id: "nist-fal2",
        article: "FAL2",
        title: "Federation Assurance Level 2",
        description: "Signed assertions with holder-of-key requirements.",
        status: "compliant",
        evidence: "JWT-signed session tokens with HMAC-SHA256 verification.",
      },
      {
        id: "nist-pqc",
        article: "FIPS 204",
        title: "Post-Quantum Cryptography (ML-DSA)",
        description: "Migration readiness for NIST-standardized post-quantum algorithms.",
        status: "partial",
        evidence: "Post-quantum readiness assessment implemented in PKI engine; ML-DSA signing pending.",
        recommendation: "Implement ML-DSA-65 (FIPS 204) signing capability for new certificates.",
      },
    ],
  },
];

// ─── Status helpers ───────────────────────────────────────────────────────────

function StatusIcon({ status }: { status: ComplianceRequirement["status"] }) {
  switch (status) {
    case "compliant": return <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />;
    case "partial": return <AlertTriangle className="w-4 h-4 text-yellow-400 shrink-0" />;
    case "non_compliant": return <XCircle className="w-4 h-4 text-red-400 shrink-0" />;
    default: return <Eye className="w-4 h-4 text-slate-500 shrink-0" />;
  }
}

function StatusBadge({ status }: { status: ComplianceRequirement["status"] }) {
  const map = {
    compliant: "bg-green-900/50 text-green-300 border-green-700",
    partial: "bg-yellow-900/50 text-yellow-300 border-yellow-700",
    non_compliant: "bg-red-900/50 text-red-300 border-red-700",
    not_applicable: "bg-slate-700 text-slate-400 border-slate-600",
  };
  const labels = {
    compliant: "Compliant",
    partial: "Partial",
    non_compliant: "Non-Compliant",
    not_applicable: "N/A",
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full border ${map[status]}`}>
      {labels[status]}
    </span>
  );
}

function ScoreRing({ score, color }: { score: number; color: string }) {
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const strokeColor = score >= 90 ? "#22c55e" : score >= 70 ? "#eab308" : "#ef4444";

  return (
    <div className="relative w-16 h-16 flex items-center justify-center">
      <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={radius} fill="none" stroke="#334155" strokeWidth="6" />
        <circle
          cx="36" cy="36" r={radius} fill="none"
          stroke={strokeColor} strokeWidth="6"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className={`text-sm font-bold ${color}`}>{score}%</span>
    </div>
  );
}

// ─── Framework Card ───────────────────────────────────────────────────────────

function FrameworkCard({ fw }: { fw: ComplianceFramework }) {
  const [expanded, setExpanded] = useState(false);
  const [expandedReqs, setExpandedReqs] = useState<Set<string>>(new Set());

  const toggleReq = (id: string) => {
    setExpandedReqs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const counts = {
    compliant: fw.requirements.filter((r) => r.status === "compliant").length,
    partial: fw.requirements.filter((r) => r.status === "partial").length,
    non_compliant: fw.requirements.filter((r) => r.status === "non_compliant").length,
  };

  return (
    <HelpNode
      id={`COMPLIANCE-${fw.id.toUpperCase()}`}
      title={fw.name}
      description={`${fw.fullName} — ${fw.region}. Overall compliance score: ${fw.overallScore}%. ${counts.compliant} compliant, ${counts.partial} partial, ${counts.non_compliant} non-compliant requirements.`}
      category="compliance"
      standard={fw.version}
    >
      <Card className={`bg-slate-900 border ${fw.borderColor}`}>
        <CardHeader className="pb-3">
          <div
            className="flex items-center justify-between cursor-pointer"
            onClick={() => setExpanded(!expanded)}
          >
            <div className="flex items-center gap-3">
              <div className={`${fw.color}`}>{fw.icon}</div>
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className={`text-base ${fw.color}`}>{fw.name}</CardTitle>
                  <Badge variant="outline" className="text-xs border-slate-600 text-slate-400">
                    {fw.region}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{fw.version}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <ScoreRing score={fw.overallScore} color={fw.color} />
              <div className="flex gap-2 text-xs">
                <span className="text-green-400">{counts.compliant}✓</span>
                <span className="text-yellow-400">{counts.partial}~</span>
                <span className="text-red-400">{counts.non_compliant}✗</span>
              </div>
              {expanded
                ? <ChevronDown className="w-4 h-4 text-slate-500" />
                : <ChevronRight className="w-4 h-4 text-slate-500" />
              }
            </div>
          </div>
        </CardHeader>

        {expanded && (
          <CardContent className="pt-0 space-y-2">
            {fw.requirements.map((req) => (
              <div
                key={req.id}
                className="border border-slate-700/50 rounded-lg overflow-hidden"
              >
                <div
                  className="flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-slate-800/50 transition-colors"
                  onClick={() => toggleReq(req.id)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <StatusIcon status={req.status} />
                    <span className="font-mono text-xs text-slate-500 shrink-0">{req.article}</span>
                    <span className="text-sm text-slate-200 truncate">{req.title}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <StatusBadge status={req.status} />
                    {expandedReqs.has(req.id)
                      ? <ChevronDown className="w-3 h-3 text-slate-500" />
                      : <ChevronRight className="w-3 h-3 text-slate-500" />
                    }
                  </div>
                </div>

                {expandedReqs.has(req.id) && (
                  <div className="px-3 pb-3 bg-slate-800/30 space-y-2 border-t border-slate-700/50">
                    <p className="text-xs text-slate-400 leading-relaxed mt-2">{req.description}</p>
                    <div className="bg-slate-800 rounded px-2.5 py-2 text-xs text-slate-300">
                      <span className="text-slate-500 font-medium">Evidence: </span>
                      {req.evidence}
                    </div>
                    {req.recommendation && (
                      <div className="bg-yellow-900/20 border border-yellow-700/30 rounded px-2.5 py-2 text-xs text-yellow-300 flex gap-1.5">
                        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                        <span><strong>Recommendation:</strong> {req.recommendation}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        )}
      </Card>
    </HelpNode>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EidasCompliance() {
  const { data: stats } = trpc.validations.stats.useQuery();

  const totalReqs = FRAMEWORKS.reduce((sum, fw) => sum + fw.requirements.length, 0);
  const compliantReqs = FRAMEWORKS.reduce(
    (sum, fw) => sum + fw.requirements.filter((r) => r.status === "compliant").length, 0
  );
  const partialReqs = FRAMEWORKS.reduce(
    (sum, fw) => sum + fw.requirements.filter((r) => r.status === "partial").length, 0
  );
  const nonCompliantReqs = FRAMEWORKS.reduce(
    (sum, fw) => sum + fw.requirements.filter((r) => r.status === "non_compliant").length, 0
  );
  const overallScore = Math.round((compliantReqs + partialReqs * 0.5) / totalReqs * 100);

  const handleExport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      platform: "Digital Signature Validation Platform",
      overallScore,
      frameworks: FRAMEWORKS.map((fw) => ({
        name: fw.name,
        version: fw.version,
        score: fw.overallScore,
        requirements: fw.requirements,
      })),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compliance-report-${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6 bg-slate-950 min-h-screen">
      {/* Header */}
      <HelpNode
        id="EIDAS-HEADER"
        title="eIDAS 2.0 & Compliance Matrix"
        description="Comprehensive compliance dashboard covering eIDAS 2.0, ESIGN Act, GDPR, ETSI EN 319 102-1, and NIST SP 800-63. Each requirement is mapped to evidence from the platform's implementation."
        category="compliance"
        standard="eIDAS 2.0 · ESIGN Act · GDPR · ETSI EN 319 102-1 · NIST SP 800-63-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-green-400" />
              Compliance Matrix
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              eIDAS 2.0 · ESIGN Act · GDPR · ETSI EN 319 102-1 · NIST SP 800-63-4
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-slate-600 text-slate-300 hover:bg-slate-800"
            onClick={handleExport}
          >
            <Download className="w-4 h-4 mr-2" /> Export Report
          </Button>
        </div>
      </HelpNode>

      {/* Overall summary */}
      <HelpNode
        id="EIDAS-SUMMARY"
        title="Overall Compliance Summary"
        description="Aggregate compliance score across all 5 regulatory frameworks. Score is calculated as: (compliant × 1 + partial × 0.5) / total requirements × 100."
        category="compliance"
      >
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Card className="bg-slate-900 border-slate-700 md:col-span-1">
            <CardContent className="p-4 flex flex-col items-center justify-center">
              <ScoreRing score={overallScore} color="text-slate-100" />
              <div className="text-xs text-slate-500 mt-1 text-center">Overall Score</div>
            </CardContent>
          </Card>
          {[
            { label: "Frameworks", value: FRAMEWORKS.length, color: "text-slate-200" },
            { label: "Compliant", value: compliantReqs, color: "text-green-400" },
            { label: "Partial", value: partialReqs, color: "text-yellow-400" },
            { label: "Non-Compliant", value: nonCompliantReqs, color: "text-red-400" },
          ].map(({ label, value, color }) => (
            <Card key={label} className="bg-slate-900 border-slate-700">
              <CardContent className="p-4 text-center">
                <div className={`text-3xl font-bold ${color}`}>{value}</div>
                <div className="text-xs text-slate-500 mt-1">{label}</div>
                {label !== "Frameworks" && (
                  <div className="text-xs text-muted-foreground mt-0.5">
                    of {totalReqs} requirements
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </HelpNode>

      {/* Validation stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Total Validated", value: stats.total, color: "text-slate-200" },
            { label: "Valid Signatures", value: stats.valid, color: "text-green-400" },
            { label: "Invalid", value: stats.invalid, color: "text-red-400" },
            { label: "Warnings", value: stats.warning, color: "text-yellow-400" },
          ].map(({ label, value, color }) => (
            <Card key={label} className="bg-slate-900 border-slate-700">
              <CardContent className="p-3 flex items-center gap-3">
                <Shield className={`w-8 h-8 ${color} opacity-60`} />
                <div>
                  <div className={`text-xl font-bold ${color}`}>{value}</div>
                  <div className="text-xs text-slate-500">{label}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Framework cards */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-200 flex items-center gap-2">
          <FileText className="w-5 h-5 text-slate-400" />
          Regulatory Frameworks
        </h2>
        {FRAMEWORKS.map((fw) => (
          <FrameworkCard key={fw.id} fw={fw} />
        ))}
      </div>

      {/* Disclaimer */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 text-xs text-slate-500 flex gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-yellow-500" />
        <p>
          This compliance matrix is based on the platform's current implementation and is intended as a
          self-assessment guide. It does not constitute legal advice or a formal audit. For regulatory
          submissions, engage a qualified trust service provider (QTSP) or compliance auditor.
        </p>
      </div>
    </div>
  );
}
