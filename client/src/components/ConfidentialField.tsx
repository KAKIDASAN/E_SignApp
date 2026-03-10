/**
 * ConfidentialField — Reusable component for displaying sensitive cryptographic material.
 *
 * Classification levels:
 *  - CONFIDENTIAL (red)  : Private keys, passphrases, p12 passwords — hidden by default
 *  - SENSITIVE   (amber) : Passwords, master keys — hidden by default
 *  - RESTRICTED  (blue)  : CSR PEM, Certificate PEM, chain PEM — visible but labeled
 *  - INTERNAL    (gray)  : Fingerprints, serial numbers — visible, low-risk
 */

import { useState } from "react";
import { Eye, EyeOff, Copy, Download, ShieldAlert, ShieldCheck, Shield, Info, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export type ConfidentialityLevel = "CONFIDENTIAL" | "SENSITIVE" | "RESTRICTED" | "INTERNAL";

interface ConfidentialFieldProps {
  /** The sensitive value to display */
  value: string;
  /** Label shown above the field */
  label: string;
  /** Short description of what this field is */
  description?: string;
  /** Classification level — controls color, default visibility, and badge text */
  level?: ConfidentialityLevel;
  /** Whether to render as a multi-line code block (PEM, JSON) or single-line */
  multiline?: boolean;
  /** Whether to show a copy button */
  showCopy?: boolean;
  /** Whether to show a download button */
  showDownload?: boolean;
  /** Filename for download (e.g. "private-key.pem") */
  downloadFilename?: string;
  /** Override the default hidden state */
  defaultVisible?: boolean;
  /** Extra className on the outer wrapper */
  className?: string;
}

const LEVEL_CONFIG: Record<ConfidentialityLevel, {
  badge: string;
  badgeClass: string;
  icon: React.ReactNode;
  defaultHidden: boolean;
  borderClass: string;
  headerClass: string;
  warnText: string;
}> = {
  CONFIDENTIAL: {
    badge: "CONFIDENTIAL",
    badgeClass: "bg-red-900/60 text-red-300 border-red-700/50",
    icon: <ShieldAlert className="w-3.5 h-3.5 text-red-400" />,
    defaultHidden: true,
    borderClass: "border-red-800/40",
    headerClass: "bg-red-950/40",
    warnText: "This is highly sensitive cryptographic material. Never share, email, or store unencrypted.",
  },
  SENSITIVE: {
    badge: "SENSITIVE",
    badgeClass: "bg-amber-900/60 text-amber-300 border-amber-700/50",
    icon: <Lock className="w-3.5 h-3.5 text-amber-400" />,
    defaultHidden: true,
    borderClass: "border-amber-800/40",
    headerClass: "bg-amber-950/40",
    warnText: "Sensitive credential. Store in a secrets manager, not in plain text.",
  },
  RESTRICTED: {
    badge: "RESTRICTED",
    badgeClass: "bg-blue-900/60 text-blue-300 border-blue-700/50",
    icon: <Shield className="w-3.5 h-3.5 text-blue-400" />,
    defaultHidden: false,
    borderClass: "border-blue-800/40",
    headerClass: "bg-blue-950/30",
    warnText: "Restricted — share only with authorised parties (CA, IT admin).",
  },
  INTERNAL: {
    badge: "INTERNAL",
    badgeClass: "bg-zinc-700/60 text-zinc-300 border-zinc-600/50",
    icon: <Info className="w-3.5 h-3.5 text-zinc-400" />,
    defaultHidden: false,
    borderClass: "border-zinc-700/40",
    headerClass: "bg-zinc-800/30",
    warnText: "",
  },
};

export function ConfidentialField({
  value,
  label,
  description,
  level = "CONFIDENTIAL",
  multiline = false,
  showCopy = true,
  showDownload = false,
  downloadFilename = "download.pem",
  defaultVisible,
  className = "",
}: ConfidentialFieldProps) {
  const cfg = LEVEL_CONFIG[level];
  const [visible, setVisible] = useState(defaultVisible ?? !cfg.defaultHidden);

  const handleCopy = () => {
    navigator.clipboard.writeText(value).then(() => {
      toast.success(`${label} copied to clipboard`);
    });
  };

  const handleDownload = () => {
    const blob = new Blob([value], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = downloadFilename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${downloadFilename} downloaded`);
  };

  return (
    <div className={`rounded-lg border ${cfg.borderClass} overflow-hidden ${className}`}>
      {/* Header row */}
      <div className={`flex items-center justify-between gap-2 px-3 py-2 ${cfg.headerClass}`}>
        <div className="flex items-center gap-2 min-w-0">
          {cfg.icon}
          <span className="text-sm font-medium text-foreground truncate">{label}</span>
          <Badge variant="outline" className={`text-[10px] font-bold tracking-widest px-1.5 py-0 border ${cfg.badgeClass} shrink-0`}>
            {cfg.badge}
          </Badge>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {showCopy && visible && (
            <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={handleCopy} title="Copy to clipboard">
              <Copy className="w-3.5 h-3.5" />
            </Button>
          )}
          {showDownload && visible && (
            <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={handleDownload} title={`Download ${downloadFilename}`}>
              <Download className="w-3.5 h-3.5" />
            </Button>
          )}
          {cfg.defaultHidden && (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs gap-1"
              onClick={() => setVisible(v => !v)}
              title={visible ? "Hide" : "Reveal"}
            >
              {visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{visible ? "Hide" : "Reveal"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Warning banner for high-sensitivity levels */}
      {cfg.warnText && (
        <div className={`px-3 py-1 text-[11px] ${level === "CONFIDENTIAL" ? "text-red-400 bg-red-950/20" : level === "SENSITIVE" ? "text-amber-400 bg-amber-950/20" : "text-blue-400 bg-blue-950/20"}`}>
          ⚠ {cfg.warnText}
        </div>
      )}

      {/* Description */}
      {description && (
        <div className="px-3 py-1 text-xs text-muted-foreground border-t border-border/30">
          {description}
        </div>
      )}

      {/* Value area */}
      <div className="relative">
        {multiline ? (
          <pre
            className={`font-mono text-xs p-3 bg-background/50 overflow-auto max-h-48 whitespace-pre-wrap break-all select-all transition-all duration-200 ${
              !visible ? "blur-md select-none pointer-events-none" : ""
            }`}
          >
            {value || "(empty)"}
          </pre>
        ) : (
          <div className={`font-mono text-sm px-3 py-2 bg-background/50 break-all transition-all duration-200 ${
            !visible ? "blur-md select-none pointer-events-none" : ""
          }`}>
            {value || "(empty)"}
          </div>
        )}

        {/* Overlay click-to-reveal for hidden fields */}
        {!visible && (
          <button
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 cursor-pointer hover:bg-black/10 transition-colors"
            onClick={() => setVisible(true)}
          >
            <Eye className="w-5 h-5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Click to reveal</span>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * ConfidentialInline — for single-line sensitive values inside a form row
 * (e.g. passphrase input, password hint, serial number)
 */
interface ConfidentialInlineProps {
  value: string;
  label: string;
  level?: ConfidentialityLevel;
  className?: string;
}

export function ConfidentialInline({ value, label, level = "SENSITIVE", className = "" }: ConfidentialInlineProps) {
  const cfg = LEVEL_CONFIG[level];
  const [visible, setVisible] = useState(!cfg.defaultHidden);

  const handleCopy = () => {
    navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`));
  };

  return (
    <div className={`flex items-center gap-2 rounded-md border ${cfg.borderClass} px-3 py-1.5 ${cfg.headerClass} ${className}`}>
      {cfg.icon}
      <span className="text-xs text-muted-foreground shrink-0">{label}:</span>
      <code className={`font-mono text-sm flex-1 min-w-0 transition-all duration-200 ${!visible ? "blur-sm select-none" : ""}`}>
        {value}
      </code>
      <Badge variant="outline" className={`text-[9px] font-bold tracking-widest px-1 py-0 border ${cfg.badgeClass} shrink-0`}>
        {cfg.badge}
      </Badge>
      <Button size="sm" variant="ghost" className="h-5 w-5 p-0 shrink-0" onClick={() => setVisible(v => !v)}>
        {visible ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
      </Button>
      <Button size="sm" variant="ghost" className="h-5 w-5 p-0 shrink-0" onClick={handleCopy}>
        <Copy className="w-3 h-3" />
      </Button>
    </div>
  );
}

/**
 * ShieldBadge — standalone classification badge for use in table cells, card headers, etc.
 */
export function ShieldBadge({ level }: { level: ConfidentialityLevel }) {
  const cfg = LEVEL_CONFIG[level];
  return (
    <Badge variant="outline" className={`text-[10px] font-bold tracking-widest px-1.5 py-0 border ${cfg.badgeClass} inline-flex items-center gap-1`}>
      {cfg.icon}
      {cfg.badge}
    </Badge>
  );
}
