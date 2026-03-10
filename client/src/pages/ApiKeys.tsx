import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Key, Plus, Trash2, Copy, Eye, EyeOff, AlertTriangle, Loader2, CheckCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function ApiKeys() {
  const [showCreate, setShowCreate] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [keyName, setKeyName] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [visibleKeys, setVisibleKeys] = useState<Set<number>>(new Set());

  const { data: keys = [], isLoading, refetch } = trpc.apiKeys.list.useQuery();

  const createMutation = trpc.apiKeys.create.useMutation({
    onSuccess: (data) => {
      setNewKey(data.key);
      setKeyName("");
      refetch();
    },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const revokeMutation = trpc.apiKeys.revoke.useMutation({
    onSuccess: () => { toast.success("API key revoked"); setDeleteId(null); refetch(); },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const copyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    toast.success("API key copied to clipboard");
  };

  const toggleVisibility = (id: number) => {
    setVisibleKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const maskKey = (key: string) => key.substring(0, 8) + "..." + key.substring(key.length - 4);

  return (
    <>
      <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                    <Key className="h-6 w-6 text-primary" />
                    API Keys
                  </h1>
                  <p className="text-muted-foreground mt-1">Manage API keys for programmatic access to the platform.</p>
                </div>
                <Button onClick={() => setShowCreate(true)}>
                  <Plus className="h-4 w-4 mr-2" /> Create API Key
                </Button>
              </div>

              {/* New Key Banner */}
              {newKey && (
                <Card className="border-green-500/30 bg-green-500/5">
                  <CardContent className="pt-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle className="h-5 w-5 text-green-400 mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-green-400">API Key Created — Copy it now!</p>
                        <p className="text-xs text-muted-foreground mt-1">This key will only be shown once. Store it securely.</p>
                        <div className="flex items-center gap-2 mt-2">
                          <code className="flex-1 text-xs font-mono bg-muted/50 rounded p-2 text-foreground break-all">{newKey}</code>
                          <Button variant="outline" size="sm" onClick={() => copyKey(newKey)}>
                            <Copy className="h-3 w-3 mr-1" /> Copy
                          </Button>
                        </div>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setNewKey(null)} className="shrink-0">✕</Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* API Keys List */}
              {isLoading ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...</div>
              ) : keys.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                    <Key className="h-10 w-10 mb-3 opacity-30" />
                    <p className="font-medium">No API keys yet</p>
                    <Button className="mt-3" onClick={() => setShowCreate(true)}>Create your first API key</Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {keys.map((k) => (
                    <Card key={k.id} className={`border-border bg-card hover:border-primary/30 transition-colors ${k.status === "revoked" ? "opacity-60" : ""}`}>
                      <CardContent className="pt-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="mt-0.5 p-2 rounded-lg bg-primary/10">
                              <Key className="h-4 w-4 text-primary" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-foreground">{k.name}</h3>
                                <Badge className={`text-xs ${k.status === "active" ? "bg-green-500/20 text-green-300 border-green-500/30" : "bg-red-500/20 text-red-300 border-red-500/30"}`}>
                                  {k.status}
                                </Badge>
                              </div>
                              <div className="flex items-center gap-2 mt-2">
                                <code className="text-xs font-mono text-muted-foreground">
                                  {visibleKeys.has(k.id) ? k.keyPrefix + "..." : maskKey(k.keyPrefix + "xxxxxxxxxxxxxxxxxxxx")}
                                </code>
                                <Button variant="ghost" size="sm" className="h-5 w-5 p-0" onClick={() => toggleVisibility(k.id)}>
                                  {visibleKeys.has(k.id) ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                </Button>
                              </div>
                              <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                                <span>Created {new Date(k.createdAt).toLocaleDateString()}</span>
                                {k.lastUsedAt && <span>Last used {new Date(k.lastUsedAt).toLocaleDateString()}</span>}
                              </div>
                            </div>
                          </div>
                          {k.status === "active" && (
                            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0" onClick={() => setDeleteId(k.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            {/* Create Dialog */}
            <Dialog open={showCreate} onOpenChange={setShowCreate}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Create API Key</DialogTitle>
                  <DialogDescription>Create a new API key for programmatic access</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-foreground text-sm">Key Name *</Label>
                    <Input placeholder="e.g., Production Integration" value={keyName} onChange={(e) => setKeyName(e.target.value)} className="bg-background border-border" />
                  </div>
                  <div className="rounded-lg bg-yellow-500/10 border border-yellow-500/20 p-3">
                    <p className="text-xs text-yellow-300">The full API key will only be shown once after creation. Make sure to copy and store it securely.</p>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button onClick={() => { createMutation.mutate({ name: keyName }); setShowCreate(false); }} disabled={createMutation.isPending || !keyName.trim()}>
                    {createMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</> : "Create API Key"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Revoke Dialog */}
            <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-foreground"><AlertTriangle className="h-5 w-5 text-destructive" /> Revoke API Key</DialogTitle>
                  <DialogDescription>This will permanently revoke the API key. Any integrations using it will stop working immediately. This cannot be undone.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
                  <Button variant="destructive" onClick={() => deleteId && revokeMutation.mutate({ id: deleteId })} disabled={revokeMutation.isPending}>
                    {revokeMutation.isPending ? "Revoking..." : "Revoke Key"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </>
);
}
