import React, { useEffect, useState } from "react";
import { VIEW_TITLES } from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type { SnapshotMeta, ViewKey } from "../lib/types";
import { Button } from "./primitives/Button";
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
import { Skeleton } from "./primitives/Skeleton";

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

  // Single-key '[' rail collapse, '?' term guide, and Cmd/Ctrl+K search shortcut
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

  const navItems: Array<{ key: ViewKey; label: string; icon: React.ReactNode; count?: string }> = [
    {
      key: "triage",
      label: VIEW_TITLES.triage.navLabel,
      icon: <IconTriage />,
      count: triageCount != null ? triageCount.toLocaleString() : undefined,
    },
    {
      key: "board",
      label: VIEW_TITLES.board.navLabel,
      icon: <IconBoard />,
      count: String(boardCount),
    },
    {
      key: "ledger",
      label: VIEW_TITLES.ledger.navLabel,
      icon: <IconLedger />,
      count: meta ? meta.total_certified_filings.toLocaleString() : undefined,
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

      {/* Sticky Icon-Collapsible Left Rail (FE-LAY-2, constant 1px borders, zero colored left stripes) */}
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-stroke-default bg-surface-2 transition-[width] duration-150 md:flex ${
          collapsed ? "w-[56px]" : "w-[232px]"
        }`}
      >
        <div className="flex h-10 items-center justify-between border-b border-stroke-subtle px-3">
          {!collapsed && (
            <span className="truncate text-sm font-semibold tracking-tight text-accent-navy">LocalHire Ledger</span>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
            aria-expanded={!collapsed}
          >
            <IconSidebarToggle />
          </Button>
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
                className={`flex h-8 w-full items-center justify-between gap-2 rounded-sm border px-2 text-xs font-medium transition-colors fc-surface ${
                  active
                    ? "border-accent-navy bg-accent-navy text-on-solid"
                    : "border-transparent text-ink-secondary hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.icon}
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.count && (
                  <span className={`tabular-nums text-xs ${active ? "text-on-solid" : "text-ink-muted"}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-stroke-subtle p-2">
          <button
            type="button"
            onClick={() => onOpenFieldManual()}
            title="Open Term Guide (?)"
            className="flex h-8 w-full items-center justify-between gap-2 rounded-sm border border-transparent px-2 text-xs font-medium text-ink-secondary transition-colors hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
          >
            <span className="flex min-w-0 items-center gap-2">
              <IconBook />
              {!collapsed && <span className="truncate">Open Term Guide</span>}
            </span>
            {!collapsed && <kbd className="tabular-nums text-xs text-ink-muted">?</kbd>}
          </button>

          <button
            type="button"
            onClick={onOpenWorkerRights}
            title="Report Violations"
            className="flex h-8 w-full items-center gap-2 rounded-sm border border-transparent px-2 text-xs font-medium text-ink-secondary transition-colors hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
          >
            <IconShield />
            {!collapsed && <span className="truncate">Report Violations</span>}
          </button>

          <button
            type="button"
            onClick={onOpenMethodology}
            title="View Data & Scoring"
            className="flex h-8 w-full items-center gap-2 rounded-sm border border-transparent px-2 text-xs font-medium text-ink-secondary transition-colors hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
          >
            <IconInfo />
            {!collapsed && <span className="truncate">View Data &amp; Scoring</span>}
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

            {/* Mobile compact workflow tabs (constant 1px border, zero shift) */}
            <nav aria-label="Mobile workflow" className="flex items-center gap-1 md:hidden">
              {navItems.map((item) => {
                const active = activeView === item.key;
                return (
                  <Button
                    key={item.key}
                    variant="toggle"
                    size="sm"
                    active={active}
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelectView(item.key)}
                  >
                    {item.label.split(" ")[0]}
                  </Button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Button size="sm" onClick={() => onOpenFieldManual()}>
              <IconBook className="h-3.5 w-3.5" />
              <span>Open Term Guide</span>
            </Button>

            {/* Fixed-width data cutoff slot prevents horizontal shift when meta loads */}
            <Button size="sm" onClick={onOpenMethodology} className="min-w-[164px] justify-center">
              {meta ? (
                <span className="tabular-nums">Data through {meta.dataset_max_decision_date}</span>
              ) : (
                <Skeleton className="h-3.5 w-32" />
              )}
            </Button>

            <Button size="sm" onClick={onOpenCommandPalette}>
              <IconSearch className="h-3.5 w-3.5" />
              <span>Search</span>
              <kbd className="tabular-nums hidden text-xs text-ink-muted sm:inline">Cmd+K</kbd>
            </Button>
          </div>
        </header>

        <main className={`flex min-w-0 flex-1 flex-col ${isSplitLocked ? "min-h-0 overflow-hidden" : ""}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
