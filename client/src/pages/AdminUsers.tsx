import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Users, Loader2, ShieldCheck, User, UserPlus, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";

const PERMISSION_MODULES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "sign", label: "Sign Document" },
  { id: "validate", label: "Validate Signature" },
  { id: "history", label: "Document History" },
  { id: "certificates", label: "Certificates" },
  { id: "keys", label: "Key Generator" },
  { id: "key-vault", label: "Key Vault" },
  { id: "staff-pki", label: "Staff PKI Management" },
  { id: "advanced-signing", label: "Advanced Signing" },
  { id: "bulk-signing", label: "Bulk Signing" },
  { id: "csr", label: "CSR Wizard" },
  { id: "internal-ca", label: "Internal CA" },
  { id: "audit", label: "Audit Logs" },
  { id: "compliance", label: "Compliance Reports" },
  { id: "api-keys", label: "API Keys" },
  { id: "webhooks", label: "Webhooks" },
];

export default function AdminUsers() {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const { data: users, isLoading } = trpc.admin.users.useQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newDesignation, setNewDesignation] = useState("");
  const [newDepartment, setNewDepartment] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newEmployeeId, setNewEmployeeId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRoleLabel, setNewRoleLabel] = useState<"Super Admin" | "Admin" | "Signer" | "Auditor" | "Viewer">("Signer");
  const [permissions, setPermissions] = useState<string[]>(PERMISSION_MODULES.map(p => p.id));
  const [resetOpen, setResetOpen] = useState(false);
  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetUserName, setResetUserName] = useState<string>("");
  const [resetPassword, setResetPassword] = useState("");

  const promoteToAdmin = trpc.admin.updateUserRole.useMutation({
    onSuccess: () => {
      utils.admin.users.invalidate();
      toast.success("User role updated.");
    },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const createUser = trpc.admin.createUser.useMutation({
    onSuccess: () => {
      setNewName("");
      setNewEmail("");
      setNewDesignation("");
      setNewDepartment("");
      setNewRoleName("");
      setNewEmployeeId("");
      setNewPassword("");
      setNewRoleLabel("Signer");
      setPermissions(PERMISSION_MODULES.map(p => p.id));
      setDialogOpen(false);
      utils.admin.users.invalidate();
      toast.success("User created.");
    },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const resetPasswordMutation = trpc.admin.resetUserPassword.useMutation({
    onSuccess: () => {
      setResetOpen(false);
      setResetUserId(null);
      setResetUserName("");
      setResetPassword("");
      toast.success("Password updated.");
    },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  const accessRole: "super_admin" | "admin" | "user" =
    newRoleLabel === "Super Admin" ? "super_admin" : newRoleLabel === "Admin" ? "admin" : "user";

  const togglePermission = (id: string) => {
    setPermissions((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const stats = {
    admins: users?.filter(u => u.role === "admin" || u.role === "super_admin").length ?? 0,
    signers: users?.filter(u => (u.roleName ?? "").toLowerCase() === "signer").length ?? 0,
    auditors: users?.filter(u => (u.roleName ?? "").toLowerCase() === "auditor").length ?? 0,
    viewers: users?.filter(u => (u.roleName ?? "").toLowerCase() === "viewer").length ?? 0,
  };

  const filteredUsers = (users ?? []).filter((u) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return [
      u.name,
      u.email,
      u.employeeId,
      u.designation,
      u.department,
      u.roleName,
    ].some((v) => (v ?? "").toLowerCase().includes(q));
  });

  return (
    <AppLayout title="User Management">
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-100">User Management</h1>
            <p className="text-xs text-slate-400">Create and manage user accounts and role-based access control.</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-muted-foreground border-border bg-card px-3 py-1.5">
              {users?.length ?? 0} users
            </Badge>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-2" /> Create User
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Card className="bg-slate-900 border-slate-800">
            <CardContent className="p-4">
              <p className="text-xs text-slate-400">Admins</p>
              <p className="text-lg font-semibold text-slate-100">{stats.admins}</p>
            </CardContent>
          </Card>
          <Card className="bg-slate-900 border-slate-800">
            <CardContent className="p-4">
              <p className="text-xs text-slate-400">Signers</p>
              <p className="text-lg font-semibold text-slate-100">{stats.signers}</p>
            </CardContent>
          </Card>
          <Card className="bg-slate-900 border-slate-800">
            <CardContent className="p-4">
              <p className="text-xs text-slate-400">Auditors</p>
              <p className="text-lg font-semibold text-slate-100">{stats.auditors}</p>
            </CardContent>
          </Card>
          <Card className="bg-slate-900 border-slate-800">
            <CardContent className="p-4">
              <p className="text-xs text-slate-400">Viewers</p>
              <p className="text-lg font-semibold text-slate-100">{stats.viewers}</p>
            </CardContent>
          </Card>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-3xl">
            <DialogHeader>
              <DialogTitle className="text-white flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-blue-400" />
                Create New User
              </DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400">Full Name *</label>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Email Address *</label>
                <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Designation *</label>
                <Input value={newDesignation} onChange={(e) => setNewDesignation(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Department *</label>
                <Input value={newDepartment} onChange={(e) => setNewDepartment(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Employee ID *</label>
                <Input value={newEmployeeId} onChange={(e) => setNewEmployeeId(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Role Name *</label>
                <Input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Password *</label>
                <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1 bg-slate-800 border-slate-700 text-slate-100" placeholder="Min 8 characters" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Role *</label>
                <Select value={newRoleLabel} onValueChange={(v) => setNewRoleLabel(v as typeof newRoleLabel)}>
                  <SelectTrigger className="mt-1 bg-slate-800 border-slate-700 text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Super Admin">Super Admin</SelectItem>
                    <SelectItem value="Admin">Admin</SelectItem>
                    <SelectItem value="Signer">Signer</SelectItem>
                    <SelectItem value="Auditor">Auditor</SelectItem>
                    <SelectItem value="Viewer">Viewer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">Module Access Permissions</p>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    className="text-blue-400 hover:text-blue-300"
                    onClick={() => setPermissions(PERMISSION_MODULES.map(p => p.id))}
                  >
                    Select All
                  </button>
                  <span className="text-slate-600">|</span>
                  <button
                    type="button"
                    className="text-slate-400 hover:text-slate-200"
                    onClick={() => setPermissions([])}
                  >
                    Clear All
                  </button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto border border-slate-800 rounded-lg p-3 bg-slate-800/30">
                {PERMISSION_MODULES.map((mod) => (
                  <label key={mod.id} className="flex items-center gap-2 text-xs text-slate-300">
                    <Checkbox
                      checked={permissions.includes(mod.id)}
                      onCheckedChange={() => togglePermission(mod.id)}
                    />
                    {mod.label}
                  </label>
                ))}
              </div>
            </div>

            <DialogFooter className="mt-4 flex items-center justify-end gap-2">
              <Button variant="ghost" className="text-slate-400" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                className="bg-blue-600 hover:bg-blue-700"
                disabled={
                  createUser.isPending ||
                  !newName.trim() ||
                  !newEmail.trim() ||
                  !newEmployeeId.trim() ||
                  !newDesignation.trim() ||
                  !newDepartment.trim() ||
                  !newRoleName.trim() ||
                  !newPassword.trim()
                }
                onClick={() => {
                  createUser.mutate({
                    name: newName.trim(),
                    email: newEmail.trim(),
                    employeeId: newEmployeeId.trim(),
                    designation: newDesignation.trim(),
                    department: newDepartment.trim(),
                    roleName: newRoleName.trim(),
                    permissions,
                    password: newPassword,
                    role: accessRole,
                  });
                }}
              >
                {createUser.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create User"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={resetOpen} onOpenChange={setResetOpen}>
          <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-md">
            <DialogHeader>
              <DialogTitle className="text-white">Reset Password</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="text-xs text-slate-400">User: {resetUserName}</div>
              <Input
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="bg-slate-800 border-slate-700 text-slate-100"
              />
            </div>
            <DialogFooter className="mt-4 flex items-center justify-end gap-2">
              <Button variant="ghost" className="text-slate-400" onClick={() => setResetOpen(false)}>
                Cancel
              </Button>
              <Button
                className="bg-blue-600 hover:bg-blue-700"
                disabled={!resetUserId || resetPassword.trim().length < 8 || resetPasswordMutation.isPending}
                onClick={() => {
                  if (!resetUserId) return;
                  resetPasswordMutation.mutate({ userId: resetUserId, password: resetPassword });
                }}
              >
                {resetPasswordMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update Password"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Card className="border-border">
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 text-blue-500 animate-spin" />
              </div>
            ) : !users || users.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <Users className="h-10 w-10 mb-3 opacity-30" />
                <p className="text-sm">No users found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="p-3 border-b border-slate-100 bg-slate-50">
                  <div className="relative max-w-sm">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search users..."
                      className="pl-9 bg-white border-slate-200"
                    />
                  </div>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">User</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Email</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Employee ID</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Designation</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Department</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden xl:table-cell">Role Name</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Role</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Joined</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="bg-blue-100 rounded-full p-1.5">
                              <User className="h-3.5 w-3.5 text-blue-600" />
                            </div>
                            <span className="text-sm font-medium text-slate-800">{u.name ?? "Unknown"}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden sm:table-cell">{u.email ?? "-"}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden md:table-cell">{u.employeeId ?? "-"}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden lg:table-cell">{u.designation ?? "-"}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden lg:table-cell">{u.department ?? "-"}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden xl:table-cell">{u.roleName ?? "-"}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className={u.role === "admin" || u.role === "super_admin"
                            ? "bg-purple-50 text-purple-700 border-purple-200 text-xs"
                            : "bg-slate-50 text-muted-foreground border-border text-xs"}>
                            {u.role === "super_admin"
                              ? <><ShieldCheck className="h-3 w-3 mr-1" />Super Admin</>
                              : u.role === "admin"
                                ? <><ShieldCheck className="h-3 w-3 mr-1" />Admin</>
                                : (u.roleName ?? "User")}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400 hidden md:table-cell">
                          {format(new Date(u.createdAt), "MMM d, yyyy")}
                        </td>
                        <td className="px-4 py-3 space-x-2">
                          {u.role === "user" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-xs h-7 border-purple-200 text-purple-700 hover:bg-purple-50"
                              disabled={promoteToAdmin.isPending}
                              onClick={() => {
                                if (confirm(`Promote ${u.name ?? "this user"} to Admin?`)) {
                                  promoteToAdmin.mutate({ userId: u.id, role: "admin" as const });
                                }
                              }}
                            >
                              Make Admin
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-xs h-7 border-border text-muted-foreground hover:bg-slate-50"
                              disabled={promoteToAdmin.isPending}
                              onClick={() => {
                                if (confirm(`Demote ${u.name ?? "this user"} to regular User?`)) {
                                  promoteToAdmin.mutate({ userId: u.id, role: "user" as const });
                                }
                              }}
                            >
                              Remove Admin
                            </Button>
                          )}
                          {user?.role === "super_admin" && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-xs h-7 border-blue-200 text-blue-700 hover:bg-blue-50"
                              onClick={() => {
                                setResetUserId(u.id);
                                setResetUserName(u.name ?? u.email ?? "User");
                                setResetPassword("");
                                setResetOpen(true);
                              }}
                            >
                              Reset Password
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
