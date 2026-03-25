import { useAuth } from "@/_core/hooks/useAuth";
import { cn } from "@/lib/utils";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  Shield, ClipboardList, Award, BarChart2,
  Key, Settings, Users, ChevronRight, LogOut, Menu, X,
  ShieldCheck, Brain, Globe, HelpCircle, Cpu,
  PenLine, ScanSearch, History, ToggleLeft,
  Building2, Webhook, FileSignature, Layers, UserCheck, FilePlus2, Import,
  Mail, RefreshCw, ShieldAlert, Server, Play, Inbox, GitBranch, Users2, MailOpen, Microscope, FileSearch, GitMerge,
} from "lucide-react";
import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "./ui/button";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { Badge } from "./ui/badge";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "./HelpSystem";

// ── Navigation definitions ────────────────────────────────────────────────────
const navGroups = [
  {
    label: "Core",
    items: [
      { label: "Dashboard",            href: "/dashboard",             icon: BarChart2,    permission: PERMISSIONS.DASHBOARD,         help: "Overview of all validation activity, statistics, and recent documents." },
      { label: "Key Generator",        href: "/keys",                  icon: Cpu,          permission: PERMISSIONS.KEY_GENERATOR,     help: "Generate RSA-2048/4096, ECDSA P-256/P-384/P-521, and Ed25519 key pairs." },
      { label: "Key Vault",            href: "/vault",                 icon: Shield,       permission: PERMISSIONS.KEY_VAULT,         help: "AES-256-GCM encrypted key storage. Store, manage, rotate, and revoke cryptographic keys." },
      { label: "Staff PKI Management", href: "/staff-pki",             icon: Users,        permission: PERMISSIONS.STAFF_PKI,         help: "Staff PKI module: provision RSA-2048 certificates, store PKCS#12 bundles." },
      { label: "Sign Document",        href: "/sign",                  icon: PenLine,      permission: PERMISSIONS.SIGN_DOCUMENT,     help: "Step-by-step guided workflow to digitally sign a document." },
      { label: "Multi Sign",             href: "/multi-sign",            icon: GitMerge,     permission: PERMISSIONS.SIGN_DOCUMENT,     help: "Sign a document with multiple staff members in one click — sequential multi-signer workflow.", isNew: true },
      { label: "Validate Signature",   href: "/validate",              icon: ScanSearch,   permission: PERMISSIONS.VALIDATE_SIGNATURE,help: "7-stage guided PKI validation pipeline — upload a signed document." },
      { label: "Inspect Signature",     href: "/inspect-signature",     icon: Microscope,   permission: PERMISSIONS.VALIDATE_SIGNATURE,help: "Deep signature audit viewer — multi-signer, certificate details, RFC 3161 timestamps, rejection reasons.", isNew: true },
      // SignatureInspectionModule — ADD-ON items (existing lines above are unchanged)
      { label: "Inspect Document",       href: "/inspect/document",      icon: FileSearch,   permission: PERMISSIONS.VALIDATE_SIGNATURE,help: "Document-centric audit: overall hash, status, all signers at a glance. Part of SignatureInspectionModule.", isNew: true },
      { label: "Inspect Hub",            href: "/inspect",               icon: Microscope,   permission: PERMISSIONS.VALIDATE_SIGNATURE,help: "SignatureInspectionModule hub — choose Inspect Signature or Inspect Document.", isNew: true },
      { label: "Document History",     href: "/history",               icon: History,      permission: PERMISSIONS.DOCUMENT_HISTORY,  help: "Persistent record of all signed and validated documents." },
      { label: "Certificates",         href: "/certificates",          icon: Award,        permission: PERMISSIONS.CERTIFICATES,      help: "View and manage X.509 certificate chains, expiry dates, and trust anchors." },
      { label: "CSR Generator",        href: "/csr-generator",         icon: FilePlus2,    permission: PERMISSIONS.CSR_WIZARD,        help: "Generate PKCS#10 Certificate Signing Requests from vault keys." },
      { label: "Certificate Management",href: "/certificate-management",icon: ShieldCheck, permission: PERMISSIONS.CERT_IMPORT,       help: "Secure certificate lifecycle management — store, view, and import certificates." },
    ],
  },
  {
    label: "Advanced",
    items: [
      { label: "AI Assistant",         href: "/ai-assistant",          icon: Brain,        permission: PERMISSIONS.AI_ASSISTANT,      help: "GPT-4o powered expert analysis of validation results against ETSI, NIST, and eIDAS standards." },
      { label: "Advanced Signing",     href: "/advanced-signing",      icon: FileSignature,permission: PERMISSIONS.ADVANCED_SIGNING,  help: "Sign documents with PAdES, CAdES, XAdES, JAdES, S/MIME, OOXML formats." },
      { label: "Bulk Signing",         href: "/bulk-signing",          icon: Layers,       permission: PERMISSIONS.BULK_SIGNING,      help: "Sign multiple documents at once with shared signing options." },
      { label: "CSR Wizard",           href: "/csr-wizard",            icon: FilePlus2,    permission: PERMISSIONS.CSR_WIZARD,        help: "6-step Certificate Signing Request wizard." },
      { label: "Certificate Import",   href: "/cert-import",           icon: Import,       permission: PERMISSIONS.CERT_IMPORT,       help: "Import certificates from PEM, DER, PKCS#12, and PKCS#7 formats." },
      { label: "Internal CA",          href: "/internal-ca",           icon: Building2,    permission: PERMISSIONS.INTERNAL_CA,       help: "Run your own Certificate Authority." },
      { label: "Multi-Party Workflow", href: "/workflows",             icon: UserCheck,    permission: PERMISSIONS.WORKFLOWS,         help: "Create sequential, parallel, threshold, or hierarchical signing workflows." },
      { label: "Approval Workflow",     href: "/approval-workflows",   icon: GitBranch,    permission: PERMISSIONS.APPROVAL_WORKFLOW,  help: "Multi-level sequential document signing with P12 certificates and audit trail.", isNew: true },
      { label: "Employee Directory",    href: "/employee-directory",   icon: Users2,       permission: PERMISSIONS.EMPLOYEE_DIRECTORY, help: "Browse staff by department and designation. Route documents securely with unique access keys.", isNew: true },
      { label: "Document Inbox",        href: "/inbox",                icon: MailOpen,     permission: PERMISSIONS.DOCUMENT_INBOX,     help: "View and sign documents routed to you. Enter your access key to unlock and review each document.", isNew: true },
      { label: "Webhooks",             href: "/webhooks",              icon: Webhook,      permission: PERMISSIONS.WEBHOOKS,          help: "Configure HTTP webhook endpoints for real-time signature event notifications." },
      { label: "Email Signing (S/MIME)",href: "/email-signing",        icon: Mail,         permission: PERMISSIONS.EMAIL_SIGNING,     help: "In-house S/MIME email signing wizard." },
      { label: "Cert Renewal",         href: "/cert-renewal",          icon: RefreshCw,    permission: PERMISSIONS.CERT_RENEWAL,      help: "Certificate expiry scanner with configurable alert thresholds." },
      { label: "Signature Policies",   href: "/signature-policies",    icon: ShieldAlert,  permission: PERMISSIONS.SIGNATURE_POLICIES,help: "Define and enforce signature policies per document type." },
      { label: "Exchange Plugins",     href: "/exchange-plugins",      icon: Server,       permission: PERMISSIONS.EXCHANGE_PLUGINS,  help: "Microsoft Exchange S/MIME configuration." },
      { label: "Signature Playground", href: "/playground",            icon: Play,         permission: PERMISSIONS.PLAYGROUND,        help: "Step-by-step animated agent-to-agent signing demo." },
      { label: "Zoho Mail Playground", href: "/zoho-playground",       icon: Inbox,        permission: PERMISSIONS.PLAYGROUND,        help: "Real-world Zoho Mail S/MIME scenario." },
    ],
  },
  {
    label: "Compliance",
    items: [
      { label: "Audit Logs",           href: "/audit-logs",            icon: ClipboardList,permission: PERMISSIONS.AUDIT_LOGS,        help: "Immutable audit trail of all validation activities for regulatory compliance." },
      { label: "Compliance Reports",   href: "/compliance",            icon: ShieldCheck,  permission: PERMISSIONS.COMPLIANCE_REPORTS,help: "Exportable compliance reports for internal review and regulatory submissions." },
      { label: "eIDAS 2.0 Matrix",     href: "/eidas",                 icon: Globe,        permission: PERMISSIONS.EIDAS,             help: "Comprehensive compliance matrix covering eIDAS 2.0, ESIGN Act, GDPR." },
    ],
  },
  {
    label: "Integration",
    items: [
      { label: "API Keys",             href: "/api-keys",              icon: Key,          permission: PERMISSIONS.API_KEYS,          help: "Manage API keys for programmatic signature validation via REST endpoints." },
    ],
  },
];

const adminNavItems = [
  { label: "Feature Config",   href: "/config",       icon: ToggleLeft, permission: PERMISSIONS.CONFIG,          help: "Central feature flag registry — enable/disable all advanced features." },
  { label: "CA Provider",      href: "/ca-provider",  icon: Settings,   permission: PERMISSIONS.CA_PROVIDER,     help: "Switch between ZeroSSL, DigiCert, SSL.com, and self-hosted CA providers." },
  { label: "User Management",  href: "/admin/users",  icon: Users,      permission: PERMISSIONS.USER_MANAGEMENT, help: "Manage user roles and permissions for the validation platform." },
];

// Role badge styles
const ROLE_BADGE: Record<string, { bg: string; text: string; border: string; label: string }> = {
  admin:   { bg: "bg-amber-900/50",  text: "text-amber-300",  border: "border-amber-700",  label: "Admin" },
  signer:  { bg: "bg-blue-900/50",   text: "text-blue-300",   border: "border-blue-700",   label: "Signer" },
  auditor: { bg: "bg-purple-900/50", text: "text-purple-300", border: "border-purple-700", label: "Auditor" },
  viewer:  { bg: "bg-slate-800/50",  text: "text-slate-400",  border: "border-slate-600",  label: "Viewer" },
};

interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
}

export default function AppLayout({ children, title }: AppLayoutProps) {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const [location, navigate] = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { data: activeProvider } = trpc.caProvider.getActive.useQuery(undefined, { retry: false });

  // Redirect to /login if not authenticated
  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate("/login");
    }
  }, [loading, isAuthenticated, navigate]);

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
    return null; // useEffect will redirect to /login
  }

  const userPermissions = (user as any)?.permissions as string[] | null;
  const rbacRole = (user as any)?.rbacRole as string ?? user?.role ?? "viewer";
  const designation = (user as any)?.designation as string | null;
  const isAdmin = user?.role === "admin";
  const roleBadge = ROLE_BADGE[rbacRole] ?? ROLE_BADGE.viewer;

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 border-r border-slate-800">
      {/* Logo */}
      <Link href="/dashboard" className="flex items-center gap-3 px-5 py-5 border-b border-slate-800 hover:bg-slate-800/60 transition-colors cursor-pointer group" title="Go to Dashboard">
        <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-lg p-2 shadow-lg shadow-blue-500/20 group-hover:shadow-blue-500/40 transition-shadow">
          <Shield className="h-5 w-5 text-white" />
        </div>
        <div>
          <p className="font-bold text-slate-100 text-sm leading-tight">E-Sign Platform</p>
          <p className="text-xs text-slate-500">Enterprise PKI Platform</p>
        </div>
      </Link>

      {/* CA Provider Badge */}
      {activeProvider && (
        <HelpNode id="SIDEBAR-CA" title="Active CA Provider" description="The currently active Certificate Authority provider." category="certificate">
          <div className="mx-3 mt-3 px-3 py-2 bg-blue-950/50 rounded-lg border border-blue-800/50">
            <p className="text-[10px] text-blue-400 font-medium uppercase tracking-wide">Active CA</p>
            <p className="text-xs font-semibold text-blue-200 mt-0.5">{(activeProvider as any)?.info?.displayName ?? "Internal CA"}</p>
          </div>
        </HelpNode>
      )}

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter(item => hasPermission(userPermissions, item.permission));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label}>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 pb-2">{group.label}</p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = location === item.href || (item.href !== "/" && location.startsWith(item.href));
                  return (
                    <HelpNode key={item.href} id={`NAV-${item.label.replace(/\s+/g, "-").toUpperCase()}`} title={item.label} description={item.help} category="general">
                      <Link
                        href={item.href}
                        onClick={() => setSidebarOpen(false)}
                        className={cn(
                          "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                          active ? "bg-blue-600 text-white shadow-sm shadow-blue-500/20" : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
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
          );
        })}

        {/* Admin section */}
        {isAdmin && (
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3 pb-2">Admin</p>
            <div className="space-y-0.5">
              {adminNavItems.map((item) => {
                const Icon = item.icon;
                const active = location === item.href || location.startsWith(item.href);
                return (
                  <HelpNode key={item.href} id={`ADMIN-NAV-${item.label.replace(/\s+/g, "-").toUpperCase()}`} title={item.label} description={item.help} category="general">
                    <Link
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                        active ? "bg-amber-600 text-white shadow-sm" : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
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

      {/* User Info Footer — Name · Designation · Role */}
      <div className="px-4 py-4 border-t border-slate-800">
        <div className="flex items-start gap-3">
          <Avatar className="h-9 w-9 flex-shrink-0 mt-0.5">
            <AvatarFallback className="bg-blue-900 text-blue-300 text-xs font-bold">
              {user?.name?.slice(0, 2).toUpperCase() ?? "U"}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-200 truncate leading-tight">{user?.name ?? "User"}</p>
            {designation && (
              <p className="text-[11px] text-slate-400 truncate leading-tight mt-0.5">{designation}</p>
            )}
            <div className="mt-1.5">
              <Badge className={cn("text-[10px] px-1.5 py-0 border", roleBadge.bg, roleBadge.text, roleBadge.border)}>
                {roleBadge.label}
              </Badge>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-500 hover:text-red-400 flex-shrink-0"
            onClick={logout}
            title="Sign out"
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
            <button className="absolute top-4 right-4 text-slate-400 hover:text-slate-200 z-10" onClick={() => setSidebarOpen(false)}>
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
          <button className="lg:hidden text-slate-500 hover:text-slate-300" onClick={() => setSidebarOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <h1 className="text-base font-semibold text-slate-200 flex-1 truncate">{title ?? "Dashboard"}</h1>
          <div className="flex items-center gap-2">
            <span className="hidden sm:block text-xs text-slate-400 truncate max-w-32">{user?.name}</span>
            <Badge className={cn("text-xs border", roleBadge.bg, roleBadge.text, roleBadge.border)}>
              {roleBadge.label}
            </Badge>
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
