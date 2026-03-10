import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { ShieldCheck, Upload, Trash2, Search, AlertTriangle, FileKey, Calendar, Building, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function PkiCertificates() {
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [pemContent, setPemContent] = useState("");
  const [pemName, setPemName] = useState("");
  const [pemError, setPemError] = useState<string | null>(null);
  const [p12Password, setP12Password] = useState("");
  const [p12File, setP12File] = useState<string | null>(null);
  const [p12FileName, setP12FileName] = useState("");

  const validatePemHeader = (pem: string): string | null => {
    const trimmed = pem.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/-----BEGIN ([^-]+)-----/);
    if (!match) return 'No PEM header found. Content must start with "-----BEGIN CERTIFICATE-----".';
    const type = match[1].trim();
    if (['CERTIFICATE', 'X509 CERTIFICATE', 'TRUSTED CERTIFICATE'].includes(type)) return null;
    if (/PRIVATE KEY/i.test(type)) return 'This is a private key, not a certificate. Paste a "-----BEGIN CERTIFICATE-----" block.';
    if (/CERTIFICATE REQUEST/i.test(type)) return 'This is a CSR (Certificate Signing Request), not a signed certificate.';
    if (/PUBLIC KEY/i.test(type)) return 'This is a public key, not a certificate. Paste a "-----BEGIN CERTIFICATE-----" block.';
    return `Invalid PEM type "${type}". Expected "-----BEGIN CERTIFICATE-----".`;
  };

  const handlePemChange = (value: string) => {
    setPemContent(value);
    setPemError(validatePemHeader(value));
  };

  const handleImportPem = () => {
    const err = validatePemHeader(pemContent);
    if (err) { setPemError(err); return; }
    importPemMutation.mutate({ pemContent, name: pemName || undefined });
  };

  const { data: certs = [], isLoading, refetch } = trpc.certificates.list.useQuery();

  const importPemMutation = trpc.certificates.importPem.useMutation({
    onSuccess: () => { toast.success("PEM certificate imported"); setPemContent(""); setPemName(""); refetch(); },
    onError: (err) => toast.error(`Import failed: ${err.message}`),
  });

  const importP12Mutation = trpc.certificates.importP12.useMutation({
    onSuccess: () => { toast.success("P12 certificate imported"); setP12File(null); setP12Password(""); setP12FileName(""); refetch(); },
    onError: (err) => toast.error(`Import failed: ${err.message}`),
  });

  const deleteMutation = trpc.certificates.delete.useMutation({
    onSuccess: () => { toast.success("Certificate revoked"); setDeleteId(null); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const handleP12Upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setP12FileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const bytes = new Uint8Array(ev.target?.result as ArrayBuffer);
      let binary = "";
      bytes.forEach((b) => { binary += String.fromCharCode(b); });
      setP12File(btoa(binary));
    };
    reader.readAsArrayBuffer(file);
  };

  const filtered = certs.filter((c) =>
    c.commonName?.toLowerCase().includes(search.toLowerCase()) ||
    c.issuer?.toLowerCase().includes(search.toLowerCase())
  );

  const isExpired = (validTo: Date | null) => validTo && new Date(validTo) < new Date();
  const isExpiringSoon = (validTo: Date | null) => {
    if (!validTo) return false;
    const days = (new Date(validTo).getTime() - Date.now()) / 86400000;
    return days > 0 && days < 30;
  };

  return (
    <>
      <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                    <ShieldCheck className="h-6 w-6 text-primary" />
                    Certificate Management
                  </h1>
                  <p className="text-muted-foreground mt-1">Import, manage, and monitor your X.509 digital certificates.</p>
                </div>
              </div>

              <Tabs defaultValue="list">
                <TabsList className="bg-muted/30">
                  <TabsTrigger value="list">My Certificates ({certs.length})</TabsTrigger>
                  <TabsTrigger value="import-pem">Import PEM</TabsTrigger>
                  <TabsTrigger value="import-p12">Import P12/PFX</TabsTrigger>
                </TabsList>

                <TabsContent value="list" className="space-y-4 mt-4">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input placeholder="Search certificates..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-background border-border" />
                  </div>

                  {isLoading ? (
                    <div className="flex items-center justify-center h-40 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...</div>
                  ) : filtered.length === 0 ? (
                    <Card className="border-border bg-card">
                      <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                        <ShieldCheck className="h-10 w-10 mb-3 opacity-30" />
                        <p className="font-medium">{search ? "No certificates match your search" : "No certificates yet"}</p>
                        <p className="text-sm mt-1">Import a PEM or P12 certificate to get started</p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {filtered.map((cert) => (
                        <Card key={cert.id} className={`border-border bg-card hover:border-primary/30 transition-colors ${isExpired(cert.validTo) ? "border-red-500/30" : ""}`}>
                          <CardContent className="pt-4">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex items-start gap-3 flex-1 min-w-0">
                                <div className="mt-0.5 p-2 rounded-lg bg-primary/10">
                                  <FileKey className="h-4 w-4 text-primary" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-semibold text-foreground">{cert.commonName}</h3>
                                    {cert.isCA && <Badge className="text-xs bg-purple-500/20 text-purple-300 border-purple-500/30">CA</Badge>}
                                    {isExpired(cert.validTo) ? (
                                      <Badge variant="destructive" className="text-xs">Expired</Badge>
                                    ) : isExpiringSoon(cert.validTo) ? (
                                      <Badge className="text-xs bg-yellow-500/20 text-yellow-300 border-yellow-500/30">Expiring Soon</Badge>
                                    ) : (
                                      <Badge className="text-xs bg-green-500/20 text-green-300 border-green-500/30">Active</Badge>
                                    )}
                                    <Badge variant="outline" className="text-xs">{cert.certType}</Badge>
                                  </div>
                                  <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                                    {cert.issuer && <span className="flex items-center gap-1"><Building className="h-3 w-3" /> {cert.issuer}</span>}
                                    {cert.validTo && <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> Expires {new Date(cert.validTo).toLocaleDateString()}</span>}
                                    {cert.importedFrom && <span>via {cert.importedFrom}</span>}
                                  </div>
                                </div>
                              </div>
                              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0" onClick={() => setDeleteId(cert.id)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="import-pem" className="mt-4">
                  <Card className="border-border bg-card">
                    <CardHeader>
                      <CardTitle className="text-foreground">Import PEM Certificate</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-2">
                        <Label className="text-foreground">Certificate Name (optional)</Label>
                        <Input placeholder="My Certificate" value={pemName} onChange={(e) => setPemName(e.target.value)} className="bg-background border-border" />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-foreground">PEM Content *</Label>
                        <textarea
                          className="w-full h-48 text-xs font-mono bg-background border border-border rounded p-3 text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/50"
                          placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                          value={pemContent}
                          onChange={(e) => handlePemChange(e.target.value)}
                        />
                      </div>
                      {pemError && (
                        <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 border border-destructive/30 text-destructive text-sm">
                          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                          <span>{pemError}</span>
                        </div>
                      )}
                      <Button onClick={handleImportPem} disabled={!pemContent.trim() || !!pemError || importPemMutation.isPending} className="w-full">
                        {importPemMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Importing...</> : <><Upload className="h-4 w-4 mr-2" /> Import PEM Certificate</>}
                      </Button>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="import-p12" className="mt-4">
                  <Card className="border-border bg-card">
                    <CardHeader>
                      <CardTitle className="text-foreground">Import P12 / PFX Certificate</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-2">
                        <Label className="text-foreground">P12/PFX File *</Label>
                        <div className="border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:border-primary/50 transition-colors" onClick={() => document.getElementById("p12-upload")?.click()}>
                          <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                          <p className="text-sm text-muted-foreground">{p12FileName || "Click to upload .p12 or .pfx file"}</p>
                          <input id="p12-upload" type="file" accept=".p12,.pfx" className="hidden" onChange={handleP12Upload} />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-foreground">Password *</Label>
                        <Input type="password" placeholder="Certificate password" value={p12Password} onChange={(e) => setP12Password(e.target.value)} className="bg-background border-border" />
                      </div>
                      <Button onClick={() => p12File && importP12Mutation.mutate({ fileBase64: p12File, password: p12Password })} disabled={!p12File || !p12Password || importP12Mutation.isPending} className="w-full">
                        {importP12Mutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Importing...</> : <><Upload className="h-4 w-4 mr-2" /> Import P12 Certificate</>}
                      </Button>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>

            <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-foreground"><AlertTriangle className="h-5 w-5 text-destructive" /> Revoke Certificate</DialogTitle>
                  <DialogDescription>This will permanently revoke this certificate. Documents signed with it may no longer be verifiable. This cannot be undone.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
                  <Button variant="destructive" onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })} disabled={deleteMutation.isPending}>
                    {deleteMutation.isPending ? "Revoking..." : "Revoke Certificate"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </>
);
}
