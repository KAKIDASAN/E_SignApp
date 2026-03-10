import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  Upload, FileText, CheckCircle2, XCircle, Loader2, Shield,
  Lock, Clock, Award, AlertTriangle
} from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useLocation } from "wouter";

type Step = {
  id: string;
  label: string;
  icon: React.ElementType;
  status: "pending" | "running" | "done" | "error";
};

const INITIAL_STEPS: Step[] = [
  { id: "upload", label: "Uploading PDF to secure storage", icon: Upload, status: "pending" },
  { id: "extract", label: "Extracting PKCS#7 signatures from PDF", icon: FileText, status: "pending" },
  { id: "cert", label: "Parsing X.509 certificates", icon: Shield, status: "pending" },
  { id: "ocsp", label: "Checking OCSP revocation status", icon: Lock, status: "pending" },
  { id: "timestamp", label: "Validating RFC 3161 timestamps", icon: Clock, status: "pending" },
  { id: "integrity", label: "Verifying document integrity", icon: Award, status: "pending" },
  { id: "score", label: "Computing validation score", icon: CheckCircle2, status: "pending" },
];

export default function UploadValidate() {
  const [, navigate] = useLocation();
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [steps, setSteps] = useState<Step[]>(INITIAL_STEPS);
  const [isValidating, setIsValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadMutation = trpc.validation.upload.useMutation({
    onSuccess: (data) => {
      setSteps((prev) => prev.map((s) => ({ ...s, status: "done" as const })));
      setTimeout(() => {
        navigate(`/report/${data.documentId}`);
      }, 800);
    },
    onError: (err) => {
      setSteps((prev) => prev.map((s, i) => ({
        ...s,
        status: s.status === "running" ? "error" : s.status === "pending" ? "pending" : "done",
      })));
      setError(err.message);
      setIsValidating(false);
      toast.error("Validation failed: " + err.message);
    },
  });

  const handleFile = useCallback((f: File) => {
    if (!f.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Only PDF files are supported");
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      toast.error("File size must be under 20 MB");
      return;
    }
    setFile(f);
    setError(null);
    setSteps(INITIAL_STEPS);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, [handleFile]);

  const handleValidate = async () => {
    if (!file) return;
    setIsValidating(true);
    setError(null);

    // Animate steps sequentially
    const animateSteps = async () => {
      for (let i = 0; i < steps.length; i++) {
        await new Promise<void>((resolve) => {
          setTimeout(() => {
            setSteps((prev) => prev.map((s, idx) => ({
              ...s,
              status: idx < i ? "done" : idx === i ? "running" : "pending",
            })));
            resolve();
          }, i * 400);
        });
      }
    };

    animateSteps();

    // Read file as base64
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = (e.target?.result as string).split(",")[1];
      uploadMutation.mutate({
        fileBase64: base64,
        fileName: file.name,
        fileSize: file.size,
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <DashboardLayout>
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">Upload & Validate</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Upload a signed PDF to run full cryptographic signature validation
          </p>
        </div>

        {/* Drop zone */}
        <Card className="bg-card border-border">
          <CardContent className="p-6">
            <div
              className={`relative border-2 border-dashed rounded-xl p-10 text-center transition-all cursor-pointer ${
                isDragging
                  ? "border-primary bg-primary/5"
                  : file
                  ? "border-emerald-500/50 bg-emerald-500/5"
                  : "border-border hover:border-primary/50 hover:bg-muted/30"
              }`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !isValidating && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                disabled={isValidating}
              />

              {file ? (
                <div className="space-y-2">
                  <div className="w-14 h-14 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
                    <FileText className="w-7 h-7 text-emerald-400" />
                  </div>
                  <p className="font-semibold text-foreground">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB — Click to change file
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="w-14 h-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto">
                    <Upload className="w-7 h-7 text-primary" />
                  </div>
                  <div>
                    <p className="font-semibold text-foreground">Drop your signed PDF here</p>
                    <p className="text-sm text-muted-foreground mt-1">or click to browse — PDF only, max 20 MB</p>
                  </div>
                </div>
              )}
            </div>

            {file && !isValidating && !uploadMutation.isSuccess && (
              <Button
                className="w-full mt-4 gap-2"
                size="lg"
                onClick={handleValidate}
              >
                <Shield className="w-5 h-5" />
                Run Full Validation
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Validation progress */}
        {isValidating && (
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                Validation in Progress
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {steps.map((step) => (
                  <div key={step.id} className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-all ${
                      step.status === "done" ? "bg-emerald-500/15 border border-emerald-500/30" :
                      step.status === "running" ? "bg-primary/15 border border-primary/30" :
                      step.status === "error" ? "bg-red-500/15 border border-red-500/30" :
                      "bg-muted border border-border"
                    }`}>
                      {step.status === "done" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : step.status === "running" ? (
                        <Loader2 className="w-4 h-4 text-primary animate-spin" />
                      ) : step.status === "error" ? (
                        <XCircle className="w-4 h-4 text-red-400" />
                      ) : (
                        <step.icon className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                    <span className={`text-sm transition-colors ${
                      step.status === "done" ? "text-foreground" :
                      step.status === "running" ? "text-primary font-medium" :
                      step.status === "error" ? "text-red-400" :
                      "text-muted-foreground"
                    }`}>
                      {step.label}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Error */}
        {error && (
          <Card className="bg-red-500/5 border-red-500/20">
            <CardContent className="p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-red-400">Validation Failed</p>
                <p className="text-xs text-red-400/80 mt-1">{error}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Info cards */}
        {!isValidating && !file && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { icon: Shield, title: "PKCS#7 / PAdES", desc: "Full CMS SignedData parsing with certificate extraction" },
              { icon: Lock, title: "OCSP Checking", desc: "Real-time revocation check via certificate AIA extension" },
              { icon: Clock, title: "RFC 3161 Timestamps", desc: "Trusted timestamp token detection and TSA validation" },
            ].map((info) => (
              <div key={info.title} className="p-4 rounded-xl border border-border bg-card">
                <info.icon className="w-5 h-5 text-primary mb-2" />
                <p className="text-sm font-medium text-foreground">{info.title}</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{info.desc}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
