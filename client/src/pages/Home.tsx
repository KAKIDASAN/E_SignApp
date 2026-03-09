import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { getLoginUrl } from "@/const";
import { FileCheck, FileSignature, Lock, Shield, ShieldCheck } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function Home() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!loading && user) {
      setLocation("/dashboard");
    }
  }, [user, loading, setLocation]);

  if (loading) return null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur">
        <div className="container flex items-center justify-between h-16">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" />
            <span className="font-bold text-lg tracking-tight">E-Sign Platform</span>
          </div>
          <Button onClick={() => { window.location.href = getLoginUrl(); }}>
            Sign In
          </Button>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-20">
        <div className="max-w-3xl w-full text-center space-y-8">
          <div className="flex justify-center">
            <div className="flex items-center justify-center w-20 h-20 rounded-3xl bg-primary/10 border border-primary/20">
              <ShieldCheck className="w-10 h-10 text-primary" />
            </div>
          </div>

          <div className="space-y-4">
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-foreground">
              Global Document Verification<br />
              <span className="text-primary">&amp; E-Signature Platform</span>
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Secure, cryptographically verified document signing with comprehensive audit trails.
              Built for enterprises requiring full traceability and compliance.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button
              size="lg"
              className="px-8"
              onClick={() => { window.location.href = getLoginUrl(); }}
            >
              Get Started
            </Button>
          </div>

          {/* Feature grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-16 text-left">
            {[
              {
                icon: Lock,
                title: "SHA-256 Integrity",
                desc: "Every document is hashed with SHA-256 to guarantee tamper-proof integrity verification.",
              },
              {
                icon: FileSignature,
                title: "RSA Digital Signatures",
                desc: "Sign documents with RSA-2048 private keys tied to user certificates for non-repudiation.",
              },
              {
                icon: FileCheck,
                title: "Full Audit Trail",
                desc: "Every action — upload, verify, sign — is logged with timestamps for complete traceability.",
              },
            ].map((f) => (
              <div key={f.title} className="p-6 rounded-xl border bg-card text-card-foreground space-y-3">
                <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10">
                  <f.icon className="h-5 w-5 text-primary" />
                </div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        E-Sign Platform &mdash; Secure Document Management System
      </footer>
    </div>
  );
}
