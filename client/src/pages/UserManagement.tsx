import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Loader2, Shield, Trash2, User, Users } from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [, navigate] = useLocation();

  if (currentUser?.role !== "admin") {
    return (
      <DashboardLayout>
        <div className="p-6 text-center py-20">
          <Shield className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-foreground font-semibold">Access Denied</p>
          <p className="text-sm text-muted-foreground mt-1">Admin access required</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate("/dashboard")}>
            Go to Dashboard
          </Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <UserManagementContent currentUserId={currentUser.id} />
    </DashboardLayout>
  );
}

function UserManagementContent({ currentUserId }: { currentUserId: number }) {
  const utils = trpc.useUtils();

  const { data: users, isLoading } = trpc.users.list.useQuery({ limit: 100 });

  const updateRoleMutation = trpc.users.updateRole.useMutation({
    onSuccess: () => {
      toast.success("User role updated");
      utils.users.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = trpc.users.delete.useMutation({
    onSuccess: () => {
      toast.success("User deleted");
      utils.users.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleDelete = (id: number, name: string | null) => {
    if (id === currentUserId) {
      toast.error("You cannot delete your own account");
      return;
    }
    if (confirm(`Delete user "${name ?? "Unknown"}"? This action cannot be undone.`)) {
      deleteMutation.mutate({ id });
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Users className="h-6 w-6 text-primary" />
          User Management
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Manage user accounts and role assignments
        </p>
      </div>

      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <User className="h-4 w-4 text-primary" />
            All Users ({users?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mx-auto" />
            </div>
          ) : !users || users.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground font-medium">No users found</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {/* Header */}
              <div className="grid grid-cols-12 gap-4 px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                <div className="col-span-4">User</div>
                <div className="col-span-3">Email</div>
                <div className="col-span-2">Role</div>
                <div className="col-span-2">Login Method</div>
                <div className="col-span-1">Actions</div>
              </div>

              {users.map((u) => (
                <div key={u.id} className="grid grid-cols-12 gap-4 px-4 py-3.5 items-center hover:bg-muted/30 transition-colors">
                  <div className="col-span-4 flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-bold text-primary">
                        {u.name?.charAt(0).toUpperCase() ?? "U"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-foreground truncate">{u.name ?? "Unknown"}</p>
                        {u.id === currentUserId && (
                          <Badge variant="secondary" className="text-xs flex-shrink-0">You</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  <div className="col-span-3 min-w-0">
                    <p className="text-xs text-muted-foreground truncate">{u.email ?? "—"}</p>
                  </div>

                  <div className="col-span-2">
                    <Select
                      value={u.role}
                      onValueChange={(role) =>
                        updateRoleMutation.mutate({ id: u.id, role: role as "user" | "admin" })
                      }
                      disabled={u.id === currentUserId || updateRoleMutation.isPending}
                    >
                      <SelectTrigger className="w-24 h-7 text-xs bg-card border-border">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="user">user</SelectItem>
                        <SelectItem value="admin">admin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground">{u.loginMethod ?? "—"}</p>
                  </div>

                  <div className="col-span-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-red-400"
                      onClick={() => handleDelete(u.id, u.name)}
                      disabled={u.id === currentUserId || deleteMutation.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
