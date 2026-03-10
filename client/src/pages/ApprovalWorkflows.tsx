import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Plus, Search, CheckCircle, Clock, XCircle, AlertTriangle,
  FileText, Users, ChevronRight, RefreshCw, Eye, Trash2, GitBranch
} from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { color: string; label: string; icon: React.ReactNode }> = {
    draft: { color: "bg-slate-500/20 text-slate-400 border-slate-500/30", label: "Draft", icon: <FileText className="h-3 w-3" /> },
    pending: { color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30", label: "Pending Review", icon: <Clock className="h-3 w-3" /> },
    in_progress: { color: "bg-blue-500/20 text-blue-300 border-blue-500/30", label: "Partially Signed", icon: <Clock className="h-3 w-3 animate-pulse" /> },
    completed: { color: "bg-green-500/20 text-green-300 border-green-500/30", label: "Completed", icon: <CheckCircle className="h-3 w-3" /> },
    rejected: { color: "bg-red-500/20 text-red-300 border-red-500/30", label: "Rejected", icon: <XCircle className="h-3 w-3" /> },
    cancelled: { color: "bg-slate-500/20 text-slate-400 border-slate-500/30", label: "Cancelled", icon: <XCircle className="h-3 w-3" /> },
  };
  const c = config[status] ?? config.pending;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border ${c.color}`}>
      {c.icon} {c.label}
    </span>
  );
}

export default function ApprovalWorkflows() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { data: workflows = [], isLoading, refetch } = trpc.workflows.listAll.useQuery();
  const { data: myPending = [] } = trpc.workflows.myPending.useQuery();

  const deleteMutation = trpc.workflows.delete.useMutation({
    onSuccess: () => { toast.success("Workflow cancelled."); setDeleteId(null); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const filtered = (workflows as any[]).filter(w =>
    !search || w.name?.toLowerCase().includes(search.toLowerCase()) ||
    w.documentName?.toLowerCase().includes(search.toLowerCase())
  );

  const stats = {
    total: (workflows as any[]).length,
    pending: (workflows as any[]).filter(w => w.status === "pending" || w.status === "in_progress").length,
    completed: (workflows as any[]).filter(w => w.status === "completed").length,
    rejected: (workflows as any[]).filter(w => w.status === "rejected").length,
  };

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <GitBranch className="h-6 w-6 text-blue-400" />
            Approval Workflows
          </h1>
          <p className="text-slate-400 text-sm mt-1">Multi-level sequential document signing</p>
        </div>
        <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => navigate("/approval-workflows/create")}>
          <Plus className="h-4 w-4 mr-2" /> New Workflow
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Total", value: stats.total, color: "text-white", bg: "bg-slate-700/50" },
          { label: "In Progress", value: stats.pending, color: "text-blue-400", bg: "bg-blue-900/20 border-blue-500/20" },
          { label: "Completed", value: stats.completed, color: "text-green-400", bg: "bg-green-900/20 border-green-500/20" },
          { label: "Rejected", value: stats.rejected, color: "text-red-400", bg: "bg-red-900/20 border-red-500/20" },
        ].map(s => (
          <Card key={s.label} className={`border ${s.bg}`}>
            <CardContent className="p-4">
              <p className="text-slate-400 text-xs">{s.label}</p>
              <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* My Pending Actions */}
      {myPending.length > 0 && (
        <Card className="bg-blue-900/20 border-blue-500/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-blue-300 text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Action Required — {myPending.length} step{myPending.length > 1 ? "s" : ""} awaiting your signature
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(myPending as any[]).map((step) => (
              <div key={step.id} className="flex items-center justify-between bg-slate-800/50 rounded p-3">
                <div>
                  <p className="text-white text-sm font-medium">{step.instanceName ?? "Workflow"}</p>
                  <p className="text-slate-400 text-xs">{step.documentName} — Step {step.stepOrder}: {step.assignedDesignation}</p>
                </div>
                <Button
                  size="sm"
                  className="bg-blue-600 hover:bg-blue-700"
                  onClick={() => navigate(`/approval/${step.instanceId}`)}
                >
                  Sign Now <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
        <Input
          placeholder="Search workflows..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9 bg-slate-800 border-slate-700 text-white"
        />
      </div>

      {/* Workflow List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw className="h-8 w-8 animate-spin text-blue-400" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="bg-slate-800/50 border-slate-700">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-4">
            <GitBranch className="h-12 w-12 text-slate-600" />
            <div className="text-center">
              <p className="text-slate-300 font-medium">No workflows yet</p>
              <p className="text-slate-500 text-sm mt-1">Create a new approval workflow to get started</p>
            </div>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => navigate("/approval-workflows/create")}>
              <Plus className="h-4 w-4 mr-2" /> Create First Workflow
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((wf: any) => (
            <Card key={wf.id} className="bg-slate-800/50 border-slate-700 hover:border-slate-600 transition-colors">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h3 className="font-semibold text-white truncate">{wf.name}</h3>
                      <StatusBadge status={wf.status} />
                    </div>
                    <p className="text-slate-400 text-sm mt-1 flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      {wf.documentName}
                    </p>

                    {/* Progress bar */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {wf.completedSteps ?? 0} / {wf.totalSteps ?? 0} signatures
                        </span>
                        <span>Step {wf.currentStep ?? 1} of {wf.totalSteps ?? 1}</span>
                      </div>
                      <div className="w-full bg-slate-700 rounded-full h-1.5">
                        <div
                          className={`h-1.5 rounded-full transition-all ${
                            wf.status === "completed" ? "bg-green-500" :
                            wf.status === "rejected" ? "bg-red-500" : "bg-blue-500"
                          }`}
                          style={{
                            width: wf.totalSteps > 0
                              ? `${Math.round(((wf.completedSteps ?? 0) / wf.totalSteps) * 100)}%`
                              : "0%"
                          }}
                        />
                      </div>
                    </div>

                    {/* Current step info */}
                    {wf.currentStepInfo && wf.status !== "completed" && wf.status !== "rejected" && (
                      <p className="text-xs text-blue-400 mt-2 flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Awaiting: {wf.currentStepInfo.assignedDesignation} — {wf.currentStepInfo.assignedName}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate(`/approval/${wf.id}`)}
                      className="border-slate-600 text-slate-300 hover:text-white"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" /> View
                    </Button>
                    {(wf.status === "pending" || wf.status === "in_progress") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-400 hover:text-red-300 hover:bg-red-900/20"
                        onClick={() => setDeleteId(wf.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent className="bg-slate-900 border-slate-700">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-white">Cancel Workflow?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              This will cancel the approval workflow. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-slate-800 border-slate-600 text-slate-300">Keep</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })}
            >
              Cancel Workflow
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
