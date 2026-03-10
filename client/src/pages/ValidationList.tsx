import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import {
  FileText, Search, Upload, Shield, CheckCircle2, XCircle,
  AlertTriangle, ChevronRight, Trash2, Clock
} from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

function StatusBadge({ isValid, score }: { isValid: boolean; score: number }) {
  if (isValid && score >= 80) return <span className="badge-valid px-2 py-0.5 rounded-full text-xs font-medium">Valid</span>;
  if (!isValid && score < 40) return <span className="badge-invalid px-2 py-0.5 rounded-full text-xs font-medium">Invalid</span>;
  return <span className="badge-warning px-2 py-0.5 rounded-full text-xs font-medium">Partial</span>;
}

function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? "bg-emerald-500" : score >= 60 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className="text-xs font-semibold text-foreground">{score}</span>
    </div>
  );
}

export default function ValidationList() {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const utils = trpc.useUtils();

  const { data, isLoading } = trpc.validation.list.useQuery({ search: search || undefined });

  const deleteMutation = trpc.validation.delete.useMutation({
    onSuccess: () => {
      utils.validation.list.invalidate();
      utils.dashboard.stats.invalidate();
      toast.success("Validation record deleted");
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Validations</h1>
            <p className="text-sm text-muted-foreground mt-1">
              All uploaded and validated documents
            </p>
          </div>
          <Button onClick={() => navigate("/upload")} className="gap-2" size="sm">
            <Upload className="w-4 h-4" />
            Upload & Validate
          </Button>
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by filename..."
            className="pl-9 bg-card border-border"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* List */}
        <Card className="bg-card border-border">
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
                ))}
              </div>
            ) : !data || data.length === 0 ? (
              <div className="text-center py-16">
                <Shield className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-foreground font-medium">No validations found</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {search ? "Try a different search term" : "Upload a signed PDF to get started"}
                </p>
                {!search && (
                  <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate("/upload")}>
                    Upload your first document
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {/* Table header */}
                <div className="grid grid-cols-12 gap-4 px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  <div className="col-span-4">Document</div>
                  <div className="col-span-2">Signers</div>
                  <div className="col-span-2">Score</div>
                  <div className="col-span-2">Status</div>
                  <div className="col-span-2">Validated</div>
                </div>

                {data.map((item) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-12 gap-4 px-4 py-3.5 items-center hover:bg-muted/30 cursor-pointer transition-colors group"
                    onClick={() => navigate(`/report/${item.documentId}`)}
                  >
                    <div className="col-span-4 flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                        <FileText className="w-4 h-4 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {item.filename ?? `Document #${item.documentId}`}
                        </p>
                        <p className="text-xs text-muted-foreground font-mono">
                          #{item.documentId}
                        </p>
                      </div>
                    </div>

                    <div className="col-span-2">
                      <span className="text-sm text-foreground">
                        {item.signerCount} signer{item.signerCount !== 1 ? "s" : ""}
                      </span>
                    </div>

                    <div className="col-span-2">
                      <ScoreBar score={item.overallScore} />
                    </div>

                    <div className="col-span-2">
                      <StatusBadge isValid={item.isValid} score={item.overallScore} />
                    </div>

                    <div className="col-span-2 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        {new Date(item.validatedAt).toLocaleDateString()}
                      </span>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-red-400"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm("Delete this validation record?")) {
                              deleteMutation.mutate({ documentId: item.documentId });
                            }
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      </div>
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
