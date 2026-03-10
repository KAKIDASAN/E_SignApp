import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { cn } from "@/lib/utils";
import {
  Shield, FileText, ClipboardList, Award, BarChart2,
  Key, Settings, Users, ChevronRight, LogOut, Menu, X,
  ShieldCheck, Brain, Globe, HelpCircle, Cpu,
  Activity, BookOpen, PenLine, ScanSearch, History, ToggleLeft,
  Building2, Webhook, FileSignature, Layers, UserCheck, FilePlus2, Import,
  Mail, RefreshCw, ShieldAlert, Server, Play, Inbox,
} from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { Badge } from "./ui/badge";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "./HelpSystem";

const navGroups = [
  {
    label: "Core",
    items: [
      { label: "Dashboard", href: "/", icon: BarChart2, help: "Overview of all validation activity, statistics, and recent documents." },
      { label: "Key Generator", href: "/keys", icon: Cpu, help: "Generate RSA-2048/4096, ECDSA P-256/P-384/P-521, and Ed25519 key pairs with self-signed certificates, CSRs, and enterprise readiness assessment." },
      { label: "Key Vault", href: "/vault", icon: Shield, help: "AES-256-GCM encrypted key storage. Store, manage, rotate, and revoke cryptographic keys with full audit logging. NIST SP 800-57 compliant." },
      { label: "Staff PKI Management", href: "/staff-pki", icon: Users, help: "Staff PKI module: provision RSA-2048 certificates, store PKCS#12 bundles, and download .p12 packages per employee." },
      { label: "Sign Document", href: "/sign", icon: PenLine, help: "Step-by-step guided workflow to digitally sign a document using PAdES, CAdES, XAdES, or JAdES format with your certificate." },
      { label: "Validate Signature", href: "/validate", icon: ScanSearch, help: "7-stage guided PKI validation pipeline — upload a signed document and get a full ETSI EN 319 102-1 compliance report." },
      { label: "Document History", href: "/history", icon: History, help: "Persistent record of all signed and validated documents with full metadata, risk scores, and compliance levels." },
      { label: "Certificates", href: "/certificates", icon: Award, help: "View and manage X.509 certificate chains, expiry dates, and trust anchors." },
      { label: "CSR Generator", href: "/csr-generator", icon: FilePlus2, help: "Generate PKCS#10 Certificate Signing Requests from vault keys. AI-assisted form filling, RSA-2048/4096 support, download .csr file." },
      { label: "Certificate Management", href: "/certificate-management", icon: ShieldCheck, help: "Secure certificate lifecycle management — store, view, securely transport (PEM/DER/P12 download), and load/import certificates into the vault." },
    ],
  },
  {
    label: "Advanced",
    items: [
      { label: "AI Assistant", href: "/ai-assistant", icon: Brain, help: "GPT-4o powered expert analysis of validation results against ETSI, NIST, and eIDAS standards." },
      { label: "Advanced Signing", href: "/advanced-signing", icon: FileSignature, help: "Sign documents with PAdES, CAdES, XAdES, JAdES, S/MIME, OOXML formats. Supports visual stamps, custom policy OIDs, and B/B-T/B-LT/B-LTA levels." },
      { label: "Bulk Signing", href: "/bulk-signing", icon: Layers, help: "Sign multiple documents at once with shared signing options. Upload up to 50 files and process them in parallel." },
      { label: "CSR Wizard", href: "/csr-wizard", icon: FilePlus2, help: "6-step Certificate Signing Request wizard. Generate keys, fill subject info, choose validation type, and submit to ZeroSSL, DigiCert, or internal CA." },
      { label: "Certificate Import", href: "/cert-import", icon: Import, help: "Import certificates from PEM, DER, PKCS#12, and PKCS#7 formats. Validates chain of trust, key usage, and expiry." },
      { label: "Internal CA", href: "/internal-ca", icon: Building2, help: "Run your own Certificate Authority. Issue, manage, and revoke X.509 certificates for internal services and testing." },
      { label: "Multi-Party Workflow", href: "/workflows", icon: UserCheck, help: "Create sequential, parallel, threshold, or hierarchical signing workflows. Track signer status and send reminders." },
      { label: "Webhooks", href: "/webhooks", icon: Webhook, help: "Configure HTTP webhook endpoints for real-time signature event notifications with HMAC-SHA256 signing." },
      { label: "Email Signing (S/MIME)", href: "/email-signing", icon: Mail, help: "In-house S/MIME email signing wizard: generate per-user RSA/ECDSA key pairs, issue certificates from Internal CA, sign emails, and export .p12 bundles for Outlook/Thunderbird." },
      { label: "Cert Renewal", href: "/cert-renewal", icon: RefreshCw, help: "Certificate expiry scanner with configurable alert thresholds and one-click auto-renewal via ZeroSSL, DigiCert, or Internal CA." },
      { label: "Signature Policies", href: "/signature-policies", icon: ShieldAlert, help: "Define and enforce signature policies per document type: required format, algorithm, level, and CA. Evaluated at signing time." },
      { label: "Exchange Plugins", href: "/exchange-plugins", icon: Server, help: "Microsoft Exchange S/MIME configuration, MIME type plugin registry (PDF/DOCX/XML/Binary), PowerShell deployment scripts, Group Policy templates, and Outlook add-in manifest generator." },
      { label: "Signature Playground", href: "/playground", icon: Play, help: "Step-by-step animated agent-to-agent signing demo: generate RSA-2048 keys, issue an X.509 certificate from Internal CA, sign a document using PKCS#7 CMS SignedData, and run a 7-stage PKI validation pipeline." },
      { label: "Zoho Mail Playground", href: "/zoho-playground", icon: Inbox, help: "Real-world Zoho Mail S/MIME scenario: sign a document and send via Zoho Mail. Shows exact requirements for sender and recipient, certificate setup guide, and 13-step signing + verification pipeline." },
    ],
  },
  {
    label: "Compliance",
    items: [
      { label: "Audit Logs", href: "/audit-logs", icon: ClipboardList, help: "Immutable audit trail of all validation activities for regulatory compliance." },
      { label: "Compliance Reports", href: "/compliance", icon: ShieldCheck, help: "Exportable compliance reports for internal review and regulatory submissions." },
      { label: "eIDAS 2.0 Matrix", href: "/eidas", icon: Globe, help: "Comprehensive compliance matrix covering eIDAS 2.0, ESIGN Act, GDPR, ETSI EN 319 102-1, and NIST SP 800-63." },
    ],
  },
  {
    label: "Integration",
    items: [
      { label: "API Keys", href: "/api-keys", icon: Key, help: "Manage API keys for programmatic signature validation via REST endpoints." },
    ],
  },
];

const adminNavItems = [
  { label: "Feature Config", href: "/config", icon: ToggleLeft, help: "Central feature flag registry — enable/disable all advanced features (OCSP, AI, blockchain, compliance, etc.) on a need-to-do basis." },
  { label: "CA Provider", href: "/ca-provider", icon: Settings, help: "Switch between ZeroSSL, DigiCert, SSL.com, and self-hosted CA providers without code changes." },
  { label: "User Management", href: "/admin/users", icon: Users, help: "Manage user roles and permissions for the validation platform." },
];

interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
}

export default function AppLayout({ children, title }: AppLayoutProps) {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const [location] = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { data: activeProvider } = trpc.caProvider.getActive.useQuery(undefined, { retry: false });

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
          <p className="text-sm text-slate-400 font-medium">Initializing PKI Engine…</p>
          <div className="flex gap-1">
            {[0, 1, 2].map(i => (
              <div key={i} className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950">
        <div className="flex flex-col items-center gap-8 p-8 max-w-md w-full">
          <div className="flex flex-col items-center gap-4">
            <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl p-4 shadow-lg shadow-blue-500/20">
              <Shield className="h-10 w-10 text-white" />
            </div>
            <div className="text-center">
              <h1 className="text-2xl font-bold text-slate-100">SignValidator</h1>
              <p className="text-sm text-slate-400 mt-1">Enterprise PKI Platform</p>
            </div>
          </div>
          <div className="text-center space-y-2">
            <p className="text-slate-300 font-medium">Sign in to continue</p>
            <p className="text-sm text-slate-500">Access requires authentication. Continue to launch the login flow.</p>
          </div>
          <Button
            onClick={() => { window.location.href = getLoginUrl(); }}
            size="lg"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg"
          >
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  // Demo mode: no login gate — always proceed to dashboard
  const isAdmin = user?.role === "admin";

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 border-r border-slate-800">
      {/* Logo — home button */}
      <Link href="/" className="flex items-center gap-3 px-5 py-5 border-b border-slate-800 hover:bg-slate-800/60 transition-colors cursor-pointer group" title="Go to Dashboard">
        <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-lg p-2 shadow-lg shadow-blue-500/20 group-hover:shadow-blue-500/40 transition-shadow">
          <Shield className="h-5 w-5 text-white" />
        </div>
        <div>
          <p className="font-bold text-slate-100 text-sm leading-tight">SignValidator</p>
          <p className="text-xs text-slate-500">Enterprise PKI Platform</p>
        </div>
      </Link>
      {/* CA Provider Badge */}
      {activeProvider && (
        <HelpNode
          id="SIDEBAR-CA"
          title="Active CA Provider"
          description="The currently active Certificate Authority provider. This determines which CA issues and validates certificates. Admins can switch providers from the CA Provider settings page without any code changes."
          category="certificate"
        >
          <div className="mx-3 mt-3 px-3 py-2 bg-blue-950/50 rounded-lg border border-blue-800/50">
            <p className="text-[10px] text-blue-400 font-medium uppercase tracking-wide">Active CA</p>
            <p className="text-xs font-semibold text-blue-200 mt-0.5">{(activeProvider as { info?: { displayName?: string } })?.info?.displayName ?? "Internal CA"}</p>
          </div>
        </HelpNode>
      )}
      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 pb-2">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = location === item.href || (item.href !== "/" && location.startsWith(item.href));
                return (
                  <HelpNode
                    key={item.href}
                    id={`NAV-${item.label.replace(/\s+/g, "-").toUpperCase()}`}
                    title={item.label}
                    description={item.help}
                    category="general"
                  >
                    <Link
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                        active
                          ? "bg-blue-600 text-white shadow-sm shadow-blue-500/20"
                          : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                      )}
                    >
                      <Icon className="h-4 w-4 flex-shrink-0" />
                      {item.label}
                      {active && <ChevronRight className="h-3 w-3 ml-auto" />}
                    </Link>
                  </HelpNode>
                );
              })}
            </div>
          </div>
        ))}
        {isAdmin && (
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 pb-2">Admin</p>
            <div className="space-y-0.5">
              {adminNavItems.map((item) => {
                const Icon = item.icon;
                const active = location === item.href || location.startsWith(item.href);
                return (
                  <HelpNode
                    key={item.href}
                    id={`ADMIN-NAV-${item.label.replace(/\s+/g, "-").toUpperCase()}`}
                    title={item.label}
                    description={item.help}
                    category="general"
                  >
                    <Link
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                        active
                          ? "bg-amber-600 text-white shadow-sm"
                          : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                      )}
                    >
                      <Icon className="h-4 w-4 flex-shrink-0" />
                      {item.label}
                      {active && <ChevronRight className="h-3 w-3 ml-auto" />}
                    </Link>
                  </HelpNode>
                );
              })}
            </div>
          </div>
        )}
      </nav>
      {/* Help hint */}
      <div className="px-4 py-2 border-t border-slate-800">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <HelpCircle className="w-3 h-3" />
          <span>Press <kbd className="bg-slate-800 text-slate-500 px-1 rounded text-[10px]">Alt+F1</kbd> for help</span>
        </div>
      </div>
      {/* User */}
      <div className="px-4 py-4 border-t border-slate-800">
        <div className="flex items-center gap-3">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-blue-900 text-blue-300 text-xs font-bold">
              {user?.name?.slice(0, 2).toUpperCase() ?? "U"}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-200 truncate">{user?.name ?? "User"}</p>
            <p className="text-[10px] text-slate-500 truncate">{user?.email ?? ""}</p>
          </div>
          {isAdmin && (
            <Badge className="text-[10px] bg-amber-900/50 text-amber-300 border border-amber-700 px-1.5">
              Admin
            </Badge>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-500 hover:text-red-400"
            onClick={logout}
          >
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 flex-shrink-0">
        <SidebarContent />
      </aside>
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-64 shadow-2xl">
            <button
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-200 z-10"
              onClick={() => setSidebarOpen(false)}
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}
      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="bg-slate-900 border-b border-slate-800 px-4 lg:px-6 py-3 flex items-center gap-4 flex-shrink-0">
          <button
            className="lg:hidden text-slate-500 hover:text-slate-300"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <h1 className="text-base font-semibold text-slate-200 flex-1 truncate">{title ?? "Dashboard"}</h1>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <Badge className="text-xs bg-amber-900/50 text-amber-300 border border-amber-700">
                Admin
              </Badge>
            )}
          </div>
        </header>
        {/* Page Content */}
        <main className="flex-1 overflow-y-auto bg-background">
          {children}
        </main>
      </div>
    </div>
  );
}
