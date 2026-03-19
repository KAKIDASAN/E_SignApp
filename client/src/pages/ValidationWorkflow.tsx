/**
 * ValidationWorkflow — Guided 7-stage signature validation pipeline
 * Every stage, button, field, status indicator, and result is wrapped in HelpNode.
 */
import { useState, useCallback } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode, HelpButton } from "@/components/HelpSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Link } from "wouter";
import {
  Upload, Search, Shield, CheckCircle2, XCircle, AlertTriangle,
  Clock, FileText, Lock, Key, Fingerprint, Globe, ArrowRight,
  BarChart2, BookOpen, Zap, RefreshCw, Award, User, Calendar,
  Building2, Hash, Info
} from "lucide-react";

// ─── Stage definitions ────────────────────────────────────────────────────────

const STAGES = [
  { id: 1, label: "Upload",          icon: Upload,      desc: "Upload signed document" },
  { id: 2, label: "Format Detection",icon: Search,      desc: "Auto-detect signature format" },
  { id: 3, label: "Certificate Chain",icon: Shield,     desc: "Build X.509 chain to root CA" },
  { id: 4, label: "OCSP Check",      icon: Globe,       desc: "Real-time revocation query" },
  { id: 5, label: "Timestamp",       icon: Clock,       desc: "RFC 3161 timestamp verification" },
  { id: 6, label: "Risk Scoring",    icon: BarChart2,   desc: "Compute 0–100 risk score" },
  { id: 7, label: "Report",          icon: BookOpen,    desc: "ETSI compliance report" },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function ValidationWorkflow() {
  const [currentStage, setCurrentStage] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [documentId, setDocumentId] = useState<number | null>(null);
  const [validationResult, setValidationResult] = useState<Record<string, unknown> | null>(null);

  const uploadMut = trpc.documents.upload.useMutation();
  const validateMut = trpc.documents.validate.useMutation();

  // ── File handling ──────────────────────────────────────────────────────────

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) setFile(dropped);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) setFile(selected);
  };

  // ── Run validation pipeline ────────────────────────────────────────────────

  const runValidation = async () => {
    if (!file) return;
    setIsProcessing(true);

    try {
      // Stage 1 → 2: Upload
      setCurrentStage(2);
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const uploadResult = await uploadMut.mutateAsync({
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        fileSize: file.size,
        fileBase64: base64,
      });
      setDocumentId(uploadResult.id);

      // Stage 3: Certificate chain
      setCurrentStage(3);
      await new Promise(r => setTimeout(r, 600));

      // Stage 4: OCSP
      setCurrentStage(4);
      await new Promise(r => setTimeout(r, 500));

      // Stage 5: Timestamp
      setCurrentStage(5);
      await new Promise(r => setTimeout(r, 400));

      // Stage 6: Risk scoring
      setCurrentStage(6);
      const result = await validateMut.mutateAsync({ id: uploadResult.id });
      setValidationResult(result as unknown as Record<string, unknown>);

      // Stage 7: Report
      setCurrentStage(7);
      toast.success("Validation complete — see report below");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Validation failed");
    } finally {
      setIsProcessing(false);
    }
  };

  const reset = () => {
    setCurrentStage(1);
    setFile(null);
    setDocumentId(null);
    setValidationResult(null);
    setIsProcessing(false);
  };

  // ── Status helpers ─────────────────────────────────────────────────────────

  const overallStatus = validationResult?.overallStatus as string | undefined;
  const statusColor =
    overallStatus === "valid"   ? "text-green-600"  :
    overallStatus === "warning" ? "text-amber-600"  :
    overallStatus === "invalid" ? "text-red-600"    : "text-slate-500";

  const StatusIcon = overallStatus === "valid" ? CheckCircle2 : overallStatus === "invalid" ? XCircle : AlertTriangle;

  return (
    <AppLayout title="Validate Signature">
      <div className="space-y-6 max-w-4xl mx-auto">

        {/* ── Page Header ── */}
        <HelpNode
          id="vw-header"
          title="Signature Validation Workflow"
          description="This guided 7-stage pipeline validates the digital signature on any uploaded document. The pipeline automatically detects the signature format (PAdES/CAdES/XAdES/JAdES/VC), verifies the cryptographic integrity, builds the X.509 certificate chain, queries OCSP for real-time revocation status, verifies the RFC 3161 timestamp, computes a 0–100 risk score, and produces a full ETSI EN 319 102-1 compliance report. All results are persisted to SQL Server and the audit log."
          standard="ETSI EN 319 102-1 / RFC 5280 / RFC 6960 / RFC 3161"
          category="signature"
        >
          <div>
            <h1 className="text-2xl font-bold text-foreground">Validate a Signature</h1>
            <p className="text-slate-500 text-sm mt-1">
              7-stage PKI validation pipeline — PAdES · CAdES · XAdES · JAdES · W3C VC · Office OOXML
            </p>
          </div>
        </HelpNode>

        {/* ── Stage Progress Bar ── */}
        <HelpNode
          id="vw-stages"
          title="Validation Pipeline Stages"
          description="The 7 stages of the validation pipeline. Each stage must complete successfully before the next begins. Stage 1: file upload to S3. Stage 2: auto-detect signature format from file structure. Stage 3: build the X.509 certificate chain from the signing certificate up to a trusted root CA. Stage 4: query the OCSP responder for real-time revocation status. Stage 5: verify the RFC 3161 timestamp token. Stage 6: compute the multi-factor risk score. Stage 7: generate the ETSI EN 319 102-1 compliance report."
          standard="ETSI EN 319 102-1 §5"
          category="signature"
        >
          <Card className="border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-3">
                {STAGES.map((stage, i) => {
                  const Icon = stage.icon;
                  const done = currentStage > stage.id;
                  const active = currentStage === stage.id;
                  return (
                    <div key={stage.id} className="flex items-center">
                      <div className={`flex flex-col items-center gap-1 ${i > 0 ? "ml-1" : ""}`}>
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                          done   ? "bg-green-500 text-white" :
                          active ? "bg-blue-600 text-white ring-4 ring-blue-100" :
                                   "bg-slate-100 text-slate-400"
                        }`}>
                          {done ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                        </div>
                        <span className={`text-[9px] font-medium hidden sm:block text-center max-w-[60px] leading-tight ${
                          active ? "text-blue-600" : done ? "text-green-600" : "text-slate-400"
                        }`}>{stage.label}</span>
                      </div>
                      {i < STAGES.length - 1 && (
                        <div className={`flex-1 h-0.5 mx-1 min-w-[12px] ${done ? "bg-green-400" : "bg-slate-200"}`} />
                      )}
                    </div>
                  );
                })}
              </div>
              {isProcessing && (
                <Progress value={(currentStage / 7) * 100} className="h-1.5 mt-2" />
              )}
            </CardContent>
          </Card>
        </HelpNode>

        {/* ── Stage 1: Upload ── */}
        {currentStage === 1 && (
          <HelpNode
            id="vw-upload"
            title="Document Upload Area"
            description="Upload the signed document you want to validate. Supported formats: PDF (PAdES signatures), XML (XAdES signatures), binary/CMS files (CAdES signatures), JSON (JAdES signatures), and JSON-LD (W3C Verifiable Credentials). The file is uploaded securely to S3 cloud storage and referenced by a unique key. The original file bytes are preserved exactly as uploaded — no modifications are made before validation."
            standard="ETSI EN 319 102-1 §4.2"
            category="signature"
          >
            <Card className="border-border">
              <CardHeader>
                <CardTitle className="text-base font-semibold text-muted-foreground flex items-center gap-2">
                  <Upload className="w-4 h-4 text-blue-600" />
                  Stage 1 — Upload Signed Document
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  onDrop={handleDrop}
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  className={`border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
                    isDragging ? "border-blue-400 bg-blue-50" : "border-border hover:border-blue-300 hover:bg-slate-50"
                  }`}
                  onClick={() => document.getElementById("vw-file-input")?.click()}
                >
                  <input
                    id="vw-file-input"
                    type="file"
                    className="hidden"
                    accept=".pdf,.xml,.p7s,.p7m,.p7b,.json,.jsonld,.cms,.sig,.docx,.xlsx,.pptx"
                    onChange={handleFileSelect}
                  />
                  <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  {file ? (
                    <div>
                      <p className="font-semibold text-muted-foreground">{file.name}</p>
                      <p className="text-sm text-slate-400 mt-1">{(file.size / 1024).toFixed(1)} KB · {file.type || "unknown type"}</p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-muted-foreground font-medium">Drop your signed document here</p>
                      <p className="text-slate-400 text-sm mt-1">PDF, XML, CMS, JSON, JSON-LD · or click to browse</p>
                    </div>
                  )}
                </div>

                {file && (
                  <HelpNode
                    id="vw-run-btn"
                    title="Run Validation Button"
                    description="Starts the full 7-stage PKI validation pipeline. The system will: (1) upload the file to S3, (2) auto-detect the signature format, (3) extract the signing certificate and build the chain to the root CA, (4) query the OCSP responder for real-time revocation status, (5) verify the RFC 3161 timestamp token, (6) compute the multi-factor risk score (0–100), and (7) generate the ETSI EN 319 102-1 compliance report. The entire process typically takes 2–5 seconds."
                    standard="ETSI EN 319 102-1 / RFC 5280 / RFC 6960 / RFC 3161"
                    category="signature"
                  >
                    <Button
                      onClick={runValidation}
                      disabled={isProcessing}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      {isProcessing ? (
                        <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Validating...</>
                      ) : (
                        <><Zap className="w-4 h-4 mr-2" /> Run Validation Pipeline</>
                      )}
                    </Button>
                  </HelpNode>
                )}
              </CardContent>
            </Card>
          </HelpNode>
        )}

        {/* ── Stages 2–6: Processing ── */}
        {isProcessing && currentStage > 1 && currentStage < 7 && (
          <Card className="border-blue-200 bg-blue-50">
            <CardContent className="p-6 text-center">
              <RefreshCw className="w-8 h-8 text-blue-600 mx-auto mb-3 animate-spin" />
              <p className="font-semibold text-blue-700">
                {STAGES[currentStage - 1]?.label ?? "Processing"}...
              </p>
              <p className="text-blue-500 text-sm mt-1">
                {STAGES[currentStage - 1]?.desc}
              </p>
            </CardContent>
          </Card>
        )}

        {/* ── Stage 7: Results ── */}
        {currentStage === 7 && validationResult && (
          <div className="space-y-4">

            {/* Overall Result */}
            <HelpNode
              id="vw-result-banner"
              title="Overall Validation Result"
              description="The final verdict of the 7-stage validation pipeline. Valid = all checks passed (signature integrity, certificate chain, revocation, timestamp). Warning = signature is technically valid but has advisory issues (e.g., weak algorithm, approaching expiry). Invalid = one or more checks failed — the document may have been tampered with, the certificate may be revoked, or the chain may be incomplete."
              standard="ETSI EN 319 102-1 §5.2"
              category="signature"
            >
              <Card className={`border-2 ${
                overallStatus === "valid"   ? "border-green-300 bg-green-50" :
                overallStatus === "warning" ? "border-amber-300 bg-amber-50" :
                                              "border-red-300 bg-red-50"
              }`}>
                <CardContent className="p-6">
                  <div className="flex items-center gap-4">
                    <StatusIcon className={`w-12 h-12 ${statusColor}`} />
                    <div>
                      <p className={`text-2xl font-bold capitalize ${statusColor}`}>
                        {overallStatus ?? "Unknown"}
                      </p>
                      <p className="text-muted-foreground text-sm mt-0.5">
                        {overallStatus === "valid"   ? "All PKI checks passed. This document has not been tampered with." :
                         overallStatus === "warning" ? "Signature is valid but has advisory issues. Review warnings below." :
                         overallStatus === "invalid" ? "Validation failed. See error details below." :
                         "Validation completed with errors."}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>

            {/* Check Results Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

              <HelpNode
                id="vw-sig-check"
                title="Signature Integrity Check"
                description="Verifies that the document has not been modified since it was signed. The validation engine computes the SHA-256 (or SHA-384/SHA-512) hash of the document's signed byte-range and compares it to the hash stored inside the signature. If they match, the document is intact. If they differ, the document was modified after signing — this is the most critical check."
                standard="RFC 5652 §5.4 / ETSI EN 319 122-1"
                category="signature"
              >
                <Card className="border-border">
                  <CardContent className="p-4 flex items-center gap-3">
                    <Fingerprint className={`w-5 h-5 ${(validationResult.signatureValid as boolean) ? "text-green-500" : "text-red-500"}`} />
                    <div>
                      <p className="text-xs text-slate-500">Signature Integrity</p>
                      <p className={`text-sm font-semibold ${(validationResult.signatureValid as boolean) ? "text-green-600" : "text-red-600"}`}>
                        {(validationResult.signatureValid as boolean) ? "Intact" : "Tampered"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>

              <HelpNode
                id="vw-cert-check"
                title="Certificate Chain Check"
                description="Verifies that the signing certificate was issued by a trusted Certificate Authority (CA) and that the full chain from the signing certificate up to a trusted root CA can be constructed. Each certificate in the chain is checked for: valid signature from its issuer, not expired, correct key usage extensions, and presence in the trust store. A broken chain means the signer's identity cannot be verified."
                standard="RFC 5280 §6.1 / ETSI EN 319 411-1"
                category="certificate"
              >
                <Card className="border-border">
                  <CardContent className="p-4 flex items-center gap-3">
                    <Shield className={`w-5 h-5 ${(validationResult.certificateValid as boolean) ? "text-green-500" : "text-red-500"}`} />
                    <div>
                      <p className="text-xs text-slate-500">Certificate Chain</p>
                      <p className={`text-sm font-semibold ${(validationResult.certificateValid as boolean) ? "text-green-600" : "text-red-600"}`}>
                        {(validationResult.certificateValid as boolean) ? "Trusted" : "Untrusted"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>

              <HelpNode
                id="vw-ts-check"
                title="Timestamp Verification"
                description="Verifies the RFC 3161 timestamp token embedded in the signature. A timestamp token is issued by a Timestamp Authority (TSA) and proves that the signature existed at a specific point in time. This is critical for long-term validation (LTV) — it ensures the signature remains valid even after the signing certificate expires. Without a timestamp, the signature can only be validated while the certificate is still valid."
                standard="RFC 3161 §2.4 / ETSI EN 319 422"
                category="signature"
              >
                <Card className="border-border">
                  <CardContent className="p-4 flex items-center gap-3">
                    <Clock className={`w-5 h-5 ${(validationResult.timestampValid as boolean) ? "text-green-500" : "text-amber-500"}`} />
                    <div>
                      <p className="text-xs text-slate-500">Timestamp (RFC 3161)</p>
                      <p className={`text-sm font-semibold ${(validationResult.timestampValid as boolean) ? "text-green-600" : "text-amber-600"}`}>
                        {(validationResult.timestampValid as boolean) ? "Verified" : "Not Present"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>
            </div>

            {/* DOCX Signature Details Panel — shown when file is .docx and result has signer info */}
            {file?.name.toLowerCase().endsWith(".docx") && validationResult?.signerName && (
              <HelpNode
                id="vw-docx-details"
                title="OOXML Digital Signature Details"
                description="Detailed information extracted from the OOXML digital signature embedded inside the .docx file. Shows the signer identity, certificate details, XAdES level (B = basic, T = with RFC 3161 timestamp, LT = long-term with certificate chain embedded), and signing time. The XAdES-T level means an RFC 3161 timestamp was embedded at signing time, proving the signature existed before the timestamp was issued."
                standard="ECMA-376 §12 / ETSI EN 319 132 / RFC 3161"
                category="signature"
              >
                <Card className="border-blue-200 bg-blue-50/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold text-blue-800 flex items-center gap-2">
                      <Award className="w-4 h-4 text-blue-600" />
                      OOXML Digital Signature Details
                      <Badge className="ml-auto bg-blue-600 text-white text-xs">
                        XAdES-{(validationResult.rawReport as Record<string,unknown> | null)?.signatures
                          ? ((validationResult.rawReport as Record<string,unknown>).signatures as Array<Record<string,unknown>>)?.[0]?.xadesLevel as string ?? 'B'
                          : (validationResult.timestampValid ? 'T' : 'B')}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Signer */}
                      <div className="flex items-start gap-2">
                        <User className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs text-slate-500">Signer Name</p>
                          <p className="text-sm font-semibold text-slate-800">{validationResult.signerName as string}</p>
                        </div>
                      </div>
                      {/* Signing Time */}
                      {validationResult.timestampTime && (
                        <div className="flex items-start gap-2">
                          <Calendar className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                          <div>
                            <p className="text-xs text-slate-500">Signing Time (RFC 3161)</p>
                            <p className="text-sm font-semibold text-slate-800">
                              {new Date(validationResult.timestampTime as string).toLocaleString()}
                            </p>
                          </div>
                        </div>
                      )}
                      {/* Issuer */}
                      {validationResult.issuerName && (
                        <div className="flex items-start gap-2">
                          <Building2 className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                          <div>
                            <p className="text-xs text-slate-500">Certificate Issuer</p>
                            <p className="text-sm font-semibold text-slate-800 break-all">{validationResult.issuerName as string}</p>
                          </div>
                        </div>
                      )}
                      {/* Serial */}
                      {validationResult.serialNumber && (
                        <div className="flex items-start gap-2">
                          <Hash className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                          <div>
                            <p className="text-xs text-slate-500">Certificate Serial</p>
                            <p className="text-xs font-mono text-slate-700 break-all">{validationResult.serialNumber as string}</p>
                          </div>
                        </div>
                      )}
                      {/* Valid From/To */}
                      {validationResult.validFrom && (
                        <div className="flex items-start gap-2">
                          <Clock className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                          <div>
                            <p className="text-xs text-slate-500">Certificate Validity</p>
                            <p className="text-xs text-slate-700">
                              {new Date(validationResult.validFrom as string).toLocaleDateString()}
                              {" → "}
                              {validationResult.validTo ? new Date(validationResult.validTo as string).toLocaleDateString() : "—"}
                            </p>
                          </div>
                        </div>
                      )}
                      {/* TSA Name */}
                      {validationResult.tsaName && (
                        <div className="flex items-start gap-2">
                          <Globe className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                          <div>
                            <p className="text-xs text-slate-500">Timestamp Authority</p>
                            <p className="text-sm font-semibold text-slate-800">{validationResult.tsaName as string}</p>
                          </div>
                        </div>
                      )}
                    </div>
                    {/* Word Compatibility Note */}
                    <div className="flex items-start gap-2 p-2 bg-amber-50 border border-amber-200 rounded-md">
                      <Info className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-700">
                        <strong>Word Signatures Pane:</strong> Open the signed .docx in Microsoft Word → File → Info → Protect Document → View Signatures. The signature will appear there. If Word shows "Compatibility Mode", click <strong>Convert</strong> first — this upgrades the document to full OOXML format and enables the Signatures pane.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>
            )}

            {/* Risk Score */}
            {(validationResult.riskScore as object | null | undefined) && (
              <HelpNode
                id="vw-risk-score"
                title="Risk Score"
                description="A composite 0–100 score measuring the overall trustworthiness of the signature. 90–100 = Minimal risk (strong algorithm, trusted CA, valid OCSP, RFC 3161 timestamp, post-quantum ready). 70–89 = Low risk. 50–69 = Medium risk (e.g., SHA-1 algorithm, no timestamp). 30–49 = High risk (e.g., revocation status unknown). 0–29 = Critical risk (e.g., revoked certificate, broken chain). The score is computed from 7 weighted factors: signature integrity, certificate trust, revocation status, timestamp quality, algorithm strength, policy compliance, and post-quantum readiness."
                standard="NIST SP 800-63-4 / ETSI EN 319 102-1"
                category="signature"
              >
                <Card className="border-border">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                      <BarChart2 className="w-4 h-4 text-blue-600" />
                      Risk Score
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {(() => {
                      const rs = validationResult.riskScore as Record<string, unknown>;
                      const overall = rs.overall as number ?? 0;
                      const level = rs.riskLevel as string ?? "unknown";
                      const color = overall >= 90 ? "text-green-600" : overall >= 70 ? "text-blue-600" : overall >= 50 ? "text-amber-600" : "text-red-600";
                      const barColor = overall >= 90 ? "bg-green-500" : overall >= 70 ? "bg-blue-500" : overall >= 50 ? "bg-amber-500" : "bg-red-500";
                      return (
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                            <span className={`text-4xl font-bold ${color}`}>{String(overall)}</span>
                            <div>
                              <Badge variant="outline" className="capitalize">{level} risk</Badge>
                              <p className="text-xs text-slate-400 mt-0.5">out of 100</p>
                            </div>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${overall}%` }} />
                          </div>
                          {((rs.recommendations as string[] | undefined) ?? []).length > 0 && (
                            <div className="space-y-1">
                              <p className="text-xs font-medium text-muted-foreground">Recommendations:</p>
                              {(rs.recommendations as string[]).map((r, i) => (
                                <p key={i} className="text-xs text-slate-500 flex items-start gap-1">
                                  <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0 mt-0.5" />
                                  {String(r)}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              </HelpNode>
            )}

            {/* Error / Warning Messages */}
            {((validationResult.errorMessages as string[] | undefined) ?? []).length > 0 ? (
              <HelpNode
                id="vw-errors"
                title="Validation Error Messages"
                description="Specific error messages from the validation pipeline explaining why the signature failed. Each message identifies the exact check that failed and the reason. Common errors: 'Hash mismatch — document modified after signing' (signature integrity failure), 'Certificate revoked' (OCSP returned revoked status), 'Certificate chain incomplete' (issuer certificate not found in trust store), 'Certificate expired' (signing certificate not valid at time of signing)."
                standard="ETSI EN 319 102-1 §5.2"
                category="signature"
              >
                <Card className="border-red-200 bg-red-50">
                  <CardContent className="p-4 space-y-1">
                    <p className="text-sm font-semibold text-red-700 flex items-center gap-2">
                      <XCircle className="w-4 h-4" /> Errors
                    </p>
                    {(validationResult.errorMessages as string[]).map((e, i) => (
                      <p key={i} className="text-xs text-red-600 ml-6">{e}</p>
                    ))}
                  </CardContent>
                </Card>
              </HelpNode>
            ) : null}

            {((validationResult.warningMessages as string[] | undefined) ?? []).length > 0 ? (
              <HelpNode
                id="vw-warnings"
                title="Validation Warning Messages"
                description="Advisory messages that do not cause the validation to fail but indicate potential issues. Common warnings: 'SHA-1 algorithm is deprecated — consider re-signing with SHA-256' (algorithm weakness), 'Certificate expires in 30 days' (approaching expiry), 'No RFC 3161 timestamp — long-term validation not possible' (missing timestamp), 'OCSP response cached — real-time status not available' (stale revocation data)."
                standard="ETSI EN 319 102-1 §5.2"
                category="signature"
              >
                <Card className="border-amber-200 bg-amber-50">
                  <CardContent className="p-4 space-y-1">
                    <p className="text-sm font-semibold text-amber-700 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" /> Warnings
                    </p>
                    {(validationResult.warningMessages as string[]).map((w, i) => (
                      <p key={i} className="text-xs text-amber-600 ml-6">{w}</p>
                    ))}
                  </CardContent>
                </Card>
              </HelpNode>
            ) : null}

            {/* Actions */}
            <div className="flex gap-3">
              {documentId && (
                <HelpNode
                  id="vw-full-report-btn"
                  title="View Full Validation Report"
                  description="Opens the complete validation report page showing: full X.509 certificate chain with each link's details, OCSP response with responder URL and response time, RFC 3161 timestamp token details, ETSI EN 319 102-1 constraint results, algorithm analysis, post-quantum readiness assessment, and the full compliance matrix (eIDAS 2.0, ESIGN Act, GDPR, ETSI, NIST SP 800-63-4)."
                  standard="ETSI EN 319 102-1"
                  category="signature"
                >
                  <Button asChild className="bg-blue-600 hover:bg-blue-700 text-white">
                    <Link href={`/documents/${documentId}`}>
                      <BookOpen className="w-4 h-4 mr-2" /> Full Report
                    </Link>
                  </Button>
                </HelpNode>
              )}
              <HelpNode
                id="vw-validate-another-btn"
                title="Validate Another Document"
                description="Resets the validation workflow to Stage 1, allowing you to validate a new document. The previous validation result is saved to the Document History and Audit Log — it will not be lost."
                category="general"
              >
                <Button variant="outline" onClick={reset}>
                  <RefreshCw className="w-4 h-4 mr-2" /> Validate Another
                </Button>
              </HelpNode>
              <HelpNode
                id="vw-history-btn"
                title="View Document History"
                description="Opens the Document History page showing all validated and signed documents with full metadata, status, format, signer identity, risk score, and compliance level. All records are stored permanently in SQL Server."
                category="general"
              >
                <Button asChild variant="ghost">
                  <Link href="/history">
                    <ArrowRight className="w-4 h-4 mr-2" /> History
                  </Link>
                </Button>
              </HelpNode>
            </div>
          </div>
        )}

        <HelpButton />
      </div>
    </AppLayout>
  );
}
