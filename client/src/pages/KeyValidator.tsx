import AppLayout from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, Copy, Fingerprint, Key, RefreshCw, Upload, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function KeyValidator() {
  const [publicKeyPem, setPublicKeyPem] = useState("");
  const [privateKeyPem, setPrivateKeyPem] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [matchResult, setMatchResult] = useState<null | boolean>(null);
  const [fingerprint, setFingerprint] = useState<string | null>(null);

  const verifyMutation = trpc.keys.verifyMatch.useMutation({
    onSuccess: (data) => {
      setMatchResult(data.match);
      if (data.match) toast.success("Key pair verified: public and private keys match.");
      else toast.error("Key pair mismatch: the keys do not correspond.");
    },
    onError: (err) => toast.error(`Key verification failed: ${err.message}`),
  });

  const fingerprintQuery = trpc.keys.fingerprint.useQuery(
    { publicKeyPem: publicKeyPem || " " },
    { enabled: false, retry: false }
  );

  const handleVerify = async () => {
    if (!publicKeyPem.trim() || !privateKeyPem.trim()) {
      toast.error("Paste both public and private keys before verifying.");
      return;
    }
    try {
      await verifyMutation.mutateAsync({
        publicKeyPem,
        privateKeyPem,
        passphrase: passphrase.trim() ? passphrase : undefined,
      });
    } catch {
      // handled by onError
    }
  };

  const handleFingerprint = async () => {
    if (!publicKeyPem.trim()) {
      toast.error("Paste a public key before computing fingerprint.");
      return;
    }
    const res = await fingerprintQuery.refetch();
    if (res.data?.fingerprint) {
      setFingerprint(res.data.fingerprint);
      toast.success("Fingerprint computed.");
    }
  };

  const handleClear = () => {
    setPublicKeyPem("");
    setPrivateKeyPem("");
    setPassphrase("");
    setMatchResult(null);
    setFingerprint(null);
  };

  const copyToClipboard = (value: string, label: string) => {
    navigator.clipboard.writeText(value).then(() => {
      toast.success(`${label} copied to clipboard.`);
    });
  };

  const readKeyFile = (file: File, target: "public" | "private") => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      if (!text.trim()) {
        toast.error("Selected file is empty.");
        return;
      }
      if (target === "public") setPublicKeyPem(text);
      else setPrivateKeyPem(text);
      toast.success(`${target === "public" ? "Public" : "Private"} key loaded.`);
    };
    reader.onerror = () => toast.error("Failed to read file.");
    reader.readAsText(file);
  };

  const readPemBundle = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      if (!text.trim()) {
        toast.error("Selected PEM file is empty.");
        return;
      }
      const publicMatch = text.match(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/m);
      const privateMatch = text.match(/-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/m);
      let updated = false;
      if (publicMatch) {
        setPublicKeyPem(publicMatch[0]);
        updated = true;
      }
      if (privateMatch) {
        setPrivateKeyPem(privateMatch[0]);
        updated = true;
      }
      if (!updated) {
        toast.error("No public or private key blocks found in this PEM.");
        return;
      }
      toast.success("PEM key(s) loaded.");
    };
    reader.onerror = () => toast.error("Failed to read PEM file.");
    reader.readAsText(file);
  };

  const matchBadge = matchResult === null
    ? <Badge variant="outline" className="text-xs">Not checked</Badge>
    : matchResult
      ? <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-xs">Match</Badge>
      : <Badge className="bg-red-500/20 text-red-300 border-red-500/40 text-xs">Mismatch</Badge>;

  return (
    <AppLayout title="Key Validator">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Key className="h-6 w-6 text-blue-400" />
            Key Validator
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Validate that a public key matches a private key and compute the public key fingerprint.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-slate-900 border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-300">Key Inputs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-2">
                <div className="text-xs text-slate-400">
                  Upload a PEM file that contains a public and/or private key block.
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer hover:text-white">
                  <Upload className="h-3.5 w-3.5" /> Upload PEM
                  <input
                    type="file"
                    className="hidden"
                    accept=".pem"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) readPemBundle(file);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-400">Public Key (PEM)</label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer hover:text-slate-100">
                    <Upload className="h-3.5 w-3.5" /> Upload
                    <input
                      type="file"
                      className="hidden"
                      accept=".pem,.pub,.key,.crt,.cer"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) readKeyFile(file, "public");
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
                <Textarea
                  value={publicKeyPem}
                  onChange={(e) => setPublicKeyPem(e.target.value)}
                  placeholder="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
                  className="mt-1 bg-slate-800 border-slate-700 text-slate-100 font-mono text-xs min-h-[140px]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-400">Private Key (PEM)</label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer hover:text-slate-100">
                    <Upload className="h-3.5 w-3.5" /> Upload
                    <input
                      type="file"
                      className="hidden"
                      accept=".pem,.key"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) readKeyFile(file, "private");
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
                <Textarea
                  value={privateKeyPem}
                  onChange={(e) => setPrivateKeyPem(e.target.value)}
                  placeholder="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
                  className="mt-1 bg-slate-800 border-slate-700 text-slate-100 font-mono text-xs min-h-[140px]"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">Passphrase (optional)</label>
                <Input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="If private key is encrypted"
                  className="mt-1 bg-slate-800 border-slate-700 text-slate-100"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="bg-blue-600 hover:bg-blue-700"
                  onClick={handleVerify}
                  disabled={verifyMutation.isPending}
                >
                  {verifyMutation.isPending ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Verifying
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 mr-2" /> Verify Match
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  className="border-slate-700 text-slate-300"
                  onClick={handleFingerprint}
                >
                  <Fingerprint className="h-4 w-4 mr-2" /> Fingerprint
                </Button>
                <Button
                  variant="ghost"
                  className="text-slate-400"
                  onClick={handleClear}
                >
                  Clear
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-slate-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-300">Validation Result</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Key Pair Match</span>
                {matchBadge}
              </div>

              {matchResult !== null && (
                <div className={`p-3 rounded-lg border ${matchResult ? "border-emerald-500/30 bg-emerald-500/5" : "border-red-500/30 bg-red-500/5"}`}>
                  <div className="flex items-center gap-2 text-sm">
                    {matchResult ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="text-emerald-300">Keys correspond to the same key pair.</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-red-400" />
                        <span className="text-red-300">Public and private keys do not match.</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Public Key Fingerprint (SHA-256)</span>
                  {fingerprint && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-slate-300 h-7 px-2"
                      onClick={() => copyToClipboard(fingerprint, "Fingerprint")}
                    >
                      <Copy className="h-3.5 w-3.5 mr-1" /> Copy
                    </Button>
                  )}
                </div>
                <div className="text-xs font-mono text-slate-300 bg-slate-800 border border-slate-700 rounded-lg p-3 min-h-[72px] break-all">
                  {fingerprint ?? "Compute fingerprint to compare key identity."}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-700 bg-slate-800/40 text-xs text-slate-400">
                Tip: Use the public key generated from the Key Generator page. You can verify a downloaded key pair before signing documents.
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
