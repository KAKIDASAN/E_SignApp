import { useState, useMemo } from "react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import {
  Search, Building2, User, CheckCircle, Loader2, Send, ChevronDown, ChevronRight, X,
} from "lucide-react";

interface SendToNextUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId?: number;
  documentName: string;
  documentUrl?: string;
  stepNumber?: number;
  onSent?: (routingId: number, accessKey: string, toUser: { id: number; name: string | null; department: string | null; designation: string | null }) => void;
}

export function SendToNextUserDialog({
  open,
  onOpenChange,
  documentId,
  documentName,
  documentUrl,
  stepNumber = 1,
  onSent,
}: SendToNextUserDialogProps) {
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [filterDept, setFilterDept] = useState("");
  const [filterDesignation, setFilterDesignation] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [expandedDepts, setExpandedDepts] = useState<Set<string>>(new Set());

  const { data: groupedUsers = [], isLoading: loadingUsers } = trpc.employees.listGrouped.useQuery(undefined, { enabled: open });
  const { data: filterOptions } = trpc.employees.getFilterOptions.useQuery(undefined, { enabled: open });

  const allUsers = useMemo(() => groupedUsers.flatMap(g => g.members), [groupedUsers]);

  const filteredGroups = useMemo(() => {
    return groupedUsers
      .filter(g => !filterDept || g.department === filterDept)
      .map(g => ({
        ...g,
        members: g.members.filter(u => {
          const s = userSearch.toLowerCase();
          const matchSearch = !userSearch ||
            (u.name ?? "").toLowerCase().includes(s) ||
            (u.email ?? "").toLowerCase().includes(s) ||
            (u.designation ?? "").toLowerCase().includes(s);
          const matchDesig = !filterDesignation || u.designation === filterDesignation;
          const matchRole = !filterRole || u.rbacRole === filterRole;
          return matchSearch && matchDesig && matchRole;
        }),
      }))
      .filter(g => g.members.length > 0);
  }, [groupedUsers, userSearch, filterDept, filterDesignation, filterRole]);

  const selectedUser = useMemo(() => allUsers.find(u => u.id === selectedUserId) ?? null, [allUsers, selectedUserId]);

  // Auto-expand departments when filtering
  const visibleDepts = useMemo(() => new Set(filteredGroups.map(g => g.department)), [filteredGroups]);

  const toggleDept = (dept: string) => {
    setExpandedDepts(prev => {
      const next = new Set(prev);
      if (next.has(dept)) next.delete(dept); else next.add(dept);
      return next;
    });
  };

  const isDeptExpanded = (dept: string) => {
    if (userSearch || filterDesignation || filterRole) return true; // auto-expand when filtering
    return expandedDepts.has(dept);
  };

  const sendMutation = trpc.routing.sendTo.useMutation({
    onSuccess: (data) => {
      toast.success(`Document routed to ${selectedUser?.name ?? "user"}. Access key: ${data.accessKeyDisplay}`);
      if (onSent && selectedUser) {
        onSent(data.routingId, data.accessKeyDisplay, selectedUser);
      }
      handleClose();
    },
    onError: (err) => {
      toast.error(`Failed to send: ${err.message}`);
    },
  });

  const handleSend = () => {
    if (!selectedUserId) {
      toast.error("Please select a user to send the document to");
      return;
    }
    sendMutation.mutate({
      documentId,
      documentName,
      documentUrl,
      toUserId: selectedUserId,
      message: message.trim() || undefined,
      stepNumber,
    });
  };

  const handleClose = () => {
    setSelectedUserId(null);
    setMessage("");
    setUserSearch("");
    setFilterDept("");
    setFilterDesignation("");
    setFilterRole("");
    setExpandedDepts(new Set());
    onOpenChange(false);
  };

  const clearFilters = () => {
    setUserSearch("");
    setFilterDept("");
    setFilterDesignation("");
    setFilterRole("");
  };

  const hasFilters = userSearch || filterDept || filterDesignation || filterRole;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-5 w-5 text-primary" />
            Send to Next User
          </DialogTitle>
          <DialogDescription>
            Select the next employee who must review and sign <strong>"{documentName}"</strong>.
            Only the selected user will receive access.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col gap-4 min-h-0">
          {/* Search & Filters */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, or designation..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="pl-9 bg-background border-border"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              <Select value={filterDept || "_all"} onValueChange={(v) => setFilterDept(v === "_all" ? "" : v)}>
                <SelectTrigger className="w-44 h-8 text-xs bg-background border-border">
                  <Building2 className="h-3 w-3 mr-1 text-muted-foreground" />
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">All Departments</SelectItem>
                  {(filterOptions?.departments ?? []).map(d => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={filterDesignation || "_all"} onValueChange={(v) => setFilterDesignation(v === "_all" ? "" : v)}>
                <SelectTrigger className="w-44 h-8 text-xs bg-background border-border">
                  <SelectValue placeholder="Designation" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">All Designations</SelectItem>
                  {(filterOptions?.designations ?? []).map(d => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={filterRole || "_all"} onValueChange={(v) => setFilterRole(v === "_all" ? "" : v)}>
                <SelectTrigger className="w-32 h-8 text-xs bg-background border-border">
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">All Roles</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="user">User</SelectItem>
                  <SelectItem value="manager">Manager</SelectItem>
                </SelectContent>
              </Select>

              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 px-2 text-xs text-muted-foreground">
                  <X className="h-3 w-3 mr-1" /> Clear
                </Button>
              )}
            </div>
          </div>

          {/* User List — department grouped */}
          <div className="flex-1 overflow-y-auto border border-border rounded-lg bg-background/50 min-h-0">
            {loadingUsers ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading users...
              </div>
            ) : filteredGroups.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 text-muted-foreground">
                <User className="h-8 w-8 mb-2 opacity-30" />
                <p className="text-sm">No users found</p>
                {hasFilters && <p className="text-xs mt-1">Try adjusting your filters</p>}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filteredGroups.map(group => (
                  <div key={group.department}>
                    {/* Department header */}
                    <button
                      className="w-full flex items-center gap-2 px-3 py-2 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
                      onClick={() => toggleDept(group.department)}
                    >
                      {isDeptExpanded(group.department)
                        ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                      <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span className="text-xs font-bold text-primary uppercase tracking-wide">{group.department}</span>
                      <Badge variant="outline" className="ml-auto text-xs h-4 px-1">{group.members.length}</Badge>
                    </button>

                    {/* Members */}
                    {isDeptExpanded(group.department) && (
                      <div className="divide-y divide-border/50">
                        {group.members.map(u => (
                          <button
                            key={u.id}
                            className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                              selectedUserId === u.id
                                ? "bg-primary/15 border-l-2 border-primary"
                                : "hover:bg-muted/30 border-l-2 border-transparent"
                            }`}
                            onClick={() => setSelectedUserId(u.id)}
                          >
                            <div className={`h-8 w-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                              selectedUserId === u.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                            }`}>
                              {(u.name ?? "?")[0]?.toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">{u.name ?? u.email}</p>
                              <p className="text-xs text-muted-foreground truncate">
                                {[u.designation, u.email].filter(Boolean).join(" · ")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Badge variant="outline" className="text-xs">{u.rbacRole}</Badge>
                              {selectedUserId === u.id && <CheckCircle className="h-4 w-4 text-primary" />}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Selected user preview */}
          {selectedUser && (
            <div className="flex items-center gap-3 rounded-lg bg-primary/10 border border-primary/20 p-3">
              <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-sm font-bold text-primary-foreground shrink-0">
                {(selectedUser.name ?? "?")[0]?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">{selectedUser.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[selectedUser.designation, selectedUser.department].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setSelectedUserId(null)}>
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {/* Optional message */}
          <div className="space-y-1.5">
            <Label className="text-sm text-foreground">Message (optional)</Label>
            <Textarea
              placeholder="Add a note for the recipient..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="bg-background border-border resize-none h-16 text-sm"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleClose} disabled={sendMutation.isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleSend}
            disabled={!selectedUserId || sendMutation.isPending}
            className="gap-2"
          >
            {sendMutation.isPending ? (
              <><Loader2 className="h-4 w-4 animate-spin" /> Sending...</>
            ) : (
              <><Send className="h-4 w-4" /> Send to {selectedUser?.name ?? "User"}</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
