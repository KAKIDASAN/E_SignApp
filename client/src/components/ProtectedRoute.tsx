import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { hasPermission } from "@/lib/permissions";
import { Shield } from "lucide-react";
import Unauthorized from "@/pages/Unauthorized";

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Optional permission key required to access this route */
  permission?: string;
}

/**
 * ProtectedRoute — wraps any page to enforce:
 * 1. Authentication: redirect to /login if not logged in
 * 2. Permission: show Unauthorized if user lacks the required permission
 */
export default function ProtectedRoute({ children, permission }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && !user) {
      navigate("/login");
    }
  }, [loading, user, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950">
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            <Shield className="h-12 w-12 text-blue-500" />
            <div className="absolute inset-0 animate-ping">
              <Shield className="h-12 w-12 text-blue-500 opacity-30" />
            </div>
          </div>
          <p className="text-sm text-slate-400 font-medium">Verifying access…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    // Will redirect via useEffect
    return null;
  }

  // Check permission — admin (rbacRole=admin) always has full access
  if (permission) {
    const userPermissions = (user as any).permissions as string[] | null;
    const rbacRole = (user as any).rbacRole as string | null;
    // Admin role always has all permissions
    if (rbacRole !== "admin" && !hasPermission(userPermissions, permission)) {
      return <Unauthorized />;
    }
  }

  return <>{children}</>;
}
