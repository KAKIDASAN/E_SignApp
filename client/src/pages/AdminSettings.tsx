import { useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Settings, Shield, Bell, Database, Loader2, Save, RefreshCw } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";

export default function AdminSettings() {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);

  const { data: features = [], isLoading, refetch } = trpc.admin.listFeatureFlags.useQuery();

  const updateFlagMutation = trpc.admin.updateFeatureFlag.useMutation({
    onSuccess: () => { toast.success("Feature flag updated"); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  if (user?.role !== "admin") {
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
          <Shield className="h-12 w-12 mb-3 opacity-30" />
          <p className="font-medium">Admin access required</p>
          <p className="text-sm">You need admin privileges to access this page.</p>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Settings className="h-6 w-6 text-primary" />
            Admin Settings
          </h1>
          <p className="text-muted-foreground mt-1">Configure platform-wide settings, feature flags, and security policies.</p>
        </div>

        {/* Feature Flags */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Feature Flags
            </CardTitle>
            <CardDescription>Enable or disable platform features for all users</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground py-4"><Loader2 className="h-4 w-4 animate-spin" /> Loading...</div>
            ) : features.length === 0 ? (
              <p className="text-muted-foreground text-sm py-4">No feature flags configured.</p>
            ) : (
              <div className="space-y-3">
                {features.map((flag) => (
                  <div key={flag.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-foreground text-sm">{flag.featureName}</p>
                        <Badge variant="outline" className={`text-xs ${flag.enabled ? "border-green-500/30 text-green-400" : "border-red-500/30 text-red-400"}`}>
                          {flag.enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </div>
                      {flag.description && <p className="text-xs text-muted-foreground mt-0.5">{flag.description}</p>}
                    </div>
                    <Switch
                      checked={flag.enabled}
                      onCheckedChange={(checked) => updateFlagMutation.mutate({ featureName: flag.featureName, enabled: checked })}
                      disabled={updateFlagMutation.isPending}
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Platform Info */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              Platform Information
            </CardTitle>
            <CardDescription>Current system configuration and status</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { label: "Platform", value: "Enterprise PKI & E-Signature Platform" },
                { label: "Version", value: "2.0.0" },
                { label: "Cryptographic Engine", value: "node-forge (RSA-2048/4096, ECC P-256/P-384)" },
                { label: "Signature Standards", value: "PKCS#7, PAdES, CAdES, RFC 3161" },
                { label: "Certificate Standards", value: "X.509 v3, PKCS#10 CSR" },
                { label: "Revocation Checking", value: "OCSP (RFC 6960)" },
                { label: "Hash Algorithms", value: "SHA-256, SHA-384, SHA-512" },
                { label: "Timestamp Authority", value: "RFC 3161 TSA Support" },
              ].map(({ label, value }) => (
                <div key={label} className="p-3 rounded-lg bg-muted/30 border border-border">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-sm font-medium text-foreground mt-0.5">{value}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Security Policy */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Security Policy
            </CardTitle>
            <CardDescription>Current security configuration</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {[
                { label: "Private Key Encryption", value: "AES-256-CBC with PBKDF2 key derivation", status: "active" },
                { label: "Session Management", value: "JWT with HttpOnly secure cookies", status: "active" },
                { label: "Document Integrity", value: "SHA-256 hash verification on all uploads", status: "active" },
                { label: "OCSP Revocation", value: "Real-time certificate revocation checking", status: "active" },
                { label: "Audit Logging", value: "Immutable audit trail for all operations", status: "active" },
                { label: "Role-Based Access Control", value: "Admin / User role separation", status: "active" },
              ].map(({ label, value, status }) => (
                <div key={label} className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 border border-border">
                  <div className={`mt-0.5 h-2 w-2 rounded-full shrink-0 ${status === "active" ? "bg-green-400" : "bg-yellow-400"}`} />
                  <div>
                    <p className="text-sm font-medium text-foreground">{label}</p>
                    <p className="text-xs text-muted-foreground">{value}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
