import React, { useEffect, useId, useRef, useState } from "react";
import { fetchGeoSuggestions } from "../lib/api";
import {
  CASE_STATUS_FILTER_OPTIONS,
  RADIUS_OPTIONS,
  SCORE_TIER_OPTIONS,
  SOC_OPTIONS,
  SORT_OPTIONS,
  STATE_OPTIONS,
  WAGE_LEVEL_FILTER_OPTIONS,
} from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type { FilterState, GeoSuggestion } from "../lib/types";
import { IconBook, IconSearch } from "./primitives/Icons";
import { TopLayerSelect } from "./primitives/TopLayerSelect";

interface FilterBarProps {
  filters: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  onReset: () => void;
  mode: "triage" | "ledger";
  onOpenFieldManual?: (termId?: ManualTermId) => void;
  trailingSlot?: React.ReactNode;
}

export function FilterBar({ filters, onChange, onReset, mode, onOpenFieldManual, trailingSlot }: FilterBarProps) {
  const queryId = useId();
  const zipId = useId();
  const intentId = useId();
  const directEmailId = useId();

  const [zipSuggestions, setZipSuggestions] = useState<GeoSuggestion[]>([]);
  const [showZipSuggest, setShowZipSuggest] = useState(false);
  const zipWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const val = filters.zip5.trim();
    if (val.length < 2 || val.length >= 5) {
      setZipSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fetchGeoSuggestions(val, 6, ctrl.signal)
        .then((res) => setZipSuggestions(res.items.filter((i) => i.kind === "ZIP5")))
        .catch(() => {});
    }, 150);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [filters.zip5]);

  useEffect(() => {
    const onDocDown = (e: PointerEvent) => {
      if (!zipWrapRef.current?.contains(e.target as Node)) {
        setShowZipSuggest(false);
      }
    };
    document.addEventListener("pointerdown", onDocDown);
    return () => document.removeEventListener("pointerdown", onDocDown);
  }, []);

  const activePreset = filters.watchlistOnly
    ? "watchlist"
    : filters.wageLevel === "I,II"
      ? "low_pay"
      : "direct";

  const hasActiveFilters =
    Boolean(
      filters.state ||
        filters.zip5 ||
        filters.q ||
        filters.soc ||
        filters.wageLevel ||
        filters.employerId ||
        filters.directEmailOnly ||
        filters.watchlistOnly,
    ) ||
    filters.minScore !== "70" ||
    !filters.intentOnly ||
    filters.sort !== "intent_desc" ||
    filters.caseStatus !== "CERTIFIED";

  return (
    <search aria-label="Search and filter companies filing H-1B visas" className="border-b border-stroke-subtle bg-surface-2 px-4 py-2.5">
      {/* Row 1: Plain-English 1-Click Focus Modes (h-7 horizon) */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Quick focus modes" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={activePreset === "direct"}
            onClick={() =>
              onChange({
                minScore: "70",
                wageLevel: "",
                watchlistOnly: false,
                intentOnly: true,
                sort: "intent_desc",
              })
            }
            className={`inline-flex h-7 items-center rounded-sm border px-2.5 text-xs font-medium transition-colors ${
              activePreset === "direct"
                ? "border-accent-navy bg-surface-1 font-semibold text-accent-navy border-b-2"
                : "border-stroke-subtle bg-surface-2 text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
            }`}
          >
            Direct Companies Hiring
          </button>

          <button
            type="button"
            aria-pressed={activePreset === "low_pay"}
            onClick={() =>
              onChange({
                minScore: "70",
                wageLevel: "I,II",
                watchlistOnly: false,
                intentOnly: true,
                sort: "wage_delta_asc",
              })
            }
            className={`inline-flex h-7 items-center rounded-sm border px-2.5 text-xs font-medium transition-colors ${
              activePreset === "low_pay"
                ? "border-accent-navy bg-surface-1 font-semibold text-accent-navy border-b-2"
                : "border-stroke-subtle bg-surface-2 text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
            }`}
          >
            Entry-Level &amp; Bare-Minimum Pay
          </button>

          <button
            type="button"
            aria-pressed={activePreset === "watchlist"}
            onClick={() =>
              onChange({
                minScore: "0",
                wageLevel: "",
                watchlistOnly: true,
                intentOnly: false,
                sort: "exemption_desc",
              })
            }
            className={`inline-flex h-7 items-center rounded-sm border px-2.5 text-xs font-medium transition-colors ${
              activePreset === "watchlist"
                ? "border-signal-critical bg-tint-critical font-semibold text-signal-critical border-b-2"
                : "border-stroke-subtle bg-surface-2 text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
            }`}
          >
            Heavy H-1B &amp; Loophole Watchlist
          </button>
        </div>

        <div className="flex items-center gap-2">
          {onOpenFieldManual && (
            <button
              type="button"
              onClick={() => onOpenFieldManual()}
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-subtle bg-surface-1 px-2.5 text-xs font-medium text-accent-navy transition-colors hover:border-stroke-strong hover:bg-surface-3"
            >
              <IconBook className="h-3.5 w-3.5" />
              <span>Term Guide</span>
            </button>
          )}
          {trailingSlot}
        </div>
      </div>

      {/* Row 2: Uniform h-8 filter controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex items-center">
          <label htmlFor={queryId} className="visually-hidden">
            Search company, job title, or city
          </label>
          <IconSearch className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-muted" />
          <input
            id={queryId}
            type="search"
            value={filters.q}
            onChange={(e) => onChange({ q: e.target.value })}
            placeholder="Company, role, or city..."
            className="h-8 w-44 rounded-sm border border-stroke-default bg-surface-1 pl-8 pr-2.5 text-xs text-ink-primary placeholder:text-ink-muted transition-colors hover:border-stroke-strong fc-surface"
          />
        </div>

        <TopLayerSelect
          label="State"
          value={filters.state}
          options={STATE_OPTIONS}
          onChange={(state) => onChange({ state })}
          minWidthClass="min-w-[144px]"
        />

        <div ref={zipWrapRef} className="relative">
          <label htmlFor={zipId} className="visually-hidden">
            5-digit ZIP code
          </label>
          <input
            id={zipId}
            type="text"
            inputMode="numeric"
            maxLength={5}
            value={filters.zip5}
            onFocus={() => setShowZipSuggest(true)}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^0-9]/g, "").slice(0, 5);
              onChange({ zip5: digits, radiusMiles: digits.length < 5 ? "" : filters.radiusMiles });
              setShowZipSuggest(true);
            }}
            placeholder="ZIP code (94105)"
            className="tabular-nums h-8 w-32 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs text-ink-primary placeholder:font-sans placeholder:text-ink-muted transition-colors hover:border-stroke-strong fc-surface"
          />
          {showZipSuggest && zipSuggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="ZIP code suggestions"
              className="absolute left-0 top-9 z-20 w-60 rounded-sm border border-stroke-strong bg-surface-1 py-1 text-xs"
            >
              {zipSuggestions.map((s) => (
                <li
                  key={s.value}
                  role="option"
                  aria-selected={filters.zip5 === s.value}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange({ zip5: s.value, radiusMiles: filters.radiusMiles || "25" });
                    setShowZipSuggest(false);
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
                >
                  <span className="truncate">{s.label}</span>
                  <span className="tabular-nums text-[11px] text-ink-muted">{s.certified_direct_filings}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <TopLayerSelect
          label="Distance from ZIP"
          value={filters.radiusMiles}
          options={RADIUS_OPTIONS}
          onChange={(radiusMiles) => onChange({ radiusMiles })}
          disabled={filters.zip5.length !== 5}
          minWidthClass="min-w-[132px]"
        />

        <TopLayerSelect
          label="Job Field"
          value={filters.soc}
          options={SOC_OPTIONS}
          onChange={(soc) => onChange({ soc })}
          minWidthClass="min-w-[152px]"
        />

        <TopLayerSelect
          label="Pay Tier"
          value={filters.wageLevel}
          options={WAGE_LEVEL_FILTER_OPTIONS}
          onChange={(wageLevel) => onChange({ wageLevel })}
          minWidthClass="min-w-[156px]"
        />

        <TopLayerSelect
          label="Company Type"
          value={filters.minScore}
          options={SCORE_TIER_OPTIONS}
          onChange={(minScore) => onChange({ minScore })}
          minWidthClass="min-w-[172px]"
        />

        {mode === "triage" ? (
          <TopLayerSelect
            label="Sort Order"
            value={filters.sort}
            options={SORT_OPTIONS}
            onChange={(sort) => onChange({ sort: sort as FilterState["sort"] })}
            minWidthClass="min-w-[176px]"
          />
        ) : (
          <TopLayerSelect
            label="Filing Status"
            value={filters.caseStatus}
            options={CASE_STATUS_FILTER_OPTIONS}
            onChange={(caseStatus) => onChange({ caseStatus: caseStatus as FilterState["caseStatus"] })}
            minWidthClass="min-w-[168px]"
          />
        )}

        <div className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 fc-surface">
          <input
            id={directEmailId}
            type="checkbox"
            checked={filters.directEmailOnly}
            onChange={(e) => onChange({ directEmailOnly: e.target.checked })}
            className="h-3.5 w-3.5 accent-accent-navy"
          />
          <label htmlFor={directEmailId} className="cursor-pointer select-none text-xs font-medium text-ink-secondary">
            Direct Company Email Only
          </label>
        </div>

        <div className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 fc-surface">
          <input
            id={intentId}
            type="checkbox"
            checked={filters.intentOnly}
            onChange={(e) => onChange({ intentOnly: e.target.checked })}
            className="h-3.5 w-3.5 accent-accent-navy"
          />
          <label htmlFor={intentId} className="cursor-pointer select-none text-xs font-medium text-ink-secondary">
            Hide Visa Renewals
          </label>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-8 items-center rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-stroke-strong hover:text-ink-primary"
          >
            Reset
          </button>
        )}
      </div>
    </search>
  );
}
