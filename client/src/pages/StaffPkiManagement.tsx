import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Users, Plus, Trash2, Shield, Building2, Briefcase } from "lucide-react";

export default function StaffPkiManagement() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ staffName: "", department: "", jobTitle: "", certId: "" });

  const { data: staff = [], refetch } = trpc.staffPki.list.useQuery();
  const { data: certs = [] } = trpc.certificates.list.useQuery();

  const assignMutation = trpc.staffPki.assign.useMutation({
    onSuccess: () => { toast.success("Staff PKI assigned"); setOpen(false); setForm({ staffName: "", department: "", jobTitle: "", certId: "" }); refetch(); },
    onError: (e) => toast.error(e.message),
  });
  const revokeMutation = trpc.staffPki.revoke.useMutation({
    onSuccess: () => { toast.success("PKI assignment revoked"); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const handleAssign = () => {
    if (!form.staffName.trim()) { toast.error("Staff name is required"); return; }
    assignMutation.mutate({
      userId: user?.id ?? 0,
      staffName: form.staffName,
      department: form.department || undefined,
      jobTitle: form.jobTitle || undefined,
      certId: form.certId ? parseInt(form.certId) : undefined,
    });
  };

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Users className="h-6 w-6 text-primary" /> Staff PKI Management
            </h1>
            <p className="text-muted-foreground mt-1">Assign and manage PKI certificates for staff members</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Assign PKI</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Assign PKI to Staff</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-2">
                <div><Label>Staff Name *</Label><Input value={form.staffName} onChange={e => setForm(f => ({ ...f, staffName: e.target.value }))} placeholder="John Smith" /></div>
                <div><Label>Department</Label><Input value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))} placeholder="Engineering" /></div>
                <div><Label>Job Title</Label><Input value={form.jobTitle} onChange={e => setForm(f => ({ ...f, jobTitle: e.target.value }))} placeholder="Senior Developer" /></div>
                <div>
                  <Label>Certificate (optional)</Label>
                  <select className="w-full border rounded px-3 py-2 bg-background text-foreground text-sm mt-1" value={form.certId} onChange={e => setForm(f => ({ ...f, certId: e.target.value }))}>
                    <option value="">-- No certificate --</option>
                    {(certs as any[]).map((c: any) => <option key={c.id} value={c.id}>{c.commonName}</option>)}
                  </select>
                </div>
                <Button onClick={handleAssign} disabled={assignMutation.isPending} className="w-full">
                  {assignMutation.isPending ? "Assigning..." : "Assign PKI"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card><CardContent className="pt-6"><div className="text-2xl font-bold">{(staff as any[]).length}</div><div className="text-sm text-muted-foreground">Total Staff</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-2xl font-bold text-green-500">{(staff as any[]).filter((s: any) => s.certId).length}</div><div className="text-sm text-muted-foreground">With Certificate</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-2xl font-bold text-yellow-500">{(staff as any[]).filter((s: any) => !s.certId).length}</div><div className="text-sm text-muted-foreground">Pending Certificate</div></CardContent></Card>
        </div>

        <Card>
          <CardHeader><CardTitle>Staff PKI Assignments</CardTitle></CardHeader>
          <CardContent>
            {(staff as any[]).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No staff PKI assignments yet. Click "Assign PKI" to get started.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {(staff as any[]).map((s: any) => (
                  <div key={s.id} className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/30 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <Shield className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <div className="font-medium">{s.staffName}</div>
                        <div className="text-sm text-muted-foreground flex items-center gap-3">
                          {s.department && <span className="flex items-center gap-1"><Building2 className="h-3 w-3" />{s.department}</span>}
                          {s.jobTitle && <span className="flex items-center gap-1"><Briefcase className="h-3 w-3" />{s.jobTitle}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {s.certName ? (
                        <Badge variant="default" className="bg-green-500/20 text-green-400 border-green-500/30">{s.certName}</Badge>
                      ) : (
                        <Badge variant="outline" className="text-yellow-500 border-yellow-500/30">No Certificate</Badge>
                      )}
                      <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => revokeMutation.mutate({ id: s.id })}>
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
