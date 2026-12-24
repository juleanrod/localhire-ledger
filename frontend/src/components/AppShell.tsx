import React, { useEffect, useState } from "react";
import { formatQuarterLabel, VIEW_TITLES } from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type { SnapshotMeta, ViewKey } from "../lib/types";
import {
  IconBoard,
  IconBook,
  IconInfo,
  IconLedger,
  IconSearch,
  IconShield,
  IconSidebarToggle,
  IconTriage,
} from "./primitives/Icons";

interface AppShellProps {
  activeView: ViewKey;
  onSelectView: (view: ViewKey) => void;
  meta: SnapshotMeta | null;
  triageCount: number | null;
  boardCount: number;
  onOpenCommandPalette: () => void;
  onOpenFieldManual: (termId?: ManualTermId) => void;
  onOpenWorkerRights: () => void;
  onOpenMethodology: () => void;
  children: React.ReactNode;
}

const RAIL_STORAGE_KEY = "localhire_rail_collapsed";

export function AppShell({
  activeView,
  onSelectView,
  meta,
  triageCount,
  boardCount,
  onOpenCommandPalette,
  onOpenFieldManual,
  onOpenWorkerRights,
  onOpenMethodology,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(RAIL_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(RAIL_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    document.title = VIEW_TITLES[activeView].docTitle;
  }, [activeView]);

  // Single-key '[' rail collapse & Cmd/Ctrl+K command palette shortcut (FE-LAY-2, FE-UX-1)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenCommandPalette();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === "[") {
        e.preventDefault();
        setCollapsed((c) => !c);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === "?") {
        e.preventDefault();
        onOpenFieldManual();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenCommandPalette, onOpenFieldManual]);

  const isSplitLocked = activeView === "triage";

  const navItems: Array<{ key: ViewKey; label: string; icon: React.ReactNode; badge?: string }> = [
    {
      key: "triage",
      label: VIEW_TITLES.triage.navLabel,
      icon: <IconTriage />,
      badge: triageCount != null ? triageCount.toLocaleString() : undefined,
    },
    {
      key: "board",
      label: VIEW_TITLES.board.navLabel,
      icon: <IconBoard />,
      badge: String(boardCount),
    },
    {
      key: "ledger",
      label: VIEW_TITLES.ledger.navLabel,
      icon: <IconLedger />,
      badge: meta ? meta.total_certified_filings.toLocaleString() : undefined,
    },
  ];

  return (
    <div className={`flex min-h-dvh bg-canvas text-ink-primary ${isSplitLocked ? "lg:h-dvh lg:overflow-hidden" : ""}`}>
      <a
        href="#main-heading"
        className="visually-hidden fixed left-2 top-2 z-50 rounded-sm bg-accent-navy px-3 py-1.5 text-xs font-semibold text-on-solid"
      >
        Skip to main content
      </a>

      {/* Sticky Icon-Collapsible Left Rail (FE-LAY-2) */}
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-stroke-default bg-surface-2 transition-[width] duration-150 md:flex ${
          collapsed ? "w-[56px]" : "w-[240px]"
        }`}
      >
        <div className="flex h-10 items-center justify-between border-b border-stroke-subtle px-3">
          {!collapsed && (
            <span className="truncate text-xs font-bold tracking-tight text-accent-navy">LocalHire Ledger</span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
            aria-expanded={!collapsed}
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
          >
            <IconSidebarToggle />
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 space-y-1 p-2">
          {navItems.map((item) => {
            const active = activeView === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectView(item.key)}
                className={`flex h-8 w-full items-center justify-between gap-2 rounded-sm px-2 text-xs font-medium transition-colors ${
                  active
                    ? "border-l-2 border-accent-navy bg-surface-1 font-semibold text-accent-navy"
                    : "text-ink-secondary hover:bg-surface-3 hover:text-ink-primary"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.icon}
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.badge && (
                  <span className="tabular-nums rounded-xs bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-muted">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-stroke-subtle p-2">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex h-8 w-full items-center justify-between gap-2 rounded-sm px-2 text-xs text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
          >
            <span className="flex min-w-0 items-center gap-2">
              <IconSearch />
              {!collapsed && <span className="truncate">Quick Jump</span>}
            </span>
            {!collapsed && <kbd className="tabular-nums rounded-xs border border-stroke-default bg-surface-1 px-1 text-[10px]">Cmd+K</kbd>}
          </button>

          <button
            type="button"
            onClick={() => onOpenFieldManual()}
            title="Public Field Manual & Plain-English Glossary (?)"
            className="flex h-8 w-full items-center justify-between gap-2 rounded-sm px-2 text-xs text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
          >
            <span className="flex min-w-0 items-center gap-2">
              <IconBook />
              {!collapsed && <span className="truncate">Field Manual</span>}
            </span>
            {!collapsed && <kbd className="tabular-nums rounded-xs border border-stroke-default bg-surface-1 px-1 text-[10px]">?</kbd>}
          </button>

          <button
            type="button"
            onClick={onOpenWorkerRights}
            className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-xs text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
          >
            <IconShield />
            {!collapsed && <span className="truncate">Worker Rights</span>}
          </button>

          <button
            type="button"
            onClick={onOpenMethodology}
            className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-xs text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
          >
            <IconInfo />
            {!collapsed && <span className="truncate">Methodology</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className={`flex min-w-0 flex-1 flex-col ${isSplitLocked ? "lg:h-dvh lg:overflow-hidden" : ""}`}>
        <header className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stroke-default bg-surface-1 px-4 py-1.5">
          <div className="flex min-w-0 items-center gap-3">
            <h1 id="main-heading" tabIndex={-1} className="truncate text-sm font-semibold text-ink-primary">
              {VIEW_TITLES[activeView].heading}
            </h1>

            {/* Mobile compact workflow tabs */}
            <nav aria-label="Mobile workflow" className="flex items-center gap-1 md:hidden">
              {navItems.map((item) => {
                const active = activeView === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelectView(item.key)}
                    className={`h-7 rounded-xs px-2 text-xs font-medium ${
                      active
                        ? "border-b-2 border-accent-navy bg-surface-2 font-semibold text-accent-navy"
                        : "text-ink-secondary"
                    }`}
                  >
                    {item.label.split(" ")[0]}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onOpenFieldManual()}
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2 text-xs font-medium text-accent-navy transition-colors hover:border-stroke-strong hover:bg-surface-2"
            >
              <IconBook className="h-3.5 w-3.5" />
              <span>Field Manual</span>
            </button>

            {meta ? (
              <button
                type="button"
                onClick={onOpenMethodology}
                className="tabular-nums inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-subtle bg-surface-2 px-2 text-[11px] text-ink-secondary transition-colors hover:border-stroke-default hover:text-ink-primary"
              >
                <span>DOL Cutoff: {meta.dataset_max_decision_date}</span>
                <span aria-hidden="true">·</span>
                <span className="hidden sm:inline">
                  {meta.fiscal_quarters_loaded.map(formatQuarterLabel).join(", ")}
                </span>
              </button>
            ) : (
              <span className="text-[11px] text-ink-muted">Loading snapshot telemetry...</span>
            )}

            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2 text-xs font-medium text-ink-secondary transition-colors hover:border-stroke-strong hover:text-ink-primary"
            >
              <IconSearch className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Jump</span>
              <kbd className="tabular-nums text-[10px] text-ink-muted">Cmd+K</kbd>
            </button>
          </div>
        </header>

        <main className={`flex min-w-0 flex-1 flex-col ${isSplitLocked ? "min-h-0 overflow-hidden" : ""}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
