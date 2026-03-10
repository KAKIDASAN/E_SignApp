import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Webhook, Plus, Trash2, AlertTriangle, Loader2, CheckCircle, XCircle, Globe } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const EVENT_TYPES = [
  "document.signed",
  "document.validated",
  "certificate.issued",
  "certificate.expired",
  "workflow.completed",
  "workflow.rejected",
];

export default function WebhooksPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [form, setForm] = useState({ url: "", secret: "", events: [] as string[] });

  const { data: webhooks = [], isLoading, refetch } = trpc.webhooks.list.useQuery();

  const createMutation = trpc.webhooks.create.useMutation({
    onSuccess: () => { toast.success("Webhook created"); setShowCreate(false); setForm({ url: "", secret: "", events: [] }); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const deleteMutation = trpc.webhooks.delete.useMutation({
    onSuccess: () => { toast.success("Webhook deleted"); setDeleteId(null); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const toggleEvent = (event: string) => {
    setForm((f) => ({
      ...f,
      events: f.events.includes(event) ? f.events.filter((e) => e !== event) : [...f.events, event],
    }));
  };

  return (
    <>
      <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                    <Webhook className="h-6 w-6 text-primary" />
                    Webhooks
                  </h1>
                  <p className="text-muted-foreground mt-1">Configure HTTP endpoints to receive real-time event notifications.</p>
                </div>
                <Button onClick={() => setShowCreate(true)}>
                  <Plus className="h-4 w-4 mr-2" /> Add Webhook
                </Button>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...</div>
              ) : webhooks.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                    <Webhook className="h-10 w-10 mb-3 opacity-30" />
                    <p className="font-medium">No webhooks configured</p>
                    <Button className="mt-3" onClick={() => setShowCreate(true)}>Add your first webhook</Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {webhooks.map((wh) => (
                    <Card key={wh.id} className="border-border bg-card hover:border-primary/30 transition-colors">
                      <CardContent className="pt-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="mt-0.5 p-2 rounded-lg bg-primary/10">
                              <Globe className="h-4 w-4 text-primary" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <code className="text-sm font-mono text-foreground truncate max-w-xs">{wh.url}</code>
                                <Badge className={`text-xs ${wh.active ? "bg-green-500/20 text-green-300 border-green-500/30" : "bg-red-500/20 text-red-300 border-red-500/30"}`}>
                                  {wh.active ? "active" : "inactive"}
                                </Badge>
                              </div>
                              <div className="flex flex-wrap gap-1 mt-2">
                                {(wh.events as string[]).map((ev) => (
                                  <Badge key={ev} variant="outline" className="text-xs border-primary/30 text-primary/80">{ev}</Badge>
                                ))}
                              </div>
                              <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                                <span>Created {new Date(wh.createdAt).toLocaleDateString()}</span>
                                {wh.lastTriggeredAt && <span>Last triggered {new Date(wh.lastTriggeredAt).toLocaleDateString()}</span>}
                              </div>
                            </div>
                          </div>
                          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0" onClick={() => setDeleteId(wh.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            {/* Create Dialog */}
            <Dialog open={showCreate} onOpenChange={setShowCreate}>
              <DialogContent className="bg-card border-border max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Add Webhook</DialogTitle>
                  <DialogDescription>Configure an HTTP endpoint to receive event notifications</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Endpoint URL *</Label>
                    <Input placeholder="https://your-server.com/webhook" value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} className="bg-background border-border" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Secret (optional)</Label>
                    <Input type="password" placeholder="Used to sign webhook payloads" value={form.secret} onChange={(e) => setForm((f) => ({ ...f, secret: e.target.value }))} className="bg-background border-border" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-foreground text-sm">Events to Subscribe *</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {EVENT_TYPES.map((ev) => (
                        <button
                          key={ev}
                          onClick={() => toggleEvent(ev)}
                          className={`p-2 rounded-lg border text-xs text-left transition-all ${form.events.includes(ev) ? "border-primary bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground hover:border-primary/50"}`}
                        >
                          {form.events.includes(ev) ? <CheckCircle className="h-3 w-3 inline mr-1 text-primary" /> : <XCircle className="h-3 w-3 inline mr-1 opacity-30" />}
                          {ev}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button onClick={() => createMutation.mutate({ name: form.url, url: form.url, events: form.events })} disabled={createMutation.isPending || !form.url || form.events.length === 0}>
                    {createMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</> : "Add Webhook"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-foreground"><AlertTriangle className="h-5 w-5 text-destructive" /> Delete Webhook</DialogTitle>
                  <DialogDescription>This will permanently delete the webhook. No more events will be sent to this endpoint. This cannot be undone.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
                  <Button variant="destructive" onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })} disabled={deleteMutation.isPending}>
                    {deleteMutation.isPending ? "Deleting..." : "Delete Webhook"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </>
);
}
