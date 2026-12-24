import { useEffect, useMemo, useState } from "react";
import { buildFilingsCsvUrl, fetchFilings } from "../lib/api";
import {
  formatCaseStatus,
  formatIntentTier,
  formatQuarterLabel,
  formatUsd,
  formatWageDelta,
  formatWageLevel,
} from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type { FilingItem, FilterState } from "../lib/types";
import { FilterBar } from "../components/FilterBar";
import { IconDownload } from "../components/primitives/Icons";
import { useAnnouncer } from "../components/primitives/LiveAnnouncer";
import { StickyDataTable, type TableColumn } from "../components/primitives/StickyDataTable";

interface FilingLedgerProps {
  filters: FilterState;
  onChangeFilters: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
  onSelectEmployerInTriage: (employerId: string) => void;
  onOpenFieldManual: (termId?: ManualTermId) => void;
}

const PAGE_SIZE = 50;

export function FilingLedger({
  filters,
  onChangeFilters,
  onResetFilters,
  onSelectEmployerInTriage,
  onOpenFieldManual,
}: FilingLedgerProps) {
  const announce = useAnnouncer();
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<FilingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sortKey, setSortKey] = useState<string>("decision_date");
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("descending");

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
    filters.employerId,
    filters.caseStatus,
  ]);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetchFilings(filters, PAGE_SIZE, offset, ctrl.signal)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load filings.");
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [filters, offset]);

  const handleSort = (key: string) => {
    const nextDir: "ascending" | "descending" =
      sortKey === key && sortDir === "ascending" ? "descending" : "ascending";
    setSortKey(key);
    setSortDir(nextDir);
    announce(`Sorted filing ledger by ${key}, ${nextDir}.`);
  };

  const sortedItems = useMemo(() => {
    const factor = sortDir === "ascending" ? 1 : -1;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return [...items].sort((a, b) => {
      switch (sortKey) {
        case "annual_offered_wage":
          return factor * ((a.annual_offered_wage ?? 0) - (b.annual_offered_wage ?? 0));
        case "wage_floor_delta":
          return factor * ((a.wage_floor_delta ?? 0) - (b.wage_floor_delta ?? 0));
        case "direct_employer_score":
          return factor * (a.direct_employer_score - b.direct_employer_score);
        case "employer_name":
          return factor * collator.compare(a.employer_name, b.employer_name);
        case "decision_date":
        default:
          return factor * collator.compare(a.decision_date ?? "", b.decision_date ?? "");
      }
    });
  }, [items, sortKey, sortDir]);

  const columns: TableColumn<FilingItem>[] = [
    {
      key: "employer_name",
      header: "Company & Case #",
      sortable: true,
      isRowHeader: true,
      render: (row) => (
        <div className="min-w-[180px] max-w-[260px]">
          <button
            type="button"
            onClick={() => onSelectEmployerInTriage(row.legal_entity_id)}
            className="block max-w-full truncate text-left font-semibold text-accent-navy hover:underline"
          >
            {row.employer_name}
          </button>
          <details className="mt-0.5 text-[11px] font-normal text-ink-muted">
            <summary className="tabular-nums cursor-pointer select-none hover:text-ink-primary">
              {row.case_number}
            </summary>
            <div className="mt-1 space-y-0.5 rounded-xs border border-stroke-subtle bg-surface-2 p-2 text-[11px] text-ink-secondary">
              <div>Status: {formatCaseStatus(row.case_status)}</div>
              <div>Filing Type: {formatIntentTier(row.intent_tier)}</div>
              {row.worksite_address && <div>Worksite Street: {row.worksite_address}</div>}
              {row.poc_name && (
                <div>
                  Contact: {row.poc_name} {row.poc_title ? `(${row.poc_title})` : ""}
                </div>
              )}
              {row.poc_phone && <div className="tabular-nums">Phone: {row.poc_phone}</div>}
              {row.uses_60k_exemption && (
                <div className="font-semibold text-signal-warning">Claimed $60k / Master&apos;s recruitment exemption</div>
              )}
              <div>
                SOC: <span className="tabular-nums">{row.soc_code}</span> ({row.soc_title})
              </div>
              <div className="tabular-nums">
                Received {row.received_date} · Start {row.begin_date}
              </div>
              {row.source_quarter && <div>Source: {formatQuarterLabel(row.source_quarter)}</div>}
            </div>
          </details>
        </div>
      ),
    },
    {
      key: "job_title",
      header: "Job Title",
      render: (row) => <div className="max-w-[210px] truncate text-ink-primary">{row.job_title}</div>,
    },
    {
      key: "poc_email",
      header: "Filing Contact Email",
      render: (row) =>
        row.poc_email ? (
          <div className="max-w-[210px]">
            <a
              href={`mailto:${encodeURIComponent(row.poc_email)}?subject=${encodeURIComponent(`Local U.S. Applicant — ${row.job_title ?? "Role"} (${row.worksite_city ?? ""}, ${row.worksite_state ?? ""})`)}`}
              className="block truncate font-mono text-[11px] text-accent-navy hover:underline"
            >
              {row.poc_email}
            </a>
            <span className={`text-[10px] ${row.poc_email_is_direct ? "text-signal-positive" : "text-signal-warning"}`}>
              {row.poc_email_is_direct ? "Direct Company" : "Outside Law Firm"}
            </span>
          </div>
        ) : (
          <span className="text-ink-muted">--</span>
        ),
    },
    {
      key: "worksite",
      header: "Worksite",
      render: (row) => (
        <div className="whitespace-nowrap">
          <span>
            {row.worksite_city}, {row.worksite_state}
          </span>{" "}
          <span className="tabular-nums text-ink-muted">{row.zip5}</span>
        </div>
      ),
    },
    {
      key: "pw_wage_level",
      header: "Pay Tier",
      render: (row) => <span className="whitespace-nowrap">{formatWageLevel(row.pw_wage_level, true)}</span>,
    },
    {
      key: "annual_offered_wage",
      header: "Offered Pay",
      align: "right",
      sortable: true,
      render: (row) => <span className="tabular-nums font-medium text-ink-primary">{formatUsd(row.annual_offered_wage)}</span>,
    },
    {
      key: "wage_floor_delta",
      header: "Over Legal Min",
      align: "right",
      sortable: true,
      render: (row) => <span className="tabular-nums">{formatWageDelta(row.wage_floor_delta)}</span>,
    },
    {
      key: "decision_date",
      header: "Approved Date",
      align: "right",
      sortable: true,
      render: (row) => <span className="tabular-nums whitespace-nowrap">{row.decision_date}</span>,
    },
  ];

  return (
    <div className="flex flex-col">
      <FilterBar
        filters={filters}
        onChange={onChangeFilters}
        onReset={onResetFilters}
        mode="ledger"
        onOpenFieldManual={onOpenFieldManual}
        trailingSlot={
          <a
            href={buildFilingsCsvUrl(filters)}
            download
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2"
          >
            <IconDownload />
            <span>Export CSV</span>
          </a>
        }
      />

      <div className="space-y-3 p-4">
        {filters.employerId && (
          <div className="flex items-center justify-between rounded-sm border border-stroke-subtle bg-tint-navy px-3 py-2 text-xs text-accent-navy">
            <span>Filtered to single employer entity ID: {filters.employerId}</span>
            <button
              type="button"
              onClick={() => onChangeFilters({ employerId: "" })}
              className="font-semibold underline hover:text-ink-primary"
            >
              Clear Employer Filter
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-sm border border-stroke-default bg-tint-critical px-3 py-2 text-xs text-signal-critical">
            {error}
          </div>
        )}

        <StickyDataTable
          caption={
            loading
              ? "Loading DOL LCA filings ledger..."
              : `DOL LCA Filings Ledger — ${total.toLocaleString()} matching records (showing ${
                  total > 0 ? offset + 1 : 0
                }–${Math.min(offset + PAGE_SIZE, total)})`
          }
          columns={columns}
          rows={sortedItems}
          rowKey={(r) => r.case_number}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={handleSort}
          emptyMessage="No DOL filings match the current filter criteria."
        />

        <div className="flex items-center justify-between text-xs">
          <span className="tabular-nums text-ink-muted">
            Page {Math.floor(offset / PAGE_SIZE) + 1} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              className="inline-flex h-8 items-center rounded-sm border border-stroke-default bg-surface-1 px-3 font-medium text-ink-primary transition-colors hover:border-stroke-strong disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              className="inline-flex h-8 items-center rounded-sm border border-stroke-default bg-surface-1 px-3 font-medium text-ink-primary transition-colors hover:border-stroke-strong disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
