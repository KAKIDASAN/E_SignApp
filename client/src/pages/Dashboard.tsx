import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  FileText, CheckCircle2, XCircle, AlertTriangle, Upload, ArrowRight,
  Shield, Clock, Users, ClipboardList,
} from "lucide-react";
import { useLocation } from "wouter";

function StatusBadge({ isValid, score }: { isValid: boolean; score: number }) {
  if (isValid && score >= 80) return <span className="badge-valid px-2 py-0.5 rounded-full text-xs font-medium">Valid</span>;
  if (!isValid && score < 40) return <span className="badge-invalid px-2 py-0.5 rounded-full text-xs font-medium">Invalid</span>;
  return <span className="badge-warning px-2 py-0.5 rounded-full text-xs font-medium">Partial</span>;
}

export default function Dashboard() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const { data: stats, isLoading: statsLoading } = trpc.dashboard.stats.useQuery();
  const { data: recent, isLoading: recentLoading } = trpc.dashboard.recentValidations.useQuery();
  const isAdmin = user?.role === "admin";

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Validation Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Welcome back, {user?.name ?? "User"} — Digital signature verification platform
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20 text-xs">
                <Shield className="h-3 w-3 mr-1" />
                Administrator
              </Badge>
            )}
            <Button onClick={() => navigate("/upload")} className="gap-2" size="sm">
              <Upload className="w-4 h-4" />
              Upload & Validate
            </Button>
          </div>
        </div>

        {/* Stats cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: FileText,
              label: "Documents",
              value: statsLoading ? "—" : String(stats?.totalDocs ?? 0),
              color: "text-primary",
              bg: "bg-primary/10",
              path: "/validations",
            },
            {
              icon: CheckCircle2,
              label: "Valid",
              value: statsLoading ? "—" : String(stats?.scoreBreakdown.valid ?? 0),
              color: "text-emerald-400",
              bg: "bg-emerald-500/10",
              path: "/validations",
            },
            {
              icon: XCircle,
              label: "Invalid",
              value: statsLoading ? "—" : String(stats?.scoreBreakdown.invalid ?? 0),
              color: "text-red-400",
              bg: "bg-red-500/10",
              path: "/validations",
            },
            {
              icon: AlertTriangle,
              label: "Partial",
              value: statsLoading ? "—" : String(stats?.scoreBreakdown.partial ?? 0),
              color: "text-amber-400",
              bg: "bg-amber-500/10",
              path: "/validations",
            },
          ].map((stat) => (
            <Card
              key={stat.label}
              className="bg-card border-border cursor-pointer hover:border-primary/30 transition-colors"
              onClick={() => navigate(stat.path)}
            >
              <CardContent className="p-5">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl ${stat.bg} flex items-center justify-center flex-shrink-0`}>
                    <stat.icon className={`w-5 h-5 ${stat.color}`} />
                  </div>
                  <div>
                    <p className="text-xl font-bold text-foreground">{stat.value}</p>
                    <p className="text-xs text-muted-foreground">{stat.label}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Recent validations */}
          <div className="lg:col-span-2">
            <Card className="bg-card border-border h-full">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-semibold text-foreground">Recent Validations</CardTitle>
                  <Button variant="ghost" size="sm" onClick={() => navigate("/validations")} className="gap-1 text-xs text-muted-foreground">
                    View all <ArrowRight className="w-3 h-3" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {recentLoading ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-12 rounded-lg bg-muted animate-pulse" />
                    ))}
                  </div>
                ) : !recent || recent.length === 0 ? (
                  <div className="text-center py-10">
                    <Shield className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">No validations yet</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => navigate("/upload")}>
                      Upload your first document
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {recent.map((result) => (
                      <div
                        key={result.id}
                        className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                        onClick={() => navigate(`/report/${result.documentId}`)}
                      >
                        <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                          <FileText className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">
                            Document #{result.documentId}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {result.signerCount} signer{result.signerCount !== 1 ? "s" : ""} •{" "}
                            {new Date(result.validatedAt).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-sm font-bold text-foreground">{result.overallScore}/100</span>
                          <StatusBadge isValid={result.isValid} score={result.overallScore} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Quick actions */}
          <div>
            <Card className="bg-card border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold text-foreground">Quick Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  { icon: Upload, label: "Upload & Validate", path: "/upload", primary: true },
                  { icon: FileText, label: "All Validations", path: "/validations", primary: false },
                  { icon: Clock, label: "Audit Logs", path: "/audit-logs", primary: false },
                  ...(isAdmin ? [
                    { icon: Users, label: "User Management", path: "/users", primary: false },
                  ] : []),
                ].map((action) => (
                  <Button
                    key={action.label}
                    variant={action.primary ? "default" : "outline"}
                    className="w-full justify-start gap-3 text-sm"
                    onClick={() => navigate(action.path)}
                  >
                    <action.icon className="w-4 h-4" />
                    {action.label}
                  </Button>
                ))}
              </CardContent>
            </Card>

            {/* Admin stats */}
            {isAdmin && (
              <Card className="bg-card border-border mt-4">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-foreground">System</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-2">
                      <Users className="w-4 h-4" /> Total Users
                    </span>
                    <span className="font-semibold text-foreground">
                      {statsLoading ? "—" : stats?.totalUsers ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-2">
                      <ClipboardList className="w-4 h-4" /> Audit Events
                    </span>
                    <span className="font-semibold text-foreground">
                      {statsLoading ? "—" : stats?.totalLogs ?? 0}
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
