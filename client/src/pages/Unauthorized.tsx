import { ShieldX, ArrowLeft, Home } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";

export default function Unauthorized() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <div className="flex justify-center mb-6">
          <div className="w-20 h-20 rounded-full bg-red-950/50 border border-red-900 flex items-center justify-center">
            <ShieldX className="h-10 w-10 text-red-400" />
          </div>
        </div>
        <h1 className="text-3xl font-bold text-white mb-2">Access Denied</h1>
        <p className="text-slate-400 mb-2">
          You do not have permission to access this page.
        </p>
        {user && (
          <p className="text-sm text-slate-500 mb-8">
            Logged in as <span className="text-slate-300 font-medium">{user.name}</span>
            {(user as any).designation && <> · <span className="text-slate-400">{(user as any).designation}</span></>}
            {" "}(<span className="text-amber-400 capitalize">{(user as any).rbacRole ?? user.role}</span>)
          </p>
        )}
        <p className="text-sm text-slate-500 mb-8">
          Contact your system administrator to request access to this module.
        </p>
        <div className="flex gap-3 justify-center">
          <Button
            variant="outline"
            className="border-slate-700 text-slate-300 hover:bg-slate-800"
            onClick={() => window.history.back()}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Go Back
          </Button>
          <Link href="/">
            <Button className="bg-blue-600 hover:bg-blue-500 text-white">
              <Home className="h-4 w-4 mr-2" />
              Dashboard
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
