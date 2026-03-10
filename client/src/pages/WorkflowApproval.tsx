import { useState } from "react";
import { useRoute, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  CheckCircle, Clock, XCircle, AlertTriangle, Shield, FileText,
  User, ChevronRight, Eye, PenLine, ThumbsDown, RefreshCw, ArrowLeft,
  Lock, Unlock, Download, Info
} from "lucide-react";

type StepStatus = "waiting" | "pending" | "signed" | "rejected";

interface WorkflowStep {
  id: number;
  instanceId: number;
  stepOrder: number;
  assignedUserId: number | null;
  assignedDesignation: string;
  assignedName: string;
  status: StepStatus;
  signedAt: Date | null;
  rejectedAt: Date | null;
  comment: string | null;
  signatureData: string | null;
  signerCertSubject: string | null;
  signerCertSerial: string | null;
  signerCertExpiry: Date | null;
  documentHashAtSign: string | null;
  createdAt: Date;
}

interface AuditEntry {
  id: number;
  instanceId: number;
  stepId: number | null;
  userId: number;
  userName: string;
  action: string;
  detail: string;
  timestamp: Date;
}

function StepStatusIcon({ status }: { status: StepStatus }) {
  if (status === "signed") return <CheckCircle className="h-5 w-5 text-green-400" />;
  if (status === "rejected") return <XCircle className="h-5 w-5 text-red-400" />;
  if (status === "pending") return <Clock className="h-5 w-5 text-blue-400 animate-pulse" />;
  return <Clock className="h-5 w-5 text-slate-500" />;
}

function StepStatusBadge({ status }: { status: StepStatus }) {
  const classes: Record<StepStatus, string> = {
    signed: "bg-green-500/20 text-green-300 border-green-500/30",
    rejected: "bg-red-500/20 text-red-300 border-red-500/30",
    pending: "bg-blue-500/20 text-blue-300 border-blue-500/30",
    waiting: "bg-slate-500/20 text-slate-400 border-slate-500/30",
  };
  const labels: Record<StepStatus, string> = {
    signed: "Signed",
    rejected: "Rejected",
    pending: "Pending",
    waiting: "Waiting",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${classes[status]}`}>
      {labels[status]}
    </span>
  );
}

export default function WorkflowApproval() {
  const [, params] = useRoute("/approval/:id");
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const instanceId = params?.id ? parseInt(params.id) : 0;

  const [signDialog, setSignDialog] = useState(false);
  const [rejectDialog, setRejectDialog] = useState(false);
  const [verifyDialog, setVerifyDialog] = useState(false);
  const [selectedStep, setSelectedStep] = useState<WorkflowStep | null>(null);
  const [p12File, setP12File] = useState<string>("");
  const [p12Password, setP12Password] = useState("");
  const [comment, setComment] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [useSimpleApproval, setUseSimpleApproval] = useState(true);

  const { data: workflow, isLoading, refetch } = trpc.workflows.getDetail.useQuery(
    { id: instanceId },
    { enabled: instanceId > 0 }
  );
  const { data: verifyData, refetch: refetchVerify } = trpc.workflows.verifySignatures.useQuery(
    { instanceId },
    { enabled: verifyDialog && instanceId > 0 }
  );

  const signMutation = trpc.workflows.signStep.useMutation({
    onSuccess: (data) => {
      toast.success(data.isCompleted ? "Workflow completed! All signatures collected." : "Step signed successfully. Next approver notified.");
      setSignDialog(false);
      setP12File("");
      setP12Password("");
      setComment("");
      refetch();
    },
    onError: (err) => toast.error(`Signing failed: ${err.message}`),
  });

  const rejectMutation = trpc.workflows.rejectStep.useMutation({
    onSuccess: () => {
      toast.success("Step rejected. Workflow has been stopped.");
      setRejectDialog(false);
      setRejectReason("");
      refetch();
    },
    onError: (err) => toast.error(`Rejection failed: ${err.message}`),
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = (ev.target?.result as string).split(",")[1];
      setP12File(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleSign = () => {
    if (!selectedStep) return;
    if (!useSimpleApproval && !p12File) {
      toast.error("Please upload your P12 certificate file.");
      return;
    }
    signMutation.mutate({
      instanceId,
      stepId: selectedStep.id,
      p12Base64: useSimpleApproval ? undefined : p12File,
      p12Password: useSimpleApproval ? undefined : p12Password,
      comment: comment || undefined,
      useSimpleApproval,
    });
  };

  const handleReject = () => {
    if (!selectedStep) return;
    if (!rejectReason.trim()) {
      toast.error("Please provide a rejection reason.");
      return;
    }
    rejectMutation.mutate({
      instanceId,
      stepId: selectedStep.id,
      comment: rejectReason,
    });
  };

  const canSignStep = (step: WorkflowStep) => {
    if (!workflow) return false;
    if (step.status !== "pending") return false;
    if (step.stepOrder !== workflow.currentStep) return false;
    if (step.assignedUserId && step.assignedUserId !== user?.id) return false;
    return true;
  };

  const isMyStep = (step: WorkflowStep) => {
    if (!user) return false;
    if (step.assignedUserId) return step.assignedUserId === user.id;
    // If no specific user assigned, check by designation
    return step.assignedDesignation === (user as any).designation;
  };

  const getWorkflowStatusColor = (status: string) => {
    if (status === "completed") return "bg-green-500/20 text-green-300 border-green-500/30";
    if (status === "rejected") return "bg-red-500/20 text-red-300 border-red-500/30";
    if (status === "in_progress") return "bg-blue-500/20 text-blue-300 border-blue-500/30";
    return "bg-yellow-500/20 text-yellow-300 border-yellow-500/30";
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="h-8 w-8 animate-spin text-blue-400" />
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <AlertTriangle className="h-12 w-12 text-yellow-400" />
        <p className="text-slate-300">Workflow not found.</p>
        <Button variant="outline" onClick={() => navigate("/approval-workflows")}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Workflows
        </Button>
      </div>
    );
  }

  const steps = (workflow.steps ?? []) as WorkflowStep[];
  const audit = (workflow.audit ?? []) as AuditEntry[];
  const completedSteps = steps.filter(s => s.status === "signed").length;
  const progressPct = steps.length > 0 ? Math.round((completedSteps / steps.length) * 100) : 0;

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => navigate("/approval-workflows")} className="text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-white">{workflow.name}</h1>
          <p className="text-slate-400 text-sm mt-0.5">{workflow.documentName}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium border ${getWorkflowStatusColor(workflow.status)}`}>
            {workflow.status.replace("_", " ").toUpperCase()}
          </span>
          <Button variant="outline" size="sm" onClick={() => { setVerifyDialog(true); refetchVerify(); }}>
            <Shield className="h-4 w-4 mr-2" /> Verify Signatures
          </Button>
          {workflow.documentUrl && (
            <Button variant="outline" size="sm" asChild>
              <a href={workflow.documentUrl} target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4 mr-2" /> Document
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm text-slate-400">Approval Progress</span>
            <span className="text-sm font-medium text-white">{completedSteps} / {steps.length} signatures</span>
          </div>
          <div className="w-full bg-slate-700 rounded-full h-2">
            <div
              className="bg-gradient-to-r from-blue-500 to-green-500 h-2 rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 mt-1">{progressPct}% complete</p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Workflow Steps Panel */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-400" />
            Approval Chain
          </h2>

          {steps.map((step, idx) => (
            <div key={step.id} className="relative">
              {/* Connector line */}
              {idx < steps.length - 1 && (
                <div className="absolute left-6 top-full w-0.5 h-4 bg-slate-700 z-10" />
              )}

              <Card className={`border transition-all ${
                step.status === "pending" && isMyStep(step)
                  ? "border-blue-500/50 bg-blue-900/10 shadow-lg shadow-blue-500/10"
                  : step.status === "signed"
                  ? "border-green-500/30 bg-green-900/5"
                  : step.status === "rejected"
                  ? "border-red-500/30 bg-red-900/5"
                  : "border-slate-700 bg-slate-800/30"
              }`}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-4">
                    {/* Step number + icon */}
                    <div className="flex flex-col items-center gap-1 min-w-[40px]">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${
                        step.status === "signed" ? "bg-green-500/20 text-green-400 border border-green-500/30" :
                        step.status === "rejected" ? "bg-red-500/20 text-red-400 border border-red-500/30" :
                        step.status === "pending" ? "bg-blue-500/20 text-blue-400 border border-blue-500/30 animate-pulse" :
                        "bg-slate-700 text-slate-500 border border-slate-600"
                      }`}>
                        {step.status === "signed" ? <CheckCircle className="h-5 w-5" /> :
                         step.status === "rejected" ? <XCircle className="h-5 w-5" /> :
                         step.stepOrder}
                      </div>
                    </div>

                    {/* Step info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-white">{step.assignedName}</p>
                          <p className="text-sm text-blue-400">{step.assignedDesignation}</p>
                        </div>
                        <StepStatusBadge status={step.status} />
                      </div>

                      {/* Signed info */}
                      {step.status === "signed" && (
                        <div className="mt-2 p-2 bg-green-900/20 rounded border border-green-500/20 text-xs space-y-1">
                          <div className="flex items-center gap-1 text-green-400">
                            <CheckCircle className="h-3 w-3" />
                            <span>Signed on {step.signedAt ? new Date(step.signedAt).toLocaleString() : "—"}</span>
                          </div>
                          {step.signerCertSubject && (
                            <p className="text-slate-400 truncate">Cert: {step.signerCertSubject}</p>
                          )}
                          {step.comment && (
                            <p className="text-slate-300 italic">"{step.comment}"</p>
                          )}
                        </div>
                      )}

                      {/* Rejected info */}
                      {step.status === "rejected" && (
                        <div className="mt-2 p-2 bg-red-900/20 rounded border border-red-500/20 text-xs">
                          <div className="flex items-center gap-1 text-red-400">
                            <XCircle className="h-3 w-3" />
                            <span>Rejected on {step.rejectedAt ? new Date(step.rejectedAt).toLocaleString() : "—"}</span>
                          </div>
                          {step.comment && (
                            <p className="text-slate-300 mt-1 italic">Reason: "{step.comment}"</p>
                          )}
                        </div>
                      )}

                      {/* Pending — action buttons */}
                      {step.status === "pending" && (
                        <div className="mt-3 flex items-center gap-2">
                          {canSignStep(step) ? (
                            <>
                              <Button
                                size="sm"
                                className="bg-blue-600 hover:bg-blue-700 text-white"
                                onClick={() => { setSelectedStep(step); setSignDialog(true); }}
                              >
                                <PenLine className="h-3.5 w-3.5 mr-1.5" /> Sign Document
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-red-500/30 text-red-400 hover:bg-red-900/20"
                                onClick={() => { setSelectedStep(step); setRejectDialog(true); }}
                              >
                                <ThumbsDown className="h-3.5 w-3.5 mr-1.5" /> Reject
                              </Button>
                            </>
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs text-slate-500">
                              <Lock className="h-3.5 w-3.5" />
                              {step.stepOrder === workflow.currentStep
                                ? "Waiting for assigned signer"
                                : "Waiting for previous step"}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          ))}
        </div>

        {/* Audit Trail */}
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <FileText className="h-5 w-5 text-purple-400" />
            Audit Trail
          </h2>
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="p-4 space-y-3 max-h-[600px] overflow-y-auto">
              {audit.length === 0 ? (
                <p className="text-slate-500 text-sm text-center py-4">No audit events yet.</p>
              ) : (
                audit.slice().reverse().map((entry) => (
                  <div key={entry.id} className="border-l-2 border-slate-600 pl-3 py-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                        entry.action === "signed" ? "bg-green-500/20 text-green-400" :
                        entry.action === "rejected" ? "bg-red-500/20 text-red-400" :
                        entry.action === "completed" ? "bg-purple-500/20 text-purple-400" :
                        entry.action === "created" ? "bg-blue-500/20 text-blue-400" :
                        "bg-slate-600 text-slate-400"
                      }`}>
                        {entry.action.toUpperCase()}
                      </span>
                      <span className="text-xs text-slate-500">
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{entry.detail}</p>
                    <p className="text-xs text-slate-500 mt-0.5">by {entry.userName}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Sign Dialog */}
      <Dialog open={signDialog} onOpenChange={setSignDialog}>
        <DialogContent className="bg-slate-900 border-slate-700 max-w-md">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <PenLine className="h-5 w-5 text-blue-400" />
              Sign Document
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              Step {selectedStep?.stepOrder}: {selectedStep?.assignedDesignation}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Signing method toggle */}
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={useSimpleApproval ? "default" : "outline"}
                onClick={() => setUseSimpleApproval(true)}
                className="flex-1"
              >
                <Unlock className="h-3.5 w-3.5 mr-1.5" /> Simple Approval
              </Button>
              <Button
                size="sm"
                variant={!useSimpleApproval ? "default" : "outline"}
                onClick={() => setUseSimpleApproval(false)}
                className="flex-1"
              >
                <Lock className="h-3.5 w-3.5 mr-1.5" /> P12 Certificate
              </Button>
            </div>

            {useSimpleApproval ? (
              <div className="p-3 bg-blue-900/20 rounded border border-blue-500/20 text-xs text-blue-300 flex items-start gap-2">
                <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>Your identity and timestamp will be cryptographically recorded as the approval signature.</span>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label className="text-slate-300">P12 Certificate File</Label>
                  <Input
                    type="file"
                    accept=".p12,.pfx"
                    onChange={handleFileUpload}
                    className="bg-slate-800 border-slate-600 text-slate-300 file:text-slate-300 file:bg-slate-700 file:border-0 file:mr-2"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-300">Certificate Password</Label>
                  <Input
                    type="password"
                    placeholder="Enter P12 password"
                    value={p12Password}
                    onChange={e => setP12Password(e.target.value)}
                    className="bg-slate-800 border-slate-600 text-white"
                  />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label className="text-slate-300">Comment (optional)</Label>
              <Textarea
                placeholder="Add a comment or note..."
                value={comment}
                onChange={e => setComment(e.target.value)}
                rows={2}
                className="bg-slate-800 border-slate-600 text-white resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSignDialog(false)}>Cancel</Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700"
              onClick={handleSign}
              disabled={signMutation.isPending}
            >
              {signMutation.isPending ? <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> : <PenLine className="h-4 w-4 mr-2" />}
              Confirm Signature
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog open={rejectDialog} onOpenChange={setRejectDialog}>
        <DialogContent className="bg-slate-900 border-slate-700 max-w-md">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <ThumbsDown className="h-5 w-5 text-red-400" />
              Reject Document
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              This will stop the workflow. Please provide a reason.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="p-3 bg-red-900/20 rounded border border-red-500/20 text-xs text-red-300">
              Warning: Rejecting will halt the entire approval workflow. The document initiator will be notified.
            </div>
            <div className="space-y-2">
              <Label className="text-slate-300">Rejection Reason *</Label>
              <Textarea
                placeholder="Explain why you are rejecting this document..."
                value={rejectReason}
                onChange={e => setRejectReason(e.target.value)}
                rows={3}
                className="bg-slate-800 border-slate-600 text-white resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialog(false)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={rejectMutation.isPending || !rejectReason.trim()}
            >
              {rejectMutation.isPending ? <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> : <ThumbsDown className="h-4 w-4 mr-2" />}
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Verify Signatures Dialog */}
      <Dialog open={verifyDialog} onOpenChange={setVerifyDialog}>
        <DialogContent className="bg-slate-900 border-slate-700 max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <Shield className="h-5 w-5 text-green-400" />
              Signature Verification
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              Cryptographic verification of all collected signatures
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 max-h-80 overflow-y-auto">
            {!verifyData ? (
              <div className="flex items-center justify-center py-8">
                <RefreshCw className="h-6 w-6 animate-spin text-blue-400" />
              </div>
            ) : (
              <>
                <div className={`p-3 rounded border flex items-center gap-2 ${
                  verifyData.allValid ? "bg-green-900/20 border-green-500/30 text-green-300" : "bg-yellow-900/20 border-yellow-500/30 text-yellow-300"
                }`}>
                  {verifyData.allValid ? <CheckCircle className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                  <span className="text-sm font-medium">
                    {verifyData.allValid ? "All signatures are valid" : "Some signatures need attention"}
                  </span>
                </div>
                <div className="text-xs text-slate-400 flex gap-4">
                  <span>Total steps: {verifyData.totalSteps}</span>
                  <span>Signed: {verifyData.signedSteps}</span>
                  <span>Status: {verifyData.status}</span>
                </div>
                {verifyData.results.map((r) => (
                  <div key={r.stepOrder} className="border border-slate-700 rounded p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-white">Step {r.stepOrder}: {r.designation}</span>
                      {r.status === "signed" ? (
                        <span className="text-xs text-green-400 flex items-center gap-1">
                          <CheckCircle className="h-3.5 w-3.5" /> Valid
                        </span>
                      ) : r.status === "rejected" ? (
                        <span className="text-xs text-red-400 flex items-center gap-1">
                          <XCircle className="h-3.5 w-3.5" /> Rejected
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Not yet signed</span>
                      )}
                    </div>
                    {r.certSubject && <p className="text-xs text-slate-400 truncate">Cert: {r.certSubject}</p>}
                    {r.signedAt && <p className="text-xs text-slate-500">Signed: {new Date(r.signedAt).toLocaleString()}</p>}
                    {r.documentHashAtSign && (
                      <p className="text-xs text-slate-600 font-mono truncate">Hash: {r.documentHashAtSign}</p>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
