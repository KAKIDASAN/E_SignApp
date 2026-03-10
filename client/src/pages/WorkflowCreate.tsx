import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  Plus, Trash2, ArrowLeft, Upload, FileText, Users, ChevronDown, ChevronUp,
  GripVertical, CheckCircle, Loader2, Info
} from "lucide-react";

interface WorkflowStep {
  stepOrder: number;
  assignedUserId?: number;
  assignedDesignation: string;
  assignedName: string;
}

const COMMON_DESIGNATIONS = [
  "Assistant Manager",
  "Manager",
  "Senior Manager",
  "General Manager",
  "Head of Department",
  "Director",
  "Vice President",
  "Chief Executive Officer",
  "Chief Financial Officer",
  "Chief Operating Officer",
  "Department Head",
  "Team Lead",
  "Supervisor",
  "Reviewer",
  "Approver",
];

export default function WorkflowCreate() {
  const [, navigate] = useLocation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentBase64, setDocumentBase64] = useState("");
  const [steps, setSteps] = useState<WorkflowStep[]>([
    { stepOrder: 1, assignedDesignation: "Assistant Manager", assignedName: "" },
    { stepOrder: 2, assignedDesignation: "Manager", assignedName: "" },
    { stepOrder: 3, assignedDesignation: "Senior Manager", assignedName: "" },
  ]);

  const { data: allUsers = [] } = trpc.admin.listUsers.useQuery();

  const createMutation = trpc.workflows.createWithSteps.useMutation({
    onSuccess: (data) => {
      toast.success("Approval workflow created successfully!");
      navigate(`/approval/${data.id}`);
    },
    onError: (err) => toast.error(`Failed to create workflow: ${err.message}`),
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File too large. Maximum size is 10MB.");
      return;
    }
    setDocumentFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = (ev.target?.result as string).split(",")[1];
      setDocumentBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const addStep = () => {
    setSteps(prev => [
      ...prev,
      { stepOrder: prev.length + 1, assignedDesignation: "", assignedName: "" }
    ]);
  };

  const removeStep = (idx: number) => {
    if (steps.length <= 1) {
      toast.error("At least one approval step is required.");
      return;
    }
    setSteps(prev => prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, stepOrder: i + 1 })));
  };

  const updateStep = (idx: number, field: keyof WorkflowStep, value: string | number | undefined) => {
    setSteps(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s));
  };

  const moveStep = (idx: number, direction: "up" | "down") => {
    const newSteps = [...steps];
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= newSteps.length) return;
    [newSteps[idx], newSteps[targetIdx]] = [newSteps[targetIdx], newSteps[idx]];
    setSteps(newSteps.map((s, i) => ({ ...s, stepOrder: i + 1 })));
  };

  const handleUserSelect = (idx: number, userId: string) => {
    if (userId === "__manual__") {
      updateStep(idx, "assignedUserId", undefined);
      return;
    }
    const user = allUsers.find((u: any) => u.id === parseInt(userId));
    if (user) {
      updateStep(idx, "assignedUserId", user.id);
      updateStep(idx, "assignedName", (user as any).name ?? (user as any).email ?? "");
      if ((user as any).designation) {
        updateStep(idx, "assignedDesignation", (user as any).designation);
      }
    }
  };

  const handleSubmit = () => {
    if (!name.trim()) { toast.error("Please enter a workflow name."); return; }
    if (!documentFile) { toast.error("Please upload a document."); return; }
    if (steps.some(s => !s.assignedDesignation.trim() || !s.assignedName.trim())) {
      toast.error("Please fill in all step details (designation and name).");
      return;
    }
    createMutation.mutate({
      name: name.trim(),
      documentName: documentFile.name,
      fileBase64: documentBase64,
      steps: steps.map(s => ({
        stepOrder: s.stepOrder,
        assignedUserId: s.assignedUserId,
        assignedDesignation: s.assignedDesignation.trim(),
        assignedName: s.assignedName.trim(),
      })),
    });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => navigate("/approval-workflows")} className="text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-white">Create Approval Workflow</h1>
          <p className="text-slate-400 text-sm mt-0.5">Set up a multi-level sequential signing chain</p>
        </div>
      </div>

      {/* Document Details */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardHeader className="pb-3">
          <CardTitle className="text-white text-base flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-400" />
            Document Details
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label className="text-slate-300">Workflow Name *</Label>
            <Input
              placeholder="e.g., Q1 Budget Approval — Finance Dept"
              value={name}
              onChange={e => setName(e.target.value)}
              className="bg-slate-700 border-slate-600 text-white"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-slate-300">Upload Document *</Label>
            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                documentFile ? "border-green-500/50 bg-green-900/10" : "border-slate-600 hover:border-blue-500/50 hover:bg-blue-900/5"
              }`}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={handleFileSelect}
                className="hidden"
              />
              {documentFile ? (
                <div className="flex items-center justify-center gap-3">
                  <CheckCircle className="h-8 w-8 text-green-400" />
                  <div className="text-left">
                    <p className="text-white font-medium">{documentFile.name}</p>
                    <p className="text-slate-400 text-sm">{(documentFile.size / 1024).toFixed(1)} KB</p>
                  </div>
                </div>
              ) : (
                <div>
                  <Upload className="h-8 w-8 text-slate-500 mx-auto mb-2" />
                  <p className="text-slate-400 text-sm">Click to upload PDF or Word document</p>
                  <p className="text-slate-600 text-xs mt-1">Maximum 10MB</p>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Approval Steps */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-white text-base flex items-center gap-2">
              <Users className="h-4 w-4 text-purple-400" />
              Approval Chain ({steps.length} steps)
            </CardTitle>
            <Button size="sm" onClick={addStep} className="bg-blue-600 hover:bg-blue-700">
              <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Step
            </Button>
          </div>
          <CardDescription className="text-slate-400 text-xs mt-1">
            Documents are signed in order. Each approver must complete their step before the next one can sign.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Info banner */}
          <div className="p-3 bg-blue-900/20 rounded border border-blue-500/20 text-xs text-blue-300 flex items-start gap-2">
            <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <span>
              Steps are executed sequentially. Step 1 signs first, then Step 2, and so on.
              You can assign specific registered users or enter names manually.
            </span>
          </div>

          {steps.map((step, idx) => (
            <div key={idx} className="border border-slate-700 rounded-lg p-4 bg-slate-800/30 space-y-3">
              {/* Step header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-sm font-bold text-blue-400">
                    {step.stepOrder}
                  </div>
                  <span className="text-sm font-medium text-white">Step {step.stepOrder}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-slate-500 hover:text-white"
                    onClick={() => moveStep(idx, "up")}
                    disabled={idx === 0}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-slate-500 hover:text-white"
                    onClick={() => moveStep(idx, "down")}
                    disabled={idx === steps.length - 1}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-red-500 hover:text-red-400 hover:bg-red-900/20"
                    onClick={() => removeStep(idx)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Assign from registered users */}
                <div className="space-y-1.5">
                  <Label className="text-slate-400 text-xs">Assign Registered User (optional)</Label>
                  <Select onValueChange={(v) => handleUserSelect(idx, v)}>
                    <SelectTrigger className="bg-slate-700 border-slate-600 text-slate-300 h-9 text-sm">
                      <SelectValue placeholder="Select user..." />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="__manual__" className="text-slate-400">Manual entry</SelectItem>
                      {allUsers.map((u: any) => (
                        <SelectItem key={u.id} value={String(u.id)} className="text-white">
                          {u.name ?? u.email} {u.designation ? `(${u.designation})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Designation */}
                <div className="space-y-1.5">
                  <Label className="text-slate-400 text-xs">Designation *</Label>
                  <Select
                    value={step.assignedDesignation}
                    onValueChange={(v) => updateStep(idx, "assignedDesignation", v)}
                  >
                    <SelectTrigger className="bg-slate-700 border-slate-600 text-white h-9 text-sm">
                      <SelectValue placeholder="Select designation..." />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      {COMMON_DESIGNATIONS.map(d => (
                        <SelectItem key={d} value={d} className="text-white">{d}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Full Name */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-slate-400 text-xs">Full Name *</Label>
                  <Input
                    placeholder="e.g., Ahmad bin Abdullah"
                    value={step.assignedName}
                    onChange={e => updateStep(idx, "assignedName", e.target.value)}
                    className="bg-slate-700 border-slate-600 text-white h-9 text-sm"
                  />
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Workflow Preview */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardHeader className="pb-3">
          <CardTitle className="text-white text-base">Workflow Preview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 flex-wrap">
            {steps.map((step, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className="flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center text-xs font-bold text-slate-300">
                    {step.stepOrder}
                  </div>
                  <p className="text-xs text-slate-400 mt-1 max-w-[80px] text-center truncate">
                    {step.assignedDesignation || "—"}
                  </p>
                </div>
                {idx < steps.length - 1 && (
                  <div className="flex items-center gap-1 text-slate-600 mb-4">
                    <div className="w-6 h-0.5 bg-slate-600" />
                    <div className="w-0 h-0 border-l-4 border-l-slate-600 border-t-2 border-t-transparent border-b-2 border-b-transparent" />
                  </div>
                )}
              </div>
            ))}
            <div className="flex flex-col items-center mb-4">
              <div className="w-10 h-10 rounded-full bg-green-500/20 border border-green-500/30 flex items-center justify-center">
                <CheckCircle className="h-5 w-5 text-green-400" />
              </div>
              <p className="text-xs text-green-400 mt-1">Complete</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Submit */}
      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={() => navigate("/approval-workflows")}>
          Cancel
        </Button>
        <Button
          className="bg-blue-600 hover:bg-blue-700 min-w-[160px]"
          onClick={handleSubmit}
          disabled={createMutation.isPending}
        >
          {createMutation.isPending ? (
            <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</>
          ) : (
            <><CheckCircle className="h-4 w-4 mr-2" /> Create Workflow</>
          )}
        </Button>
      </div>
    </div>
  );
}
