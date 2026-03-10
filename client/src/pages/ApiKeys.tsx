import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Key, Plus, Trash2, Copy, Loader2, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";

export default function ApiKeys() {
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const utils = trpc.useUtils();

  const { data: keys, isLoading } = trpc.apiKeys.list.useQuery();

  const createMutation = trpc.apiKeys.create.useMutation({
    onSuccess: (data) => {
      setCreatedKey(data.key);
      setNewKeyName("");
      utils.apiKeys.list.invalidate();
      toast.success("API key created. Copy it now — it will not be shown again.");
    },
    onError: (err) => toast.error(`Failed to create key: ${err.message}`),
  });

  const revokeMutation = trpc.apiKeys.revoke.useMutation({
    onSuccess: () => {
      utils.apiKeys.list.invalidate();
      toast.success("API key revoked.");
    },
    onError: (err) => toast.error(`Failed to revoke key: ${err.message}`),
  });

  return (
    <AppLayout title="API Keys">
      <div className="space-y-5 max-w-3xl">
        <p className="text-sm text-slate-500">
          API keys allow third-party systems to programmatically validate signatures via the REST API.
          Keys are hashed and stored securely — the raw key is only shown once upon creation.
        </p>

        {/* Create New Key */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
              <Plus className="h-4 w-4 text-blue-600" />
              Create New API Key
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex gap-3">
              <Input
                placeholder="Key name (e.g., Production Integration)"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                className="bg-card border-border"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newKeyName.trim()) {
                    createMutation.mutate({ name: newKeyName.trim(), permissions: ["validate", "read"] });
                  }
                }}
              />
              <Button
                className="bg-blue-600 hover:bg-blue-700 text-white flex-shrink-0"
                disabled={!newKeyName.trim() || createMutation.isPending}
                onClick={() => createMutation.mutate({ name: newKeyName.trim(), permissions: ["validate", "read"] })}
              >
                {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
              </Button>
            </div>

            {createdKey && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                <p className="text-xs font-semibold text-emerald-700 mb-2">
                  Your new API key (copy it now — it will not be shown again):
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs font-mono bg-card border border-emerald-200 rounded px-2 py-1.5 text-emerald-800 truncate">
                    {showKey ? createdKey : "•".repeat(Math.min(createdKey.length, 40))}
                  </code>
                  <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setShowKey(!showKey)}>
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-emerald-600"
                    onClick={() => {
                      navigator.clipboard.writeText(createdKey);
                      toast.success("Copied to clipboard.");
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* API Usage */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground">REST API Usage</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="text-xs text-slate-500 mb-2">Pass your API key in the Authorization header:</p>
            <pre className="bg-slate-900 text-slate-100 rounded-lg p-3 text-xs overflow-x-auto">
{`POST /api/v1/validate
Authorization: Bearer svk_your_api_key_here
Content-Type: multipart/form-data

# Upload a signed document for validation
curl -X POST https://your-domain/api/v1/validate \\
  -H "Authorization: Bearer svk_your_api_key" \\
  -F "file=@signed-document.pdf"`}
            </pre>
          </CardContent>
        </Card>

        {/* Existing Keys */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
              <Key className="h-4 w-4 text-blue-600" />
              Your API Keys
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 text-blue-500 animate-spin" />
              </div>
            ) : !keys || keys.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-slate-400">
                <Key className="h-8 w-8 mb-2 opacity-30" />
                <p className="text-sm">No API keys yet</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {keys.map((key) => (
                  <div key={key.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="bg-slate-100 rounded-lg p-2 flex-shrink-0">
                      <Key className="h-4 w-4 text-slate-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-800">{key.name}</p>
                        <Badge variant="outline" className={key.isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
                          : "bg-slate-50 text-slate-500 border-border text-xs"}>
                          {key.isActive ? "Active" : "Revoked"}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-400 font-mono">
                        {key.keyPrefix}••••••••••••••••••••••••
                        {key.lastUsedAt && ` · Last used ${format(new Date(key.lastUsedAt), "MMM d, yyyy")}`}
                      </p>
                    </div>
                    <p className="text-xs text-slate-400 hidden sm:block">
                      {format(new Date(key.createdAt), "MMM d, yyyy")}
                    </p>
                    {key.isActive && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-slate-400 hover:text-red-500"
                        onClick={() => {
                          if (confirm("Revoke this API key? This cannot be undone.")) {
                            revokeMutation.mutate({ id: key.id });
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
