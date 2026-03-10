import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  GitBranch, Play, List, Plus, RefreshCw, CheckCircle, XCircle,
  Clock, AlertTriangle, FileText, Eye, Settings, Layers
} from "lucide-react";

// Default BPMN XML template for document signing workflow
const DEFAULT_BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" name="Document Signing Workflow" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Document Submitted">
      <bpmn:outgoing>Flow_1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_Review" name="Review Document">
      <bpmn:incoming>Flow_1</bpmn:incoming>
      <bpmn:outgoing>Flow_2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_1" name="Approved?">
      <bpmn:incoming>Flow_2</bpmn:incoming>
      <bpmn:outgoing>Flow_3</bpmn:outgoing>
      <bpmn:outgoing>Flow_4</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_Sign" name="Sign Document">
      <bpmn:incoming>Flow_3</bpmn:incoming>
      <bpmn:outgoing>Flow_5</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="EndEvent_Approved" name="Document Signed">
      <bpmn:incoming>Flow_5</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:endEvent id="EndEvent_Rejected" name="Document Rejected">
      <bpmn:incoming>Flow_4</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_Review" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_Review" targetRef="Gateway_1" />
    <bpmn:sequenceFlow id="Flow_3" name="Yes" sourceRef="Gateway_1" targetRef="Task_Sign" />
    <bpmn:sequenceFlow id="Flow_4" name="No" sourceRef="Gateway_1" targetRef="EndEvent_Rejected" />
    <bpmn:sequenceFlow id="Flow_5" sourceRef="Task_Sign" targetRef="EndEvent_Approved" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="StartEvent_1">
        <dc:Bounds x="152" y="82" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="128" y="125" width="84" height="27" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Review_di" bpmnElement="Task_Review">
        <dc:Bounds x="250" y="60" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_1_di" bpmnElement="Gateway_1" isMarkerVisible="true">
        <dc:Bounds x="415" y="75" width="50" height="50" />
        <bpmndi:BPMNLabel><dc:Bounds x="408" y="132" width="64" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Sign_di" bpmnElement="Task_Sign">
        <dc:Bounds x="530" y="60" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_Approved_di" bpmnElement="EndEvent_Approved">
        <dc:Bounds x="702" y="82" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="676" y="125" width="88" height="27" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_Rejected_di" bpmnElement="EndEvent_Rejected">
        <dc:Bounds x="442" y="222" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="416" y="265" width="88" height="27" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1">
        <di:waypoint x="188" y="100" /><di:waypoint x="250" y="100" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2">
        <di:waypoint x="350" y="100" /><di:waypoint x="415" y="100" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3">
        <di:waypoint x="465" y="100" /><di:waypoint x="530" y="100" />
        <bpmndi:BPMNLabel><dc:Bounds x="489" y="82" width="18" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4">
        <di:waypoint x="440" y="125" /><di:waypoint x="440" y="240" /><di:waypoint x="460" y="240" />
        <bpmndi:BPMNLabel><dc:Bounds x="447" y="180" width="15" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_5_di" bpmnElement="Flow_5">
        <di:waypoint x="630" y="100" /><di:waypoint x="702" y="100" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  active: "bg-green-100 text-green-700",
  suspended: "bg-yellow-100 text-yellow-700",
  archived: "bg-red-100 text-red-700",
  running: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  pending: "bg-yellow-100 text-yellow-700",
};

export default function WorkflowDesigner() {
  
  const containerRef = useRef<HTMLDivElement>(null);
  const modelerRef = useRef<any>(null);
  const [activeTab, setActiveTab] = useState("designer");
  const [selectedProcess, setSelectedProcess] = useState<any>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showInstanceDialog, setShowInstanceDialog] = useState(false);
  const [showTaskDialog, setShowTaskDialog] = useState<any>(null);
  const [newProcess, setNewProcess] = useState({ name: "", description: "" });
  const [newInstance, setNewInstance] = useState({ documentId: "", documentType: "pdf" });
  const [taskAction, setTaskAction] = useState<"approved" | "rejected" | "signed" | "delegated" | "reviewed">("approved");
  const [taskComment, setTaskComment] = useState("");

  const { data: processes, refetch: refetchProcesses } = trpc.bpmn.listProcesses.useQuery();
  const { data: instances, refetch: refetchInstances } = trpc.bpmn.listInstances.useQuery({});
  const { data: myTasks, refetch: refetchTasks } = trpc.bpmn.getMyTasks.useQuery();
  const { data: stats } = trpc.bpmn.getStats.useQuery();

  const createProcess = trpc.bpmn.createProcess.useMutation({
    onSuccess: () => { refetchProcesses(); setShowCreateDialog(false); toast.success("Process created"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const startInstance = trpc.bpmn.startInstance.useMutation({
    onSuccess: () => { refetchInstances(); setShowInstanceDialog(false); toast.success("Workflow instance started"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const completeTask = trpc.bpmn.completeTask.useMutation({
    onSuccess: () => { refetchTasks(); refetchInstances(); setShowTaskDialog(null); toast.success("Task completed"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  // Initialize bpmn-js modeler
  useEffect(() => {
    if (activeTab !== "designer" || !containerRef.current) return;
    let modeler: any;

    import("bpmn-js/dist/bpmn-modeler.development.js").then((BpmnModelerModule) => {
      const BpmnModeler = BpmnModelerModule.default;
      modeler = new BpmnModeler({
        container: containerRef.current,
        keyboard: { bindTo: document },
      });
      modelerRef.current = modeler;
      const xml = selectedProcess?.bpmnXml || DEFAULT_BPMN;
      modeler.importXML(xml).catch((err: any) => {
        console.warn("BPMN import warning:", err);
      });
    }).catch((err) => {
      console.warn("bpmn-js load error:", err);
    });

    return () => {
      if (modeler) modeler.destroy();
    };
  }, [activeTab, selectedProcess?.id]);

  const handleSaveProcess = async () => {
    if (!modelerRef.current) return;
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      if (selectedProcess) {
        // update existing
        toast.success("Process XML saved (update not wired yet)");
      } else {
        if (!newProcess.name) { toast.error("Enter a process name"); return; }
        createProcess.mutate({ name: newProcess.name, description: newProcess.description, bpmnXml: xml });
      }
    } catch (e: any) {
      toast.error("Save error: " + e.message);
    }
  };

  const handleStartInstance = () => {
    if (!selectedProcess) { toast.error("Select a process first"); return; }
    startInstance.mutate({
      processMasterId: selectedProcess.id,
      documentId: newInstance.documentId || undefined,
      documentType: newInstance.documentType,
    });
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b bg-background">
        <div className="flex items-center gap-3">
          <GitBranch className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-semibold">BPMN2 Workflow Engine</h1>
            <p className="text-sm text-muted-foreground">Design, deploy, and track document signing workflows</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { refetchProcesses(); refetchInstances(); refetchTasks(); }}>
            <RefreshCw className="h-4 w-4 mr-1" /> Refresh
          </Button>
          <Button size="sm" onClick={() => setShowCreateDialog(true)}>
            <Plus className="h-4 w-4 mr-1" /> New Process
          </Button>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 gap-4 px-6 py-3 border-b bg-muted/30">
          {[
            { label: "Total Processes", value: stats.totalProcesses ?? 0, icon: Layers, color: "text-blue-600" },
            { label: "Active Instances", value: stats.activeInstances ?? 0, icon: Play, color: "text-green-600" },
            { label: "Pending Tasks", value: stats.pendingTasks ?? 0, icon: Clock, color: "text-yellow-600" },
            { label: "Completed Today", value: stats.completedToday ?? 0, icon: CheckCircle, color: "text-emerald-600" },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-3 bg-background rounded-lg p-3 shadow-sm">
              <s.icon className={`h-8 w-8 ${s.color}`} />
              <div>
                <div className="text-2xl font-bold">{s.value}</div>
                <div className="text-xs text-muted-foreground">{s.label}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-6 mt-4 w-fit">
          <TabsTrigger value="designer"><GitBranch className="h-4 w-4 mr-1" />Designer</TabsTrigger>
          <TabsTrigger value="processes"><Layers className="h-4 w-4 mr-1" />Processes</TabsTrigger>
          <TabsTrigger value="instances"><List className="h-4 w-4 mr-1" />Instances</TabsTrigger>
          <TabsTrigger value="tasks"><CheckCircle className="h-4 w-4 mr-1" />My Tasks {myTasks?.length ? `(${myTasks.length})` : ""}</TabsTrigger>
        </TabsList>

        {/* BPMN Designer */}
        <TabsContent value="designer" className="flex-1 flex flex-col overflow-hidden px-6 pb-4">
          <div className="flex items-center gap-2 mb-3 mt-2">
            <Select value={selectedProcess?.id?.toString() ?? ""} onValueChange={(v) => {
              const p = processes?.find((x: any) => x.id === Number(v));
              setSelectedProcess(p ?? null);
            }}>
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Load existing process…" />
              </SelectTrigger>
              <SelectContent>
                {processes?.map((p: any) => (
                  <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedProcess && (
              <Badge className={STATUS_COLORS[selectedProcess.status] ?? "bg-gray-100"}>
                {selectedProcess.status}
              </Badge>
            )}
            <div className="flex-1" />
            <Button variant="outline" size="sm" onClick={() => { setSelectedProcess(null); }}>
              New Diagram
            </Button>
            <Button size="sm" onClick={handleSaveProcess}>
              Save Process
            </Button>
            {selectedProcess && (
              <Button size="sm" variant="secondary" onClick={() => setShowInstanceDialog(true)}>
                <Play className="h-4 w-4 mr-1" /> Start Instance
              </Button>
            )}
          </div>
          {/* bpmn-js canvas */}
          <div className="flex-1 border rounded-lg overflow-hidden bg-white relative">
            <div ref={containerRef} className="w-full h-full" style={{ minHeight: 500 }} />
            <style>{`
              .bjs-container { height: 100% !important; }
              .djs-palette { top: 10px !important; left: 10px !important; }
            `}</style>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Full BPMN2 palette: Start/End Events, User Tasks, Service Tasks, Gateways (Exclusive/Parallel/Inclusive), Sub-Processes, Boundary Events, Lanes, Pools, Annotations, and more.
          </p>
        </TabsContent>

        {/* Process List */}
        <TabsContent value="processes" className="flex-1 overflow-auto px-6 pb-4">
          <div className="grid gap-3 mt-2">
            {!processes?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <GitBranch className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No processes defined yet. Use the Designer tab to create one.</p>
              </div>
            )}
            {processes?.map((p: any) => (
              <Card key={p.id} className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => { setSelectedProcess(p); setActiveTab("designer"); }}>
                <CardContent className="flex items-center gap-4 py-4">
                  <GitBranch className="h-8 w-8 text-primary flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-sm text-muted-foreground truncate">{p.description || "No description"}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      v{p.version} · {p.instanceCount ?? 0} instances · Created {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <Badge className={STATUS_COLORS[p.status] ?? "bg-gray-100"}>{p.status}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Instances */}
        <TabsContent value="instances" className="flex-1 overflow-auto px-6 pb-4">
          <div className="mt-2 space-y-2">
            {!instances?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <List className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No workflow instances yet.</p>
              </div>
            )}
            {instances?.map((inst: any) => (
              <Card key={inst.id}>
                <CardContent className="flex items-center gap-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">
                      Instance #{inst.id} — {inst.processName ?? "Process"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Doc: {inst.documentId || "—"} · Type: {inst.documentType || "—"} ·
                      Started: {new Date(inst.startedAt).toLocaleString()}
                    </div>
                  </div>
                  <Badge className={STATUS_COLORS[inst.status] ?? "bg-gray-100"}>{inst.status}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* My Tasks */}
        <TabsContent value="tasks" className="flex-1 overflow-auto px-6 pb-4">
          <div className="mt-2 space-y-2">
            {!myTasks?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <CheckCircle className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No tasks assigned to you.</p>
              </div>
            )}
            {myTasks?.map((task: any) => (
              <Card key={task.id} className="border-l-4 border-l-yellow-400">
                <CardContent className="flex items-center gap-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{task.taskName}</div>
                    <div className="text-xs text-muted-foreground">
                      Instance #{task.instanceId} · Assigned: {new Date(task.assignedAt).toLocaleString()}
                    </div>
                    {task.dueAt && (
                      <div className="text-xs text-orange-600 mt-1">
                        Due: {new Date(task.dueAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="text-green-700 border-green-300"
                      onClick={() => { setShowTaskDialog(task); setTaskAction("approved"); }}>
                      <CheckCircle className="h-4 w-4 mr-1" /> Approve
                    </Button>
                    <Button size="sm" variant="outline" className="text-red-700 border-red-300"
                      onClick={() => { setShowTaskDialog(task); setTaskAction("rejected"); }}>
                      <XCircle className="h-4 w-4 mr-1" /> Reject
                    </Button>
                    <Button size="sm" variant="outline"
                      onClick={() => { setShowTaskDialog(task); setTaskAction("signed"); }}>
                      <FileText className="h-4 w-4 mr-1" /> Sign
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Create Process Dialog */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create New BPMN Process</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Process Name *</Label>
              <Input value={newProcess.name} onChange={(e) => setNewProcess(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Contract Signing Workflow" />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={newProcess.description} onChange={(e) => setNewProcess(p => ({ ...p, description: e.target.value }))}
                placeholder="Optional description" rows={3} />
            </div>
            <p className="text-sm text-muted-foreground">
              A default document signing template will be loaded in the designer. You can modify it before saving.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>Cancel</Button>
            <Button onClick={() => {
              setShowCreateDialog(false);
              setSelectedProcess(null);
              setActiveTab("designer");
            }}>Open Designer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Start Instance Dialog */}
      <Dialog open={showInstanceDialog} onOpenChange={setShowInstanceDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Start Workflow Instance</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Document ID (optional)</Label>
              <Input value={newInstance.documentId} onChange={(e) => setNewInstance(i => ({ ...i, documentId: e.target.value }))}
                placeholder="e.g. DOC-2026-001" />
            </div>
            <div>
              <Label>Document Type</Label>
              <Select value={newInstance.documentType} onValueChange={(v) => setNewInstance(i => ({ ...i, documentType: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["pdf", "docx", "xlsx", "pptx", "xml", "email", "cad", "microstation", "image", "json", "zip"].map(t => (
                    <SelectItem key={t} value={t}>{t.toUpperCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInstanceDialog(false)}>Cancel</Button>
            <Button onClick={handleStartInstance} disabled={startInstance.isPending}>
              {startInstance.isPending ? "Starting…" : "Start Instance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Complete Task Dialog */}
      <Dialog open={!!showTaskDialog} onOpenChange={(o) => !o && setShowTaskDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete Task: {showTaskDialog?.taskName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Action</Label>
              <Select value={taskAction} onValueChange={(v: any) => setTaskAction(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="approved">Approve</SelectItem>
                  <SelectItem value="rejected">Reject</SelectItem>
                  <SelectItem value="signed">Sign</SelectItem>
                  <SelectItem value="delegated">Delegate</SelectItem>
                  <SelectItem value="reviewed">Mark Reviewed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Comment (optional)</Label>
              <Textarea value={taskComment} onChange={(e) => setTaskComment(e.target.value)}
                placeholder="Add a comment or reason…" rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTaskDialog(null)}>Cancel</Button>
            <Button onClick={() => {
              if (!showTaskDialog) return;
              completeTask.mutate({ taskId: showTaskDialog.id, actionTaken: taskAction, comment: taskComment || undefined });
            }} disabled={completeTask.isPending}>
              {completeTask.isPending ? "Saving…" : "Complete Task"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
