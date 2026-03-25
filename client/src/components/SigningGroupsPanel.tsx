import { useState, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Plus, Trash2, Search, ChevronDown, ChevronUp, GripVertical,
  Building2, Users, CheckCircle2, AlertCircle, UserPlus, Loader2,
  ArrowUp, ArrowDown,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
export interface SigningGroupSigner {
  id: number;
  fullName: string;
  email: string;
  department: string | null;
  jobTitle: string | null;
  pkiStatus: string;
  order: number; // global signing order (1-based)
}

export interface SigningGroup {
  groupId: string; // uuid-like local id
  department: string;
  signers: SigningGroupSigner[];
  collapsed: boolean;
}

interface Props {
  groups: SigningGroup[];
  onChange: (groups: SigningGroup[]) => void;
  onRefetchStaff?: () => void;
}

// ─── Quick Add Staff Modal ─────────────────────────────────────────────────
function QuickAddModal({
  open,
  onClose,
  onAdded,
  defaultDepartment,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
  defaultDepartment?: string;
}) {
  const [form, setForm] = useState({
    fullName: "", email: "",
    department: defaultDepartment ?? "",
    jobTitle: "",
  });
  const addMutation = trpc.staffPki.quickAddMember.useMutation({
    onSuccess: () => {
      toast.success("Staff member added");
      setForm({ fullName: "", email: "", department: defaultDepartment ?? "", jobTitle: "" });
      onAdded();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="w-4 h-4" /> Add Staff Member
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label>Full Name *</Label>
            <Input placeholder="e.g. Ahmed Al-Rashid" value={form.fullName}
              onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} />
          </div>
          <div>
            <Label>Email *</Label>
            <Input type="email" placeholder="ahmed@company.com" value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <Label>Department</Label>
            <Input placeholder="e.g. Finance" value={form.department}
              onChange={e => setForm(f => ({ ...f, department: e.target.value }))} />
          </div>
          <div>
            <Label>Job Title</Label>
            <Input placeholder="e.g. CFO" value={form.jobTitle}
              onChange={e => setForm(f => ({ ...f, jobTitle: e.target.value }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!form.fullName || !form.email || addMutation.isPending}
            onClick={() => addMutation.mutate(form)}
          >
            {addMutation.isPending
              ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
              : <Plus className="w-4 h-4 mr-2" />}
            Add Staff
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Staff Picker Modal (per group) ──────────────────────────────────────────
function StaffPickerModal({
  open,
  onClose,
  group,
  allStaff,
  onSelect,
  onAddStaff,
}: {
  open: boolean;
  onClose: () => void;
  group: SigningGroup;
  allStaff: any[];
  onSelect: (staff: any[]) => void;
  onAddStaff: () => void;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(
    new Set(group.signers.map(s => s.id))
  );

  const filtered = allStaff.filter(s =>
    !search ||
    s.fullName?.toLowerCase().includes(search.toLowerCase()) ||
    s.department?.toLowerCase().includes(search.toLowerCase()) ||
    s.jobTitle?.toLowerCase().includes(search.toLowerCase())
  );

  const toggle = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = () => {
    const picked = allStaff.filter(s => selected.has(s.id));
    onSelect(picked);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="w-4 h-4" />
            Select Staff — {group.department || "Unnamed Group"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              className="pl-8 h-8 text-sm"
              placeholder="Search by name, department..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
            {filtered.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground text-sm">
                <Users className="w-6 h-6 mx-auto mb-2 opacity-30" />
                <p>No staff found</p>
                <Button size="sm" variant="link" className="text-xs mt-1" onClick={onAddStaff}>
                  Add new staff member
                </Button>
              </div>
            ) : (
              filtered.map(s => {
                const isSelected = selected.has(s.id);
                const isProvisioned = s.pkiStatus === "active";
                return (
                  <div
                    key={s.id}
                    onClick={() => toggle(s.id)}
                    className={`flex items-center gap-3 p-2.5 rounded-lg cursor-pointer border transition-all ${
                      isSelected
                        ? "border-primary bg-primary/10"
                        : "border-transparent hover:border-border hover:bg-muted/30"
                    } ${!isProvisioned ? "opacity-50" : ""}`}
                  >
                    <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      isSelected ? "border-primary bg-primary" : "border-muted-foreground"
                    }`}>
                      {isSelected && <CheckCircle2 className="w-3 h-3 text-primary-foreground" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{s.fullName}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {s.department ?? "—"} · {s.jobTitle ?? "—"}
                      </p>
                    </div>
                    {isProvisioned ? (
                      <Badge variant="outline" className="text-green-400 border-green-500/30 text-[10px] flex-shrink-0">Active</Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground text-[10px] flex-shrink-0">No cert</Badge>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Select all active in this group's department */}
          {filtered.length > 0 && (
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" className="h-7 text-xs flex-1"
                onClick={() => setSelected(new Set(filtered.filter(s => s.pkiStatus === "active").map(s => s.id)))}>
                Select All Active
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs flex-1"
                onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleConfirm} disabled={selected.size === 0}>
            Confirm {selected.size > 0 ? `(${selected.size})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Single Group Card ─────────────────────────────────────────────────────
function GroupCard({
  group,
  index,
  totalGroups,
  globalOrderStart,
  allStaff,
  onUpdate,
  onRemove,
  onMoveUp,
  onMoveDown,
  onRefetchStaff,
}: {
  group: SigningGroup;
  index: number;
  totalGroups: number;
  globalOrderStart: number;
  allStaff: any[];
  onUpdate: (g: SigningGroup) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRefetchStaff: () => void;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const handleSelectStaff = (picked: any[]) => {
    // Merge: keep existing signers that are still selected, add new ones
    const existingMap = new Map(group.signers.map(s => [s.id, s]));
    const newSigners: SigningGroupSigner[] = picked.map((s, i) => ({
      id: s.id,
      fullName: s.fullName,
      email: s.email,
      department: s.department,
      jobTitle: s.jobTitle,
      pkiStatus: s.pkiStatus,
      order: globalOrderStart + i,
    }));
    onUpdate({ ...group, signers: newSigners });
  };

  const removeSigner = (id: number) => {
    onUpdate({ ...group, signers: group.signers.filter(s => s.id !== id) });
  };

  const moveSignerUp = (i: number) => {
    if (i === 0) return;
    const s = [...group.signers];
    [s[i - 1], s[i]] = [s[i], s[i - 1]];
    onUpdate({ ...group, signers: s });
  };

  const moveSignerDown = (i: number) => {
    if (i === group.signers.length - 1) return;
    const s = [...group.signers];
    [s[i], s[i + 1]] = [s[i + 1], s[i]];
    onUpdate({ ...group, signers: s });
  };

  return (
    <div className="border rounded-xl overflow-hidden bg-card">
      {/* Group Header */}
      <div className="flex items-center gap-2 px-3 py-2.5 bg-muted/30 border-b">
        {/* Drag handle (visual only) */}
        <GripVertical className="w-4 h-4 text-muted-foreground/50 flex-shrink-0" />

        {/* Department input */}
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <Building2 className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
          <Input
            className="h-7 text-sm border-0 bg-transparent p-0 focus-visible:ring-0 font-medium"
            placeholder="Department name..."
            value={group.department}
            onChange={e => onUpdate({ ...group, department: e.target.value })}
          />
        </div>

        {/* Signer count badge */}
        <Badge variant="outline" className="text-xs flex-shrink-0">
          {group.signers.length} signer{group.signers.length !== 1 ? "s" : ""}
        </Badge>

        {/* Move up/down */}
        <div className="flex gap-0.5">
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" disabled={index === 0} onClick={onMoveUp}>
            <ArrowUp className="w-3 h-3" />
          </Button>
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" disabled={index === totalGroups - 1} onClick={onMoveDown}>
            <ArrowDown className="w-3 h-3" />
          </Button>
        </div>

        {/* Collapse toggle */}
        <Button size="sm" variant="ghost" className="h-6 w-6 p-0"
          onClick={() => onUpdate({ ...group, collapsed: !group.collapsed })}>
          {group.collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
        </Button>

        {/* Remove group */}
        <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-destructive hover:text-destructive"
          onClick={onRemove}>
          <Trash2 className="w-3 h-3" />
        </Button>
      </div>

      {/* Group Body */}
      {!group.collapsed && (
        <div className="p-3 space-y-2">
          {/* Signer list */}
          {group.signers.length === 0 ? (
            <div className="text-center py-4 text-muted-foreground text-xs">
              <Users className="w-5 h-5 mx-auto mb-1 opacity-30" />
              No signers added yet
            </div>
          ) : (
            <div className="space-y-1.5">
              {group.signers.map((signer, i) => (
                <div key={signer.id}
                  className="flex items-center gap-2 p-2 rounded-lg bg-muted/20 border border-border/50">
                  {/* Global order badge */}
                  <div className="w-6 h-6 rounded-full bg-primary/20 text-primary text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                    {globalOrderStart + i}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{signer.fullName}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {signer.jobTitle ?? signer.department ?? "—"}
                    </p>
                  </div>
                  {signer.pkiStatus === "active" ? (
                    <Badge variant="outline" className="text-green-400 border-green-500/30 text-[10px] flex-shrink-0">Active</Badge>
                  ) : (
                    <Badge variant="outline" className="text-yellow-400 border-yellow-500/30 text-[10px] flex-shrink-0">
                      <AlertCircle className="w-2.5 h-2.5 mr-0.5" />No cert
                    </Badge>
                  )}
                  {/* Reorder within group */}
                  <div className="flex gap-0.5">
                    <Button size="sm" variant="ghost" className="h-5 w-5 p-0" disabled={i === 0}
                      onClick={() => moveSignerUp(i)}>
                      <ArrowUp className="w-2.5 h-2.5" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-5 w-5 p-0"
                      disabled={i === group.signers.length - 1}
                      onClick={() => moveSignerDown(i)}>
                      <ArrowDown className="w-2.5 h-2.5" />
                    </Button>
                  </div>
                  <Button size="sm" variant="ghost" className="h-5 w-5 p-0 text-destructive hover:text-destructive"
                    onClick={() => removeSigner(signer.id)}>
                    <Trash2 className="w-2.5 h-2.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant="outline" className="h-7 text-xs flex-1 gap-1"
              onClick={() => setShowPicker(true)}>
              <Users className="w-3 h-3" /> Select Staff
            </Button>
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
              onClick={() => setShowAddModal(true)}>
              <UserPlus className="w-3 h-3" /> Add New
            </Button>
          </div>
        </div>
      )}

      {/* Modals */}
      <StaffPickerModal
        open={showPicker}
        onClose={() => setShowPicker(false)}
        group={group}
        allStaff={allStaff}
        onSelect={handleSelectStaff}
        onAddStaff={() => { setShowPicker(false); setShowAddModal(true); }}
      />
      <QuickAddModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        onAdded={() => { onRefetchStaff(); setShowPicker(true); }}
        defaultDepartment={group.department}
      />
    </div>
  );
}

// ─── Signing Groups Panel (main export) ──────────────────────────────────────
export function SigningGroupsPanel({ groups, onChange, onRefetchStaff }: Props) {
  const [staffSearch, setStaffSearch] = useState("");

  const { data: staffData, refetch: refetchStaff } = trpc.staffPki.list.useQuery({
    page: 1, limit: 500, search: staffSearch,
  });
  const allStaff = staffData?.items ?? [];

  const handleRefetch = useCallback(() => {
    refetchStaff();
    onRefetchStaff?.();
  }, [refetchStaff, onRefetchStaff]);

  const addGroup = () => {
    const newGroup: SigningGroup = {
      groupId: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      department: "",
      signers: [],
      collapsed: false,
    };
    onChange([...groups, newGroup]);
  };

  const updateGroup = (idx: number, g: SigningGroup) => {
    const next = [...groups];
    next[idx] = g;
    onChange(next);
  };

  const removeGroup = (idx: number) => {
    onChange(groups.filter((_, i) => i !== idx));
  };

  const moveGroup = (idx: number, dir: -1 | 1) => {
    const next = [...groups];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  // Compute global order start for each group
  const groupOrderStarts: number[] = [];
  let counter = 1;
  for (const g of groups) {
    groupOrderStarts.push(counter);
    counter += g.signers.length;
  }

  const totalSigners = groups.reduce((sum, g) => sum + g.signers.length, 0);
  const activeSigners = groups.reduce(
    (sum, g) => sum + g.signers.filter(s => s.pkiStatus === "active").length,
    0
  );

  return (
    <div className="space-y-3">
      {/* Summary bar */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {groups.length} group{groups.length !== 1 ? "s" : ""} ·{" "}
          <span className="text-foreground font-medium">{totalSigners} signer{totalSigners !== 1 ? "s" : ""}</span>
          {activeSigners < totalSigners && (
            <span className="text-yellow-400 ml-1">
              ({totalSigners - activeSigners} without cert)
            </span>
          )}
        </span>
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={addGroup}>
          <Plus className="w-3 h-3" /> Add Signing Group
        </Button>
      </div>

      {/* Group cards */}
      {groups.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground border-2 border-dashed rounded-xl">
          <Building2 className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm font-medium">No signing groups yet</p>
          <p className="text-xs mt-1 mb-3">Create groups to organise signers by department</p>
          <Button size="sm" variant="outline" className="gap-1" onClick={addGroup}>
            <Plus className="w-3 h-3" /> Add First Group
          </Button>
        </div>
      ) : (
        <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
          {groups.map((group, idx) => (
            <GroupCard
              key={group.groupId}
              group={group}
              index={idx}
              totalGroups={groups.length}
              globalOrderStart={groupOrderStarts[idx]}
              allStaff={allStaff}
              onUpdate={g => updateGroup(idx, g)}
              onRemove={() => removeGroup(idx)}
              onMoveUp={() => moveGroup(idx, -1)}
              onMoveDown={() => moveGroup(idx, 1)}
              onRefetchStaff={handleRefetch}
            />
          ))}
        </div>
      )}

      {/* Global signing order preview */}
      {totalSigners > 0 && (
        <div className="p-3 rounded-lg border border-primary/20 bg-primary/5 text-xs">
          <p className="font-medium text-primary mb-1.5">Global Signing Order</p>
          <div className="flex flex-wrap gap-1.5">
            {groups.flatMap((g, gi) =>
              g.signers.map((s, si) => (
                <div key={`${gi}-${si}`}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-background border border-border">
                  <span className="text-primary font-bold">{groupOrderStarts[gi] + si}</span>
                  <span className="text-muted-foreground">→</span>
                  <span className="truncate max-w-[80px]">{s.fullName.split(" ")[0]}</span>
                  {g.department && (
                    <span className="text-muted-foreground/60">({g.department})</span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Helper: flatten groups to ordered staffMemberIds[] ──────────────────────
export function flattenGroupsToIds(groups: SigningGroup[]): number[] {
  return groups.flatMap(g => g.signers.map(s => s.id));
}

// ─── Helper: convert groups to signingGroups payload ─────────────────────────
export function groupsToPayload(groups: SigningGroup[]) {
  let order = 1;
  return groups.map(g => ({
    department: g.department,
    signers: g.signers.map(s => ({
      staffMemberId: s.id,
      name: s.fullName,
      email: s.email,
      role: s.jobTitle ?? undefined,
      order: order++,
    })),
  }));
}
