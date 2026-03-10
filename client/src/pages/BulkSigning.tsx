import { useState } from "react";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { Layers, Plus, CheckCircle2, XCircle, Clock, RefreshCw } from "lucide-react";

const statusColor: Record<string, string> = {
  pending: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  processing: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  completed: "bg-green-500/20 text-green-400 border-green-500/30",
  failed: "bg-red-500/20 text-red-400 border-red-500/30",
};

export default function BulkSigning() {
  const [form, setForm] = useState({ name: "", totalDocs: "10" });
  const { data: jobs = [], refetch } = trpc.bulkSigning.list.useQuery();
  const { data: certs = [] } = trpc.certificates.list.useQuery();
  const [certId, setCertId] = useState("");

  const createMutation = trpc.bulkSigning.create.useMutation({
    onSuccess: () => { toast.success("Bulk signing job created"); setForm({ name: "", totalDocs: "10" }); setTimeout(refetch, 3000); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = () => {
    const total = parseInt(form.totalDocs);
    if (!total || total < 1) { toast.error("Enter a valid document count"); return; }
    createMutation.mutate({ name: form.name || undefined, totalDocs: total, certId: certId ? parseInt(certId) : undefined });
  };

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Layers className="h-6 w-6 text-primary" /> Bulk Signing
            </h1>
            <p className="text-muted-foreground mt-1">Sign multiple documents simultaneously with a single certificate</p>
          </div>
          <Button onClick={() => refetch()} variant="outline" size="sm"><RefreshCw className="h-4 w-4 mr-2" />Refresh</Button>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">New Bulk Signing Job</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div><Label>Job Name</Label><Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Q1 Contracts" /></div>
              <div><Label>Document Count</Label><Input type="number" min="1" max="1000" value={form.totalDocs} onChange={e => setForm(f => ({ ...f, totalDocs: e.target.value }))} /></div>
              <div>
                <Label>Certificate</Label>
                <select className="w-full border rounded px-3 py-2 bg-background text-foreground text-sm mt-1" value={certId} onChange={e => setCertId(e.target.value)}>
                  <option value="">-- Select certificate --</option>
                  {(certs as any[]).map((c: any) => <option key={c.id} value={c.id}>{c.commonName}</option>)}
                </select>
              </div>
              <Button onClick={handleCreate} disabled={createMutation.isPending}>
                <Plus className="h-4 w-4 mr-2" />{createMutation.isPending ? "Creating..." : "Start Job"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Signing Jobs</CardTitle></CardHeader>
          <CardContent>
            {(jobs as any[]).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Layers className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No bulk signing jobs yet. Create one above to get started.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {(jobs as any[]).map((job: any) => {
                  const progress = job.totalDocs > 0 ? Math.round((job.processedDocs / job.totalDocs) * 100) : 0;
                  return (
                    <div key={job.id} className="p-4 rounded-lg border bg-card">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <div className="font-medium">{job.name ?? `Job #${job.id}`}</div>
                          <div className="text-xs text-muted-foreground">{new Date(job.createdAt).toLocaleString()}</div>
                        </div>
                        <Badge variant="outline" className={statusColor[job.status] ?? ""}>{job.status}</Badge>
                      </div>
                      <Progress value={progress} className="h-2 mb-2" />
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-green-400" />{job.processedDocs} processed</span>
                        <span className="flex items-center gap-1"><XCircle className="h-3 w-3 text-red-400" />{job.failedDocs} failed</span>
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{job.totalDocs} total</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
