import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Building2, Plus, Trash2, Shield, AlertTriangle, Loader2, ChevronRight, FileKey } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function InternalCA() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [showCreateRoot, setShowCreateRoot] = useState(false);
  const [showCreateIntermediate, setShowCreateIntermediate] = useState(false);
  const [showIssueCert, setShowIssueCert] = useState(false);

  // Root CA form
  const [rootForm, setRootForm] = useState({ name: "", commonName: "", organization: "", country: "US", validityYears: "10", keySize: "4096" });
  // Intermediate CA form
  const [intForm, setIntForm] = useState({ name: "", commonName: "", organization: "", country: "US", validityYears: "5", parentCaId: "" });
  // Issue cert form
  const [issueForm, setIssueForm] = useState({ caId: "", commonName: "", organization: "", email: "", country: "US", validityDays: "365", certType: "user" as "user" | "server" | "code-signing" });

  const { data: caList = [], isLoading, refetch } = trpc.ca.list.useQuery();
  const { data: keys = [] } = trpc.keys.list.useQuery();

  const createRootMutation = trpc.ca.createRoot.useMutation({
    onSuccess: () => { toast.success("Root CA created"); setShowCreateRoot(false); setRootForm({ name: "", commonName: "", organization: "", country: "US", validityYears: "10", keySize: "4096" }); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const createIntermediateMutation = trpc.ca.createIntermediate.useMutation({
    onSuccess: () => { toast.success("Intermediate CA created"); setShowCreateIntermediate(false); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const issueCertMutation = trpc.ca.issueCert.useMutation({
    onSuccess: (data) => { toast.success(`Certificate issued (Serial: ${data.serialNumber})`); setShowIssueCert(false); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const deleteMutation = trpc.ca.delete.useMutation({
    onSuccess: () => { toast.success("CA deleted"); setDeleteId(null); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  return (
    <>
      <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                    <Building2 className="h-6 w-6 text-primary" />
                    Internal Certificate Authority
                  </h1>
                  <p className="text-muted-foreground mt-1">Manage your PKI hierarchy — Root CAs, Intermediate CAs, and issue end-entity certificates.</p>
                </div>
                {isAdmin && (
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setShowCreateIntermediate(true)} disabled={caList.length === 0}>
                      <Plus className="h-4 w-4 mr-2" /> Intermediate CA
                    </Button>
                    <Button onClick={() => setShowCreateRoot(true)}>
                      <Plus className="h-4 w-4 mr-2" /> Root CA
                    </Button>
                  </div>
                )}
              </div>

              {/* CA Hierarchy */}
              {isLoading ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading CAs...</div>
              ) : caList.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                    <Building2 className="h-10 w-10 mb-3 opacity-30" />
                    <p className="font-medium">No Certificate Authorities configured</p>
                    {isAdmin && <Button className="mt-3" onClick={() => setShowCreateRoot(true)}>Create Root CA</Button>}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {caList.map((ca) => (
                    <Card key={ca.id} className="border-border bg-card hover:border-primary/30 transition-colors">
                      <CardContent className="pt-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="mt-0.5 p-2 rounded-lg bg-primary/10">
                              {ca.type === "root" ? <Shield className="h-4 w-4 text-primary" /> : <ChevronRight className="h-4 w-4 text-yellow-400" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-foreground">{ca.name}</h3>
                                <Badge variant="outline" className={`text-xs ${ca.type === "root" ? "border-primary/40 text-primary" : "border-yellow-500/40 text-yellow-400"}`}>
                                  {ca.type === "root" ? "Root CA" : "Intermediate CA"}
                                </Badge>
                                <Badge className="text-xs bg-green-500/20 text-green-300 border-green-500/30">{ca.status}</Badge>
                              </div>
                              <p className="text-xs text-muted-foreground mt-1">{ca.subject}</p>
                              <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                                <span>Serial: {ca.serialNumber?.substring(0, 16)}...</span>
                                {ca.validTo && <span>Expires: {new Date(ca.validTo).toLocaleDateString()}</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Button variant="outline" size="sm" onClick={() => { setIssueForm((f) => ({ ...f, caId: String(ca.id) })); setShowIssueCert(true); }}>
                              <FileKey className="h-3 w-3 mr-1" /> Issue Cert
                            </Button>
                            {isAdmin && (
                              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => setDeleteId(ca.id)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            {/* Create Root CA Dialog */}
            <Dialog open={showCreateRoot} onOpenChange={setShowCreateRoot}>
              <DialogContent className="bg-card border-border max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Create Root CA</DialogTitle>
                  <DialogDescription>Create a new self-signed Root Certificate Authority</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  {[
                    { label: "CA Name", key: "name", placeholder: "My Root CA" },
                    { label: "Common Name (CN)", key: "commonName", placeholder: "My Root CA" },
                    { label: "Organization (O)", key: "organization", placeholder: "My Company" },
                    { label: "Country (C)", key: "country", placeholder: "US" },
                  ].map(({ label, key, placeholder }) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-foreground text-sm">{label}</Label>
                      <Input placeholder={placeholder} value={(rootForm as Record<string, string>)[key]} onChange={(e) => setRootForm((f) => ({ ...f, [key]: e.target.value }))} className="bg-background border-border" />
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-foreground text-sm">Validity (years)</Label>
                      <Select value={rootForm.validityYears} onValueChange={(v) => setRootForm((f) => ({ ...f, validityYears: v }))}>
                        <SelectTrigger className="bg-background border-border"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="5">5 years</SelectItem><SelectItem value="10">10 years</SelectItem><SelectItem value="20">20 years</SelectItem><SelectItem value="30">30 years</SelectItem></SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-foreground text-sm">Key Size</Label>
                      <Select value={rootForm.keySize} onValueChange={(v) => setRootForm((f) => ({ ...f, keySize: v }))}>
                        <SelectTrigger className="bg-background border-border"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="2048">2048-bit</SelectItem><SelectItem value="4096">4096-bit</SelectItem></SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowCreateRoot(false)}>Cancel</Button>
                  <Button onClick={() => createRootMutation.mutate({ ...rootForm, validityYears: parseInt(rootForm.validityYears), keySize: parseInt(rootForm.keySize) })} disabled={createRootMutation.isPending || !rootForm.name || !rootForm.commonName}>
                    {createRootMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</> : "Create Root CA"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Create Intermediate CA Dialog */}
            <Dialog open={showCreateIntermediate} onOpenChange={setShowCreateIntermediate}>
              <DialogContent className="bg-card border-border max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Create Intermediate CA</DialogTitle>
                  <DialogDescription>Create a CA signed by an existing Root CA</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Parent CA *</Label>
                    <Select value={intForm.parentCaId} onValueChange={(v) => setIntForm((f) => ({ ...f, parentCaId: v }))}>
                      <SelectTrigger className="bg-background border-border"><SelectValue placeholder="Select parent CA" /></SelectTrigger>
                      <SelectContent>{caList.filter((c) => c.type === "root").map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {[
                    { label: "CA Name", key: "name", placeholder: "Intermediate CA" },
                    { label: "Common Name (CN)", key: "commonName", placeholder: "Intermediate CA" },
                    { label: "Organization (O)", key: "organization", placeholder: "My Company" },
                  ].map(({ label, key, placeholder }) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-foreground text-sm">{label}</Label>
                      <Input placeholder={placeholder} value={(intForm as Record<string, string>)[key]} onChange={(e) => setIntForm((f) => ({ ...f, [key]: e.target.value }))} className="bg-background border-border" />
                    </div>
                  ))}
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Validity (years)</Label>
                    <Select value={intForm.validityYears} onValueChange={(v) => setIntForm((f) => ({ ...f, validityYears: v }))}>
                      <SelectTrigger className="bg-background border-border"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="3">3 years</SelectItem><SelectItem value="5">5 years</SelectItem><SelectItem value="10">10 years</SelectItem></SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowCreateIntermediate(false)}>Cancel</Button>
                  <Button onClick={() => createIntermediateMutation.mutate({ ...intForm, validityYears: parseInt(intForm.validityYears), parentCaId: parseInt(intForm.parentCaId) })} disabled={createIntermediateMutation.isPending || !intForm.name || !intForm.parentCaId}>
                    {createIntermediateMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</> : "Create Intermediate CA"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Issue Certificate Dialog */}
            <Dialog open={showIssueCert} onOpenChange={setShowIssueCert}>
              <DialogContent className="bg-card border-border max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Issue Certificate</DialogTitle>
                  <DialogDescription>Issue a new end-entity certificate from a CA</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Issuing CA *</Label>
                    <Select value={issueForm.caId} onValueChange={(v) => setIssueForm((f) => ({ ...f, caId: v }))}>
                      <SelectTrigger className="bg-background border-border"><SelectValue placeholder="Select CA" /></SelectTrigger>
                      <SelectContent>{caList.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Certificate Type</Label>
                    <Select value={issueForm.certType} onValueChange={(v) => setIssueForm((f) => ({ ...f, certType: v as "user" | "server" | "code-signing" }))}>
                      <SelectTrigger className="bg-background border-border"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="user">User / Email</SelectItem><SelectItem value="server">Server / TLS</SelectItem><SelectItem value="code-signing">Code Signing</SelectItem></SelectContent>
                    </Select>
                  </div>
                  {[
                    { label: "Common Name (CN) *", key: "commonName", placeholder: "John Doe" },
                    { label: "Organization (O)", key: "organization", placeholder: "My Company" },
                    { label: "Email", key: "email", placeholder: "john@example.com" },
                  ].map(({ label, key, placeholder }) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-foreground text-sm">{label}</Label>
                      <Input placeholder={placeholder} value={(issueForm as Record<string, string>)[key]} onChange={(e) => setIssueForm((f) => ({ ...f, [key]: e.target.value }))} className="bg-background border-border" />
                    </div>
                  ))}
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Validity (days)</Label>
                    <Select value={issueForm.validityDays} onValueChange={(v) => setIssueForm((f) => ({ ...f, validityDays: v }))}>
                      <SelectTrigger className="bg-background border-border"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="90">90 days</SelectItem><SelectItem value="365">1 year</SelectItem><SelectItem value="730">2 years</SelectItem><SelectItem value="1095">3 years</SelectItem></SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowIssueCert(false)}>Cancel</Button>
                  <Button onClick={() => issueCertMutation.mutate({ ...issueForm, caId: parseInt(issueForm.caId), validityDays: parseInt(issueForm.validityDays), organization: issueForm.organization || undefined, email: issueForm.email || undefined })} disabled={issueCertMutation.isPending || !issueForm.caId || !issueForm.commonName}>
                    {issueCertMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Issuing...</> : "Issue Certificate"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-foreground"><AlertTriangle className="h-5 w-5 text-destructive" /> Delete CA</DialogTitle>
                  <DialogDescription>This will permanently delete the CA. All certificates issued by it will become unverifiable. This cannot be undone.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
                  <Button variant="destructive" onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })} disabled={deleteMutation.isPending}>
                    {deleteMutation.isPending ? "Deleting..." : "Delete CA"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </>
);
}
