/**
 * Advanced Signing Page
 * ======================
 * Sign documents using PAdES, CAdES, XAdES, JAdES, S/MIME, OOXML formats
 * with visual stamp, custom policy OID, and multiple certificate sources.
 *
 * Alt+F1 = contextual help | Alt+F2 = DB & API inspector
 */
import { useState, useCallback } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  FileSignature, Upload, Download, CheckCircle2, RefreshCw,
  Settings, Eye, Stamp, Mail, FileCode, FileText, Shield,
  ChevronDown, ChevronUp, Copy, Key, Layers, Zap
} from "lucide-react";

const FORMATS = [
  { id: "PAdES", label: "PAdES", desc: "PDF Advanced Electronic Signature", icon: FileText, ext: ".pdf", mime: "application/pdf" },
  { id: "CAdES", label: "CAdES", desc: "CMS Advanced Electronic Signature", icon: Shield, ext: ".p7s", mime: "application/pkcs7-signature" },
  { id: "XAdES", label: "XAdES", desc: "XML Advanced Electronic Signature", icon: FileCode, ext: ".xml", mime: "application/xml" },
  { id: "JAdES", label: "JAdES", desc: "JSON Advanced Electronic Signature", icon: FileCode, ext: ".json", mime: "application/json" },
  { id: "SMIME", label: "S/MIME", desc: "Secure/Multipurpose Internet Mail", icon: Mail, ext: ".eml", mime: "message/rfc822" },
  { id: "OOXML", label: "OOXML", desc: "Office Open XML (DOCX/XLSX)", icon: FileText, ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
] as const;

const LEVELS = [
  { id: "B", label: "B", desc: "Basic – signature only" },
  { id: "B-T", label: "B-T", desc: "With trusted timestamp" },
  { id: "B-LT", label: "B-LT", desc: "Long-term with revocation data" },
  { id: "B-LTA", label: "B-LTA", desc: "Long-term archival" },
] as const;

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AdvancedSigning() {
  const [file, setFile] = useState<{ name: string; base64: string; mimeType: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [format, setFormat] = useState<"PAdES" | "CAdES" | "XAdES" | "JAdES" | "SMIME" | "OOXML">("PAdES");
  const [level, setLevel] = useState<"B" | "B-T" | "B-LT" | "B-LTA">("B");
  const [algorithm, setAlgorithm] = useState<"SHA-256" | "SHA-384" | "SHA-512">("SHA-256");
  const [useTestCert, setUseTestCert] = useState(true);
  const [certPem, setCertPem] = useState("");
  const [privateKeyPem, setPrivateKeyPem] = useState("");
  const [reason, setReason] = useState("I approve this document");
  const [location, setLocation] = useState("");
  const [contact, setContact] = useState("");
  const [policyOid, setPolicyOid] = useState("");
  const [showStamp, setShowStamp] = useState(false);
  const [stampEnabled, setStampEnabled] = useState(false);
  const [stampText, setStampText] = useState("Digitally Signed");
  const [stampX, setStampX] = useState(50);
  const [stampY, setStampY] = useState(50);
  const [stampPage, setStampPage] = useState(1);
  const [showEmailOpts, setShowEmailOpts] = useState(false);
  const [emailFrom, setEmailFrom] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("Signed Document");
  const [emailBody, setEmailBody] = useState("Please find the signed document attached.");
  const [result, setResult] = useState<any>(null);

  const signMut = trpc.advancedSigning.sign.useMutation();

  const loadFile = useCallback((f: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const bytes = new Uint8Array(e.target?.result as ArrayBuffer);
      let binary = "";
      bytes.forEach(b => binary += String.fromCharCode(b));
      setFile({ name: f.name, base64: btoa(binary), mimeType: f.type || "application/octet-stream" });
    };
    reader.readAsArrayBuffer(f);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) loadFile(f);
  }, [loadFile]);

  async function handleSign() {
    if (!file) { toast.error("Select a file first"); return; }
    try {
      const res = await signMut.mutateAsync({
        fileBase64: file.base64,
        fileName: file.name,
        mimeType: file.mimeType,
        format,
        level,
        algorithm,
        useTestCert: useTestCert || (!certPem && !privateKeyPem),
        certPem: certPem || undefined,
        privateKeyPem: privateKeyPem || undefined,
        reason: reason || undefined,
        location: location || undefined,
        contact: contact || undefined,
        policyOid: policyOid || undefined,
        visualStamp: stampEnabled ? {
          enabled: true,
          x: stampX,
          y: stampY,
          page: stampPage,
          text: stampText,
          includeDate: true,
          includeName: true,
          includeReason: true,
        } : { enabled: false },
        emailFrom: format === "SMIME" && emailFrom ? emailFrom : undefined,
        emailTo: format === "SMIME" && emailTo ? emailTo.split(",").map(s => s.trim()) : undefined,
        emailSubject: format === "SMIME" && emailSubject ? emailSubject : undefined,
        emailBody: format === "SMIME" && emailBody ? emailBody : undefined,
      });
      setResult(res);
      toast.success(`Document signed with ${format} format!`);
    } catch (e: any) { toast.error(e.message); }
  }

  function downloadResult() {
    if (!result?.signedBase64) return;
    const bytes = atob(result.signedBase64);
    const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    const blob = new Blob([arr], { type: result.mimeType ?? "application/octet-stream" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = result.fileName ?? "signed-document";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const selectedFormat = FORMATS.find(f => f.id === format);

  return (
    <AppLayout title="Advanced Signing">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <HelpNode
          id="adv-signing-header"
          title="Advanced Document Signing"
          description="Sign documents using eIDAS-compliant formats: PAdES (PDF), CAdES (CMS), XAdES (XML), JAdES (JSON), S/MIME (email), and OOXML (Office). Supports B, B-T, B-LT, and B-LTA signature levels with visual stamps and custom policy OIDs."
          standard="Route: trpc.advancedSigning.sign | Engine: advancedSigningEngine.ts | Formats: PAdES/CAdES/XAdES/JAdES/SMIME/OOXML"
        >
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
              <div className="bg-gradient-to-br from-orange-500 to-orange-700 p-2 rounded-lg">
                <FileSignature className="w-6 h-6 text-white" />
              </div>
              Advanced Document Signing
            </h1>
            <p className="text-slate-400 mt-1">eIDAS-compliant signatures: PAdES, CAdES, XAdES, JAdES, S/MIME, OOXML</p>
          </div>
        </HelpNode>

        <div className="grid grid-cols-3 gap-6">
          {/* Left: File + Format */}
          <div className="col-span-2 space-y-4">
            {/* File Upload */}
            <HelpNode id="adv-file" title="Document to Sign" description="Upload the document you want to sign. Supported formats depend on the signature type selected: PDF for PAdES, XML for XAdES, DOCX for OOXML, any file for CAdES/JAdES.">
              <Card className="bg-slate-900 border-slate-700">
                <CardContent className="p-4">
                  <div
                    onDrop={handleDrop}
                    onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    className={`border-2 border-dashed rounded-xl p-6 text-center transition-all cursor-pointer ${dragOver ? "border-orange-500 bg-orange-500/5" : file ? "border-emerald-500/50 bg-emerald-500/5" : "border-slate-700 hover:border-slate-500"}`}
                    onClick={() => document.getElementById("adv-file-input")?.click()}
                  >
                    <input id="adv-file-input" type="file" className="hidden" onChange={e => e.target.files?.[0] && loadFile(e.target.files[0])} />
                    {file ? (
                      <div>
                        <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                        <p className="font-medium text-slate-200">{file.name}</p>
                        <p className="text-xs text-slate-400 mt-1">{file.mimeType}</p>
                        <Button size="sm" variant="ghost" className="mt-2 text-slate-400 text-xs" onClick={e => { e.stopPropagation(); setFile(null); setResult(null); }}>Remove</Button>
                      </div>
                    ) : (
                      <div>
                        <Upload className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                        <p className="text-slate-300 font-medium">Drop file here or click to browse</p>
                        <p className="text-slate-500 text-sm mt-1">PDF, XML, DOCX, JSON, or any file</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </HelpNode>

            {/* Format Selection */}
            <HelpNode id="adv-format" title="Signature Format" description="Choose the signature format based on your document type and compliance requirements. PAdES for PDFs, XAdES for XML, OOXML for Office documents, CAdES/JAdES for any file, S/MIME for email messages.">
              <Card className="bg-slate-900 border-slate-700">
                <CardHeader className="pb-2">
                  <CardTitle className="text-slate-100 text-sm">Signature Format</CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="grid grid-cols-3 gap-2">
                    {FORMATS.map(f => {
                      const Icon = f.icon;
                      return (
                        <button key={f.id} onClick={() => setFormat(f.id)}
                          className={`p-3 rounded-xl border-2 text-left transition-all ${format === f.id ? "border-orange-500 bg-orange-500/10" : "border-slate-700 hover:border-slate-500"}`}>
                          <Icon className={`w-4 h-4 mb-1 ${format === f.id ? "text-orange-400" : "text-slate-400"}`} />
                          <p className={`text-sm font-bold ${format === f.id ? "text-orange-300" : "text-slate-300"}`}>{f.label}</p>
                          <p className="text-xs text-slate-500 leading-tight mt-0.5">{f.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </HelpNode>

            {/* Signature Level */}
            <HelpNode id="adv-level" title="Signature Level" description="B: basic signature. B-T: adds a trusted timestamp proving the signature existed at a point in time. B-LT: embeds revocation data for long-term validation. B-LTA: adds an archive timestamp for very long-term archival (decades).">
              <Card className="bg-slate-900 border-slate-700">
                <CardHeader className="pb-2">
                  <CardTitle className="text-slate-100 text-sm">Signature Level</CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="grid grid-cols-4 gap-2">
                    {LEVELS.map(l => (
                      <button key={l.id} onClick={() => setLevel(l.id)}
                        className={`p-3 rounded-xl border-2 text-left transition-all ${level === l.id ? "border-orange-500 bg-orange-500/10" : "border-slate-700 hover:border-slate-500"}`}>
                        <p className={`text-sm font-bold ${level === l.id ? "text-orange-300" : "text-slate-300"}`}>{l.label}</p>
                        <p className="text-xs text-slate-500 leading-tight mt-0.5">{l.desc}</p>
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </HelpNode>

            {/* Signature Metadata */}
            <HelpNode id="adv-metadata" title="Signature Metadata" description="Optional metadata embedded in the signature. Reason explains why you are signing. Location is the physical or logical location. Contact is your email or phone. Policy OID references a signature policy document.">
              <Card className="bg-slate-900 border-slate-700">
                <CardHeader className="pb-2">
                  <CardTitle className="text-slate-100 text-sm">Signature Metadata</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-slate-400 text-xs">Reason</Label>
                    <Input value={reason} onChange={e => setReason(e.target.value)} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                  </div>
                  <div>
                    <Label className="text-slate-400 text-xs">Location</Label>
                    <Input value={location} onChange={e => setLocation(e.target.value)} placeholder="City, Country" className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                  </div>
                  <div>
                    <Label className="text-slate-400 text-xs">Contact</Label>
                    <Input value={contact} onChange={e => setContact(e.target.value)} placeholder="email or phone" className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                  </div>
                  <div>
                    <Label className="text-slate-400 text-xs">Policy OID</Label>
                    <Input value={policyOid} onChange={e => setPolicyOid(e.target.value)} placeholder="2.16.840.1.101.3.4.2.1" className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                  </div>
                </CardContent>
              </Card>
            </HelpNode>

            {/* Visual Stamp (PAdES only) */}
            {format === "PAdES" && (
              <HelpNode id="adv-stamp" title="Visual Signature Stamp" description="Add a visible signature stamp to the PDF. The stamp shows the signer's name, date, and reason. You can position it anywhere on any page using X/Y coordinates (in PDF points, 1 point = 1/72 inch).">
                <Card className="bg-slate-900 border-slate-700">
                  <CardHeader className="pb-2">
                    <button onClick={() => setShowStamp(!showStamp)} className="flex items-center justify-between w-full">
                      <CardTitle className="text-slate-100 text-sm flex items-center gap-2">
                        <Stamp className="w-4 h-4 text-orange-400" /> Visual Signature Stamp
                      </CardTitle>
                      {showStamp ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                    </button>
                  </CardHeader>
                  {showStamp && (
                    <CardContent className="pt-0 space-y-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setStampEnabled(!stampEnabled)}
                          className={`relative w-10 h-5 rounded-full transition-colors ${stampEnabled ? "bg-orange-500" : "bg-slate-700"}`}>
                          <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-card transition-transform ${stampEnabled ? "translate-x-5" : "translate-x-0.5"}`} />
                        </button>
                        <span className="text-sm text-slate-300">Enable visual stamp</span>
                      </div>
                      {stampEnabled && (
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-3">
                            <Label className="text-slate-400 text-xs">Stamp Text</Label>
                            <Input value={stampText} onChange={e => setStampText(e.target.value)} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                          </div>
                          <div>
                            <Label className="text-slate-400 text-xs">X (points)</Label>
                            <Input type="number" value={stampX} onChange={e => setStampX(Number(e.target.value))} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                          </div>
                          <div>
                            <Label className="text-slate-400 text-xs">Y (points)</Label>
                            <Input type="number" value={stampY} onChange={e => setStampY(Number(e.target.value))} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                          </div>
                          <div>
                            <Label className="text-slate-400 text-xs">Page</Label>
                            <Input type="number" value={stampPage} onChange={e => setStampPage(Number(e.target.value))} min={1} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                          </div>
                        </div>
                      )}
                    </CardContent>
                  )}
                </Card>
              </HelpNode>
            )}

            {/* S/MIME Email Options */}
            {format === "SMIME" && (
              <HelpNode id="adv-smime" title="S/MIME Email Options" description="For S/MIME signing, provide the email envelope details. The signed content will be wrapped in a MIME message with the signature attached as a detached or enveloped signature.">
                <Card className="bg-slate-900 border-slate-700">
                  <CardHeader className="pb-2">
                    <button onClick={() => setShowEmailOpts(!showEmailOpts)} className="flex items-center justify-between w-full">
                      <CardTitle className="text-slate-100 text-sm flex items-center gap-2">
                        <Mail className="w-4 h-4 text-orange-400" /> S/MIME Email Options
                      </CardTitle>
                      {showEmailOpts ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                    </button>
                  </CardHeader>
                  {showEmailOpts && (
                    <CardContent className="pt-0 grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-slate-400 text-xs">From</Label>
                        <Input value={emailFrom} onChange={e => setEmailFrom(e.target.value)} placeholder="sender@example.com" className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                      </div>
                      <div>
                        <Label className="text-slate-400 text-xs">To (comma-separated)</Label>
                        <Input value={emailTo} onChange={e => setEmailTo(e.target.value)} placeholder="recipient@example.com" className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                      </div>
                      <div>
                        <Label className="text-slate-400 text-xs">Subject</Label>
                        <Input value={emailSubject} onChange={e => setEmailSubject(e.target.value)} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                      </div>
                      <div>
                        <Label className="text-slate-400 text-xs">Body</Label>
                        <Input value={emailBody} onChange={e => setEmailBody(e.target.value)} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 text-sm" />
                      </div>
                    </CardContent>
                  )}
                </Card>
              </HelpNode>
            )}
          </div>

          {/* Right: Certificate + Sign */}
          <div className="space-y-4">
            {/* Hash Algorithm */}
            <HelpNode id="adv-algo" title="Hash Algorithm" description="The cryptographic hash algorithm used in the signature. SHA-256 is standard and widely supported. SHA-384 and SHA-512 provide higher security margins for long-term signatures.">
              <Card className="bg-slate-900 border-slate-700">
                <CardHeader className="pb-2">
                  <CardTitle className="text-slate-100 text-sm">Hash Algorithm</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 flex gap-2">
                  {(["SHA-256", "SHA-384", "SHA-512"] as const).map(a => (
                    <button key={a} onClick={() => setAlgorithm(a)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition-all ${algorithm === a ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-slate-700 text-slate-400"}`}>
                      {a}
                    </button>
                  ))}
                </CardContent>
              </Card>
            </HelpNode>

            {/* Certificate Source */}
            <HelpNode id="adv-cert" title="Certificate Source" description="Choose how to provide the signing certificate. Test Certificate uses a built-in self-signed certificate for testing. Custom Certificate allows you to paste your own PEM-encoded certificate and private key.">
              <Card className="bg-slate-900 border-slate-700">
                <CardHeader className="pb-2">
                  <CardTitle className="text-slate-100 text-sm">Certificate Source</CardTitle>
                </CardHeader>
                <CardContent className="pt-0 space-y-3">
                  <div className="flex gap-2">
                    <button onClick={() => setUseTestCert(true)}
                      className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-all ${useTestCert ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-slate-700 text-slate-400"}`}>
                      Test Certificate
                    </button>
                    <button onClick={() => setUseTestCert(false)}
                      className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-all ${!useTestCert ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-slate-700 text-slate-400"}`}>
                      Custom PEM
                    </button>
                  </div>
                  {!useTestCert && (
                    <>
                      <div>
                        <Label className="text-slate-400 text-xs">Certificate PEM</Label>
                        <Textarea value={certPem} onChange={e => setCertPem(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----..." className="mt-1 font-mono text-xs bg-slate-800 border-slate-600 text-slate-300 h-20" />
                      </div>
                      <div>
                        <Label className="text-slate-400 text-xs">Private Key PEM</Label>
                        <Textarea value={privateKeyPem} onChange={e => setPrivateKeyPem(e.target.value)} placeholder="-----BEGIN PRIVATE KEY-----..." className="mt-1 font-mono text-xs bg-slate-800 border-slate-600 text-slate-300 h-20" />
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </HelpNode>

            {/* Sign Button */}
            <Button onClick={handleSign} disabled={!file || signMut.isPending} className="w-full bg-orange-600 hover:bg-orange-700 h-12 text-base">
              {signMut.isPending ? <RefreshCw className="w-5 h-5 mr-2 animate-spin" /> : <FileSignature className="w-5 h-5 mr-2" />}
              Sign Document
            </Button>

            {/* Result */}
            {result && (
              <HelpNode id="adv-result" title="Signing Result" description={`Document signed successfully. Format: ${result.format}. Level: ${result.level}. Signature ID: ${result.signatureId}. File URL stored in S3.`}>
                <Card className="bg-emerald-500/10 border-emerald-500/30">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      <span className="font-semibold text-slate-100 text-sm">Signed Successfully</span>
                    </div>
                    <div className="text-xs space-y-1">
                      <p><span className="text-slate-400">Format:</span> <span className="text-slate-200">{result.format} {result.level}</span></p>
                      <p><span className="text-slate-400">Algorithm:</span> <span className="text-slate-200">{result.algorithm}</span></p>
                      {result.signatureTimestamp && <p><span className="text-slate-400">Timestamp:</span> <span className="text-slate-200">{new Date(result.signatureTimestamp).toLocaleString()}</span></p>}
                      {result.visualStampApplied && <p className="text-orange-300">Visual stamp applied</p>}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={downloadResult} className="bg-emerald-600 hover:bg-emerald-700 text-xs flex-1">
                        <Download className="w-3 h-3 mr-1" /> Download
                      </Button>
                      {result.signedFileUrl && (
                        <Button size="sm" variant="outline" className="border-slate-600 text-xs" onClick={() => { navigator.clipboard.writeText(result.signedFileUrl); toast.success("URL copied!"); }}>
                          <Copy className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </HelpNode>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
