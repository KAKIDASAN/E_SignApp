import { useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { KeyRound, Copy, CheckCircle, AlertCircle, Loader2, Shield, Zap } from "lucide-react";

export default function KeyGenerator() {
  const [keyName, setKeyName] = useState("");
  const [algorithm, setAlgorithm] = useState<"RSA" | "ECC">("RSA");
  const [keySize, setKeySize] = useState("2048");
  const [eccCurve, setEccCurve] = useState<"P-256" | "P-384" | "P-521">("P-256");
  const [generatedKey, setGeneratedKey] = useState<{ publicKey: string; fingerprint: string; algorithm: string; keySize: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const generateMutation = trpc.keys.generate.useMutation({
    onSuccess: (data) => {
      setGeneratedKey(data);
      toast.success("Key pair generated and stored in vault");
    },
    onError: (err) => {
      toast.error(`Key generation failed: ${err.message}`);
    },
  });

  const handleGenerate = () => {
    if (!keyName.trim()) {
      toast.error("Please enter a key name");
      return;
    }
    generateMutation.mutate({
      keyName: keyName.trim(),
      algorithm,
      keySize: algorithm === "RSA" ? parseInt(keySize) : undefined,
      eccCurve: algorithm === "ECC" ? eccCurve : undefined,
    });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success("Copied to clipboard");
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <KeyRound className="h-6 w-6 text-primary" />
            Key Generator
          </h1>
          <p className="text-muted-foreground mt-1">Generate RSA or ECC cryptographic key pairs. Private keys are AES-256 encrypted at rest.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Configuration Panel */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-foreground">Key Configuration</CardTitle>
              <CardDescription>Configure the key pair parameters</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="keyName" className="text-foreground">Key Name *</Label>
                <Input
                  id="keyName"
                  placeholder="e.g., My Signing Key 2026"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="bg-background border-border"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-foreground">Algorithm</Label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setAlgorithm("RSA")}
                    className={`p-3 rounded-lg border text-left transition-all ${algorithm === "RSA" ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Shield className="h-4 w-4 text-primary" />
                      <span className="font-semibold text-foreground text-sm">RSA</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Industry standard, widely compatible</p>
                  </button>
                  <button
                    onClick={() => setAlgorithm("ECC")}
                    className={`p-3 rounded-lg border text-left transition-all ${algorithm === "ECC" ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Zap className="h-4 w-4 text-yellow-400" />
                      <span className="font-semibold text-foreground text-sm">ECC</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Smaller keys, faster operations</p>
                  </button>
                </div>
              </div>

              {algorithm === "RSA" && (
                <div className="space-y-2">
                  <Label className="text-foreground">Key Size</Label>
                  <Select value={keySize} onValueChange={setKeySize}>
                    <SelectTrigger className="bg-background border-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2048">2048-bit (Standard)</SelectItem>
                      <SelectItem value="3072">3072-bit (Enhanced)</SelectItem>
                      <SelectItem value="4096">4096-bit (Maximum)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {algorithm === "ECC" && (
                <div className="space-y-2">
                  <Label className="text-foreground">Curve</Label>
                  <Select value={eccCurve} onValueChange={(v) => setEccCurve(v as "P-256" | "P-384" | "P-521")}>
                    <SelectTrigger className="bg-background border-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="P-256">P-256 (NIST / 128-bit security)</SelectItem>
                      <SelectItem value="P-384">P-384 (192-bit security)</SelectItem>
                      <SelectItem value="P-521">P-521 (256-bit security)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Separator />

              <div className="rounded-lg bg-muted/30 border border-border p-3 space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Security Info</p>
                <p className="text-xs text-muted-foreground">Private keys are encrypted with AES-256-CBC before storage. The encryption key is derived from the platform secret. Keys never leave the server unencrypted.</p>
              </div>

              <Button
                className="w-full"
                onClick={handleGenerate}
                disabled={generateMutation.isPending}
              >
                {generateMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Generating...</>
                ) : (
                  <><KeyRound className="h-4 w-4 mr-2" /> Generate Key Pair</>
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Result Panel */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-foreground">Generated Key</CardTitle>
              <CardDescription>Public key and fingerprint (private key is stored encrypted)</CardDescription>
            </CardHeader>
            <CardContent>
              {!generatedKey ? (
                <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
                  <KeyRound className="h-12 w-12 mb-3 opacity-30" />
                  <p className="text-sm">Configure and generate a key pair to see results here</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-400" />
                    <span className="font-semibold text-green-400">Key pair generated successfully</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-muted/30 p-3">
                      <p className="text-xs text-muted-foreground mb-1">Algorithm</p>
                      <Badge variant="outline" className="text-primary border-primary/50">{generatedKey.algorithm}</Badge>
                    </div>
                    <div className="rounded-lg bg-muted/30 p-3">
                      <p className="text-xs text-muted-foreground mb-1">Key Size</p>
                      <Badge variant="outline" className="text-primary border-primary/50">{generatedKey.keySize}-bit</Badge>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-foreground text-sm">Fingerprint (SHA-256)</Label>
                      <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedKey.fingerprint)} className="h-7 px-2">
                        {copied ? <CheckCircle className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
                      </Button>
                    </div>
                    <code className="block text-xs bg-muted/50 rounded p-2 break-all text-muted-foreground font-mono">
                      {generatedKey.fingerprint}
                    </code>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-foreground text-sm">Public Key (PEM)</Label>
                      <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedKey.publicKey)} className="h-7 px-2">
                        {copied ? <CheckCircle className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
                      </Button>
                    </div>
                    <textarea
                      readOnly
                      value={generatedKey.publicKey}
                      className="w-full h-36 text-xs font-mono bg-muted/50 border border-border rounded p-2 text-muted-foreground resize-none"
                    />
                  </div>

                  <div className="flex items-start gap-2 rounded-lg bg-blue-500/10 border border-blue-500/20 p-3">
                    <AlertCircle className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
                    <p className="text-xs text-blue-300">The private key has been securely stored in the Key Vault. Navigate to <strong>Key Vault</strong> to manage your keys.</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
