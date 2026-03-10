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
import { FileCheck2, Plus, Trash2, Star, Shield } from "lucide-react";

export default function SignaturePolicies() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", level: "AdES-B", hashAlgorithm: "SHA-256", description: "" });

  const { data: policies = [], refetch } = trpc.signaturePolicy.list.useQuery();
  const createMutation = trpc.signaturePolicy.create.useMutation({
    onSuccess: () => { toast.success("Policy created"); setOpen(false); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  const deleteMutation = trpc.signaturePolicy.delete.useMutation({
    onSuccess: () => { toast.success("Policy deleted"); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <FileCheck2 className="h-6 w-6 text-primary" /> Signature Policies
            </h1>
            <p className="text-muted-foreground mt-1">Define and manage cryptographic signature policies for document signing</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> New Policy</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create Signature Policy</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-2">
                <div><Label>Policy Name *</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Corporate Signing Policy" /></div>
                <div>
                  <Label>Signature Level</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background text-foreground text-sm mt-1" value={form.level} onChange={e => setForm(f => ({ ...f, level: e.target.value }))}>
                    <option value="SES">SES – Simple Electronic Signature</option>
                    <option value="AdES-B">AdES-B – Basic</option>
                    <option value="AdES-T">AdES-T – With Timestamp</option>
                    <option value="AdES-LT">AdES-LT – Long Term</option>
                    <option value="AdES-LTA">AdES-LTA – Long Term Archive</option>
                    <option value="QES">QES – Qualified Electronic Signature</option>
                  </select>
                </div>
                <div>
                  <Label>Hash Algorithm</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background text-foreground text-sm mt-1" value={form.hashAlgorithm} onChange={e => setForm(f => ({ ...f, hashAlgorithm: e.target.value }))}>
                    <option value="SHA-256">SHA-256 (Recommended)</option>
                    <option value="SHA-384">SHA-384</option>
                    <option value="SHA-512">SHA-512</option>
                  </select>
                </div>
                <div><Label>Description</Label><Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional description" /></div>
                <Button onClick={() => {
                  if (!form.name.trim()) { toast.error("Policy name is required"); return; }
                  createMutation.mutate({ name: form.name, sigType: form.level, hashAlgorithm: form.hashAlgorithm, description: form.description || undefined, isDefault: false });
                }} disabled={createMutation.isPending} className="w-full">
                  {createMutation.isPending ? "Creating..." : "Create Policy"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader><CardTitle>Configured Policies</CardTitle></CardHeader>
          <CardContent>
            {(policies as any[]).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <FileCheck2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No signature policies configured. Create one to define signing standards.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {(policies as any[]).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/30 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <Shield className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {p.name}
                          {p.isDefault && <Badge className="bg-green-500/20 text-green-400 border-green-500/30 text-xs">Default</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Level: {p.level} · Hash: {p.hashAlgorithm} {p.description ? `· ${p.description}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">

                      <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate({ id: p.id })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
