import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Settings, CheckCircle2, ArrowRight, Loader2, Shield, Zap, DollarSign } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

type RouterOutput = inferRouterOutputs<AppRouter>;
type ProviderInfo = RouterOutput["caProvider"]["getAll"][number];

function ProviderCard({
  provider,
  isActive,
  onSwitch,
  switching,
}: {
  provider: ProviderInfo;
  isActive: boolean;
  onSwitch: () => void;
  switching: boolean;
}) {
  const tierColor = (tier: string) => {
    if (tier === "free") return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (tier === "enterprise") return "bg-purple-50 text-purple-700 border-purple-200";
    return "bg-blue-50 text-blue-700 border-blue-200";
  };

  return (
    <Card className={`border-2 transition-all ${isActive ? "border-blue-400 shadow-md" : "border-border hover:border-slate-300"}`}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="text-base font-bold text-foreground">{provider.displayName}</CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">{provider.website}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {isActive && <Badge className="bg-blue-600 text-white text-xs">Active</Badge>}
            <Badge variant="outline" className={`text-xs ${tierColor(provider.pricingTier)}`}>
              {provider.pricingTier}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <Zap className="h-3 w-3 text-amber-500" />
            <span className="text-muted-foreground">{provider.issuanceSpeed}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <DollarSign className="h-3 w-3 text-emerald-500" />
            <span className="text-muted-foreground">{provider.estimatedCostPerYear}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {provider.eIDASCompliant && (
            <Badge variant="outline" className="text-[10px] bg-green-50 text-green-700 border-green-200">eIDAS</Badge>
          )}
          {provider.supportsQualifiedSignatures && (
            <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">QES</Badge>
          )}
        </div>

        <div className="space-y-1">
          {provider.features.slice(0, 3).map((f) => (
            <div key={f} className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3 w-3 text-emerald-400 flex-shrink-0" />
              <span className="text-xs text-muted-foreground">{f}</span>
            </div>
          ))}
        </div>

        {provider.limitations.length > 0 && (
          <div className="space-y-1">
            {provider.limitations.slice(0, 2).map((l) => (
              <div key={l} className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-400">⚠ {l}</span>
              </div>
            ))}
          </div>
        )}

        {isActive ? (
          <Button variant="outline" className="w-full text-xs h-8 border-blue-200 text-blue-700" disabled>
            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
            Currently Active
          </Button>
        ) : (
          <Button
            className="w-full text-xs h-8 bg-slate-800 hover:bg-slate-900 text-white"
            disabled={switching}
            onClick={onSwitch}
          >
            {switching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
            ) : (
              <ArrowRight className="h-3.5 w-3.5 mr-1.5" />
            )}
            Switch to {provider.displayName}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export default function CAProviderSettings() {
  const utils = trpc.useUtils();
  const { data: allProviders, isLoading } = trpc.caProvider.getAll.useQuery();
  const { data: activeProvider } = trpc.caProvider.getActive.useQuery();

  const switchMutation = trpc.caProvider.switch.useMutation({
    onSuccess: (data) => {
      utils.caProvider.getActive.invalidate();
      utils.caProvider.getAll.invalidate();
      toast.success(`Switched to ${data.info.displayName} successfully.`);
    },
    onError: (err) => toast.error(`Failed to switch provider: ${err.message}`),
  });

  return (
    <AppLayout title="CA Provider Settings">
      <div className="space-y-5 max-w-4xl">
        {/* Architecture Explanation */}
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="p-4">
            <div className="flex gap-3">
              <Shield className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-blue-900 mb-1">CA Provider Abstraction Layer</p>
                <p className="text-xs text-blue-700">
                  The platform uses a <strong>Strategy Pattern</strong> to abstract Certificate Authority providers.
                  Switch between providers with a single click — no code changes required.
                  All providers implement the same{" "}
                  <code className="bg-blue-100 px-1 rounded">ICertificateAuthority</code> interface.
                </p>
                <div className="flex items-center gap-2 mt-2 text-xs text-blue-600 flex-wrap">
                  <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded">ZeroSSL (Free)</span>
                  <ArrowRight className="h-3 w-3" />
                  <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded">SSL.com (Standard)</span>
                  <ArrowRight className="h-3 w-3" />
                  <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded">DigiCert (Enterprise)</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Provider Grid */}
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 text-blue-500 animate-spin" />
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {allProviders?.map((provider) => (
              <ProviderCard
                key={provider.name}
                provider={provider}
                isActive={activeProvider?.name === provider.name}
                switching={switchMutation.isPending}
                onSwitch={() => {
                  if (confirm(`Switch to ${provider.displayName}? This will affect all future validations.`)) {
                    switchMutation.mutate({ provider: provider.name });
                  }
                }}
              />
            ))}
          </div>
        )}

        {/* Architecture Note */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
              <Settings className="h-4 w-4 text-blue-600" />
              Technical Architecture
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <pre className="bg-slate-900 text-slate-100 rounded-lg p-3 text-xs overflow-x-auto">
{`// CA Provider Abstraction (Strategy Pattern)
interface ICertificateAuthority {
  getProviderInfo(): ProviderInfo;
  validateCertificateChain(cert: string): Promise<ChainValidationResult>;
  checkRevocationStatus(cert: string): Promise<RevocationResult>;
  issueCertificate(request: CertificateRequest): Promise<IssuedCertificate>;
}

// Factory switches providers at runtime — no code changes needed
CAProviderFactory.switchProvider("digicert");  // ZeroSSL → DigiCert
CAProviderFactory.switchProvider("zerossl");   // DigiCert → ZeroSSL`}
            </pre>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
