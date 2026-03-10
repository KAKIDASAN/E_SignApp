import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Settings2, RefreshCw, Shield, Brain, Link2, Globe,
  FileText, Key, Cpu, Activity, Eye, AlertTriangle,
  CheckCircle2, XCircle, Lock, Unlock, Info,
} from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  "PKI Engine": <Shield className="h-4 w-4 text-blue-400" />,
  "Signature Formats": <FileText className="h-4 w-4 text-green-400" />,
  "AI & Intelligence": <Brain className="h-4 w-4 text-purple-400" />,
  "Blockchain Approval": <Link2 className="h-4 w-4 text-orange-400" />,
  "Compliance": <Globe className="h-4 w-4 text-cyan-400" />,
  "Document Management": <FileText className="h-4 w-4 text-yellow-400" />,
  "API & Integration": <Key className="h-4 w-4 text-pink-400" />,
  "CA Provider": <Cpu className="h-4 w-4 text-indigo-400" />,
  "Audit & Security": <Activity className="h-4 w-4 text-red-400" />,
  "UI / UX": <Eye className="h-4 w-4 text-teal-400" />,
};

const TIER_COLORS: Record<string, string> = {
  core: "bg-green-500/20 text-green-400 border-green-500/30",
  standard: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  advanced: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  enterprise: "bg-purple-500/20 text-purple-400 border-purple-500/30",
};

const TIER_ORDER = ["core", "standard", "advanced", "enterprise"];

export default function ConfigManagement() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const { data: features, isLoading, refetch } = trpc.config.getAll.useQuery();
  const setFlag = trpc.config.setFlag.useMutation({
    onSuccess: () => refetch(),
    onError: (err) => toast.error(`Failed to update: ${err.message}`),
  });
  const reloadConfig = trpc.config.reload.useMutation({
    onSuccess: () => {
      refetch();
      toast.success("Config reloaded from config.json");
    },
    onError: (err) => toast.error(`Reload failed: ${err.message}`),
  });

  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedTier, setSelectedTier] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");

  const categories = useMemo(() => {
    if (!features) return [];
    return ["All", ...Array.from(new Set(features.map((f) => f.category)))];
  }, [features]);

  const filtered = useMemo(() => {
    if (!features) return [];
    return features.filter((f) => {
      const matchCat = selectedCategory === "All" || f.category === selectedCategory;
      const matchTier = selectedTier === "All" || f.tier === selectedTier;
      const matchSearch =
        !searchQuery ||
        f.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
        f.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchTier && matchSearch;
    });
  }, [features, selectedCategory, selectedTier, searchQuery]);

  const grouped = useMemo(() => {
    const map: Record<string, typeof filtered> = {};
    for (const f of filtered) {
      if (!map[f.category]) map[f.category] = [];
      map[f.category].push(f);
    }
    return map;
  }, [filtered]);

  const stats = useMemo(() => {
    if (!features) return { total: 0, enabled: 0, disabled: 0 };
    return {
      total: features.length,
      enabled: features.filter((f) => f.enabled).length,
      disabled: features.filter((f) => !f.enabled).length,
    };
  }, [features]);

  const handleToggle = (key: string, current: boolean) => {
    if (!isAdmin) {
      toast.error("Only administrators can change feature flags.");
      return;
    }
    setFlag.mutate({ key, value: !current });
    toast.info(`${!current ? "Enabling" : "Disabling"} ${key}…`);
  };

  return (
    <AppLayout title="Config Management">
      <HelpNode
        id="config-page"
        title="Config Management Page"
        description="Central feature flag control panel. All advanced features default to OFF (need-to-do basis). Enable only what your deployment requires. Changes are persisted to config.json and take effect immediately without a server restart."
        standard="Principle of Least Privilege (NIST SP 800-53 AC-6)"
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <HelpNode
                id="config-title"
                title="Feature Flag Registry"
                description="This registry lists all 44 configurable features of the platform. Features are organized by category and tier. 'Core' features are always on. 'Standard', 'Advanced', and 'Enterprise' features must be explicitly enabled."
              >
                <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                  <Settings2 className="h-6 w-6 text-blue-400" />
                  Feature Configuration
                </h1>
              </HelpNode>
              <p className="text-slate-400 text-sm mt-1">
                Need-to-do basis — all advanced features are disabled by default. Enable only what your deployment requires.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <HelpNode
                id="config-reload-btn"
                title="Reload Config Button"
                description="Re-reads config.json from disk and applies any manual edits. Use this after editing config.json directly in a text editor or deployment pipeline."
              >
                <Button
                  variant="outline"
                  size="sm"
                  className="border-slate-700 text-slate-300 hover:bg-slate-800"
                  onClick={() => reloadConfig.mutate()}
                  disabled={!isAdmin || reloadConfig.isPending}
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${reloadConfig.isPending ? "animate-spin" : ""}`} />
                  Reload from Disk
                </Button>
              </HelpNode>
              {!isAdmin && (
                <HelpNode
                  id="config-readonly-badge"
                  title="Read-Only Mode"
                  description="You are viewing the config in read-only mode. Only administrators can toggle feature flags. Contact your system administrator to request changes."
                >
                  <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/30">
                    <Lock className="h-3 w-3 mr-1" /> Read-Only
                  </Badge>
                </HelpNode>
              )}
            </div>
          </div>

          {/* Stats Bar */}
          <HelpNode
            id="config-stats"
            title="Feature Statistics"
            description="Summary of how many features are currently enabled vs disabled. The platform operates with minimal footprint by default — only core features are active."
          >
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: "Total Features", value: stats.total, icon: <Settings2 className="h-5 w-5 text-slate-400" />, color: "text-white" },
                { label: "Enabled", value: stats.enabled, icon: <CheckCircle2 className="h-5 w-5 text-green-400" />, color: "text-green-400" },
                { label: "Disabled", value: stats.disabled, icon: <XCircle className="h-5 w-5 text-slate-500" />, color: "text-slate-400" },
              ].map((s) => (
                <Card key={s.label} className="bg-slate-900 border-slate-800">
                  <CardContent className="p-4 flex items-center gap-3">
                    {s.icon}
                    <div>
                      <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                      <div className="text-xs text-slate-500">{s.label}</div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </HelpNode>

          {/* Filters */}
          <HelpNode
            id="config-filters"
            title="Filter Controls"
            description="Filter features by category (PKI Engine, AI, Compliance, etc.) or tier (core/standard/advanced/enterprise). Use the search box to find a specific feature by name or description."
          >
            <Card className="bg-slate-900 border-slate-800">
              <CardContent className="p-4 flex flex-wrap gap-3 items-center">
                <input
                  type="text"
                  placeholder="Search features…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-slate-800 border border-slate-700 text-slate-200 rounded-md px-3 py-1.5 text-sm w-56 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <div className="flex gap-2 flex-wrap">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                        selectedCategory === cat
                          ? "bg-blue-600 text-white"
                          : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  {["All", ...TIER_ORDER].map((tier) => (
                    <button
                      key={tier}
                      onClick={() => setSelectedTier(tier)}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors capitalize ${
                        selectedTier === tier
                          ? "bg-slate-600 text-white"
                          : "bg-slate-800 text-slate-500 hover:bg-slate-700"
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </HelpNode>

          {/* Tier Legend */}
          <HelpNode
            id="config-tier-legend"
            title="Tier Legend"
            description="Features are classified into 4 tiers: Core (always active, fundamental capabilities), Standard (commonly needed for production), Advanced (specialized compliance or integration), Enterprise (high-cost or complex, enable only when required)."
          >
            <div className="flex gap-3 flex-wrap">
              {TIER_ORDER.map((tier) => (
                <div key={tier} className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${TIER_COLORS[tier]}`}>
                  {tier === "core" && <Unlock className="h-3 w-3" />}
                  {tier === "standard" && <CheckCircle2 className="h-3 w-3" />}
                  {tier === "advanced" && <AlertTriangle className="h-3 w-3" />}
                  {tier === "enterprise" && <Lock className="h-3 w-3" />}
                  <span className="capitalize">{tier}</span>
                </div>
              ))}
            </div>
          </HelpNode>

          {/* Feature Groups */}
          {isLoading ? (
            <div className="text-slate-400 text-center py-12">Loading feature configuration…</div>
          ) : (
            Object.entries(grouped).map(([category, items]) => (
              <HelpNode
                key={category}
                id={`config-cat-${category}`}
                title={`${category} Features`}
                description={`Feature flags for the ${category} subsystem. Toggle individual features to enable or disable specific capabilities within this category.`}
              >
                <Card className="bg-slate-900 border-slate-800">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold text-slate-300 flex items-center gap-2">
                      {CATEGORY_ICONS[category] ?? <Settings2 className="h-4 w-4 text-slate-400" />}
                      {category}
                      <Badge variant="outline" className="ml-auto text-xs border-slate-700 text-slate-500">
                        {items.filter((i) => i.enabled).length}/{items.length} enabled
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {items.map((feature) => (
                      <HelpNode
                        key={feature.key}
                        id={`config-flag-${feature.key}`}
                        title={feature.label}
                        description={feature.description}
                        standard={feature.standard}
                      >
                        <div className={`flex items-start justify-between p-3 rounded-lg border transition-colors ${
                          feature.enabled
                            ? "bg-slate-800/60 border-slate-700"
                            : "bg-slate-900/40 border-slate-800/60"
                        }`}>
                          <div className="flex-1 min-w-0 pr-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-sm font-medium ${feature.enabled ? "text-white" : "text-slate-400"}`}>
                                {feature.label}
                              </span>
                              <Badge className={`text-xs border ${TIER_COLORS[feature.tier]}`}>
                                {feature.tier}
                              </Badge>
                              {feature.requiresSecret && (
                                <Badge className="text-xs bg-yellow-500/10 text-yellow-400 border-yellow-500/20">
                                  <Key className="h-2.5 w-2.5 mr-1" />
                                  Requires {feature.requiresSecret}
                                </Badge>
                              )}
                              {feature.standard && (
                                <Badge className="text-xs bg-slate-700/50 text-slate-400 border-slate-600/50">
                                  {feature.standard}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                              {feature.description}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {feature.enabled ? (
                              <span className="text-xs text-green-400 font-medium">ON</span>
                            ) : (
                              <span className="text-xs text-muted-foreground font-medium">OFF</span>
                            )}
                            <Switch
                              checked={feature.enabled}
                              onCheckedChange={() => handleToggle(feature.key, feature.enabled)}
                              disabled={!isAdmin || setFlag.isPending}
                              className="data-[state=checked]:bg-blue-600"
                            />
                          </div>
                        </div>
                      </HelpNode>
                    ))}
                  </CardContent>
                </Card>
              </HelpNode>
            ))
          )}

          {/* Config File Info */}
          <HelpNode
            id="config-file-info"
            title="config.json File"
            description="All feature flag changes are persisted to config.json at the project root. You can also edit this file directly in a text editor or via CI/CD pipeline. The file is read at server startup and can be reloaded at runtime using the 'Reload from Disk' button."
          >
            <Card className="bg-slate-900 border-slate-800">
              <CardContent className="p-4 flex items-start gap-3">
                <Info className="h-5 w-5 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm text-slate-300 font-medium">Configuration Persistence</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Feature flag changes are immediately applied in memory and persisted to{" "}
                    <code className="text-blue-400 bg-slate-800 px-1 rounded">config.json</code> at the project root.
                    You can also edit <code className="text-blue-400 bg-slate-800 px-1 rounded">config.json</code> directly
                    and click <strong className="text-slate-300">Reload from Disk</strong> to apply changes without restarting the server.
                    The system operates on a <strong className="text-slate-300">need-to-do basis</strong> — only core features
                    are active by default, minimizing attack surface and resource usage.
                  </p>
                </div>
              </CardContent>
            </Card>
          </HelpNode>
        </div>
      </HelpNode>
    </AppLayout>
  );
}
