import { useState, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/hooks/useAuth";
import { KeyRound, Copy, CheckCircle, AlertCircle, Loader2, Shield, Zap, User, Search, Building2 } from "lucide-react";

export default function KeyGenerator() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [keyName, setKeyName] = useState("");
  const [algorithm, setAlgorithm] = useState<"RSA" | "ECC">("RSA");
  const [keySize, setKeySize] = useState("2048");
  const [eccCurve, setEccCurve] = useState<"P-256" | "P-384" | "P-521">("P-256");
  const [targetUserId, setTargetUserId] = useState<string>("");
  const [userSearch, setUserSearch] = useState("");
  const [filterDept, setFilterDept] = useState<string>("");
  const [generatedKey, setGeneratedKey] = useState<{ publicKey: string; fingerprint: string; algorithm: string; keySize: number; assignedUserId?: number } | null>(null);
  const [copied, setCopied] = useState(false);

  // Fetch grouped users (admin only)
  const { data: groupedUsers = [] } = trpc.employees.listGrouped.useQuery(undefined, { enabled: isAdmin });
  const { data: filterOptions } = trpc.employees.getFilterOptions.useQuery(undefined, { enabled: isAdmin });

  // Flatten users for search
  const allUsers = useMemo(() => groupedUsers.flatMap(g => g.members), [groupedUsers]);

  // Filter users by search + department
  const filteredGroups = useMemo(() => {
    return groupedUsers
      .filter(g => !filterDept || g.department === filterDept)
      .map(g => ({
        ...g,
        members: g.members.filter(u => {
          if (!userSearch) return true;
          const s = userSearch.toLowerCase();
          return (u.name ?? "").toLowerCase().includes(s) ||
            (u.email ?? "").toLowerCase().includes(s) ||
            (u.designation ?? "").toLowerCase().includes(s);
        }),
      }))
      .filter(g => g.members.length > 0);
  }, [groupedUsers, userSearch, filterDept]);

  const selectedUser = useMemo(() => allUsers.find(u => String(u.id) === targetUserId), [allUsers, targetUserId]);

  const generateMutation = trpc.keys.generate.useMutation({
    onSuccess: (data) => {
      setGeneratedKey(data);
      const assignedName = data.assignedUserId && data.assignedUserId !== user?.id
        ? (allUsers.find(u => u.id === data.assignedUserId)?.name ?? `User #${data.assignedUserId}`)
        : "your vault";
      toast.success(`Key pair generated and stored in ${assignedName}`);
    },
    onError: (err) => {
      toast.error(`Key generation failed: ${err.message}`);
    },
  });

  const handleGenerate = () => {
    if (!keyName.trim()) {
      toast.error("Please enter a key name");
      return;
    }
    if (isAdmin && !targetUserId) {
      toast.error("Please select a user to assign this key to");
      return;
    }
    generateMutation.mutate({
      keyName: keyName.trim(),
      algorithm,
      keySize: algorithm === "RSA" ? parseInt(keySize) : undefined,
      eccCurve: algorithm === "ECC" ? eccCurve : undefined,
      targetUserId: targetUserId ? parseInt(targetUserId) : undefined,
    });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success("Copied to clipboard");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <KeyRound className="h-6 w-6 text-primary" />
          Key Generator
        </h1>
        <p className="text-muted-foreground mt-1">
          Generate RSA or ECC cryptographic key pairs.
          {isAdmin ? " As admin, you can generate keys for any user." : " Private keys are AES-256 encrypted at rest."}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Configuration Panel */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-foreground">Key Configuration</CardTitle>
            <CardDescription>Configure the key pair parameters</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">

            {/* User Selection (admin only) */}
            {isAdmin && (
              <div className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-4">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" />
                  <Label className="text-foreground font-semibold">Assign Key To User *</Label>
                </div>

                {/* Search + Department filter */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Search by name, email, designation..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="pl-8 bg-background border-border text-sm h-9"
                    />
                  </div>
                  <Select value={filterDept || "_all"} onValueChange={(v) => setFilterDept(v === "_all" ? "" : v)}>
                    <SelectTrigger className="w-40 bg-background border-border h-9 text-sm">
                      <Building2 className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
                      <SelectValue placeholder="All Depts" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_all">All Departments</SelectItem>
                      {(filterOptions?.departments ?? []).map(d => (
                        <SelectItem key={d} value={d}>{d}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Department-grouped user dropdown */}
                <Select value={targetUserId || "_none"} onValueChange={(v) => setTargetUserId(v === "_none" ? "" : v)}>
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue placeholder="Select a user..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value="_none" disabled>Select a user...</SelectItem>
                    {filteredGroups.length === 0 && (
                      <div className="py-4 text-center text-sm text-muted-foreground">No users found</div>
                    )}
                    {filteredGroups.map(group => (
                      <SelectGroup key={group.department}>
                        <SelectLabel className="flex items-center gap-1 text-xs font-bold text-primary uppercase tracking-wide">
                          <Building2 className="h-3 w-3" /> {group.department}
                        </SelectLabel>
                        {group.members.map(u => (
                          <SelectItem key={u.id} value={String(u.id)}>
                            <div className="flex items-center gap-2">
                              <div className="h-5 w-5 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                                {(u.name ?? "?")[0]?.toUpperCase()}
                              </div>
                              <div className="flex flex-col">
                                <span className="text-sm font-medium">{u.name ?? u.email}</span>
                                {u.designation && <span className="text-xs text-muted-foreground">{u.designation}</span>}
                              </div>
                              <Badge variant="outline" className="ml-auto text-xs">{u.rbacRole}</Badge>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>

                {selectedUser && (
                  <div className="flex items-center gap-2 rounded-lg bg-green-500/10 border border-green-500/20 p-2">
                    <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />
                    <div className="text-xs">
                      <span className="font-medium text-green-300">{selectedUser.name}</span>
                      {selectedUser.designation && <span className="text-muted-foreground"> · {selectedUser.designation}</span>}
                      {selectedUser.department && <span className="text-muted-foreground"> · {selectedUser.department}</span>}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="keyName" className="text-foreground">Key Name *</Label>
              <Input
                id="keyName"
                placeholder="e.g., My Signing Key 2026"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                className="bg-background border-border"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-foreground">Algorithm</Label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setAlgorithm("RSA")}
                  className={`p-3 rounded-lg border text-left transition-all ${algorithm === "RSA" ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Shield className="h-4 w-4 text-primary" />
                    <span className="font-semibold text-foreground text-sm">RSA</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Industry standard, widely compatible</p>
                </button>
                <button
                  onClick={() => setAlgorithm("ECC")}
                  className={`p-3 rounded-lg border text-left transition-all ${algorithm === "ECC" ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Zap className="h-4 w-4 text-yellow-400" />
                    <span className="font-semibold text-foreground text-sm">ECC</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Smaller keys, faster operations</p>
                </button>
              </div>
            </div>

            {algorithm === "RSA" && (
              <div className="space-y-2">
                <Label className="text-foreground">Key Size</Label>
                <Select value={keySize} onValueChange={setKeySize}>
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2048">2048-bit (Standard)</SelectItem>
                    <SelectItem value="3072">3072-bit (Enhanced)</SelectItem>
                    <SelectItem value="4096">4096-bit (Maximum)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {algorithm === "ECC" && (
              <div className="space-y-2">
                <Label className="text-foreground">Curve</Label>
                <Select value={eccCurve} onValueChange={(v) => setEccCurve(v as "P-256" | "P-384" | "P-521")}>
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="P-256">P-256 (NIST / 128-bit security)</SelectItem>
                    <SelectItem value="P-384">P-384 (192-bit security)</SelectItem>
                    <SelectItem value="P-521">P-521 (256-bit security)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <Separator />

            <div className="rounded-lg bg-muted/30 border border-border p-3 space-y-1">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Security Info</p>
              <p className="text-xs text-muted-foreground">Private keys are encrypted with AES-256-CBC before storage. The encryption key is derived from the platform secret. Keys never leave the server unencrypted.</p>
            </div>

            <Button
              className="w-full"
              onClick={handleGenerate}
              disabled={generateMutation.isPending || (isAdmin && !targetUserId)}
            >
              {generateMutation.isPending ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Generating...</>
              ) : (
                <><KeyRound className="h-4 w-4 mr-2" /> Generate Key Pair{selectedUser ? ` for ${selectedUser.name}` : ""}</>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Result Panel */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-foreground">Generated Key</CardTitle>
            <CardDescription>Public key and fingerprint (private key is stored encrypted)</CardDescription>
          </CardHeader>
          <CardContent>
            {!generatedKey ? (
              <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
                <KeyRound className="h-12 w-12 mb-3 opacity-30" />
                <p className="text-sm">Configure and generate a key pair to see results here</p>
                {isAdmin && !targetUserId && (
                  <p className="text-xs text-yellow-400 mt-2 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> Select a user first
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5 text-green-400" />
                  <span className="font-semibold text-green-400">Key pair generated successfully</span>
                </div>

                {generatedKey.assignedUserId && generatedKey.assignedUserId !== user?.id && (
                  <div className="flex items-center gap-2 rounded-lg bg-blue-500/10 border border-blue-500/20 p-2">
                    <User className="h-4 w-4 text-blue-400 shrink-0" />
                    <p className="text-xs text-blue-300">
                      Key assigned to: <strong>{allUsers.find(u => u.id === generatedKey.assignedUserId)?.name ?? `User #${generatedKey.assignedUserId}`}</strong>
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-xs text-muted-foreground mb-1">Algorithm</p>
                    <Badge variant="outline" className="text-primary border-primary/50">{generatedKey.algorithm}</Badge>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-xs text-muted-foreground mb-1">Key Size</p>
                    <Badge variant="outline" className="text-primary border-primary/50">{generatedKey.keySize}-bit</Badge>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-foreground text-sm">Fingerprint (SHA-256)</Label>
                    <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedKey.fingerprint)} className="h-7 px-2">
                      {copied ? <CheckCircle className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
                    </Button>
                  </div>
                  <code className="block text-xs bg-muted/50 rounded p-2 break-all text-muted-foreground font-mono">
                    {generatedKey.fingerprint}
                  </code>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-foreground text-sm">Public Key (PEM)</Label>
                    <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedKey.publicKey)} className="h-7 px-2">
                      {copied ? <CheckCircle className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
                    </Button>
                  </div>
                  <textarea
                    readOnly
                    value={generatedKey.publicKey}
                    className="w-full h-36 text-xs font-mono bg-muted/50 border border-border rounded p-2 text-muted-foreground resize-none"
                  />
                </div>

                <div className="flex items-start gap-2 rounded-lg bg-blue-500/10 border border-blue-500/20 p-3">
                  <AlertCircle className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-blue-300">The private key has been securely stored in the Key Vault. Navigate to <strong>Key Vault</strong> to manage your keys.</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
