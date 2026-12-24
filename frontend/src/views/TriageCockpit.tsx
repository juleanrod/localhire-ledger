import { useEffect, useState } from "react";
import { fetchEmployerDossier, fetchEmployers } from "../lib/api";
import { formatUsd, formatWageDelta } from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type {
  AreaSummaryMetrics,
  EmployerDossier as EmployerDossierType,
  EmployerSummary,
  FilterState,
} from "../lib/types";
import { EmployerDossier } from "../components/EmployerDossier";
import { FilterBar } from "../components/FilterBar";
import { IconBookmark } from "../components/primitives/Icons";
import { TermHelpButton } from "../components/primitives/TermHelpButton";

interface TriageCockpitProps {
  filters: FilterState;
  onChangeFilters: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
  selectedEmployerId: string | null;
  onSelectEmployerId: (id: string) => void;
  trackedIds: Set<string>;
  onToggleTrackFromSummary: (emp: EmployerSummary) => void;
  onToggleTrackFromDossier: (dossier: EmployerDossierType) => void;
  onInspectInLedger: (employerId: string) => void;
  onOpenFieldManual: (termId?: ManualTermId) => void;
  onOpenWorkerRights: () => void;
  onTotalCountChange: (total: number) => void;
}

const PAGE_SIZE = 30;

export function TriageCockpit({
  filters,
  onChangeFilters,
  onResetFilters,
  selectedEmployerId,
  onSelectEmployerId,
  trackedIds,
  onToggleTrackFromSummary,
  onToggleTrackFromDossier,
  onInspectInLedger,
  onOpenFieldManual,
  onOpenWorkerRights,
  onTotalCountChange,
}: TriageCockpitProps) {
  const [offset, setOffset] = useState(0);
  const [employers, setEmployers] = useState<EmployerSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [areaSummary, setAreaSummary] = useState<AreaSummaryMetrics | null>(null);
  const [zipFound, setZipFound] = useState(true);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [dossier, setDossier] = useState<EmployerDossierType | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);

  useEffect(() => {
    setOffset(0);
  }, [
    filters.state,
    filters.zip5,
    filters.radiusMiles,
    filters.q,
    filters.soc,
    filters.wageLevel,
    filters.minScore,
    filters.intentOnly,
    filters.directEmailOnly,
    filters.watchlistOnly,
    filters.sort,
  ]);

  useEffect(() => {
    const ctrl = new AbortController();
    setListLoading(true);
    setListError(null);
    fetchEmployers(filters, PAGE_SIZE, offset, ctrl.signal)
      .then((res) => {
        setEmployers(res.items);
        setTotal(res.total);
        setAreaSummary(res.area_summary);
        setZipFound(res.zip_found);
        onTotalCountChange(res.total);
        if (res.items.length > 0) {
          const stillPresent = selectedEmployerId && res.items.some((e) => e.legal_entity_id === selectedEmployerId);
          if (!stillPresent) {
            onSelectEmployerId(res.items[0]!.legal_entity_id);
          }
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setListError(err instanceof Error ? err.message : "Failed to load companies.");
      })
      .finally(() => setListLoading(false));
    return () => ctrl.abort();
  }, [filters, offset]);

  useEffect(() => {
    if (!selectedEmployerId) {
      setDossier(null);
      return;
    }
    const ctrl = new AbortController();
    setDossierLoading(true);
    setDossierError(null);
    fetchEmployerDossier(selectedEmployerId, filters, ctrl.signal)
      .then((d) => setDossier(d))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setDossierError(err instanceof Error ? err.message : "Failed to load company profile.");
      })
      .finally(() => setDossierLoading(false));
    return () => ctrl.abort();
  }, [selectedEmployerId, filters.state, filters.zip5, filters.radiusMiles]);

  const scopeLabel = filters.zip5
    ? filters.radiusMiles
      ? `within ${filters.radiusMiles} mi of ${filters.zip5}`
      : `in ZIP ${filters.zip5}`
    : filters.state
      ? `in ${filters.state}`
      : "nationwide";

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <FilterBar
        filters={filters}
        onChange={onChangeFilters}
        onReset={onResetFilters}
        mode="triage"
        onOpenFieldManual={onOpenFieldManual}
      />

      {/* Live Area Overview Strip — Plain-English summary of current filter slice */}
      {areaSummary && (
        <section
          aria-label={`Area summary ${scopeLabel}`}
          className="grid shrink-0 grid-cols-2 gap-px border-b border-stroke-default bg-stroke-subtle lg:grid-cols-4"
        >
          <div className="bg-surface-1 px-4 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">New &amp; Transfer Visa Jobs ({scopeLabel})</span>
              <TermHelpButton
                termId="new-and-transfer-visa-jobs"
                label="New and Transfer Visa Jobs"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums text-sm font-semibold text-ink-primary">
              {areaSummary.new_and_transfer_filings.toLocaleString()}
            </div>
          </div>
          <div className="bg-surface-1 px-4 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">Entry / Junior Pay Filings (Levels I–II)</span>
              <TermHelpButton
                termId="prevailing-wage-levels"
                label="Entry and Junior Pay Filings"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums text-sm font-semibold text-ink-primary">
              {areaSummary.entry_junior_filings.toLocaleString()}{" "}
              <span className="text-xs font-normal text-ink-muted">({areaSummary.entry_junior_pct}%)</span>
            </div>
          </div>
          <div className="bg-surface-1 px-4 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">Paying Bare Legal Minimum Floor</span>
              <TermHelpButton
                termId="over-legal-min-bare-minimum"
                label="Paying Bare Legal Minimum Floor"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums text-sm font-semibold text-signal-warning">
              {areaSummary.bare_minimum_filings.toLocaleString()}{" "}
              <span className="text-xs font-normal text-ink-muted">({areaSummary.bare_minimum_pct}%)</span>
            </div>
          </div>
          <div className="bg-surface-1 px-4 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">Companies With Direct Email</span>
              <TermHelpButton
                termId="direct-vs-law-firm-email"
                label="Direct Company Email vs. Law Firm Email"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums text-sm font-semibold text-signal-positive">
              {areaSummary.direct_email_employers.toLocaleString()}{" "}
              <span className="text-xs font-normal text-ink-muted">of {areaSummary.matching_employers.toLocaleString()}</span>
            </div>
          </div>
        </section>
      )}

      {/* Split-pane containment on desktop (FE-LAY-1) */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[minmax(340px,420px)_1fr] lg:overflow-hidden">
        {/* Left Queue Pane */}
        <section
          aria-label="Companies filing visa sponsorships"
          className="flex min-h-0 flex-col border-b border-stroke-subtle bg-surface-1 lg:border-b-0 lg:border-r"
        >
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-stroke-subtle bg-surface-2 px-4 text-xs">
            <span className="font-semibold text-ink-primary">
              {listLoading ? "Searching..." : `${total.toLocaleString()} Companies`}
            </span>
            <span className="tabular-nums text-ink-muted">
              {total > 0 ? `${offset + 1}–${Math.min(offset + PAGE_SIZE, total)}` : "0 results"}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-stroke-subtle">
            {listError && (
              <div className="p-4 text-xs text-signal-critical" role="alert">
                {listError}
              </div>
            )}

            {!zipFound && (
              <div className="p-4 text-xs text-signal-warning">
                ZIP code <span className="tabular-nums font-semibold">{filters.zip5}</span> was not found in the 2025
                Census ZCTA directory. Try a nearby 5-digit ZIP or filter by State.
              </div>
            )}

            {!listLoading && zipFound && employers.length === 0 && (
              <div className="p-6 text-center text-xs text-ink-muted">
                No companies match these filters. Try widening your ZIP radius or resetting filters.
              </div>
            )}

            {employers.map((emp) => {
              const selected = emp.legal_entity_id === selectedEmployerId;
              const tracked = trackedIds.has(emp.legal_entity_id);
              const badgeCls =
                emp.score_band === "STAFFING"
                  ? "text-signal-critical bg-tint-critical"
                  : emp.watchlist_tags.length > 0 && filters.watchlistOnly
                    ? "text-signal-warning bg-tint-warning"
                    : "text-signal-positive bg-tint-positive";
              const badgeText =
                emp.score_band === "STAFFING"
                  ? "Staffing"
                  : emp.exemption_60k_filings > 0 && filters.watchlistOnly
                    ? `${emp.exemption_60k_filings} $60k ex.`
                    : `Direct ${emp.direct_employer_score}`;

              return (
                <div
                  key={emp.legal_entity_id}
                  className={`group flex items-start justify-between gap-2 px-4 py-2.5 transition-colors ${
                    selected ? "bg-tint-navy" : "bg-surface-1 hover:bg-surface-2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectEmployerId(emp.legal_entity_id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    {/* 2-Zone Card Row 1: Company Name + Clear Status Pill */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-xs font-semibold text-ink-primary">{emp.display_name}</span>
                      <span className={`tabular-nums shrink-0 rounded-xs px-1.5 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                        {badgeText}
                      </span>
                    </div>
                    {/* 2-Zone Card Row 2: Plain-English jobs, pay, and direct email availability */}
                    <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-ink-muted">
                      <span className="tabular-nums font-medium text-ink-secondary">
                        {emp.matched_external_filings} new jobs
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">{formatUsd(emp.median_offered_wage_usd)}</span>
                      <span>·</span>
                      <span className="truncate">
                        {emp.poc_email
                          ? emp.poc_email_is_direct
                            ? "Direct email"
                            : "Law firm email"
                          : formatWageDelta(emp.median_wage_floor_delta_usd)}
                      </span>
                    </div>
                  </button>

                  {/* Quiet 24px micro-control (FE-UX-4) */}
                  <button
                    type="button"
                    aria-label={
                      tracked
                        ? `Remove ${emp.display_name} from My Outreach Tracker`
                        : `Save ${emp.display_name} to My Outreach Tracker`
                    }
                    aria-pressed={tracked}
                    onClick={() => onToggleTrackFromSummary(emp)}
                    className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-xs border transition-colors ${
                      tracked
                        ? "border-accent-teal bg-surface-1 text-accent-navy"
                        : "border-transparent text-ink-muted hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
                    }`}
                  >
                    <IconBookmark filled={tracked} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex h-10 shrink-0 items-center justify-between border-t border-stroke-subtle bg-surface-2 px-4">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              className="inline-flex h-7 items-center rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              className="inline-flex h-7 items-center rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </section>

        {/* Right Independently Scrolling Company Profile */}
        <div className="min-h-0 overflow-y-auto bg-surface-1">
          <EmployerDossier
            dossier={dossier}
            loading={dossierLoading}
            error={dossierError}
            isTracked={Boolean(dossier && trackedIds.has(dossier.legal_entity_id))}
            onToggleTrack={onToggleTrackFromDossier}
            onInspectInLedger={onInspectInLedger}
            onOpenFieldManual={onOpenFieldManual}
            onOpenWorkerRights={onOpenWorkerRights}
          />
        </div>
      </div>
    </div>
  );
}
