import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { GitBranch, Plus, Loader2, Users, CheckCircle, Clock, XCircle, AlertTriangle, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function Workflows() {
  const [showCreate, setShowCreate] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [form, setForm] = useState({ name: "", description: "", documentTitle: "", requiredSigners: "1" });

  const { data: workflows = [], isLoading, refetch } = trpc.workflows.listInstances.useQuery();

  const createMutation = trpc.workflows.startWorkflow.useMutation({
    onSuccess: () => { toast.success("Workflow created"); setShowCreate(false); setForm({ name: "", description: "", documentTitle: "", requiredSigners: "1" }); refetch(); },
    onError: (err: { message: string }) => toast.error(`Failed: ${err.message}`),
  });

  const updateStatusMutation = trpc.workflows.updateStatus.useMutation({
    onSuccess: () => { toast.success("Workflow updated"); setDeleteId(null); refetch(); },
    onError: (err: { message: string }) => toast.error(`Failed: ${err.message}`),
  });

  const statusIcon = (status: string) => {
    if (status === "completed") return <CheckCircle className="h-4 w-4 text-green-400" />;
    if (status === "rejected") return <XCircle className="h-4 w-4 text-red-400" />;
    return <Clock className="h-4 w-4 text-yellow-400" />;
  };

  const statusColor = (status: string) => {
    if (status === "completed") return "bg-green-500/20 text-green-300 border-green-500/30";
    if (status === "rejected") return "bg-red-500/20 text-red-300 border-red-500/30";
    return "bg-yellow-500/20 text-yellow-300 border-yellow-500/30";
  };

  return (
    <>
      <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                    <GitBranch className="h-6 w-6 text-primary" />
                    Signing Workflows
                  </h1>
                  <p className="text-muted-foreground mt-1">Manage multi-party document signing workflows with sequential approval chains.</p>
                </div>
                <Button onClick={() => setShowCreate(true)}>
                  <Plus className="h-4 w-4 mr-2" /> New Workflow
                </Button>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-4 gap-4">
                {[
                  { label: "Total", value: workflows.length, color: "text-foreground" },
                  { label: "Pending", value: workflows.filter((w: { status: string }) => w.status === "pending").length, color: "text-yellow-400" },
                  { label: "Completed", value: workflows.filter((w: { status: string }) => w.status === "completed").length, color: "text-green-400" },
                  { label: "Rejected", value: workflows.filter((w: { status: string }) => w.status === "rejected").length, color: "text-red-400" },
                ].map(({ label, value, color }) => (
                  <Card key={label} className="border-border bg-card">
                    <CardContent className="pt-4">
                      <p className={`text-2xl font-bold ${color}`}>{value}</p>
                      <p className="text-xs text-muted-foreground">{label}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...</div>
              ) : workflows.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                    <GitBranch className="h-10 w-10 mb-3 opacity-30" />
                    <p className="font-medium">No workflows yet</p>
                    <Button className="mt-3" onClick={() => setShowCreate(true)}>Create your first workflow</Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {workflows.map((wf) => (
                    <Card key={wf.id} className="border-border bg-card hover:border-primary/30 transition-colors">
                      <CardContent className="pt-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="mt-0.5">{statusIcon(wf.status)}</div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-foreground">{wf.name}</h3>
                                <Badge className={`text-xs ${statusColor(wf.status)}`}>{wf.status}</Badge>
                              </div>
                              {wf.documentName && <p className="text-xs text-muted-foreground mt-0.5">Document: {wf.documentName}</p>}
                              <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1"><Users className="h-3 w-3" /> Step {wf.currentStep}</span>
                                <span>Created {new Date(wf.createdAt).toLocaleDateString()}</span>
                              </div>

                            </div>
                          </div>
                          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0" onClick={() => setDeleteId(wf.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            {/* Create Workflow Dialog */}
            <Dialog open={showCreate} onOpenChange={setShowCreate}>
              <DialogContent className="bg-card border-border max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Create Signing Workflow</DialogTitle>
                  <DialogDescription>Set up a multi-party document signing workflow</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Workflow Name *</Label>
                    <Input placeholder="Contract Approval Workflow" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="bg-background border-border" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Document Title</Label>
                    <Input placeholder="Service Agreement Q1 2026" value={form.documentTitle} onChange={(e) => setForm((f) => ({ ...f, documentTitle: e.target.value }))} className="bg-background border-border" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Description</Label>
                    <Input placeholder="Optional description..." value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="bg-background border-border" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Required Signers</Label>
                    <Select value={form.requiredSigners} onValueChange={(v) => setForm((f) => ({ ...f, requiredSigners: v }))}>
                      <SelectTrigger className="bg-background border-border"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{n} signer{n > 1 ? "s" : ""}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button onClick={() => createMutation.mutate({ name: form.name, documentName: form.documentTitle || form.name, fileBase64: btoa("placeholder"), signers: [] })} disabled={createMutation.isPending || !form.name}>
                    {createMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</> : "Create Workflow"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-foreground"><AlertTriangle className="h-5 w-5 text-destructive" /> Cancel Workflow</DialogTitle>
                  <DialogDescription>This will mark the workflow as cancelled. This cannot be undone.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
                  <Button variant="destructive" onClick={() => deleteId && updateStatusMutation.mutate({ id: deleteId, status: "cancelled" })} disabled={updateStatusMutation.isPending}>
                    {updateStatusMutation.isPending ? "Cancelling..." : "Cancel Workflow"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </>
);
}
