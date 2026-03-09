import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Activity,
  CheckCircle,
  ClipboardList,
  FileCheck,
  FileSignature,
  FileUp,
  Files,
  Shield,
  Users,
} from "lucide-react";
import { useLocation } from "wouter";

export default function Dashboard() {
  return (
    <DashboardLayout>
      <DashboardContent />
    </DashboardLayout>
  );
}

function DashboardContent() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { data: stats, isLoading } = trpc.dashboard.stats.useQuery();
  const isAdmin = user?.role === "admin";

  const statCards = [
    {
      title: "Total Documents",
      value: stats?.totalDocs ?? 0,
      icon: Files,
      color: "text-blue-600",
      bg: "bg-blue-50",
      action: () => setLocation("/documents"),
    },
    {
      title: "Signatures",
      value: stats?.totalSigs ?? 0,
      icon: FileSignature,
      color: "text-emerald-600",
      bg: "bg-emerald-50",
      action: () => setLocation("/signatures"),
    },
    ...(isAdmin
      ? [
          {
            title: "Users",
            value: stats?.totalUsers ?? 0,
            icon: Users,
            color: "text-purple-600",
            bg: "bg-purple-50",
            action: () => setLocation("/users"),
          },
          {
            title: "Audit Events",
            value: stats?.totalLogs ?? 0,
            icon: ClipboardList,
            color: "text-orange-600",
            bg: "bg-orange-50",
            action: () => setLocation("/audit-logs"),
          },
        ]
      : []),
  ];

  const docStatusData = stats?.docsByStatus ?? {};
  const statusItems = [
    { key: "pending", label: "Pending", color: "bg-yellow-100 text-yellow-800 border-yellow-200" },
    { key: "verified", label: "Verified", color: "bg-blue-100 text-blue-800 border-blue-200" },
    { key: "signed", label: "Signed", color: "bg-emerald-100 text-emerald-800 border-emerald-200" },
    { key: "rejected", label: "Rejected", color: "bg-red-100 text-red-800 border-red-200" },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Welcome back, {user?.name ?? "User"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20">
              <Shield className="h-3 w-3 mr-1" />
              Administrator
            </Badge>
          )}
        </div>
      </div>

      {/* Stat Cards */}
      <div className={`grid gap-4 ${isAdmin ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2"}`}>
        {statCards.map((card) => (
          <Card
            key={card.title}
            className="cursor-pointer hover:shadow-md transition-shadow border"
            onClick={card.action}
          >
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{card.title}</p>
                  <p className="text-3xl font-bold mt-1 text-foreground">
                    {isLoading ? "—" : card.value.toLocaleString()}
                  </p>
                </div>
                <div className={`flex items-center justify-center w-12 h-12 rounded-xl ${card.bg}`}>
                  <card.icon className={`h-6 w-6 ${card.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Document Status Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              Document Status Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {statusItems.map((s) => (
                <div key={s.key} className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{s.label}</span>
                  <Badge className={`${s.color} border font-semibold`}>
                    {docStatusData[s.key] ?? 0}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CheckCircle className="h-4 w-4 text-primary" />
              Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              variant="outline"
              className="w-full justify-start gap-3"
              onClick={() => setLocation("/documents/upload")}
            >
              <FileUp className="h-4 w-4 text-primary" />
              Upload New Document
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start gap-3"
              onClick={() => setLocation("/documents")}
            >
              <Files className="h-4 w-4 text-primary" />
              View All Documents
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start gap-3"
              onClick={() => setLocation("/signatures")}
            >
              <FileSignature className="h-4 w-4 text-primary" />
              Manage Signatures
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start gap-3"
              onClick={() => setLocation("/certificates")}
            >
              <FileCheck className="h-4 w-4 text-primary" />
              My Certificate
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
