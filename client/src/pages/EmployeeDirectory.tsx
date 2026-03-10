import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Users, Search, Send, Building2, Briefcase, Shield, Mail,
  Filter, X, CheckCircle2, Copy, AlertCircle,
} from "lucide-react";
import { toast } from "sonner";

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-red-500/20 text-red-400 border-red-500/30",
  signer: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  auditor: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  viewer: "bg-slate-500/20 text-slate-400 border-slate-500/30",
};

export default function EmployeeDirectory() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [desigFilter, setDesigFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");

  // Send dialog state
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [docName, setDocName] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [message, setMessage] = useState("");
  const [sentResult, setSentResult] = useState<{ routingId: number; accessKeyDisplay: string } | null>(null);

  const { data: employees = [], isLoading } = trpc.employees.list.useQuery({
    search: search || undefined,
    department: deptFilter !== "all" ? deptFilter : undefined,
    designation: desigFilter !== "all" ? desigFilter : undefined,
    role: roleFilter !== "all" ? roleFilter : undefined,
  });

  const { data: filterOptions } = trpc.employees.getFilterOptions.useQuery();

  const sendMutation = trpc.routing.sendTo.useMutation({
    onSuccess: (data) => {
      setSentResult({ routingId: data.routingId, accessKeyDisplay: data.accessKeyDisplay });
    },
    onError: (err) => {
      toast.error("Failed to send", { description: err.message });
    },
  });

  const handleSend = () => {
    if (!selectedEmployee || !docName.trim()) return;
    sendMutation.mutate({
      documentName: docName.trim(),
      documentUrl: docUrl.trim() || undefined,
      toUserId: selectedEmployee.id,
      message: message.trim() || undefined,
    });
  };

  const openSendDialog = (emp: any) => {
    setSelectedEmployee(emp);
    setDocName("");
    setDocUrl("");
    setMessage("");
    setSentResult(null);
    setSendDialogOpen(true);
  };

  const copyKey = () => {
    if (sentResult?.accessKeyDisplay) {
      navigator.clipboard.writeText(sentResult.accessKeyDisplay);
      toast.success("Copied!", { description: "Access key copied to clipboard." });
    }
  };

  const clearFilters = () => {
    setSearch("");
    setDeptFilter("all");
    setDesigFilter("all");
    setRoleFilter("all");
  };

  const hasFilters = search || deptFilter !== "all" || desigFilter !== "all" || roleFilter !== "all";

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-blue-500/20">
            <Users className="h-6 w-6 text-blue-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Employee Directory</h1>
            <p className="text-slate-400 text-sm">Search employees and route documents for signature</p>
          </div>
        </div>
        <Badge variant="outline" className="text-slate-300 border-slate-600">
          {employees.length} employee{employees.length !== 1 ? "s" : ""}
        </Badge>
      </div>

      {/* Filters */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardContent className="pt-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex-1 min-w-[200px]">
              <Label className="text-slate-400 text-xs mb-1 block">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Name, email, designation..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 bg-slate-900 border-slate-600 text-white"
                />
              </div>
            </div>
            <div className="min-w-[160px]">
              <Label className="text-slate-400 text-xs mb-1 block">Department</Label>
              <Select value={deptFilter} onValueChange={setDeptFilter}>
                <SelectTrigger className="bg-slate-900 border-slate-600 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {(filterOptions?.departments ?? []).map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-[160px]">
              <Label className="text-slate-400 text-xs mb-1 block">Designation</Label>
              <Select value={desigFilter} onValueChange={setDesigFilter}>
                <SelectTrigger className="bg-slate-900 border-slate-600 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Designations</SelectItem>
                  {(filterOptions?.designations ?? []).map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-[140px]">
              <Label className="text-slate-400 text-xs mb-1 block">Role</Label>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="bg-slate-900 border-slate-600 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="signer">Signer</SelectItem>
                  <SelectItem value="auditor">Auditor</SelectItem>
                  <SelectItem value="viewer">Viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4 mr-1" /> Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Employee Table */}
      <Card className="bg-slate-800/50 border-slate-700">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-400 mr-3" />
              Loading employees...
            </div>
          ) : employees.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Users className="h-12 w-12 mb-3 opacity-40" />
              <p className="text-lg font-medium">No employees found</p>
              <p className="text-sm">Try adjusting your search or filters</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-slate-700 hover:bg-transparent">
                  <TableHead className="text-slate-400">Name</TableHead>
                  <TableHead className="text-slate-400">Email</TableHead>
                  <TableHead className="text-slate-400">Designation</TableHead>
                  <TableHead className="text-slate-400">Department</TableHead>
                  <TableHead className="text-slate-400">Role</TableHead>
                  <TableHead className="text-slate-400 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map((emp: any) => (
                  <TableRow key={emp.id} className="border-slate-700 hover:bg-slate-700/30">
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-400 font-semibold text-sm">
                          {(emp.name ?? "?")[0].toUpperCase()}
                        </div>
                        <span className="text-white font-medium">{emp.name ?? "—"}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 text-slate-300">
                        <Mail className="h-3 w-3 text-slate-500" />
                        {emp.email ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 text-slate-300">
                        <Briefcase className="h-3 w-3 text-slate-500" />
                        {emp.designation ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 text-slate-300">
                        <Building2 className="h-3 w-3 text-slate-500" />
                        {emp.department ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-xs ${ROLE_COLORS[emp.rbacRole ?? "viewer"] ?? ROLE_COLORS.viewer}`}
                      >
                        <Shield className="h-3 w-3 mr-1" />
                        {emp.rbacRole ?? "viewer"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {emp.id !== user?.id && (
                        <Button
                          size="sm"
                          onClick={() => openSendDialog(emp)}
                          className="bg-blue-600 hover:bg-blue-700 text-white"
                        >
                          <Send className="h-3 w-3 mr-1" />
                          Send Document
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Send Document Dialog */}
      <Dialog open={sendDialogOpen} onOpenChange={(open) => { if (!open) { setSendDialogOpen(false); setSentResult(null); } }}>
        <DialogContent className="bg-slate-800 border-slate-700 text-white max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-blue-400" />
              Route Document to {selectedEmployee?.name}
            </DialogTitle>
          </DialogHeader>

          {!sentResult ? (
            <div className="space-y-4">
              {/* Recipient Info */}
              <div className="bg-slate-900/50 rounded-lg p-3 flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-400 font-bold">
                  {(selectedEmployee?.name ?? "?")[0]?.toUpperCase()}
                </div>
                <div>
                  <p className="text-white font-medium">{selectedEmployee?.name}</p>
                  <p className="text-slate-400 text-sm">{selectedEmployee?.designation ?? "—"} · {selectedEmployee?.department ?? "—"}</p>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">Document Name <span className="text-red-400">*</span></Label>
                <Input
                  placeholder="e.g. Contract Agreement Q1 2026"
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  className="bg-slate-900 border-slate-600 text-white"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">Document URL (optional)</Label>
                <Input
                  placeholder="https://... or leave blank"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  className="bg-slate-900 border-slate-600 text-white"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">Message to Recipient (optional)</Label>
                <Textarea
                  placeholder="Please review and sign this document by..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="bg-slate-900 border-slate-600 text-white resize-none"
                  rows={3}
                />
              </div>

              <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 text-sm text-blue-300">
                <AlertCircle className="h-4 w-4 inline mr-1" />
                A unique access key will be generated. Share it with the recipient via a secure channel (phone, encrypted email, etc.).
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setSendDialogOpen(false)} className="text-slate-400">
                  Cancel
                </Button>
                <Button
                  onClick={handleSend}
                  disabled={!docName.trim() || sendMutation.isPending}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  {sendMutation.isPending ? "Sending..." : "Send & Generate Key"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col items-center py-4 gap-3">
                <div className="h-14 w-14 rounded-full bg-green-500/20 flex items-center justify-center">
                  <CheckCircle2 className="h-8 w-8 text-green-400" />
                </div>
                <p className="text-white font-semibold text-lg">Document Sent!</p>
                <p className="text-slate-400 text-sm text-center">
                  Share this access key with <strong className="text-white">{selectedEmployee?.name}</strong> via a secure channel.
                  They will need it to unlock and sign the document.
                </p>
              </div>

              <div className="bg-slate-900 border border-slate-600 rounded-xl p-4 text-center">
                <p className="text-slate-400 text-xs mb-2 uppercase tracking-wider">Access Key</p>
                <p className="text-3xl font-mono font-bold text-blue-400 tracking-widest">
                  {sentResult.accessKeyDisplay}
                </p>
                <p className="text-slate-500 text-xs mt-2">Routing ID: #{sentResult.routingId}</p>
              </div>

              <Button onClick={copyKey} variant="outline" className="w-full border-slate-600 text-slate-300 hover:text-white">
                <Copy className="h-4 w-4 mr-2" />
                Copy Access Key
              </Button>

              <DialogFooter>
                <Button onClick={() => { setSendDialogOpen(false); setSentResult(null); }} className="w-full bg-slate-700 hover:bg-slate-600">
                  Done
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
