import { useState } from "react";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Mail, Plus, Trash2, Shield, Key } from "lucide-react";

export default function EmailSigning() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ email: "", commonName: "" });

  const { data: keys = [], refetch } = trpc.smime.list.useQuery();
  const generateMutation = trpc.smime.generate.useMutation({
    onSuccess: () => { toast.success("S/MIME key generated"); setOpen(false); setForm({ email: "", commonName: "" }); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });
  const deleteMutation = trpc.smime.delete.useMutation({
    onSuccess: () => { toast.success("S/MIME key deleted"); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Mail className="h-6 w-6 text-primary" /> Email Signing (S/MIME)
            </h1>
            <p className="text-muted-foreground mt-1">Generate and manage S/MIME certificates for email signing and encryption</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Generate S/MIME Key</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Generate S/MIME Certificate</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-2">
                <div><Label>Email Address *</Label><Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="user@example.com" /></div>
                <div><Label>Display Name</Label><Input value={form.commonName} onChange={e => setForm(f => ({ ...f, commonName: e.target.value }))} placeholder="John Smith" /></div>
                <Button onClick={() => {
                  if (!form.email) { toast.error("Email is required"); return; }
                  generateMutation.mutate({ email: form.email, commonName: form.commonName || undefined });
                }} disabled={generateMutation.isPending} className="w-full">
                  {generateMutation.isPending ? "Generating..." : "Generate Certificate"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card><CardContent className="pt-6"><div className="text-2xl font-bold">{(keys as any[]).length}</div><div className="text-sm text-muted-foreground">Total S/MIME Keys</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-2xl font-bold text-green-500">{(keys as any[]).filter((k: any) => k.status === "active").length}</div><div className="text-sm text-muted-foreground">Active</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-2xl font-bold text-yellow-500">{(keys as any[]).filter((k: any) => k.status !== "active").length}</div><div className="text-sm text-muted-foreground">Revoked / Expired</div></CardContent></Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>S/MIME Certificates</CardTitle>
          </CardHeader>
          <CardContent>
            {(keys as any[]).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Mail className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No S/MIME certificates yet. Generate one to sign and encrypt emails.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {(keys as any[]).map((k: any) => (
                  <div key={k.id} className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/30 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <Key className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          <Mail className="h-3 w-3 text-muted-foreground" />
                          {k.email}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Created: {new Date(k.createdAt).toLocaleDateString()}
                          {k.expiresAt && ` · Expires: ${new Date(k.expiresAt).toLocaleDateString()}`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className={k.status === "active" ? "text-green-400 border-green-500/30 bg-green-500/10" : "text-yellow-400 border-yellow-500/30"}>
                        <Shield className="h-3 w-3 mr-1" />{k.status}
                      </Badge>
                      <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate({ id: k.id })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">How to Use S/MIME</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="p-3 rounded-lg bg-muted/30 border">
                <div className="font-medium mb-1">1. Generate Certificate</div>
                <p className="text-muted-foreground">Create an S/MIME certificate for your email address above.</p>
              </div>
              <div className="p-3 rounded-lg bg-muted/30 border">
                <div className="font-medium mb-1">2. Export & Install</div>
                <p className="text-muted-foreground">Export the certificate as P12/PFX and install it in your email client (Outlook, Thunderbird, Apple Mail).</p>
              </div>
              <div className="p-3 rounded-lg bg-muted/30 border">
                <div className="font-medium mb-1">3. Sign & Encrypt</div>
                <p className="text-muted-foreground">Your email client will automatically sign outgoing emails and decrypt incoming encrypted messages.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
