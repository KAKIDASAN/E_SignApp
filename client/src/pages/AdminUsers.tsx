/**
 * AdminUsers — RBAC User Management
 * Only accessible to Admin role.
 * Admins can: create users (name, email, password, designation, role, permissions),
 * edit, reset password, and delete users.
 */
import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Users, Loader2, Plus, Pencil, Trash2, KeyRound,
  UserCheck, Eye, EyeOff, Search, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useState, useMemo } from "react";
import { PERMISSION_LABELS, ROLE_DEFAULT_PERMISSIONS, ALL_PERMISSIONS } from "@/lib/permissions";

// ── Helpers ───────────────────────────────────────────────────────────────────
const ROLE_OPTIONS = [
  { value: "admin",   label: "Admin",   color: "bg-amber-900/50 text-amber-300 border-amber-700" },
  { value: "signer",  label: "Signer",  color: "bg-blue-900/50 text-blue-300 border-blue-700" },
  { value: "auditor", label: "Auditor", color: "bg-purple-900/50 text-purple-300 border-purple-700" },
  { value: "viewer",  label: "Viewer",  color: "bg-slate-800/50 text-slate-400 border-slate-600" },
];

function roleBadge(role: string) {
  const r = ROLE_OPTIONS.find(o => o.value === role) ?? ROLE_OPTIONS[3];
  return <Badge className={`text-[10px] border px-1.5 ${r.color}`}>{r.label}</Badge>;
}

// ── Permission Selector ───────────────────────────────────────────────────────
function PermissionSelector({
  selected, onChange,
}: { selected: string[]; onChange: (v: string[]) => void }) {
  const toggle = (p: string) =>
    onChange(selected.includes(p) ? selected.filter(x => x !== p) : [...selected, p]);

  return (
    <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
      {ALL_PERMISSIONS.map(p => (
        <label key={p} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white">
          <Checkbox
            checked={selected.includes(p)}
            onCheckedChange={() => toggle(p)}
            className="h-3.5 w-3.5"
          />
          {PERMISSION_LABELS[p] ?? p}
        </label>
      ))}
    </div>
  );
}

// ── User Form Data ────────────────────────────────────────────────────────────
interface UserFormData {
  name: string;
  email: string;
  password: string;
  designation: string;
  department: string;
  rbacRole: "admin" | "signer" | "auditor" | "viewer";
  permissions: string[];
}

interface UserRecord {
  id: number;
  name: string | null;
  email: string | null;
  designation?: string | null;
  department?: string | null;
  rbacRole?: string | null;
  permissions?: string[] | null;
  isLocalAuth?: boolean;
  role?: string;
  createdAt?: Date | string;
}

// ── Create / Edit Dialog ──────────────────────────────────────────────────────
function UserFormDialog({
  open, onClose, editUser,
}: {
  open: boolean;
  onClose: () => void;
  editUser?: UserRecord;
}) {
  const utils = trpc.useUtils();
  const isEdit = !!editUser;

  const [form, setForm] = useState<UserFormData>(() => ({
    name: editUser?.name ?? "",
    email: editUser?.email ?? "",
    password: "",
    designation: editUser?.designation ?? "",
    department: editUser?.department ?? "",
    rbacRole: (editUser?.rbacRole as any) ?? "viewer",
    permissions: editUser?.permissions ?? ROLE_DEFAULT_PERMISSIONS["viewer"],
  }));
  const [showPw, setShowPw] = useState(false);

  const createMut = trpc.admin.createUser.useMutation({
    onSuccess: () => {
      utils.admin.listUsers.invalidate();
      utils.admin.users.invalidate();
      toast.success("User created successfully");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const updateMut = trpc.admin.updateUser.useMutation({
    onSuccess: () => {
      utils.admin.listUsers.invalidate();
      utils.admin.users.invalidate();
      toast.success("User updated");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleRoleChange = (role: string) => {
    setForm(f => ({
      ...f,
      rbacRole: role as any,
      permissions: role === "admin" ? ["*"] : ROLE_DEFAULT_PERMISSIONS[role] ?? [],
    }));
  };

  const handleSubmit = () => {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    if (!form.email.trim()) { toast.error("Email is required"); return; }
    if (!isEdit && form.password.length < 8) { toast.error("Password must be at least 8 characters"); return; }

    if (isEdit) {
      updateMut.mutate({
        id: editUser!.id,
        name: form.name,
        designation: form.designation || undefined,
        department: form.department || undefined,
        rbacRole: form.rbacRole,
        permissions: form.permissions,
        newPassword: form.password.length >= 8 ? form.password : undefined,
      });
    } else {
      createMut.mutate({
        name: form.name,
        email: form.email,
        password: form.password,
        designation: form.designation || undefined,
        department: form.department || undefined,
        rbacRole: form.rbacRole,
        permissions: form.permissions,
      });
    }
  };

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-2xl bg-slate-900 border-slate-700 text-slate-100 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-blue-400" />
            {isEdit ? "Edit User" : "Create New User"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4 py-2">
          {/* Name */}
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Full Name *</Label>
            <Input
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Shahul Hameed"
              className="bg-slate-800 border-slate-700 text-slate-100"
            />
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Email Address *</Label>
            <Input
              type="email"
              value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              placeholder="user@company.com"
              disabled={isEdit}
              className="bg-slate-800 border-slate-700 text-slate-100 disabled:opacity-50"
            />
          </div>

          {/* Designation */}
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Designation</Label>
            <Input
              value={form.designation}
              onChange={e => setForm(f => ({ ...f, designation: e.target.value }))}
              placeholder="e.g. Senior Manager"
              className="bg-slate-800 border-slate-700 text-slate-100"
            />
          </div>

          {/* Department */}
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Department</Label>
            <Input
              value={form.department}
              onChange={e => setForm(f => ({ ...f, department: e.target.value }))}
              placeholder="e.g. Legal"
              className="bg-slate-800 border-slate-700 text-slate-100"
            />
          </div>

          {/* Password */}
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">
              {isEdit ? "New Password (leave blank to keep)" : "Password *"}
            </Label>
            <div className="relative">
              <Input
                type={showPw ? "text" : "password"}
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                placeholder={isEdit ? "Leave blank to keep current" : "Min 8 characters"}
                className="bg-slate-800 border-slate-700 text-slate-100 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPw(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Role */}
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-400">Role *</Label>
            <Select value={form.rbacRole} onValueChange={handleRoleChange}>
              <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
                {ROLE_OPTIONS.map(r => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Permissions */}
        <div className="space-y-2 pt-2 border-t border-slate-700">
          <div className="flex items-center justify-between">
            <Label className="text-xs text-slate-400 font-semibold uppercase tracking-wide">
              Module Access Permissions
            </Label>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs text-slate-400 hover:text-white"
                onClick={() => setForm(f => ({ ...f, permissions: [...ALL_PERMISSIONS] }))}
              >
                Select All
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs text-slate-400 hover:text-white"
                onClick={() => setForm(f => ({ ...f, permissions: [] }))}
              >
                Clear All
              </Button>
            </div>
          </div>
          {form.rbacRole === "admin" ? (
            <p className="text-xs text-amber-400 bg-amber-950/30 border border-amber-800/50 rounded px-3 py-2">
              Admin role has access to all modules by default.
            </p>
          ) : (
            <PermissionSelector
              selected={form.permissions}
              onChange={perms => setForm(f => ({ ...f, permissions: perms }))}
            />
          )}
        </div>

        <DialogFooter className="pt-4 border-t border-slate-700">
          <Button variant="ghost" onClick={onClose} disabled={isPending} className="text-slate-400">
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isPending} className="bg-blue-600 hover:bg-blue-700">
            {isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {isEdit ? "Save Changes" : "Create User"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Reset Password Dialog ─────────────────────────────────────────────────────
function ResetPasswordDialog({
  open, onClose, userId,
}: { open: boolean; onClose: () => void; userId: number }) {
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const resetMut = trpc.admin.resetPassword.useMutation({
    onSuccess: () => { toast.success("Password reset successfully"); onClose(); setPw(""); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-sm bg-slate-900 border-slate-700 text-slate-100">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-amber-400" />
            Reset Password
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-1.5 py-2">
          <Label className="text-xs text-slate-400">New Password (min 8 characters)</Label>
          <div className="relative">
            <Input
              type={showPw ? "text" : "password"}
              value={pw}
              onChange={e => setPw(e.target.value)}
              placeholder="Enter new password"
              className="bg-slate-800 border-slate-700 text-slate-100 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPw(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} className="text-slate-400">Cancel</Button>
          <Button
            onClick={() => pw.length >= 8
              ? resetMut.mutate({ id: userId, newPassword: pw })
              : toast.error("Password must be at least 8 characters")}
            disabled={resetMut.isPending}
            className="bg-amber-600 hover:bg-amber-700"
          >
            {resetMut.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Reset Password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AdminUsers() {
  const utils = trpc.useUtils();
  const { data: users, isLoading, refetch } = trpc.admin.listUsers.useQuery();
  const deleteMut = trpc.admin.deleteUser.useMutation({
    onSuccess: () => {
      utils.admin.listUsers.invalidate();
      utils.admin.users.invalidate();
      toast.success("User deleted");
    },
    onError: (e) => toast.error(e.message),
  });

  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [resetPwUserId, setResetPwUserId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = search.toLowerCase();
    return users.filter(u =>
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      (u as any).designation?.toLowerCase().includes(q) ||
      (u as any).rbacRole?.toLowerCase().includes(q)
    );
  }, [users, search]);

  return (
    <AppLayout title="User Management">
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-100">User Management</h2>
            <p className="text-sm text-slate-400 mt-0.5">
              Create and manage user accounts with role-based access control.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="text-slate-400 hover:text-white"
              onClick={() => refetch()}
              title="Refresh"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button
              onClick={() => setCreateOpen(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
            >
              <Plus className="h-4 w-4" />
              Create User
            </Button>
          </div>
        </div>

        {/* Role Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {ROLE_OPTIONS.map(r => {
            const count = users?.filter(u => (u as any).rbacRole === r.value).length ?? 0;
            return (
              <Card key={r.value} className="bg-slate-900 border-slate-700">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500 mb-1">{r.label}s</p>
                  <p className="text-2xl font-bold text-slate-100">{count}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Search + Table */}
        <Card className="bg-slate-900 border-slate-700">
          <CardHeader className="pb-3 border-b border-slate-700 pt-4">
            <div className="flex items-center gap-3">
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search users…"
                  className="pl-9 bg-slate-800 border-slate-700 text-slate-100 h-8 text-sm"
                />
              </div>
              <Badge variant="outline" className="text-slate-400 border-slate-600 px-3">
                {filtered.length} / {users?.length ?? 0} users
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 text-blue-500 animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <Users className="h-10 w-10 mb-3 opacity-30" />
                <p className="text-sm">{search ? "No users match your search" : "No users found"}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-700 bg-slate-800/50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">User</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Designation</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Role</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Permissions</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Auth</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(user => {
                      const u = user as UserRecord;
                      const perms = u.permissions as string[] | null;
                      const permLabel = perms?.includes("*") ? "All modules" : `${perms?.length ?? 0} modules`;
                      return (
                        <tr key={u.id} className="border-b border-slate-800 hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-full bg-blue-900 flex items-center justify-center text-xs font-bold text-blue-300 flex-shrink-0">
                                {u.name?.slice(0, 2).toUpperCase() ?? "U"}
                              </div>
                              <div>
                                <p className="font-medium text-slate-200">{u.name ?? "—"}</p>
                                <p className="text-xs text-slate-500">{u.email ?? "—"}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-300 text-xs">{u.designation ?? <span className="text-slate-600">—</span>}</p>
                            {u.department && <p className="text-slate-500 text-[10px]">{u.department}</p>}
                          </td>
                          <td className="px-4 py-3">
                            {roleBadge(u.rbacRole ?? "viewer")}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className="text-[10px] border-slate-600 text-slate-400">
                              {permLabel}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className={`text-[10px] border ${u.isLocalAuth ? "border-green-700 text-green-400" : "border-slate-600 text-slate-500"}`}>
                              {u.isLocalAuth ? "Local" : "OAuth"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-slate-500 hover:text-blue-400"
                                onClick={() => setEditUser(u)}
                                title="Edit user"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              {u.isLocalAuth && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-slate-500 hover:text-amber-400"
                                  onClick={() => setResetPwUserId(u.id)}
                                  title="Reset password"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-slate-500 hover:text-red-400"
                                onClick={() => setDeleteId(u.id)}
                                title="Delete user"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Create Dialog */}
      <UserFormDialog open={createOpen} onClose={() => setCreateOpen(false)} />

      {/* Edit Dialog */}
      {editUser && (
        <UserFormDialog open={!!editUser} onClose={() => setEditUser(null)} editUser={editUser} />
      )}

      {/* Reset Password Dialog */}
      {resetPwUserId !== null && (
        <ResetPasswordDialog open={true} onClose={() => setResetPwUserId(null)} userId={resetPwUserId} />
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={deleteId !== null} onOpenChange={v => !v && setDeleteId(null)}>
        <AlertDialogContent className="bg-slate-900 border-slate-700 text-slate-100">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete User</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              This action cannot be undone. The user will lose all access immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={() => deleteId !== null && deleteMut.mutate({ id: deleteId })}
            >
              {deleteMut.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
