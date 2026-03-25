/**
 * SignatureInspectionModule — Hub Page
 * Route: /inspect
 *
 * ADD-ON MODULE: Does NOT modify any existing pages or routes.
 * Landing page for the Signature Inspection Module with two entry points:
 *   1. /inspect/signature — deep per-signer audit viewer
 *   2. /inspect/document  — document-centric view (all signers at a glance)
 */
import { Link } from "wouter";
import { Microscope, FileSearch, ShieldCheck, Clock, Award, AlertTriangle, ArrowRight, Zap, Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const features = [
  { icon: ShieldCheck,    label: "Signature Status",      desc: "Valid / Invalid / Warning with color coding" },
  { icon: Award,          label: "Certificate Details",   desc: "X.509 subject, issuer, serial, thumbprint, chain trust" },
  { icon: Clock,          label: "RFC 3161 Timestamp",    desc: "TSA authority, signing time, hash algorithm" },
  { icon: Microscope,     label: "Multi-Signer Support",  desc: "Ordered signer list with per-signer expandable cards" },
  { icon: AlertTriangle,  label: "Rejection Reasons",     desc: "Document modified, expired cert, revoked, untrusted chain" },
  { icon: FileSearch,     label: "Integrity Check",       desc: "Document hash at signing vs current hash comparison" },
  { icon: Zap,            label: "Full Audit Trail",      desc: "Signing order, timestamps, signer messages, locations" },
  { icon: Lock,           label: "Read-Only & Secure",    desc: "No private keys exposed. No document modification." },
];

const formats = ["OOXML (.docx)", "XMLDSig / XAdES (.xml)", "CAdES (.p7s / .p7m)", "PAdES (.pdf)"];

export default function InspectHub() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-8">
      {/* Header */}
      <div className="max-w-4xl mx-auto space-y-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
            <Microscope className="w-5 h-5 text-violet-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Signature Inspection Module</h1>
            <p className="text-slate-400 text-sm">Deep cryptographic audit for signed documents — OOXML, XMLDSig, XAdES, CAdES, PAdES</p>
          </div>
          <Badge className="ml-auto bg-violet-600/20 text-violet-300 border-violet-500/30 text-xs">ADD-ON</Badge>
        </div>
      </div>

      {/* Two entry-point cards */}
      <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Inspect Signature */}
        <Link href="/inspect/signature">
          <Card className="bg-slate-900 border-slate-700 hover:border-violet-500/60 hover:bg-slate-800/80 transition-all cursor-pointer group h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center group-hover:bg-violet-600/30 transition-colors">
                  <Microscope className="w-5 h-5 text-violet-400" />
                </div>
                <Badge className="bg-emerald-600/20 text-emerald-300 border-emerald-500/30 text-xs">Recommended</Badge>
              </div>
              <CardTitle className="text-white text-lg">Inspect Signature</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-slate-400 text-sm">
                Upload a signed document and get a full per-signer audit report. Expandable cards for each signer with
                certificate details, timestamp, rejection reasons, and integrity check.
              </p>
              <ul className="space-y-1 text-xs text-slate-500">
                <li className="flex items-center gap-1.5"><ShieldCheck className="w-3 h-3 text-emerald-400" /> Multi-signer ordered timeline</li>
                <li className="flex items-center gap-1.5"><Award className="w-3 h-3 text-blue-400" /> X.509 certificate details</li>
                <li className="flex items-center gap-1.5"><Clock className="w-3 h-3 text-yellow-400" /> RFC 3161 timestamp validation</li>
                <li className="flex items-center gap-1.5"><AlertTriangle className="w-3 h-3 text-red-400" /> Rejection reason detection</li>
              </ul>
              <div className="flex items-center gap-1 text-violet-400 text-sm font-medium pt-1 group-hover:gap-2 transition-all">
                Open Inspect Signature <ArrowRight className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* Inspect Document */}
        <Link href="/inspect/document">
          <Card className="bg-slate-900 border-slate-700 hover:border-blue-500/60 hover:bg-slate-800/80 transition-all cursor-pointer group h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center group-hover:bg-blue-600/30 transition-colors">
                  <FileSearch className="w-5 h-5 text-blue-400" />
                </div>
              </div>
              <CardTitle className="text-white text-lg">Inspect Document</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-slate-400 text-sm">
                Document-centric view. See the overall document hash, signing status, signer list at a glance,
                and drill into any signer for full certificate and timestamp details.
              </p>
              <ul className="space-y-1 text-xs text-slate-500">
                <li className="flex items-center gap-1.5"><FileSearch className="w-3 h-3 text-blue-400" /> Document hash (SHA-256)</li>
                <li className="flex items-center gap-1.5"><Zap className="w-3 h-3 text-yellow-400" /> Overall signing status</li>
                <li className="flex items-center gap-1.5"><Lock className="w-3 h-3 text-slate-400" /> Read-only, no modification</li>
                <li className="flex items-center gap-1.5"><Microscope className="w-3 h-3 text-violet-400" /> Full audit trail</li>
              </ul>
              <div className="flex items-center gap-1 text-blue-400 text-sm font-medium pt-1 group-hover:gap-2 transition-all">
                Open Inspect Document <ArrowRight className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Feature matrix */}
      <div className="max-w-4xl mx-auto">
        <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-4">Module Capabilities</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {features.map((f) => (
            <div key={f.label} className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <f.icon className="w-4 h-4 text-violet-400" />
              <p className="text-xs font-semibold text-slate-200">{f.label}</p>
              <p className="text-xs text-slate-500">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Supported formats */}
      <div className="max-w-4xl mx-auto">
        <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-3">Supported Formats</h2>
        <div className="flex flex-wrap gap-2">
          {formats.map((f) => (
            <Badge key={f} className="bg-slate-800 text-slate-300 border-slate-700 text-xs">{f}</Badge>
          ))}
        </div>
      </div>

      {/* REST API info */}
      <div className="max-w-4xl mx-auto bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-2">
        <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2">
          <Zap className="w-4 h-4 text-yellow-400" /> REST API Endpoint
        </h2>
        <p className="text-xs text-slate-400">
          Programmatic access via <code className="bg-slate-800 text-emerald-300 px-1.5 py-0.5 rounded text-xs">POST /api/signature/inspect</code>
        </p>
        <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 overflow-x-auto">{`# multipart/form-data
curl -X POST /api/signature/inspect \\
  -F "file=@signed-document.docx"

# JSON base64
curl -X POST /api/signature/inspect \\
  -H "Content-Type: application/json" \\
  -d '{"fileName":"doc.docx","fileBase64":"<base64>"}'`}</pre>
      </div>
    </div>
  );
}
