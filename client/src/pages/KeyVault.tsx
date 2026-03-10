import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";
import { KeyRound, Plus, Trash2, Copy, Search, Shield, Zap, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function KeyVault() {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { data: keys = [], isLoading, refetch } = trpc.keys.list.useQuery();

  const deleteMutation = trpc.keys.delete.useMutation({
    onSuccess: () => {
      toast.success("Key revoked and removed from vault");
      setDeleteId(null);
      refetch();
    },
    onError: (err) => toast.error(`Failed to delete key: ${err.message}`),
  });

  const filtered = keys.filter((k) =>
    k.keyName.toLowerCase().includes(search.toLowerCase()) ||
    k.algorithm?.toLowerCase().includes(search.toLowerCase())
  );

  const copyFingerprint = (fp: string) => {
    navigator.clipboard.writeText(fp);
    toast.success("Fingerprint copied");
  };

  return (
    <>
      <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                    <Shield className="h-6 w-6 text-primary" />
                    Key Vault
                  </h1>
                  <p className="text-muted-foreground mt-1">Manage your cryptographic key pairs. Private keys are AES-256 encrypted.</p>
                </div>
                <Button onClick={() => navigate("/keys/generate")}>
                  <Plus className="h-4 w-4 mr-2" />
                  Generate Key
                </Button>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-4">
                <Card className="border-border bg-card">
                  <CardContent className="pt-4">
                    <p className="text-2xl font-bold text-foreground">{keys.length}</p>
                    <p className="text-xs text-muted-foreground">Total Keys</p>
                  </CardContent>
                </Card>
                <Card className="border-border bg-card">
                  <CardContent className="pt-4">
                    <p className="text-2xl font-bold text-foreground">{keys.filter((k) => k.keyType === "RSA").length}</p>
                    <p className="text-xs text-muted-foreground">RSA Keys</p>
                  </CardContent>
                </Card>
                <Card className="border-border bg-card">
                  <CardContent className="pt-4">
                    <p className="text-2xl font-bold text-foreground">{keys.filter((k) => k.keyType === "ECC").length}</p>
                    <p className="text-xs text-muted-foreground">ECC Keys</p>
                  </CardContent>
                </Card>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search keys by name or algorithm..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 bg-background border-border"
                />
              </div>

              {/* Key List */}
              {isLoading ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground">Loading keys...</div>
              ) : filtered.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
                    <KeyRound className="h-10 w-10 mb-3 opacity-30" />
                    <p className="font-medium">{search ? "No keys match your search" : "No keys in vault"}</p>
                    {!search && <Button variant="outline" className="mt-3" onClick={() => navigate("/keys/generate")}>Generate your first key</Button>}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filtered.map((key) => (
                    <Card key={key.id} className="border-border bg-card hover:border-primary/30 transition-colors">
                      <CardContent className="pt-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="mt-0.5 p-2 rounded-lg bg-primary/10">
                              {key.keyType === "ECC" ? <Zap className="h-4 w-4 text-yellow-400" /> : <Shield className="h-4 w-4 text-primary" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-foreground">{key.keyName}</h3>
                                <Badge variant="outline" className="text-xs border-primary/40 text-primary">{key.algorithm}</Badge>
                                <Badge variant="outline" className="text-xs border-green-500/40 text-green-400">{key.status}</Badge>
                              </div>
                              <p className="text-xs text-muted-foreground mt-1">
                                {key.keySize}-bit · Created {new Date(key.createdAt).toLocaleDateString()}
                              </p>
                              <div className="flex items-center gap-2 mt-2">
                                <code className="text-xs text-muted-foreground font-mono truncate max-w-xs">{key.fingerprint}</code>
                                <Button variant="ghost" size="sm" className="h-5 w-5 p-0" onClick={() => copyFingerprint(key.fingerprint ?? "")}>
                                  <Copy className="h-3 w-3" />
                                </Button>
                              </div>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                            onClick={() => setDeleteId(key.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-foreground">
                    <AlertTriangle className="h-5 w-5 text-destructive" />
                    Revoke Key
                  </DialogTitle>
                  <DialogDescription>
                    This will permanently revoke and delete the key from the vault. Any certificates or documents relying on this key will no longer be verifiable. This action cannot be undone.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
                  <Button
                    variant="destructive"
                    onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })}
                    disabled={deleteMutation.isPending}
                  >
                    {deleteMutation.isPending ? "Revoking..." : "Revoke Key"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
    </>
);
}
