import { useEffect, useState } from "react";
import { EmployerDossier } from "../components/EmployerDossier";
import { FilterBar } from "../components/FilterBar";
import { Badge, type ExceptionBadgeTone } from "../components/primitives/Badge";
import { Button } from "../components/primitives/Button";
import { ClickableRow } from "../components/primitives/ClickableRow";
import { IconBookmark } from "../components/primitives/Icons";
import { MetricStrip, type MetricItem } from "../components/primitives/MetricStrip";
import { PaginationBar } from "../components/primitives/PaginationBar";
import { Skeleton } from "../components/primitives/Skeleton";
import { fetchEmployerDossier, fetchEmployers } from "../lib/api";
import { formatUsd } from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type {
  AreaSummaryMetrics,
  EmployerDossier as EmployerDossierType,
  EmployerSummary,
  FilterState,
} from "../lib/types";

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

function getRowExceptionBadge(emp: EmployerSummary): { label: string; tone: ExceptionBadgeTone } | null {
  if (emp.watchlist_tags.includes("WILLFUL_VIOLATOR")) {
    return { label: "Violator", tone: "critical" };
  }
  if (emp.score_band === "STAFFING") {
    return { label: "Staffing", tone: "critical" };
  }
  if (emp.exemption_60k_filings > 0) {
    return { label: "$60k exempt", tone: "warning" };
  }
  if (emp.score_band === "MIXED") {
    return { label: "Consulting", tone: "neutral" };
  }
  if (emp.watchlist_tags.includes("PAYS_BARE_MINIMUM")) {
    return { label: "Min pay", tone: "warning" };
  }
  return null;
}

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

  const metricItems: MetricItem[] = [
    {
      key: "new-transfer",
      label: "New & Transfer Filings",
      value: areaSummary ? areaSummary.new_and_transfer_filings.toLocaleString() : "",
      helpTermId: "new-and-transfer-visa-jobs",
      helpLabel: "New and Transfer Visa Jobs",
    },
    {
      key: "entry-junior",
      label: "Entry & Junior Pay (L1-L2)",
      value: areaSummary ? areaSummary.entry_junior_filings.toLocaleString() : "",
      subvalue: areaSummary ? `(${areaSummary.entry_junior_pct}%)` : undefined,
      helpTermId: "prevailing-wage-levels",
      helpLabel: "Entry and Junior Pay Tiers",
    },
    {
      key: "legal-min",
      label: "At Legal Minimum",
      value: areaSummary ? areaSummary.bare_minimum_filings.toLocaleString() : "",
      subvalue: areaSummary ? `(${areaSummary.bare_minimum_pct}%)` : undefined,
      tone: areaSummary && areaSummary.bare_minimum_filings > 0 ? "warning" : "default",
      helpTermId: "over-legal-min-bare-minimum",
      helpLabel: "At Legal Minimum Floor",
    },
    {
      key: "direct-email",
      label: "With Direct Email",
      value: areaSummary ? areaSummary.direct_email_employers.toLocaleString() : "",
      subvalue: areaSummary ? `of ${areaSummary.matching_employers.toLocaleString()}` : undefined,
      helpTermId: "direct-vs-law-firm-email",
      helpLabel: "Direct Company Email vs. Law Firm Email",
    },
  ];

  const showListSkeleton = listLoading && employers.length === 0;

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <FilterBar
        filters={filters}
        onChange={onChangeFilters}
        onReset={onResetFilters}
        mode="triage"
        onOpenFieldManual={onOpenFieldManual}
      />

      {/* Permanent Area Overview Strip (zero vertical jump on initial load) */}
      <MetricStrip
        ariaLabel="Area summary"
        items={metricItems}
        loading={listLoading && !areaSummary}
        surface="surface-1"
        onExplainTerm={onOpenFieldManual}
      />

      {/* Split-pane containment on desktop (FE-LAY-1) */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[minmax(340px,420px)_1fr] lg:overflow-hidden">
        {/* Left Queue Pane */}
        <section
          aria-label="Companies"
          aria-busy={listLoading}
          className="flex min-h-0 flex-col border-b border-stroke-subtle bg-surface-1 lg:border-b-0 lg:border-r"
        >
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-stroke-subtle bg-surface-2 px-4 text-xs">
            {showListSkeleton ? (
              <Skeleton className="h-4 w-28" />
            ) : (
              <span className="font-semibold text-ink-primary">{total.toLocaleString()} companies</span>
            )}
            <span className="tabular-nums text-ink-muted">
              {total > 0 ? `${offset + 1}-${Math.min(offset + PAGE_SIZE, total)}` : "0"}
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
                ZIP <span className="tabular-nums font-semibold">{filters.zip5}</span> not found in Census ZCTA data.
                Try a nearby ZIP or filter by State.
              </div>
            )}

            {showListSkeleton &&
              Array.from({ length: 10 }, (_, idx) => (
                <div key={`row-skel-${idx}`} className="space-y-2 px-4 py-3">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3.5 w-56" />
                </div>
              ))}

            {!listLoading && zipFound && employers.length === 0 && (
              <div className="p-6 text-center text-xs text-ink-muted">
                No companies match these filters. Widen the radius or reset filters.
              </div>
            )}

            {employers.map((emp) => {
              const selected = emp.legal_entity_id === selectedEmployerId;
              const tracked = trackedIds.has(emp.legal_entity_id);
              const exceptionBadge = getRowExceptionBadge(emp);

              return (
                <ClickableRow key={emp.legal_entity_id} selected={selected} className="flex items-start justify-between gap-2 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectEmployerId(emp.legal_entity_id)}
                    className="row-primary-action min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-xs font-semibold text-ink-primary">{emp.display_name}</span>
                      {exceptionBadge && <Badge tone={exceptionBadge.tone}>{exceptionBadge.label}</Badge>}
                    </div>
                    <div className="mt-1 flex items-center gap-3 truncate text-xs text-ink-muted">
                      <span className="tabular-nums font-medium text-ink-secondary">
                        {emp.matched_external_filings} new
                      </span>
                      <span className="tabular-nums">{formatUsd(emp.median_offered_wage_usd)}</span>
                      {emp.poc_email && !emp.poc_email_is_direct && (
                        <span className="truncate text-signal-warning">Law firm email</span>
                      )}
                    </div>
                  </button>

                  <Button
                    variant={tracked ? "secondary" : "ghost"}
                    size="icon"
                    active={tracked}
                    aria-label={tracked ? `Remove ${emp.display_name} from My Outreach` : `Save ${emp.display_name}`}
                    aria-pressed={tracked}
                    onClick={() => onToggleTrackFromSummary(emp)}
                    className="mt-0.5"
                  >
                    <IconBookmark filled={tracked} />
                  </Button>
                </ClickableRow>
              );
            })}
          </div>

          <PaginationBar
            compact
            offset={offset}
            pageSize={PAGE_SIZE}
            total={total}
            onPrevious={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            onNext={() => setOffset((o) => o + PAGE_SIZE)}
          />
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
