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
import { IconChevronRight, IconSearch, IconShield } from "./primitives/Icons";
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

  // Deep-link to a specific term whenever the drawer opens targeting activeTermId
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
      title="Public Field Manual & Plain-English Term Guide"
      subtitle="How to read H-1B visa filings, pay floors, recruitment loopholes, and direct company contacts"
    >
      {/* Sticky Search & Chapter Filter Bar */}
      <search
        aria-label="Search terminology manual"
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
              placeholder="Search any term (e.g. $60k exemption, transfer, Level I, dependent, body shop)..."
              className="h-8 w-full rounded-sm border border-stroke-default bg-surface-1 pl-8 pr-3 text-xs text-ink-primary placeholder:text-ink-muted transition-colors hover:border-stroke-strong fc-surface"
            />
          </div>

          <button
            type="button"
            disabled={isSearching || filteredTerms.length === 0}
            aria-expanded={allVisibleExpanded}
            onClick={toggleAllVisible}
            className="inline-flex h-8 shrink-0 items-center rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-3 disabled:opacity-45"
          >
            {allVisibleExpanded ? "Collapse All" : "Expand All"}
          </button>
        </div>

        <div role="group" aria-label="Filter by manual chapter" className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={category === "all"}
            onClick={() => setCategory("all")}
            className={`inline-flex h-7 items-center rounded-sm border px-2 text-xs transition-colors ${
              category === "all"
                ? "border-accent-navy border-b-2 bg-surface-1 font-semibold text-accent-navy"
                : "border-stroke-subtle bg-surface-2 text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
            }`}
          >
            All ({FIELD_MANUAL_TERMS.length})
          </button>
          {MANUAL_CATEGORIES.map((cat) => {
            const active = category === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat.key)}
                className={`inline-flex h-7 items-center rounded-sm border px-2 text-xs transition-colors ${
                  active
                    ? "border-accent-navy border-b-2 bg-surface-1 font-semibold text-accent-navy"
                    : "border-stroke-subtle bg-surface-2 text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
                }`}
              >
                {cat.shortLabel}
              </button>
            );
          })}
        </div>
      </search>

      {/* 30-Second Public Walkthrough (shown at rest when not searching) */}
      {!isSearching && category === "all" && (
        <section aria-labelledby="manual-walkthrough-heading" className="bg-surface-1 px-4 py-3.5">
          <h2 id="manual-walkthrough-heading" className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            How to Read This Site in 30 Seconds
          </h2>
          <div className="mt-2 grid grid-cols-1 gap-px overflow-hidden rounded-sm border border-stroke-subtle bg-stroke-subtle sm:grid-cols-3">
            <div className="bg-surface-2 p-2.5 text-xs">
              <div className="font-semibold text-ink-primary">1. What These Filings Are</div>
              <p className="mt-1 leading-relaxed text-ink-secondary">
                Official U.S. Department of Labor wage filings (LCAs) submitted before a company sponsors an H-1B, E-3,
                or H-1B1 visa. They show certified hiring intent and pay, not guaranteed live job ads.
              </p>
            </div>
            <div className="bg-surface-2 p-2.5 text-xs">
              <div className="font-semibold text-ink-primary">2. Spotting Red Flags</div>
              <p className="mt-1 leading-relaxed text-ink-secondary">
                Watch for heavy Level I–II (17th–34th percentile) pay, $0-over-minimum offers, &gt;15% H-1B dependency,
                and the 1998 $60,000 exemption used to bypass U.S.-worker recruitment rules.
              </p>
            </div>
            <div className="bg-surface-2 p-2.5 text-xs">
              <div className="font-semibold text-ink-primary">3. Reaching Out Directly</div>
              <p className="mt-1 leading-relaxed text-ink-secondary">
                Filter to Direct Employers and use the official DOL filing contact email alongside the company careers
                page—offering immediate start, $0 visa/legal fees, and zero lottery risk.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Chapter Accordions (Non-exclusive native <details>, zero headings inside <summary>) */}
      {groupedChapters.length === 0 ? (
        <div className="p-6 text-center text-xs text-ink-muted">
          No terms matched &ldquo;{query}&rdquo;. Try searching for &ldquo;60k&rdquo;, &ldquo;Level I&rdquo;,
          &ldquo;transfer&rdquo;, &ldquo;dependent&rdquo;, or &ldquo;staffing&rdquo;.
        </div>
      ) : (
        groupedChapters.map(({ category: cat, terms }) => {
          const headingId = `manual-chapter-${cat.key}`;
          return (
            <section key={cat.key} aria-labelledby={headingId} className="bg-surface-1">
              <div className="border-b border-stroke-subtle bg-surface-2 px-4 py-2">
                <h2 id={headingId} className="text-xs font-semibold uppercase tracking-wide text-ink-primary">
                  {cat.label}
                </h2>
                <p className="mt-0.5 text-[11px] text-ink-muted">{cat.description}</p>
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
                      className={`manual-disclosure ${isHighlighted ? "border-l-2 border-accent-navy" : ""}`}
                    >
                      <summary
                        className={`flex cursor-pointer select-none items-start gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-surface-2 ${
                          isHighlighted ? "bg-tint-navy" : "bg-surface-1"
                        }`}
                      >
                        <IconChevronRight
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 ${
                            isOpen ? "rotate-90" : ""
                          }`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-ink-primary">{term.title}</span>
                          <span className="mt-0.5 block text-[11px] text-ink-muted">{term.summary}</span>
                        </span>
                        <span className="hidden shrink-0 rounded-xs border border-stroke-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary sm:inline-block">
                          {term.seenIn}
                        </span>
                      </summary>

                      <div className="space-y-2.5 border-t border-stroke-subtle bg-surface-1 px-4 py-3 pl-9 text-xs leading-relaxed text-ink-secondary">
                        <p>{term.definition}</p>

                        {term.example && (
                          <div className="border-l-2 border-stroke-strong bg-surface-2 px-3 py-2 text-xs text-ink-secondary">
                            <span className="font-semibold text-ink-primary">Example: </span>
                            {term.example}
                          </div>
                        )}

                        <p>
                          <span className="font-semibold text-ink-primary">Why it matters to you: </span>
                          {term.whyItMatters}
                        </p>

                        {term.id === "dol-dates-and-cutoff" && meta && (
                          <p className="tabular-nums rounded-xs border border-stroke-subtle bg-surface-2 px-2.5 py-1.5 text-[11px] text-ink-secondary">
                            Currently loaded: {meta.fiscal_quarters_loaded.map(formatQuarterLabel).join(", ")} (latest
                            DOL decision date: <strong className="text-ink-primary">{meta.dataset_max_decision_date}</strong>).
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke-subtle pt-2 text-[11px] text-ink-muted">
                          <span>Official source / rule: {term.legalBasis}</span>
                          {term.showRightsLink && (
                            <button
                              type="button"
                              onClick={onOpenWorkerRights}
                              className="inline-flex items-center gap-1 font-semibold text-accent-navy hover:underline"
                            >
                              <IconShield className="h-3.5 w-3.5" />
                              <span>Open Official Reporting Links (DOJ / DOL)</span>
                            </button>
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
