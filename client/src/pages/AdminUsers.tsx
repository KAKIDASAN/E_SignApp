import AppLayout from "@/components/AppLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Users, Loader2, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

export default function AdminUsers() {
  const utils = trpc.useUtils();
  const { data: users, isLoading } = trpc.admin.users.useQuery();

  const promoteToAdmin = trpc.admin.updateUserRole.useMutation({
    onSuccess: () => {
      utils.admin.users.invalidate();
      toast.success("User role updated.");
    },
    onError: (err) => toast.error(`Failed: ${err.message}`),
  });

  return (
    <AppLayout title="User Management">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">
            Manage user accounts and role-based access control for the signature validation platform.
          </p>
          <Badge variant="outline" className="text-muted-foreground border-border bg-card px-3 py-1.5">
            {users?.length ?? 0} users
          </Badge>
        </div>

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
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">User</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Email</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Role</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Joined</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="bg-blue-100 rounded-full p-1.5">
                              <User className="h-3.5 w-3.5 text-blue-600" />
                            </div>
                            <span className="text-sm font-medium text-slate-800">{u.name ?? "Unknown"}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 hidden sm:table-cell">{u.email ?? "—"}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className={u.role === "admin"
                            ? "bg-purple-50 text-purple-700 border-purple-200 text-xs"
                            : "bg-slate-50 text-muted-foreground border-border text-xs"}>
                            {u.role === "admin" ? (
                              <><ShieldCheck className="h-3 w-3 mr-1" />Admin</>
                            ) : "User"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400 hidden md:table-cell">
                          {format(new Date(u.createdAt), "MMM d, yyyy")}
                        </td>
                        <td className="px-4 py-3">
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
