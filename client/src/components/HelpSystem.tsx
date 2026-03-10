/**
 * Alt+F1 Contextual Help System
 * ================================
 * Every UI element can be wrapped in <HelpNode id="..." title="..." description="...">
 * Pressing Alt+F1 toggles the help overlay, highlighting all annotated elements
 * with their IDs and descriptions — like a PhD-level interactive manual.
 *
 * Design inspired by:
 *   - SAP Fiori contextual help patterns
 *   - UI element numbering scheme (Alt+F1 toggle per project knowledge)
 *   - W3C ARIA live regions for accessibility
 */

import React, {
  createContext, useContext, useEffect, useState, useRef, useCallback, ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X, HelpCircle, BookOpen, Shield, Key, Clock, Link2, ChevronRight, Database, Code2 } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface HelpEntry {
  id: string;
  title: string;
  description: string;
  standard?: string;       // e.g., "ETSI EN 319 102-1", "RFC 3161", "FIPS 204"
  learnMore?: string;      // URL
  category?: "signature" | "certificate" | "blockchain" | "compliance" | "general";
  element?: HTMLElement | null;
  rect?: DOMRect;
}

interface HelpContextValue {
  isHelpMode: boolean;
  toggleHelp: () => void;
  isDbMode: boolean;
  toggleDb: () => void;
  registerNode: (entry: HelpEntry) => void;
  unregisterNode: (id: string) => void;
  showTooltip: (entry: HelpEntry, rect: DOMRect) => void;
  hideTooltip: () => void;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const HelpContext = createContext<HelpContextValue>({
  isHelpMode: false,
  toggleHelp: () => {},
  isDbMode: false,
  toggleDb: () => {},
  registerNode: () => {},
  unregisterNode: () => {},
  showTooltip: () => {},
  hideTooltip: () => {},
});

export function useHelp() {
  return useContext(HelpContext);
}

// ─── Category Icons ───────────────────────────────────────────────────────────

function CategoryIcon({ category }: { category?: HelpEntry["category"] }) {
  const cls = "w-4 h-4";
  switch (category) {
    case "signature": return <Shield className={cls} />;
    case "certificate": return <Key className={cls} />;
    case "blockchain": return <Link2 className={cls} />;
    case "compliance": return <BookOpen className={cls} />;
    default: return <HelpCircle className={cls} />;
  }
}

// ─── Floating Tooltip ─────────────────────────────────────────────────────────

interface TooltipState {
  entry: HelpEntry;
  rect: DOMRect;
}

function HelpTooltip({ tooltip, onClose }: { tooltip: TooltipState; onClose: () => void }) {
  const { entry, rect } = tooltip;

  // Position: prefer below the element, flip if near bottom
  const top = rect.bottom + window.scrollY + 8;
  const left = Math.max(8, Math.min(rect.left + window.scrollX, window.innerWidth - 340));

  const categoryColors: Record<string, string> = {
    signature: "bg-blue-600",
    certificate: "bg-purple-600",
    blockchain: "bg-amber-600",
    compliance: "bg-green-600",
    general: "bg-slate-600",
  };
  const color = categoryColors[entry.category ?? "general"] ?? "bg-slate-600";

  return createPortal(
    <div
      className="fixed z-[9999] w-80 rounded-xl shadow-2xl border border-white/10 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200"
      style={{ top, left }}
      role="tooltip"
      aria-live="polite"
    >
      {/* Header */}
      <div className={`${color} px-4 py-3 flex items-start justify-between gap-2`}>
        <div className="flex items-center gap-2 text-white">
          <CategoryIcon category={entry.category} />
          <div>
            <div className="text-xs font-mono opacity-75">#{entry.id}</div>
            <div className="font-semibold text-sm leading-tight">{entry.title}</div>
          </div>
        </div>
        <button onClick={onClose} className="text-white/70 hover:text-white mt-0.5 shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="bg-slate-900 px-4 py-3 space-y-2">
        <p className="text-slate-200 text-sm leading-relaxed">{entry.description}</p>

        {entry.standard && (
          <div className="flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800 rounded px-2 py-1">
            <BookOpen className="w-3 h-3 shrink-0" />
            <span className="font-mono">{entry.standard}</span>
          </div>
        )}

        {entry.learnMore && (
          <a
            href={entry.learnMore}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
          >
            Learn more <ChevronRight className="w-3 h-3" />
          </a>
        )}
      </div>

      {/* Footer */}
      <div className="bg-slate-800 px-4 py-1.5 text-xs text-slate-500 flex items-center gap-1">
        <Clock className="w-3 h-3" />
        Press <kbd className="bg-slate-700 text-slate-300 px-1 rounded text-xs mx-1">Alt+F1</kbd> to toggle help mode
      </div>
    </div>,
    document.body
  );
}

// ─── Help Overlay Panel ───────────────────────────────────────────────────────

function HelpOverlay({
  entries,
  onClose,
}: {
  entries: HelpEntry[];
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = entries.filter(
    (e) =>
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      e.description.toLowerCase().includes(search.toLowerCase()) ||
      e.id.toLowerCase().includes(search.toLowerCase())
  );

  const categories = Array.from(new Set(entries.map((e) => e.category ?? "general")));

  return createPortal(
    <div className="fixed inset-0 z-[9998] flex items-start justify-end p-4 pointer-events-none">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm pointer-events-auto"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="relative w-96 max-h-[90vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col pointer-events-auto overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-purple-600 px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-white">
            <HelpCircle className="w-5 h-5" />
            <div>
              <div className="font-bold text-sm">Contextual Help Mode</div>
              <div className="text-xs opacity-75">Hover any highlighted element for details</div>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-3 border-b border-slate-700">
          <input
            type="text"
            placeholder="Search help topics..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            autoFocus
          />
        </div>

        {/* Stats */}
        <div className="px-4 py-2 flex gap-2 flex-wrap border-b border-slate-700">
          {categories.map((cat) => {
            const count = entries.filter((e) => (e.category ?? "general") === cat).length;
            const colors: Record<string, string> = {
              signature: "bg-blue-900/50 text-blue-300 border-blue-700",
              certificate: "bg-purple-900/50 text-purple-300 border-purple-700",
              blockchain: "bg-amber-900/50 text-amber-300 border-amber-700",
              compliance: "bg-green-900/50 text-green-300 border-green-700",
              general: "bg-slate-800 text-slate-300 border-slate-600",
            };
            return (
              <span key={cat} className={`text-xs px-2 py-0.5 rounded-full border ${colors[cat] ?? colors.general}`}>
                {cat} ({count})
              </span>
            );
          })}
        </div>

        {/* Entries */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-slate-500 text-sm">No help topics found.</div>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} className="px-4 py-3 hover:bg-slate-800/50 transition-colors">
                <div className="flex items-start gap-2">
                  <div className="mt-0.5 text-slate-400">
                    <CategoryIcon category={entry.category} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">#{entry.id}</span>
                      <span className="text-sm font-medium text-slate-200 truncate">{entry.title}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed line-clamp-2">
                      {entry.description}
                    </p>
                    {entry.standard && (
                      <span className="inline-block mt-1 text-xs font-mono text-blue-400 bg-blue-900/30 px-1.5 py-0.5 rounded">
                        {entry.standard}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-800/50 border-t border-slate-700 text-xs text-slate-500 flex items-center justify-between">
          <span>{filtered.length} of {entries.length} topics</span>
          <span>
            <kbd className="bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded text-xs">Alt+F1</kbd> to close
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function HelpProvider({ children }: { children: ReactNode }) {
  const [isHelpMode, setIsHelpMode] = useState(false);
  const [isDbMode, setIsDbMode] = useState(false);
  const toggleDb = useCallback(() => setIsDbMode((v) => !v), []);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const registryRef = useRef<Map<string, HelpEntry>>(new Map());

  const toggleHelp = useCallback(() => {
    setIsHelpMode((v) => !v);
    setTooltip(null);
  }, []);

  // Global Alt+F1 / Alt+F2 handler
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "F1") {
        e.preventDefault();
        toggleHelp();
      }
      if (e.altKey && e.key === "F2") {
        e.preventDefault();
        toggleDb();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [toggleHelp, toggleDb]);

  const registerNode = useCallback((entry: HelpEntry) => {
    registryRef.current.set(entry.id, entry);
  }, []);

  const unregisterNode = useCallback((id: string) => {
    registryRef.current.delete(id);
  }, []);

  const showTooltip = useCallback((entry: HelpEntry, rect: DOMRect) => {
    setTooltip({ entry, rect });
  }, []);

  const hideTooltip = useCallback(() => {
    setTooltip(null);
  }, []);

  const allEntries = Array.from(registryRef.current.values());

  return (
    <HelpContext.Provider value={{ isHelpMode, toggleHelp, isDbMode, toggleDb, registerNode, unregisterNode, showTooltip, hideTooltip }}>
      {children}
      {isHelpMode && (
        <HelpOverlay entries={allEntries} onClose={toggleHelp} />
      )}
      {tooltip && !isHelpMode && (
        <HelpTooltip tooltip={tooltip} onClose={() => setTooltip(null)} />
      )}
      {/* Help mode indicator badge */}
      {isHelpMode && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9997] bg-blue-600 text-white text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-2 pointer-events-none">
          <HelpCircle className="w-3.5 h-3.5" />
          Help Mode Active — hover any element for details
          <kbd className="bg-blue-700 px-1.5 py-0.5 rounded text-xs">Alt+F1</kbd> to exit
        </div>
      )}
      {isDbMode && <DbInspectorPanel entries={allEntries} onClose={toggleDb} />}
    </HelpContext.Provider>
  );
}

// ─── DB Inspector Panel (Alt+F2) ──────────────────────────────────────────────

function DbInspectorPanel({ entries, onClose }: { entries: HelpEntry[]; onClose: () => void }) {
  // Collect all unique db/api info from standard fields
  const dbEntries = entries.filter(e => e.standard && (e.standard.includes("Table") || e.standard.includes("Route") || e.standard.includes("API") || e.standard.includes("trpc")));
  const allStandards = entries.filter(e => e.standard).map(e => e.standard!);
  const uniqueStandards = Array.from(new Set(allStandards));

  return createPortal(
    <div className="fixed inset-0 z-[9998] flex items-end justify-center pb-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-2xl mx-4 bg-slate-900 border border-slate-600 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-purple-400" />
            <span className="font-semibold text-slate-100 text-sm">DB & API Inspector</span>
            <kbd className="bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded text-xs">Alt+F2</kbd>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 max-h-72 overflow-y-auto">
          {uniqueStandards.length === 0 ? (
            <p className="text-slate-400 text-sm text-center py-4">No DB/API metadata registered for this page. Add <code className="text-purple-300">standard="Table: xyz | Route: trpc.xyz"</code> to HelpNode props.</p>
          ) : (
            <div className="space-y-2">
              {uniqueStandards.map((s, i) => (
                <div key={i} className="flex items-start gap-3 p-3 bg-slate-800 rounded-lg">
                  <Code2 className="w-4 h-4 text-purple-400 mt-0.5 flex-shrink-0" />
                  <span className="text-slate-200 text-xs font-mono">{s}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 p-3 bg-purple-500/10 border border-purple-500/30 rounded-lg">
            <p className="text-xs text-purple-300">
              <strong>How to use:</strong> Add <code>standard="Tables: audit_logs | Routes: trpc.csr.submit"</code> to any HelpNode to surface DB/API info here. Press <kbd className="bg-slate-700 px-1 rounded">Alt+F2</kbd> on any page to see this panel.
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── HelpNode Wrapper ─────────────────────────────────────────────────────────

interface HelpNodeProps {
  id: string;
  title: string;
  description: string;
  standard?: string;
  learnMore?: string;
  category?: HelpEntry["category"];
  children: ReactNode;
  className?: string;
}

export function HelpNode({
  id, title, description, standard, learnMore, category,
  children, className = "", as: Tag = "div",
}: HelpNodeProps & { as?: keyof React.JSX.IntrinsicElements }) {
  const { isHelpMode, registerNode, unregisterNode, showTooltip, hideTooltip } = useHelp();
  const ref = useRef<HTMLElement>(null);

  const entry: HelpEntry = { id, title, description, standard, learnMore, category };

  useEffect(() => {
    registerNode(entry);
    return () => unregisterNode(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, title, description]);

  const handleMouseEnter = () => {
    if (!isHelpMode) return;
    const rect = ref.current?.getBoundingClientRect();
    if (rect) showTooltip(entry, rect);
  };

  const handleMouseLeave = () => {
    if (!isHelpMode) return;
    hideTooltip();
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const AnyTag = Tag as any;
  return (
    <AnyTag
      ref={ref}
      className={`${className} ${isHelpMode ? "ring-2 ring-blue-400/60 ring-offset-1 ring-offset-transparent cursor-help relative" : ""}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      data-help-id={id}
    >
      {isHelpMode && (
        <span className="absolute -top-2 -left-1 z-10 bg-blue-600 text-white text-[9px] font-mono px-1 py-0.5 rounded leading-none pointer-events-none select-none">
          #{id}
        </span>
      )}
      {children}
    </AnyTag>
  );
}

// ─── Help Button (floating trigger) ──────────────────────────────────────────

export function HelpButton() {
  const { isHelpMode, toggleHelp } = useHelp();
  return (
    <button
      onClick={toggleHelp}
      title="Toggle contextual help (Alt+F1)"
      className={`fixed bottom-4 right-4 z-[9990] w-10 h-10 rounded-full shadow-lg flex items-center justify-center transition-all ${
        isHelpMode
          ? "bg-blue-600 text-white ring-4 ring-blue-400/40"
          : "bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-600"
      }`}
    >
      <HelpCircle className="w-5 h-5" />
    </button>
  );
}
