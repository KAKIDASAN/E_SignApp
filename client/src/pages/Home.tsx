import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { getLoginUrl } from "@/const";
import { Shield, FileCheck, Lock, Award, ArrowRight } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function Home() {
  const { loading, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && isAuthenticated) {
      navigate("/dashboard", { replace: true });
    }
  }, [loading, isAuthenticated, navigate]);

  if (!loading && isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center">
            <Shield className="w-5 h-5 text-primary" />
          </div>
          <div>
            <span className="font-bold text-foreground tracking-tight">DocVerify</span>
            <span className="text-xs text-muted-foreground ml-2">Enterprise</span>
          </div>
        </div>
        <Button asChild variant="default" size="sm">
          <a href={getLoginUrl()}>Sign In</a>
        </Button>
      </header>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-medium mb-8">
          <Shield className="w-3.5 h-3.5" />
          Production-Grade Digital Signature Validation
        </div>

        <h1 className="text-5xl font-bold tracking-tight text-foreground mb-6 max-w-3xl leading-tight">
          Verify Digital Signatures with{" "}
          <span className="text-primary">Cryptographic Precision</span>
        </h1>

        <p className="text-lg text-muted-foreground max-w-2xl mb-10 leading-relaxed">
          Upload signed PDF documents and receive a comprehensive validation report covering
          PKCS#7 integrity, X.509 certificate analysis, OCSP revocation status,
          RFC 3161 timestamps, and multi-signature support.
        </p>

        <div className="flex gap-4 mb-16">
          <Button asChild size="lg" className="gap-2">
            <a href={getLoginUrl()}>
              Get Started <ArrowRight className="w-4 h-4" />
            </a>
          </Button>
        </div>

        {/* Feature grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 max-w-5xl w-full">
          {[
            {
              icon: FileCheck,
              title: "PDF Signature Extraction",
              desc: "Detect and extract PKCS#7 / PAdES signatures from signed PDF documents",
            },
            {
              icon: Lock,
              title: "X.509 Certificate Analysis",
              desc: "Full certificate chain parsing with subject, issuer, key size, and expiry details",
            },
            {
              icon: Shield,
              title: "OCSP Revocation Check",
              desc: "Real-time certificate revocation status via OCSP responders from AIA extension",
            },
            {
              icon: Award,
              title: "RFC 3161 Timestamps",
              desc: "Detect and validate trusted timestamp tokens with TSA server identification",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="p-5 rounded-xl border border-border bg-card text-left hover:border-primary/40 transition-colors"
            >
              <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center mb-4">
                <f.icon className="w-5 h-5 text-primary" />
              </div>
              <h3 className="font-semibold text-foreground mb-1.5 text-sm">{f.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>

        {/* Compliance badges */}
        <div className="mt-12 flex flex-wrap gap-3 justify-center">
          {["PKCS#7", "PAdES", "CAdES", "RFC 3161", "X.509 v3", "OCSP", "SHA-256"].map((badge) => (
            <span
              key={badge}
              className="px-3 py-1 rounded-full text-xs font-mono bg-secondary text-secondary-foreground border border-border"
            >
              {badge}
            </span>
          ))}
        </div>
      </main>

      <footer className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
        DocVerify Enterprise — Digital Signature Validation Platform
      </footer>
    </div>
  );
}
