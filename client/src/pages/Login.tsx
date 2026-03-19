import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Eye, EyeOff, Shield, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: () => {
      toast.success("Signed in successfully.");
      window.location.href = "/";
    },
    onError: (err) => toast.error(err.message || "Login failed"),
  });

  const handleLogin = () => {
    if (!email.trim() || !password.trim()) {
      toast.error("Email and password are required.");
      return;
    }
    loginMutation.mutate({ email: email.trim(), password });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-slate-900 border-slate-800">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600/20 p-2 rounded-lg">
              <Shield className="h-5 w-5 text-blue-400" />
            </div>
            <CardTitle className="text-slate-100 text-lg">SignValidator Login</CardTitle>
          </div>
          <p className="text-xs text-slate-400 mt-2">Sign in with your organization credentials.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-xs text-slate-400">Email</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="mt-1 bg-slate-800 border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400">Password</label>
            <div className="relative mt-1">
              <Input
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="********"
                className="bg-slate-800 border-slate-700 text-slate-100 pr-10"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleLogin();
                }}
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                onClick={() => setShow(s => !s)}
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <Button
            className="w-full bg-blue-600 hover:bg-blue-700"
            disabled={loginMutation.isPending}
            onClick={handleLogin}
          >
            {loginMutation.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Signing in...</> : "Sign In"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
