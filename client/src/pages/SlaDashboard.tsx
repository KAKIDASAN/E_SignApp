import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Clock, AlertTriangle, CheckCircle, RefreshCw, Settings, ArrowUp, Plus } from "lucide-react";

const STATUS_COLORS: Record<string, string> = {
  active: "bg-blue-100 text-blue-700",
  breached: "bg-red-100 text-red-700",
  resolved: "bg-green-100 text-green-700",
  warning: "bg-yellow-100 text-yellow-700",
};

function minutesToHuman(mins: number) {
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`;
}

export default function SlaDashboard() {
  
  const [tab, setTab] = useState("overview");
  const [editPolicy, setEditPolicy] = useState<any>(null);
  const [editRule, setEditRule] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: policies, refetch: refetchPolicies } = trpc.sla.listPolicies.useQuery();
  const { data: stats } = trpc.sla.getStats.useQuery();
  const { data: instances, refetch: refetchInstances } = trpc.sla.listInstances.useQuery({
    status: statusFilter !== "all" ? statusFilter : undefined,
  });
  const { data: escalationRules, refetch: refetchRules } = trpc.sla.listEscalationRules.useQuery({});

  const updatePolicy = trpc.sla.updatePolicy.useMutation({
    onSuccess: () => { refetchPolicies(); setEditPolicy(null); toast.success("Policy updated"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const upsertRule = trpc.sla.upsertEscalationRule.useMutation({
    onSuccess: () => { refetchRules(); setEditRule(null); toast.success("Escalation rule saved"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const checkBreaches = trpc.sla.checkBreaches.useMutation({
    onSuccess: (d) => { refetchInstances(); toast.success(`Breach check complete — ${d.breachesFound} new breach(es)`); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-3">
          <Clock className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-semibold">SLA & Escalation</h1>
            <p className="text-sm text-muted-foreground">Monitor SLA compliance, configure policies, and manage escalation chains</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { refetchPolicies(); refetchInstances(); }}>
            <RefreshCw className="h-4 w-4 mr-1" /> Refresh
          </Button>
          <Button size="sm" variant="destructive" onClick={() => checkBreaches.mutate()} disabled={checkBreaches.isPending}>
            <AlertTriangle className="h-4 w-4 mr-1" /> Check Breaches
          </Button>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 gap-4 px-6 py-3 border-b bg-muted/30">
          {[
            { label: "Total Instances", value: stats.total ?? 0, color: "text-blue-600" },
            { label: "Active", value: stats.active ?? 0, color: "text-blue-600" },
            { label: "Breached", value: stats.breached ?? 0, color: "text-red-600" },
            { label: "Resolved", value: stats.resolved ?? 0, color: "text-green-600" },
          ].map((s) => (
            <div key={s.label} className="bg-background rounded-lg p-3 shadow-sm text-center">
              <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-muted-foreground">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-6 mt-4 w-fit">
          <TabsTrigger value="overview"><Clock className="h-4 w-4 mr-1" />Instances</TabsTrigger>
          <TabsTrigger value="policies"><Settings className="h-4 w-4 mr-1" />Policies</TabsTrigger>
          <TabsTrigger value="escalation"><ArrowUp className="h-4 w-4 mr-1" />Escalation Rules</TabsTrigger>
        </TabsList>

        {/* Instances */}
        <TabsContent value="overview" className="flex-1 overflow-auto px-6 pb-4">
          <div className="flex gap-2 my-3">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="breached">Breached</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            {!instances?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <Clock className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No SLA instances found.</p>
              </div>
            )}
            {instances?.map((inst: any) => {
              const now = Date.now();
              const due = new Date(inst.dueAt).getTime();
              const remaining = due - now;
              const overdue = remaining < 0;
              return (
                <Card key={inst.id} className={`border-l-4 ${inst.status === "breached" ? "border-l-red-500" : inst.status === "resolved" ? "border-l-green-500" : "border-l-blue-500"}`}>
                  <CardContent className="flex items-center gap-4 py-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm">{inst.policyName}</div>
                      <div className="text-xs text-muted-foreground">
                        {inst.entityType} #{inst.entityId} · Started {new Date(inst.startedAt).toLocaleString()}
                      </div>
                      <div className={`text-xs mt-1 font-medium ${overdue ? "text-red-600" : "text-yellow-600"}`}>
                        {inst.status === "resolved" ? `Resolved ${new Date(inst.resolvedAt).toLocaleString()}` :
                          overdue ? `Overdue by ${minutesToHuman(Math.abs(Math.floor(remaining / 60000)))}` :
                            `Due in ${minutesToHuman(Math.floor(remaining / 60000))}`}
                      </div>
                    </div>
                    <Badge className={STATUS_COLORS[inst.status] ?? "bg-gray-100"}>{inst.status}</Badge>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        {/* Policies */}
        <TabsContent value="policies" className="flex-1 overflow-auto px-6 pb-4">
          <div className="space-y-2 mt-3">
            {policies?.map((p: any) => (
              <Card key={p.id} className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setEditPolicy({ ...p })}>
                <CardContent className="flex items-center gap-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.entityType}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Target: <strong>{minutesToHuman(p.targetMinutes)}</strong> · Warning: <strong>{minutesToHuman(p.warningMinutes)}</strong>
                    </div>
                  </div>
                  <Switch checked={!!p.enabled} onClick={(e) => e.stopPropagation()}
                    onCheckedChange={(v) => updatePolicy.mutate({ id: p.id, enabled: v })} />
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Escalation Rules */}
        <TabsContent value="escalation" className="flex-1 overflow-auto px-6 pb-4">
          <div className="flex justify-end my-3">
            <Button size="sm" onClick={() => setEditRule({ policyId: policies?.[0]?.id ?? 1, level: 1, delayMinutes: 60, escalateTo: "", escalateType: "user", notifyChannels: "email" })}>
              <Plus className="h-4 w-4 mr-1" /> Add Rule
            </Button>
          </div>
          <div className="space-y-2">
            {!escalationRules?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <ArrowUp className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No escalation rules configured.</p>
              </div>
            )}
            {escalationRules?.map((r: any) => (
              <Card key={r.id} className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setEditRule({ ...r })}>
                <CardContent className="flex items-center gap-4 py-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0 ${r.level === 1 ? "bg-yellow-500" : r.level === 2 ? "bg-orange-500" : "bg-red-600"}`}>
                    L{r.level}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">Escalate to: {r.escalateTo}</div>
                    <div className="text-xs text-muted-foreground">
                      After {minutesToHuman(r.delayMinutes)} breach · {r.notifyChannels} · {r.escalateType}
                    </div>
                  </div>
                  <Badge variant="outline">{r.enabled ? "Active" : "Disabled"}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit Policy Dialog */}
      <Dialog open={!!editPolicy} onOpenChange={(o) => !o && setEditPolicy(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit SLA Policy</DialogTitle></DialogHeader>
          {editPolicy && (
            <div className="space-y-4">
              <div>
                <Label>Policy Name</Label>
                <Input value={editPolicy.name} onChange={(e) => setEditPolicy((p: any) => ({ ...p, name: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Target (minutes)</Label>
                  <Input type="number" value={editPolicy.targetMinutes}
                    onChange={(e) => setEditPolicy((p: any) => ({ ...p, targetMinutes: Number(e.target.value) }))} />
                </div>
                <div>
                  <Label>Warning (minutes)</Label>
                  <Input type="number" value={editPolicy.warningMinutes}
                    onChange={(e) => setEditPolicy((p: any) => ({ ...p, warningMinutes: Number(e.target.value) }))} />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditPolicy(null)}>Cancel</Button>
            <Button onClick={() => editPolicy && updatePolicy.mutate({
              id: editPolicy.id,
              name: editPolicy.name,
              targetMinutes: editPolicy.targetMinutes,
              warningMinutes: editPolicy.warningMinutes,
            })} disabled={updatePolicy.isPending}>
              {updatePolicy.isPending ? "Saving…" : "Save Policy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Escalation Rule Dialog */}
      <Dialog open={!!editRule} onOpenChange={(o) => !o && setEditRule(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Escalation Rule</DialogTitle></DialogHeader>
          {editRule && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Policy</Label>
                  <Select value={editRule.policyId?.toString()} onValueChange={(v) => setEditRule((r: any) => ({ ...r, policyId: Number(v) }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {policies?.map((p: any) => <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Level</Label>
                  <Input type="number" min={1} max={5} value={editRule.level}
                    onChange={(e) => setEditRule((r: any) => ({ ...r, level: Number(e.target.value) }))} />
                </div>
              </div>
              <div>
                <Label>Delay after breach (minutes)</Label>
                <Input type="number" value={editRule.delayMinutes}
                  onChange={(e) => setEditRule((r: any) => ({ ...r, delayMinutes: Number(e.target.value) }))} />
              </div>
              <div>
                <Label>Escalate To (email or user ID)</Label>
                <Input value={editRule.escalateTo} onChange={(e) => setEditRule((r: any) => ({ ...r, escalateTo: e.target.value }))}
                  placeholder="manager@company.com" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Escalate Type</Label>
                  <Select value={editRule.escalateType} onValueChange={(v) => setEditRule((r: any) => ({ ...r, escalateType: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="group">Group</SelectItem>
                      <SelectItem value="role">Role</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Notify Channels</Label>
                  <Select value={editRule.notifyChannels} onValueChange={(v) => setEditRule((r: any) => ({ ...r, notifyChannels: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="sms">SMS</SelectItem>
                      <SelectItem value="email,sms">Email + SMS</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditRule(null)}>Cancel</Button>
            <Button onClick={() => editRule && upsertRule.mutate(editRule)} disabled={upsertRule.isPending}>
              {upsertRule.isPending ? "Saving…" : "Save Rule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
