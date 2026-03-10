/**
 * Multi-Party Signing Workflow Page
 * ===================================
 * Create and manage multi-signer workflows:
 *   - Sequential (A → B → C)
 *   - Parallel (all sign simultaneously)
 *   - Threshold (N of M required)
 *   - Hierarchical (department approval chains)
 *
 * Alt+F1 = contextual help | Alt+F2 = DB & API inspector
 */
import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Users, Plus, Trash2, CheckCircle2, XCircle, Clock, ChevronRight,
  ArrowRight, Shield, RefreshCw, Eye, AlertTriangle, GitBranch,
  Layers, GitMerge, BarChart3, User, Mail, Briefcase, Hash
} from "lucide-react";

// ─── Workflow Status Badge ────────────────────────────────────────────────────
function WorkflowBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    active:    { label: "Active",     className: "bg-blue-500/20 text-blue-300 border-blue-500/30" },
    completed: { label: "Completed",  className: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" },
    rejected:  { label: "Rejected",   className: "bg-red-500/20 text-red-300 border-red-500/30" },
    expired:   { label: "Expired",    className: "bg-slate-500/20 text-slate-400 border-slate-500/30" },
    draft:     { label: "Draft",      className: "bg-slate-500/20 text-slate-400 border-slate-500/30" },
  };
  const s = map[status] ?? map.draft;
  return <Badge variant="outline" className={s.className}>{s.label}</Badge>;
}

// ─── Signer Row ───────────────────────────────────────────────────────────────
function SignerRow({ signer }: { signer: any }) {
  const statusIcon = signer.status === "signed"
    ? <CheckCircle2 className="w-4 h-4 text-emerald-400" />
    : signer.status === "rejected"
    ? <XCircle className="w-4 h-4 text-red-400" />
    : <Clock className="w-4 h-4 text-slate-400" />;

  return (
    <div className={`flex items-center gap-3 p-3 rounded-lg border ${
      signer.status === "signed" ? "border-emerald-500/30 bg-emerald-500/5" :
      signer.status === "rejected" ? "border-red-500/30 bg-red-500/5" :
      "border-slate-700 bg-slate-800/50"
    }`}>
      <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 flex-shrink-0">
        {signer.order}
      </div>
      {statusIcon}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-200">{signer.name}</p>
        <p className="text-xs text-slate-400">{signer.email} · {signer.role}</p>
      </div>
      <div className="text-right">
        <Badge variant="outline" className={`text-xs ${
          signer.status === "signed" ? "border-emerald-500/50 text-emerald-400" :
          signer.status === "rejected" ? "border-red-500/50 text-red-400" :
          "border-slate-600 text-slate-400"
        }`}>{signer.status}</Badge>
        {signer.signedAt && <p className="text-xs text-slate-500 mt-0.5">{new Date(signer.signedAt).toLocaleDateString()}</p>}
      </div>
    </div>
  );
}

// ─── Workflow Type Card ───────────────────────────────────────────────────────
function WorkflowTypeCard({ type, label, icon: Icon, description, selected, onSelect }: {
  type: string; label: string; icon: any; description: string; selected: boolean; onSelect: () => void;
}) {
  return (
    <button onClick={onSelect} className={`p-3 rounded-xl border-2 text-left transition-all ${
      selected ? "border-blue-500 bg-blue-500/10" : "border-slate-700 bg-slate-800/50 hover:border-slate-500"
    }`}>
      <div className="flex items-center gap-2 mb-1">
        <Icon className={`w-4 h-4 ${selected ? "text-blue-400" : "text-slate-400"}`} />
        <span className="font-semibold text-slate-100 text-sm">{label}</span>
        {selected && <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 ml-auto" />}
      </div>
      <p className="text-xs text-slate-400">{description}</p>
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function MultiPartyWorkflow() {
  const [activeTab, setActiveTab] = useState<"create" | "list">("list");
  const [selectedWorkflow, setSelectedWorkflow] = useState<any>(null);

  // Create form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [documentName, setDocumentName] = useState("");
  const [workflowType, setWorkflowType] = useState<"sequential" | "parallel" | "threshold" | "hierarchical">("sequential");
  const [threshold, setThreshold] = useState(2);
  const [expiryDays, setExpiryDays] = useState(7);
  const [signers, setSigners] = useState([
    { name: "", email: "", role: "Approver", order: 1, required: true },
    { name: "", email: "", role: "Reviewer", order: 2, required: true },
  ]);

  // Sign action state
  const [signEmail, setSignEmail] = useState("");
  const [signAction, setSignAction] = useState<"sign" | "reject">("sign");
  const [rejectReason, setRejectReason] = useState("");

  const { data: workflows, refetch } = trpc.workflows.list.useQuery();
  const { data: stats } = trpc.workflows.stats.useQuery();
  const createMut = trpc.workflows.create.useMutation();
  const signMut = trpc.workflows.sign.useMutation();
  const deleteMut = trpc.workflows.delete.useMutation();

  function addSigner() {
    setSigners(prev => [...prev, { name: "", email: "", role: "Signer", order: prev.length + 1, required: true }]);
  }

  function removeSigner(index: number) {
    setSigners(prev => prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, order: i + 1 })));
  }

  function updateSigner(index: number, field: string, value: string | boolean) {
    setSigners(prev => prev.map((s, i) => i === index ? { ...s, [field]: value } : s));
  }

  async function handleCreate() {
    if (!title.trim()) { toast.error("Enter a workflow title"); return; }
    if (!documentName.trim()) { toast.error("Enter a document name"); return; }
    if (signers.some(s => !s.name || !s.email)) { toast.error("Fill in all signer names and emails"); return; }
    try {
      const wf = await createMut.mutateAsync({
        documentId: documentId || "DOC-" + Date.now(),
        documentName,
        workflowType,
        title,
        description: description || undefined,
        signers,
        threshold: workflowType === "threshold" ? threshold : undefined,
        expiryDays,
      });
      toast.success(`Workflow "${wf.title}" created!`);
      setActiveTab("list");
      refetch();
      // Reset form
      setTitle(""); setDescription(""); setDocumentId(""); setDocumentName("");
      setSigners([{ name: "", email: "", role: "Approver", order: 1, required: true }, { name: "", email: "", role: "Reviewer", order: 2, required: true }]);
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleSign(workflowId: string) {
    if (!signEmail.trim()) { toast.error("Enter your email"); return; }
    try {
      const result = await signMut.mutateAsync({
        workflowId,
        signerId: signEmail,
        signerEmail: signEmail,
        action: signAction,
        rejectionReason: signAction === "reject" ? rejectReason : undefined,
      });
      if (result.workflowCompleted) toast.success("Workflow completed! All required signatures collected.");
      else if (signAction === "sign") toast.success("Signed successfully!");
      else toast.info("Rejection recorded.");
      refetch();
      setSelectedWorkflow(null);
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleDelete(id: string) {
    try {
      await deleteMut.mutateAsync({ id });
      toast.success("Workflow deleted");
      refetch();
      setSelectedWorkflow(null);
    } catch (e: any) { toast.error(e.message); }
  }

  return (
    <AppLayout title="Multi-Party Signing Workflows">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <HelpNode
          id="workflow-header"
          title="Multi-Party Signing Workflows"
          description="Orchestrate document signing across multiple people. Sequential workflows enforce signing order (A must sign before B). Parallel workflows let everyone sign simultaneously. Threshold workflows require N of M signers. Hierarchical workflows enforce department-level approval chains."
          standard="Tables: audit_logs | Routes: trpc.workflows.create, trpc.workflows.list, trpc.workflows.sign, trpc.workflows.delete"
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
                <div className="bg-gradient-to-br from-indigo-500 to-indigo-700 p-2 rounded-lg">
                  <Users className="w-6 h-6 text-white" />
                </div>
                Multi-Party Workflows
              </h1>
              <p className="text-slate-400 mt-1">Orchestrate document signing across multiple signers</p>
            </div>
            <Button onClick={() => setActiveTab("create")} className="bg-indigo-600 hover:bg-indigo-700">
              <Plus className="w-4 h-4 mr-2" /> New Workflow
            </Button>
          </div>
        </HelpNode>

        {/* Stats */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: "Total", value: stats.total, color: "text-slate-300" },
              { label: "Active", value: stats.active, color: "text-blue-400" },
              { label: "Completed", value: stats.completed, color: "text-emerald-400" },
              { label: "Rejected", value: stats.rejected, color: "text-red-400" },
              { label: "Pending Sigs", value: stats.pendingSignatures, color: "text-amber-400" },
            ].map(s => (
              <HelpNode key={s.label} id={`stat-${s.label}`} title={`${s.label} Workflows`} description={`Number of workflows with status: ${s.label.toLowerCase()}.`}>
                <Card className="bg-slate-900 border-slate-700 text-center p-3">
                  <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-400">{s.label}</div>
                </Card>
              </HelpNode>
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-700 pb-0">
          {(["list", "create"] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
                activeTab === tab ? "border-indigo-500 text-indigo-400" : "border-transparent text-slate-400 hover:text-slate-300"
              }`}>
              {tab === "list" ? "All Workflows" : "Create New"}
            </button>
          ))}
        </div>

        {/* ── List Tab ──────────────────────────────────────────────────── */}
        {activeTab === "list" && (
          <div className="space-y-4">
            {!workflows?.length ? (
              <Card className="bg-slate-900 border-slate-700">
                <CardContent className="py-12 text-center">
                  <Users className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-slate-400">No workflows yet. Create one to get started.</p>
                  <Button onClick={() => setActiveTab("create")} className="mt-4 bg-indigo-600 hover:bg-indigo-700">
                    <Plus className="w-4 h-4 mr-2" /> Create Workflow
                  </Button>
                </CardContent>
              </Card>
            ) : (
              workflows.map((wf: any) => (
                <HelpNode key={wf.id} id={`wf-${wf.id}`} title={wf.title} description={`Workflow: ${wf.title}. Type: ${wf.workflowType}. Status: ${wf.status}. Signers: ${wf.totalSigned}/${wf.totalRequired} signed. Document: ${wf.documentName}.`}>
                  <Card className="bg-slate-900 border-slate-700 hover:border-slate-600 transition-colors">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-semibold text-slate-100">{wf.title}</span>
                            <WorkflowBadge status={wf.status} />
                            <Badge variant="outline" className="text-xs border-slate-600 text-slate-400 capitalize">{wf.workflowType}</Badge>
                          </div>
                          <p className="text-xs text-slate-400 mb-2">Document: {wf.documentName} · Created {new Date(wf.createdAt).toLocaleDateString()}</p>
                          {/* Progress bar */}
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-slate-700 rounded-full h-1.5">
                              <div className="bg-indigo-500 h-1.5 rounded-full transition-all" style={{ width: `${wf.totalRequired > 0 ? (wf.totalSigned / wf.totalRequired) * 100 : 0}%` }} />
                            </div>
                            <span className="text-xs text-slate-400 flex-shrink-0">{wf.totalSigned}/{wf.totalRequired} signed</span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => setSelectedWorkflow(wf)} className="border-slate-600">
                            <Eye className="w-3.5 h-3.5 mr-1" /> View
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handleDelete(wf.id)} className="text-red-400 hover:text-red-300 hover:bg-red-500/10">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </HelpNode>
              ))
            )}
          </div>
        )}

        {/* ── Create Tab ────────────────────────────────────────────────── */}
        {activeTab === "create" && (
          <Card className="bg-slate-900 border-slate-700">
            <CardHeader>
              <CardTitle className="text-slate-100">Create Signing Workflow</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Basic Info */}
              <div className="grid grid-cols-2 gap-4">
                <HelpNode id="wf-title" title="Workflow Title" description="A descriptive name for this signing workflow, e.g. 'Q4 Contract Approval' or 'Board Resolution 2025'.">
                  <div>
                    <Label className="text-slate-300">Workflow Title *</Label>
                    <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Q4 Contract Approval" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="wf-doc-name" title="Document Name" description="The name of the document that needs to be signed. This is for display purposes — the actual document is referenced by its ID.">
                  <div>
                    <Label className="text-slate-300">Document Name *</Label>
                    <Input value={documentName} onChange={e => setDocumentName(e.target.value)} placeholder="e.g. Service Agreement v2.pdf" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
              </div>

              <HelpNode id="wf-description" title="Workflow Description" description="Optional notes about why this document needs to be signed, what approvals are required, or any special instructions for signers.">
                <div>
                  <Label className="text-slate-300">Description (optional)</Label>
                  <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Optional notes for signers..." className="mt-1 bg-slate-800 border-slate-600 text-slate-100 h-16" />
                </div>
              </HelpNode>

              {/* Workflow Type */}
              <HelpNode id="wf-type" title="Workflow Type" description="Sequential: signers must sign in order — B cannot sign until A has signed. Parallel: all signers can sign at the same time. Threshold: only N of M signers are required. Hierarchical: approval must flow through department levels.">
                <div>
                  <Label className="text-slate-300 mb-2 block">Workflow Type</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <WorkflowTypeCard type="sequential" label="Sequential" icon={ArrowRight} selected={workflowType === "sequential"} onSelect={() => setWorkflowType("sequential")} description="Signers must sign in order. B waits for A." />
                    <WorkflowTypeCard type="parallel" label="Parallel" icon={GitMerge} selected={workflowType === "parallel"} onSelect={() => setWorkflowType("parallel")} description="All signers can sign simultaneously." />
                    <WorkflowTypeCard type="threshold" label="Threshold" icon={BarChart3} selected={workflowType === "threshold"} onSelect={() => setWorkflowType("threshold")} description="N of M signers required (e.g., 2 of 3)." />
                    <WorkflowTypeCard type="hierarchical" label="Hierarchical" icon={GitBranch} selected={workflowType === "hierarchical"} onSelect={() => setWorkflowType("hierarchical")} description="Department-level approval chains." />
                  </div>
                </div>
              </HelpNode>

              {workflowType === "threshold" && (
                <HelpNode id="wf-threshold" title="Threshold Count" description="The minimum number of signers required to complete the workflow. For example, if you have 5 signers and set threshold to 3, any 3 of them can sign to complete it.">
                  <div>
                    <Label className="text-slate-300">Minimum Signers Required (threshold)</Label>
                    <Input type="number" value={threshold} onChange={e => setThreshold(Number(e.target.value))} min={1} max={signers.length} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-24" />
                    <p className="text-xs text-slate-400 mt-1">{threshold} of {signers.length} signers required</p>
                  </div>
                </HelpNode>
              )}

              <HelpNode id="wf-expiry" title="Expiry Days" description="How many days before this workflow expires. After expiry, no more signatures can be collected. Set to 0 for no expiry.">
                <div>
                  <Label className="text-slate-300">Expiry (days)</Label>
                  <Input type="number" value={expiryDays} onChange={e => setExpiryDays(Number(e.target.value))} min={0} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-24" />
                </div>
              </HelpNode>

              {/* Signers */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <Label className="text-slate-300">Signers</Label>
                  <Button size="sm" variant="outline" onClick={addSigner} className="border-slate-600 text-xs">
                    <Plus className="w-3 h-3 mr-1" /> Add Signer
                  </Button>
                </div>
                <div className="space-y-3">
                  {signers.map((signer, i) => (
                    <HelpNode key={i} id={`signer-${i}`} title={`Signer ${i + 1}`} description={`Configure signer ${i + 1}. For sequential workflows, signers sign in order number order. Role is a label (e.g., Manager, Legal, CEO). Required means the workflow cannot complete without this person's signature.`}>
                      <div className="flex items-start gap-3 p-3 bg-slate-800 rounded-lg border border-slate-700">
                        <div className="w-7 h-7 rounded-full bg-indigo-500/20 flex items-center justify-center text-xs font-bold text-indigo-400 flex-shrink-0 mt-1">{i + 1}</div>
                        <div className="flex-1 grid grid-cols-2 gap-2">
                          <div>
                            <Label className="text-slate-400 text-xs">Name *</Label>
                            <Input value={signer.name} onChange={e => updateSigner(i, "name", e.target.value)} placeholder="Full name" className="mt-0.5 bg-slate-700 border-slate-600 text-slate-100 text-sm h-8" />
                          </div>
                          <div>
                            <Label className="text-slate-400 text-xs">Email *</Label>
                            <Input value={signer.email} onChange={e => updateSigner(i, "email", e.target.value)} placeholder="email@company.com" className="mt-0.5 bg-slate-700 border-slate-600 text-slate-100 text-sm h-8" />
                          </div>
                          <div>
                            <Label className="text-slate-400 text-xs">Role</Label>
                            <Input value={signer.role} onChange={e => updateSigner(i, "role", e.target.value)} placeholder="e.g. Manager" className="mt-0.5 bg-slate-700 border-slate-600 text-slate-100 text-sm h-8" />
                          </div>
                          <div>
                            <Label className="text-slate-400 text-xs">Order</Label>
                            <Input type="number" value={signer.order} onChange={e => updateSigner(i, "order", e.target.value)} min={1} className="mt-0.5 bg-slate-700 border-slate-600 text-slate-100 text-sm h-8 w-16" />
                          </div>
                        </div>
                        {signers.length > 1 && (
                          <Button size="sm" variant="ghost" onClick={() => removeSigner(i)} className="text-red-400 hover:text-red-300 mt-1 flex-shrink-0">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </HelpNode>
                  ))}
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button onClick={() => setActiveTab("list")} variant="outline" className="border-slate-600">Cancel</Button>
                <Button onClick={handleCreate} disabled={createMut.isPending} className="bg-indigo-600 hover:bg-indigo-700">
                  {createMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}
                  Create Workflow
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Workflow Detail Modal ─────────────────────────────────────── */}
        {selectedWorkflow && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setSelectedWorkflow(null)}>
            <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between p-4 border-b border-slate-700">
                <div>
                  <h2 className="font-bold text-slate-100">{selectedWorkflow.title}</h2>
                  <p className="text-xs text-slate-400">{selectedWorkflow.documentName} · {selectedWorkflow.workflowType}</p>
                </div>
                <div className="flex items-center gap-2">
                  <WorkflowBadge status={selectedWorkflow.status} />
                  <button onClick={() => setSelectedWorkflow(null)} className="text-slate-400 hover:text-slate-200 text-xl leading-none">×</button>
                </div>
              </div>

              <div className="p-4 space-y-4">
                {/* Signers */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-300 mb-2">Signers ({selectedWorkflow.totalSigned}/{selectedWorkflow.totalRequired})</h3>
                  <div className="space-y-2">
                    {selectedWorkflow.signers.map((s: any) => <SignerRow key={s.id} signer={s} />)}
                  </div>
                </div>

                {/* Audit Trail */}
                {selectedWorkflow.auditTrail?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Audit Trail</h3>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {selectedWorkflow.auditTrail.map((entry: any, i: number) => (
                        <div key={i} className="flex items-start gap-2 text-xs p-2 bg-slate-800 rounded">
                          <span className="text-slate-500 flex-shrink-0">{new Date(entry.timestamp).toLocaleString()}</span>
                          <span className="text-blue-400 font-mono flex-shrink-0">{entry.action}</span>
                          <span className="text-slate-300">{entry.details}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sign Action */}
                {selectedWorkflow.status === "active" && (
                  <div className="border-t border-slate-700 pt-4">
                    <h3 className="text-sm font-semibold text-slate-300 mb-3">Sign or Reject</h3>
                    <div className="space-y-3">
                      <HelpNode id="sign-email" title="Your Email" description="Enter your email address to identify yourself as a signer. This must match the email registered in the workflow.">
                        <div>
                          <Label className="text-slate-400 text-xs">Your Email</Label>
                          <Input value={signEmail} onChange={e => setSignEmail(e.target.value)} placeholder="your@email.com" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                        </div>
                      </HelpNode>
                      <div className="flex gap-3">
                        <button onClick={() => setSignAction("sign")} className={`flex-1 p-2 rounded-lg border-2 text-sm font-medium transition-all ${signAction === "sign" ? "border-emerald-500 bg-emerald-500/10 text-emerald-300" : "border-slate-700 text-slate-400"}`}>
                          <CheckCircle2 className="w-4 h-4 inline mr-1" /> Sign
                        </button>
                        <button onClick={() => setSignAction("reject")} className={`flex-1 p-2 rounded-lg border-2 text-sm font-medium transition-all ${signAction === "reject" ? "border-red-500 bg-red-500/10 text-red-300" : "border-slate-700 text-slate-400"}`}>
                          <XCircle className="w-4 h-4 inline mr-1" /> Reject
                        </button>
                      </div>
                      {signAction === "reject" && (
                        <Input value={rejectReason} onChange={e => setRejectReason(e.target.value)} placeholder="Reason for rejection..." className="bg-slate-800 border-slate-600 text-slate-100" />
                      )}
                      <Button onClick={() => handleSign(selectedWorkflow.id)} disabled={signMut.isPending} className={signAction === "sign" ? "bg-emerald-600 hover:bg-emerald-700 w-full" : "bg-red-600 hover:bg-red-700 w-full"}>
                        {signMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : signAction === "sign" ? <CheckCircle2 className="w-4 h-4 mr-2" /> : <XCircle className="w-4 h-4 mr-2" />}
                        {signAction === "sign" ? "Confirm Signature" : "Confirm Rejection"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
