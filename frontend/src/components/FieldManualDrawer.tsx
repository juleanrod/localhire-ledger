import { useEffect, useId, useMemo, useState } from "react";
import { formatQuarterLabel } from "../lib/discourse";
import {
  FIELD_MANUAL_TERMS,
  MANUAL_CATEGORIES,
  searchManualTerms,
  type ManualCategoryKey,
  type ManualTermId,
} from "../lib/fieldManual";
import type { SnapshotMeta } from "../lib/types";
import { Button } from "./primitives/Button";
import { IconChevronRight, IconSearch, IconShield } from "./primitives/Icons";
import { SectionHeader } from "./primitives/SectionHeader";
import { SheetDrawer } from "./primitives/SheetDrawer";

interface FieldManualDrawerProps {
  open: boolean;
  activeTermId: ManualTermId | null;
  onClose: () => void;
  onOpenWorkerRights: () => void;
  meta: SnapshotMeta | null;
}

const DEFAULT_OPEN_TERMS: ManualTermId[] = [
  "new-and-transfer-visa-jobs",
  "prevailing-wage-levels",
  "60k-recruitment-exemption",
];

export function FieldManualDrawer({
  open,
  activeTermId,
  onClose,
  onOpenWorkerRights,
  meta,
}: FieldManualDrawerProps) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ManualCategoryKey | "all">("all");
  const [openIds, setOpenIds] = useState<Set<ManualTermId>>(() => new Set(DEFAULT_OPEN_TERMS));

  useEffect(() => {
    if (!open || !activeTermId) return;
    setQuery("");
    setCategory("all");
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.add(activeTermId);
      return next;
    });

    const raf = window.requestAnimationFrame(() => {
      const el = document.getElementById(`manual-term-${activeTermId}`);
      if (!el) return;
      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "nearest" });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, activeTermId]);

  const filteredTerms = useMemo(() => searchManualTerms(query, category), [query, category]);
  const isSearching = query.trim().length > 0;

  const groupedChapters = useMemo(() => {
    return MANUAL_CATEGORIES.map((cat) => ({
      category: cat,
      terms: filteredTerms.filter((t) => t.category === cat.key),
    })).filter((g) => g.terms.length > 0);
  }, [filteredTerms]);

  const allVisibleExpanded = useMemo(() => {
    if (filteredTerms.length === 0) return false;
    if (isSearching) return true;
    return filteredTerms.every((t) => openIds.has(t.id));
  }, [filteredTerms, isSearching, openIds]);

  const toggleAllVisible = () => {
    if (isSearching) return;
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (allVisibleExpanded) {
        for (const t of filteredTerms) next.delete(t.id);
      } else {
        for (const t of filteredTerms) next.add(t.id);
      }
      return next;
    });
  };

  const toggleOne = (id: ManualTermId, nextOpen: boolean) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (nextOpen) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  return (
    <SheetDrawer
      open={open}
      onClose={onClose}
      widthClass="w-[min(44rem,95%)]"
      title="Term Guide"
      subtitle="Plain definitions for visa filings, pay floors, exemptions, and contacts"
    >
      <search
        aria-label="Search term guide"
        className="sticky top-0 z-10 border-b border-stroke-default bg-surface-2 px-4 py-3"
      >
        <div className="flex items-center gap-2">
          <div className="relative flex flex-1 items-center">
            <label htmlFor={searchId} className="visually-hidden">
              Search visa terms, pay tiers, exemptions, or fields
            </label>
            <IconSearch className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-muted" />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search terms (60k exemption, transfer, Level I, dependent)..."
              className="h-8 w-full rounded-sm border border-stroke-default bg-surface-1 pl-8 pr-3 text-xs text-ink-primary placeholder:text-ink-muted transition-colors hover:border-stroke-strong fc-surface"
            />
          </div>

          <Button
            size="md"
            disabled={isSearching || filteredTerms.length === 0}
            aria-expanded={allVisibleExpanded}
            onClick={toggleAllVisible}
          >
            {allVisibleExpanded ? "Collapse All" : "Expand All"}
          </Button>
        </div>

        <div role="group" aria-label="Filter by chapter" className="mt-2 flex flex-wrap items-center gap-1.5">
          <Button
            variant="toggle"
            size="sm"
            active={category === "all"}
            aria-pressed={category === "all"}
            onClick={() => setCategory("all")}
          >
            All ({FIELD_MANUAL_TERMS.length})
          </Button>
          {MANUAL_CATEGORIES.map((cat) => (
            <Button
              key={cat.key}
              variant="toggle"
              size="sm"
              active={category === cat.key}
              aria-pressed={category === cat.key}
              onClick={() => setCategory(cat.key)}
            >
              {cat.shortLabel}
            </Button>
          ))}
        </div>
      </search>

      {groupedChapters.length === 0 ? (
        <div className="p-6 text-center text-xs text-ink-muted">
          No terms matched "{query}". Try "60k", "Level I", "transfer", "dependent", or "staffing".
        </div>
      ) : (
        groupedChapters.map(({ category: cat, terms }) => {
          const headingId = `manual-chapter-${cat.key}`;
          return (
            <section key={cat.key} aria-labelledby={headingId} className="bg-surface-1">
              <div className="border-b border-stroke-subtle bg-surface-2 px-4 py-2">
                <SectionHeader as="h2" id={headingId} title={cat.label} />
              </div>

              <div className="divide-y divide-stroke-subtle">
                {terms.map((term) => {
                  const isOpen = isSearching || openIds.has(term.id);
                  const isHighlighted = activeTermId === term.id;
                  return (
                    <details
                      key={term.id}
                      id={`manual-term-${term.id}`}
                      open={isOpen}
                      onToggle={(e) => {
                        if (isSearching) return;
                        toggleOne(term.id, e.currentTarget.open);
                      }}
                      className="manual-disclosure"
                    >
                      <summary
                        className={`flex cursor-pointer select-none items-center gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-surface-2 ${
                          isHighlighted ? "bg-tint-navy" : "bg-surface-1"
                        }`}
                      >
                        <IconChevronRight
                          className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 ${
                            isOpen ? "rotate-90" : ""
                          }`}
                        />
                        <span className="min-w-0 flex-1 font-semibold text-ink-primary">{term.title}</span>
                      </summary>

                      <div className="space-y-2 border-t border-stroke-subtle bg-surface-1 px-4 py-3 pl-9 text-xs leading-relaxed text-ink-secondary">
                        <p>{term.definition}</p>

                        {term.example && (
                          <p className="rounded-sm border border-stroke-subtle bg-surface-2 px-3 py-2 text-xs text-ink-secondary">
                            <span className="font-semibold text-ink-primary">Example: </span>
                            {term.example}
                          </p>
                        )}

                        <p>
                          <span className="font-semibold text-ink-primary">Why it matters: </span>
                          {term.whyItMatters}
                        </p>

                        {term.id === "dol-dates-and-cutoff" && meta && (
                          <p className="tabular-nums rounded-xs border border-stroke-subtle bg-surface-2 px-2.5 py-1.5 text-xs text-ink-secondary">
                            Loaded: {meta.fiscal_quarters_loaded.map(formatQuarterLabel).join(", ")} (latest decision{" "}
                            <strong className="text-ink-primary">{meta.dataset_max_decision_date}</strong>).
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke-subtle pt-2 text-xs text-ink-muted">
                          <span>Source: {term.legalBasis}</span>
                          {term.showRightsLink && (
                            <Button variant="ghost" size="sm" onClick={onOpenWorkerRights}>
                              <IconShield className="h-3.5 w-3.5" />
                              <span>Report Violations</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </SheetDrawer>
  );
}
