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
import { Building2, Plus, Trash2, Star, Globe, Shield } from "lucide-react";

const PROVIDER_TYPES = ["internal", "digicert", "sectigo", "globalsign", "entrust", "letsencrypt", "custom"];

export default function CaProvider() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", providerType: "internal", apiUrl: "", apiKey: "", description: "" });

  const { data: providers = [], refetch } = trpc.caProvider.list.useQuery();
  const createMutation = trpc.caProvider.create.useMutation({
    onSuccess: () => { toast.success("CA Provider added"); setOpen(false); setForm({ name: "", providerType: "internal", apiUrl: "", apiKey: "", description: "" }); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });
  const setActiveMutation = trpc.caProvider.setActive.useMutation({
    onSuccess: () => { toast.success("Active CA provider updated"); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });
  const deleteMutation = trpc.caProvider.delete.useMutation({
    onSuccess: () => { toast.success("CA Provider removed"); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Building2 className="h-6 w-6 text-primary" /> CA Provider Management
            </h1>
            <p className="text-muted-foreground mt-1">Configure and manage Certificate Authority providers for certificate issuance</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Add Provider</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Add CA Provider</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-2">
                <div><Label>Provider Name *</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="My CA Provider" /></div>
                <div>
                  <Label>Provider Type</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background text-foreground text-sm mt-1" value={form.providerType} onChange={e => setForm(f => ({ ...f, providerType: e.target.value }))}>
                    {PROVIDER_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                  </select>
                </div>
                <div><Label>API URL</Label><Input value={form.apiUrl} onChange={e => setForm(f => ({ ...f, apiUrl: e.target.value }))} placeholder="https://api.provider.com" /></div>
                <div><Label>API Key</Label><Input type="password" value={form.apiKey} onChange={e => setForm(f => ({ ...f, apiKey: e.target.value }))} placeholder="sk-..." /></div>
                <div><Label>Description</Label><Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional description" /></div>
                <Button onClick={() => {
                  if (!form.name.trim()) { toast.error("Provider name is required"); return; }
                  createMutation.mutate({ name: form.name, type: form.providerType, endpoint: form.apiUrl || undefined, apiKey: form.apiKey || undefined, config: form.description || undefined });
                }} disabled={createMutation.isPending} className="w-full">
                  {createMutation.isPending ? "Adding..." : "Add Provider"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader><CardTitle>Configured CA Providers</CardTitle></CardHeader>
          <CardContent>
            {(providers as any[]).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Building2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No CA providers configured. Add one to enable certificate issuance.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {(providers as any[]).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/30 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                        {p.providerType === "internal" ? <Shield className="h-5 w-5 text-primary" /> : <Globe className="h-5 w-5 text-primary" />}
                      </div>
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {p.name}
                          {p.isActive && <Badge className="bg-green-500/20 text-green-400 border-green-500/30 text-xs">Active</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {p.providerType} {p.apiUrl ? `· ${p.apiUrl}` : ""} {p.description ? `· ${p.description}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!p.isActive && (
                        <Button size="sm" variant="outline" onClick={() => setActiveMutation.mutate({ id: p.id })}>
                          <Star className="h-3 w-3 mr-1" />Set Active
                        </Button>
                      )}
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
