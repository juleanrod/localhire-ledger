import React, { useEffect, useId, useMemo, useState } from "react";
import { fetchEmployers, fetchGeoSuggestions } from "../lib/api";
import { searchManualTerms, type ManualTermId } from "../lib/fieldManual";
import type { EmployerSummary, FilterState, GeoSuggestion, ViewKey } from "../lib/types";
import { DialogModal } from "./primitives/DialogModal";
import { IconSearch } from "./primitives/Icons";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  filters: FilterState;
  onNavigateView: (view: ViewKey) => void;
  onApplyFilterPatch: (patch: Partial<FilterState>) => void;
  onSelectEmployer: (employerId: string) => void;
  onOpenFieldManual: (termId?: ManualTermId) => void;
  onOpenWorkerRights: () => void;
  onOpenMethodology: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  meta?: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  filters,
  onNavigateView,
  onApplyFilterPatch,
  onSelectEmployer,
  onOpenFieldManual,
  onOpenWorkerRights,
  onOpenMethodology,
}: CommandPaletteProps) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [geoHits, setGeoHits] = useState<GeoSuggestion[]>([]);
  const [empHits, setEmpHits] = useState<EmployerSummary[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setGeoHits([]);
      setEmpHits([]);
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setGeoHits([]);
      setEmpHits([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      Promise.all([
        fetchGeoSuggestions(trimmed, 5, ctrl.signal).catch(() => ({ items: [] as GeoSuggestion[] })),
        fetchEmployers({ ...filters, q: trimmed, state: "", zip5: "" }, 5, 0, ctrl.signal).catch(() => ({
          items: [] as EmployerSummary[],
        })),
      ]).then(([g, e]) => {
        setGeoHits(g.items);
        setEmpHits(e.items);
        setActiveIdx(0);
      });
    }, 140);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, open]);

  const manualHits = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];
    return searchManualTerms(trimmed, "all").slice(0, 4);
  }, [query]);

  const items: PaletteItem[] = [
    ...manualHits.map((term) => ({
      id: `manual-${term.id}`,
      group: "Field Manual",
      label: term.title,
      meta: "Definition",
      run: () => {
        onClose();
        onOpenFieldManual(term.id);
      },
    })),
    ...empHits.map((e) => ({
      id: `emp-${e.legal_entity_id}`,
      group: "Direct Employers",
      label: e.display_name,
      meta: `Score ${e.direct_employer_score} · ${e.matched_external_filings} ext`,
      run: () => {
        onSelectEmployer(e.legal_entity_id);
        onNavigateView("triage");
        onClose();
      },
    })),
    ...geoHits.map((g) => ({
      id: `geo-${g.kind}-${g.value}`,
      group: "Locations",
      label: g.label,
      meta: `${g.certified_direct_filings.toLocaleString()} filings`,
      run: () => {
        if (g.kind === "STATE") {
          onApplyFilterPatch({ state: g.value, zip5: "", radiusMiles: "" });
        } else if (g.kind === "ZIP5") {
          onApplyFilterPatch({ state: "", zip5: g.value, radiusMiles: "25" });
        } else {
          onApplyFilterPatch({ state: g.state, q: g.value.split(",")[0] ?? "" });
        }
        onNavigateView("triage");
        onClose();
      },
    })),
    {
      id: "nav-triage",
      group: "Views",
      label: "Go to Find Companies & Direct Contacts",
      run: () => {
        onNavigateView("triage");
        onClose();
      },
    },
    {
      id: "nav-board",
      group: "Views",
      label: "Go to My Outreach Tracker",
      run: () => {
        onNavigateView("board");
        onClose();
      },
    },
    {
      id: "nav-ledger",
      group: "Views",
      label: "Go to All Visa Filings",
      run: () => {
        onNavigateView("ledger");
        onClose();
      },
    },
    {
      id: "preset-floor",
      group: "Quick Filters",
      label: "Show Entry-Level & Bare-Minimum Pay Filers (Levels I–II)",
      run: () => {
        onApplyFilterPatch({ wageLevel: "I,II", sort: "wage_delta_asc", watchlistOnly: false });
        onNavigateView("triage");
        onClose();
      },
    },
    {
      id: "preset-watchlist",
      group: "Quick Filters",
      label: "Show Heavy H-1B & $60k Loophole Watchlist",
      run: () => {
        onApplyFilterPatch({ watchlistOnly: true, minScore: "0", intentOnly: false, sort: "exemption_desc" });
        onNavigateView("triage");
        onClose();
      },
    },
    {
      id: "open-manual",
      group: "Resources",
      label: "Open Public Field Manual & Plain-English Glossary (?)",
      run: () => {
        onClose();
        onOpenFieldManual();
      },
    },
    {
      id: "open-rights",
      group: "Resources",
      label: "Open U.S. Worker Rights & Reporting (DOJ IER / DOL WHD)",
      run: () => {
        onClose();
        onOpenWorkerRights();
      },
    },
    {
      id: "open-method",
      group: "Resources",
      label: "Open Data Freshness & Scoring Methodology",
      run: () => {
        onClose();
        onOpenMethodology();
      },
    },
  ];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % Math.max(1, items.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + Math.max(1, items.length)) % Math.max(1, items.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[activeIdx]?.run();
    }
  };

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      title="Command Palette"
      subtitle="Jump to any employer, 5-digit ZIP, state, or workflow"
      maxWidthClass="max-w-lg"
    >
      <div className="border-b border-stroke-subtle bg-surface-1 p-3">
        <label htmlFor={inputId} className="visually-hidden">
          Search employers, ZIP codes, states, or commands
        </label>
        <div className="relative flex items-center">
          <IconSearch className="pointer-events-none absolute left-2.5 h-4 w-4 text-ink-muted" />
          <input
            id={inputId}
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type an employer (e.g. Stripe), ZIP (94105), or state (TX)..."
            className="h-9 w-full rounded-sm border border-stroke-default bg-surface-1 pl-9 pr-3 text-xs text-ink-primary placeholder:text-ink-muted"
          />
        </div>
      </div>

      <ul role="listbox" aria-label="Command results" className="divide-y divide-stroke-subtle py-1 text-xs">
        {items.map((item, idx) => (
          <li key={item.id} role="option" aria-selected={idx === activeIdx}>
            <button
              type="button"
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={item.run}
              className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left transition-colors ${
                idx === activeIdx ? "bg-surface-2 text-ink-primary" : "text-ink-secondary"
              }`}
            >
              <div className="min-w-0">
                <span className="mr-2 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                  {item.group}
                </span>
                <span className="font-medium text-ink-primary">{item.label}</span>
              </div>
              {item.meta && <span className="tabular-nums shrink-0 text-[11px] text-ink-muted">{item.meta}</span>}
            </button>
          </li>
        ))}
      </ul>
    </DialogModal>
  );
}
