import { useState } from "react";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { FileText, Copy, Download, ChevronRight, ChevronLeft } from "lucide-react";

const steps = ["Select Key", "Subject Info", "Generate"];

export default function CsrWizard() {
  const [step, setStep] = useState(0);
  const [keyVaultId, setKeyVaultId] = useState("");
  const [form, setForm] = useState({ commonName: "", organization: "", country: "US", email: "" });
  const [result, setResult] = useState<{ id: number; csrPem: string } | null>(null);

  const { data: keys = [] } = trpc.keys.list.useQuery();

  const generateMutation = trpc.csr.generate.useMutation({
    onSuccess: (data: { id: number; csrPem: string }) => {
      setResult(data);
      setStep(2);
      toast.success("CSR generated successfully");
    },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  const handleGenerate = () => {
    if (!keyVaultId) { toast.error("Please select a key from the vault"); return; }
    if (!form.commonName.trim()) { toast.error("Common Name is required"); return; }
    generateMutation.mutate({
      keyVaultId: parseInt(keyVaultId),
      commonName: form.commonName,
      organization: form.organization || undefined,
      country: form.country || undefined,
      email: form.email || undefined,
    });
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => toast.success(`${label} copied to clipboard`));
  };

  const downloadPem = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6 max-w-3xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <FileText className="h-6 w-6 text-primary" /> CSR Wizard
          </h1>
          <p className="text-muted-foreground mt-1">Generate a Certificate Signing Request (CSR) from a key in your vault</p>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-2">
          {steps.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className={`h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium border-2 transition-colors ${i === step ? "bg-primary text-primary-foreground border-primary" : i < step ? "bg-green-500 text-white border-green-500" : "border-muted-foreground/30 text-muted-foreground"}`}>{i + 1}</div>
              <span className={`text-sm ${i === step ? "text-foreground font-medium" : "text-muted-foreground"}`}>{s}</span>
              {i < steps.length - 1 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
            </div>
          ))}
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">{steps[step]}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {step === 0 && (
              <>
                <p className="text-sm text-muted-foreground">Select a key from your Key Vault to use for this CSR. If you don't have a key yet, go to Key Generator first.</p>
                <div>
                  <Label>Key Vault Entry *</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background text-foreground text-sm mt-1" value={keyVaultId} onChange={e => setKeyVaultId(e.target.value)}>
                    <option value="">-- Select a key --</option>
                    {(keys as any[]).map((k: any) => (
                      <option key={k.id} value={k.id}>{k.label ?? k.algorithm} ({k.keySize ?? k.curve} bit) — {k.fingerprint?.slice(0, 16)}...</option>
                    ))}
                  </select>
                </div>
                {(keys as any[]).length === 0 && (
                  <p className="text-sm text-yellow-500 bg-yellow-500/10 border border-yellow-500/20 rounded p-3">
                    No keys found in vault. Please generate a key first using the Key Generator.
                  </p>
                )}
              </>
            )}
            {step === 1 && (
              <>
                <div><Label>Common Name (CN) *</Label><Input value={form.commonName} onChange={e => setForm(f => ({ ...f, commonName: e.target.value }))} placeholder="e.g. John Smith or example.com" /></div>
                <div><Label>Organization (O)</Label><Input value={form.organization} onChange={e => setForm(f => ({ ...f, organization: e.target.value }))} placeholder="Acme Corp" /></div>
                <div><Label>Country (C)</Label><Input value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value }))} placeholder="US" maxLength={2} /></div>
                <div><Label>Email Address</Label><Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="user@example.com" /></div>
              </>
            )}
            {step === 2 && result && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label className="text-green-400">Certificate Signing Request (CSR)</Label>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => copyToClipboard(result.csrPem, "CSR")}><Copy className="h-3 w-3 mr-1" />Copy</Button>
                      <Button size="sm" variant="outline" onClick={() => downloadPem(result.csrPem, "request.csr")}><Download className="h-3 w-3 mr-1" />Download</Button>
                    </div>
                  </div>
                  <pre className="bg-muted/30 rounded p-3 text-xs font-mono overflow-x-auto max-h-48 overflow-y-auto">{result.csrPem}</pre>
                </div>
                <p className="text-xs text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded p-3">
                  ✓ CSR generated (ID: {result.id}). Submit this CSR to your Certificate Authority to obtain a signed certificate. You can also use Internal CA to sign it directly.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex justify-between">
          <Button variant="outline" onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0 || step === 2}>
            <ChevronLeft className="h-4 w-4 mr-1" /> Previous
          </Button>
          {step === 0 ? (
            <Button onClick={() => setStep(1)} disabled={!keyVaultId}>Next <ChevronRight className="h-4 w-4 ml-1" /></Button>
          ) : step === 1 ? (
            <Button onClick={handleGenerate} disabled={generateMutation.isPending}>
              {generateMutation.isPending ? "Generating..." : "Generate CSR"}
            </Button>
          ) : (
            <Button onClick={() => { setStep(0); setResult(null); setForm({ commonName: "", organization: "", country: "US", email: "" }); }}>Generate Another</Button>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
