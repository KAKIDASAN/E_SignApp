/**
 * AI Validation Assistant
 * ========================
 * PhD-level AI-powered analysis of digital signature validation results.
 * Uses Azure OpenAI (GPT-4o) to provide expert insights, risk assessment,
 * compliance analysis, and post-quantum readiness recommendations.
 *
 * Standards referenced in analysis:
 *   - ETSI EN 319 102-1 (AdES signature validation)
 *   - NIST FIPS 204 (ML-DSA / Post-Quantum)
 *   - eIDAS 2.0 / EUDIW Regulation
 *   - W3C Verifiable Credentials 2.0
 *   - RFC 3161 (Trusted Timestamps)
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "@/components/HelpSystem";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Brain, Sparkles, Shield, AlertTriangle, CheckCircle2, Clock,
  BookOpen, Zap, ChevronRight, RefreshCw, Send, FileText,
  TrendingUp, Lock, Cpu,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface AnalysisResult {
  analysis: string;
  model: string;
  tokensUsed: number;
}

// ─── Markdown-like renderer ───────────────────────────────────────────────────

function AnalysisContent({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-2 text-sm text-slate-300 leading-relaxed">
      {lines.map((line, i) => {
        if (line.startsWith("## ")) {
          return (
            <h3 key={i} className="text-base font-bold text-slate-100 mt-4 mb-1 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-400 shrink-0" />
              {line.replace("## ", "")}
            </h3>
          );
        }
        if (line.startsWith("### ")) {
          return (
            <h4 key={i} className="text-sm font-semibold text-slate-200 mt-3 mb-1">
              {line.replace("### ", "")}
            </h4>
          );
        }
        if (line.startsWith("**") && line.endsWith("**")) {
          return (
            <p key={i} className="font-semibold text-slate-200">
              {line.replace(/\*\*/g, "")}
            </p>
          );
        }
        if (line.match(/^\d+\./)) {
          return (
            <div key={i} className="flex gap-2 pl-2">
              <span className="text-blue-400 font-mono text-xs mt-0.5 shrink-0">
                {line.match(/^\d+/)?.[0]}.
              </span>
              <span>{line.replace(/^\d+\.\s*/, "")}</span>
            </div>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={i} className="flex gap-2 pl-2">
              <ChevronRight className="w-3 h-3 text-blue-400 mt-1 shrink-0" />
              <span>{line.replace(/^[-*]\s*/, "")}</span>
            </div>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <blockquote key={i} className="border-l-2 border-blue-500 pl-3 text-slate-400 italic">
              {line.replace(/^>\s*/, "")}
            </blockquote>
          );
        }
        if (line.trim() === "") return <div key={i} className="h-1" />;
        // Inline bold
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={i}>
            {parts.map((part, j) =>
              part.startsWith("**") && part.endsWith("**") ? (
                <strong key={j} className="text-slate-200 font-semibold">
                  {part.replace(/\*\*/g, "")}
                </strong>
              ) : (
                part
              )
            )}
          </p>
        );
      })}
    </div>
  );
}

// ─── Quick Analysis Templates ─────────────────────────────────────────────────

const QUICK_TEMPLATES = [
  {
    label: "Risk Assessment",
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
    question: "Provide a detailed risk assessment of this signature, including cryptographic strength, certificate trust level, and regulatory compliance risks.",
  },
  {
    label: "Post-Quantum Readiness",
    icon: <Cpu className="w-3.5 h-3.5" />,
    question: "Assess the post-quantum cryptography readiness of this signature. Is it vulnerable to Shor's algorithm? What migration path to ML-DSA (FIPS 204) is recommended?",
  },
  {
    label: "eIDAS 2.0 Compliance",
    icon: <BookOpen className="w-3.5 h-3.5" />,
    question: "Evaluate this signature against eIDAS 2.0 requirements and the European Digital Identity Wallet (EUDIW) framework. What compliance level does it achieve?",
  },
  {
    label: "Long-Term Validation",
    icon: <Clock className="w-3.5 h-3.5" />,
    question: "Analyze the long-term validation (LTV) readiness of this signature per ETSI EN 319 102-1. Will it remain verifiable after certificate expiration?",
  },
  {
    label: "Certificate Chain",
    icon: <Lock className="w-3.5 h-3.5" />,
    question: "Analyze the certificate chain trust path, root CA trust anchor, intermediate CA policies, and any certificate policy OID constraints.",
  },
  {
    label: "Improvement Plan",
    icon: <TrendingUp className="w-3.5 h-3.5" />,
    question: "Provide a prioritized improvement plan for this signature, from immediate fixes to long-term cryptographic migration recommendations.",
  },
];

// ─── Sample Validation Data ───────────────────────────────────────────────────

const SAMPLE_VALIDATION = {
  signatureFormat: "PAdES",
  overallStatus: "valid",
  signatureValid: true,
  certificateValid: true,
  timestampValid: true,
  revocationStatus: "good",
  signerName: "John Smith",
  signerOrganization: "Acme Corporation",
  certificateSubject: "CN=John Smith, O=Acme Corporation, C=US",
  certificateIssuer: "CN=Sectigo RSA Document Signing CA, O=Sectigo Limited",
  certificateNotBefore: "2024-01-15",
  certificateNotAfter: "2026-01-14",
  signatureAlgorithm: "RSA-PSS with SHA-256",
  keySize: 2048,
  ocspStatus: "good",
  riskScore: {
    overall: 25,
    cryptographic: 30,
    certificate: 20,
    temporal: 15,
    compliance: 35,
  },
  postQuantumReadiness: {
    isQuantumVulnerable: true,
    algorithm: "RSA-2048",
    recommendation: "Migrate to ML-DSA-65 (FIPS 204) by 2030",
  },
  etsiCompliance: {
    level: "AdES-B-LT",
    hasTimestamp: true,
    hasRevocationData: true,
    longTermValidation: false,
  },
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AIAssistant() {
  const [question, setQuestion] = useState("");
  const [documentName, setDocumentName] = useState("Sample_Contract_2026.pdf");
  const [customJson, setCustomJson] = useState(JSON.stringify(SAMPLE_VALIDATION, null, 2));
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<Array<{ question: string; result: AnalysisResult; ts: Date }>>([]);

  const analyzeMutation = trpc.ai.analyzeValidation.useMutation({
    onSuccess: (data) => {
      setResult(data);
      setHistory((prev) => [
        { question: question || "General analysis", result: data, ts: new Date() },
        ...prev.slice(0, 9),
      ]);
      toast.success("AI analysis complete.");
    },
    onError: (e) => toast.error(`Analysis failed: ${e.message}`),
  });

  const handleAnalyze = (q?: string) => {
    let validationData: Record<string, unknown> = {};
    try {
      validationData = JSON.parse(customJson);
    } catch {
      toast.error("Invalid JSON in validation data field.");
      return;
    }
    analyzeMutation.mutate({
      documentName,
      validationResult: validationData,
      question: q ?? question,
    });
  };

  return (
    <div className="p-6 space-y-6 bg-slate-950 min-h-screen">
      {/* Header */}
      <HelpNode
        id="AI-HEADER"
        title="AI Validation Assistant"
        description="PhD-level AI analysis of digital signature validation results using GPT-4o. Provides expert insights on cryptographic strength, compliance status, risk scoring, and post-quantum readiness."
        category="signature"
        standard="ETSI EN 319 102-1 · NIST FIPS 204 · eIDAS 2.0"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
              <Brain className="w-6 h-6 text-purple-400" />
              AI Validation Assistant
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              GPT-4o powered expert analysis · ETSI EN 319 102-1 · NIST FIPS 204 · eIDAS 2.0
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="bg-purple-900/50 text-purple-300 border border-purple-700">
              <Sparkles className="w-3 h-3 mr-1" /> AI-Powered
            </Badge>
            <Badge className="bg-blue-900/50 text-blue-300 border border-blue-700">
              GPT-4o
            </Badge>
          </div>
        </div>
      </HelpNode>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Input panel */}
        <div className="lg:col-span-1 space-y-4">
          {/* Document name */}
          <HelpNode
            id="AI-DOC-NAME"
            title="Document Name"
            description="The name of the document being analyzed. This is used to contextualize the AI analysis."
            category="general"
          >
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader className="pb-2">
                <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-400" /> Document
                </CardTitle>
              </CardHeader>
              <CardContent>
                <input
                  value={documentName}
                  onChange={(e) => setDocumentName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
                  placeholder="Document name..."
                />
              </CardContent>
            </Card>
          </HelpNode>

          {/* Quick templates */}
          <HelpNode
            id="AI-QUICK"
            title="Quick Analysis Templates"
            description="Pre-built analysis prompts covering the most important aspects of digital signature validation: risk, post-quantum readiness, eIDAS compliance, long-term validation, certificate chain, and improvement planning."
            category="compliance"
          >
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader className="pb-2">
                <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                  <Zap className="w-4 h-4 text-yellow-400" /> Quick Analysis
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {QUICK_TEMPLATES.map((t) => (
                  <button
                    key={t.label}
                    onClick={() => {
                      setQuestion(t.question);
                      handleAnalyze(t.question);
                    }}
                    disabled={analyzeMutation.isPending}
                    className="w-full flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-left text-xs text-slate-300 transition-colors border border-slate-700 hover:border-slate-600 disabled:opacity-50"
                  >
                    <span className="text-blue-400 shrink-0">{t.icon}</span>
                    {t.label}
                    <ChevronRight className="w-3 h-3 ml-auto text-slate-500" />
                  </button>
                ))}
              </CardContent>
            </Card>
          </HelpNode>

          {/* Analysis history */}
          {history.length > 0 && (
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader className="pb-2">
                <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" /> Recent Analyses
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {history.slice(0, 5).map((h, i) => (
                  <button
                    key={i}
                    onClick={() => setResult(h.result)}
                    className="w-full text-left px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-slate-400 transition-colors"
                  >
                    <div className="text-slate-300 truncate">{h.question.slice(0, 50)}…</div>
                    <div className="text-slate-500 mt-0.5">{h.ts.toLocaleTimeString()}</div>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Main panel */}
        <div className="lg:col-span-2 space-y-4">
          {/* Validation JSON input */}
          <HelpNode
            id="AI-JSON-INPUT"
            title="Validation Result JSON"
            description="Paste the raw validation result JSON from the PKI engine here. The AI will analyze cryptographic properties, certificate details, OCSP status, risk scores, and compliance levels."
            category="signature"
            standard="ETSI EN 319 102-1 §5.2 (Validation report format)"
          >
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader className="pb-2">
                <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                  <Shield className="w-4 h-4 text-blue-400" /> Validation Result Data
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={customJson}
                  onChange={(e) => setCustomJson(e.target.value)}
                  className="bg-slate-800 border-slate-600 text-slate-200 font-mono text-xs resize-none h-48"
                  placeholder="Paste validation result JSON..."
                />
              </CardContent>
            </Card>
          </HelpNode>

          {/* Custom question */}
          <HelpNode
            id="AI-QUESTION"
            title="Custom Question"
            description="Ask any specific question about the validation result. The AI has deep knowledge of PKI, eIDAS 2.0, ETSI standards, NIST post-quantum cryptography, and W3C Verifiable Credentials."
            category="general"
          >
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader className="pb-2">
                <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                  <Brain className="w-4 h-4 text-purple-400" /> Ask the AI Expert
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask any question about this validation result... e.g., 'Is this signature compliant with eIDAS 2.0 qualified electronic signature requirements?'"
                  className="bg-slate-800 border-slate-600 text-slate-200 text-sm resize-none h-20"
                />
                <Button
                  className="w-full bg-purple-600 hover:bg-purple-700 text-white"
                  onClick={() => handleAnalyze()}
                  disabled={analyzeMutation.isPending}
                >
                  {analyzeMutation.isPending ? (
                    <>
                      <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Analyzing…
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 mr-2" /> Analyze with AI
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </HelpNode>

          {/* Analysis result */}
          {analyzeMutation.isPending && (
            <Card className="bg-slate-900 border-slate-700">
              <CardContent className="p-8 text-center">
                <Brain className="w-10 h-10 mx-auto mb-3 text-purple-400 animate-pulse" />
                <p className="text-slate-300 text-sm font-medium">AI is analyzing your validation result…</p>
                <p className="text-slate-500 text-xs mt-1">
                  Checking ETSI compliance, risk factors, post-quantum readiness…
                </p>
              </CardContent>
            </Card>
          )}

          {result && !analyzeMutation.isPending && (
            <HelpNode
              id="AI-RESULT"
              title="AI Analysis Result"
              description="PhD-level expert analysis generated by GPT-4o. Covers cryptographic strength, certificate trust, compliance status, risk assessment, and actionable recommendations based on current standards."
              category="signature"
              standard="GPT-4o · ETSI EN 319 102-1 · NIST FIPS 204"
            >
              <Card className="bg-slate-900 border-slate-700">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-400" /> Expert Analysis
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      {result.model !== "fallback" && (
                        <Badge className="bg-purple-900/50 text-purple-300 border border-purple-700 text-xs">
                          {result.model}
                        </Badge>
                      )}
                      {result.tokensUsed > 0 && (
                        <span className="text-xs text-slate-500">{result.tokensUsed} tokens</span>
                      )}
                      {result.model === "fallback" && (
                        <Badge className="bg-yellow-900/50 text-yellow-300 border border-yellow-700 text-xs">
                          <AlertTriangle className="w-3 h-3 mr-1" /> Rule-based fallback
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700/50">
                    <AnalysisContent text={result.analysis} />
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          )}

          {/* Standards reference */}
          <HelpNode
            id="AI-STANDARDS"
            title="Standards Reference"
            description="The AI assistant is trained on these key standards for digital signature validation. Each analysis references the relevant sections of these specifications."
            category="compliance"
          >
            <Card className="bg-slate-900 border-slate-700">
              <CardHeader className="pb-2">
                <CardTitle className="text-slate-200 text-sm flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-green-400" /> Standards Knowledge Base
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { std: "ETSI EN 319 102-1", desc: "AdES Signature Validation", color: "border-blue-700 text-blue-300" },
                    { std: "NIST FIPS 204", desc: "ML-DSA Post-Quantum", color: "border-purple-700 text-purple-300" },
                    { std: "eIDAS 2.0", desc: "EU Digital Identity", color: "border-green-700 text-green-300" },
                    { std: "RFC 3161", desc: "Trusted Timestamps", color: "border-yellow-700 text-yellow-300" },
                    { std: "W3C VC 2.0", desc: "Verifiable Credentials", color: "border-cyan-700 text-cyan-300" },
                    { std: "ETSI TS 119 182-1", desc: "JAdES Signatures", color: "border-orange-700 text-orange-300" },
                    { std: "ISO 32000-2", desc: "PDF Signatures (PAdES)", color: "border-red-700 text-red-300" },
                    { std: "RFC 5652", desc: "CMS / CAdES", color: "border-slate-600 text-slate-300" },
                  ].map(({ std, desc, color }) => (
                    <div key={std} className={`border rounded-lg px-3 py-2 ${color}`}>
                      <div className="font-mono text-xs font-semibold">{std}</div>
                      <div className="text-xs opacity-75 mt-0.5">{desc}</div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </HelpNode>
        </div>
      </div>
    </div>
  );
}
