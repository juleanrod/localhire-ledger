/**
 * Read-only Cloudflare Edge Worker API routes for LocalHire Ledger.
 * Engineered for Cloudflare Workers Free Plan (< 3 ms V8 CPU, <= 25 subrequests per request).
 * Preserves 1:1 JSON & CSV contract parity with backend/api/routes.py.
 */

import { Hono } from "hono";

const MAX_CSV_ROWS = 5_000;
const MAX_GEO_SHARDS = 18;
const MAX_STATE_PAGES_SCAN = 12;
const MAX_RECENT_PAGES_SCAN = 15;
const MAX_SEARCH_LINES_PARSED = 4_000;

interface SnapshotMeta {
  snapshot_version: string;
  generated_at: string;
  dataset_min_decision_date: string | null;
  dataset_max_decision_date: string | null;
  fiscal_quarters_loaded: string[];
  total_unique_filings: number;
  total_certified_filings: number;
  certified_external_direct_filings: number;
  resolved_employer_count: number;
  direct_employer_count: number;
  zcta5_count: number;
  uscis_crosscheck_available: boolean;
  serving_parquet_mb: number;
  dim_employer_parquet_mb: number;
}

interface AreaSummaryMetrics {
  matching_employers: number;
  direct_email_employers: number;
  new_and_transfer_filings: number;
  entry_junior_filings: number;
  entry_junior_pct: number;
  bare_minimum_filings: number;
  bare_minimum_pct: number;
  exemption_60k_filings: number;
}

interface EmployerSummaryItem {
  legal_entity_id: string;
  parent_group_id: string;
  display_name: string;
  corporate_domain: string | null;
  hq_address: string | null;
  hq_city: string | null;
  hq_state: string | null;
  hq_zip5: string | null;
  poc_name: string | null;
  poc_title: string | null;
  poc_email: string | null;
  poc_email_is_direct: boolean;
  poc_phone: string | null;
  primary_naics: string | null;
  direct_employer_score: number;
  score_band: string;
  watchlist_tags: string[];
  matched_filings: number;
  matched_external_filings: number;
  trailing_90d_external_filings: number;
  trailing_12m_external_filings: number;
  distinct_worksite_states: number;
  level_1_2_share: number;
  bare_minimum_share: number;
  exemption_60k_filings: number;
  median_offered_wage_usd: number | null;
  median_prevailing_wage_usd: number | null;
  median_wage_floor_delta_usd: number | null;
  latest_decision_date: string | null;
  sample_job_titles: string[];
  sample_worksite_cities: string[];
}

interface EmployerSearchRecord extends EmployerSummaryItem {
  _is_watchlist?: boolean;
  _l12_count?: number;
  _bare_min_count?: number;
  _local_60k_count?: number;
  _local_has_direct_email?: boolean;
  _wage_levels?: string[];
}

interface FilingItem {
  case_number: string;
  case_status: string;
  visa_class: string | null;
  source_quarter: string | null;
  received_date: string | null;
  decision_date: string | null;
  begin_date: string | null;
  job_title: string | null;
  soc_code: string | null;
  soc_title: string | null;
  legal_entity_id: string;
  employer_name: string;
  corporate_domain: string | null;
  poc_name: string | null;
  poc_title: string | null;
  poc_email: string | null;
  poc_email_is_direct: boolean;
  poc_phone: string | null;
  direct_employer_score: number;
  score_band: string;
  worksite_address: string | null;
  worksite_city: string | null;
  worksite_state: string | null;
  zip5: string | null;
  is_external_or_transfer: boolean;
  uses_60k_exemption: boolean;
  at_minimum_floor: boolean;
  intent_tier: string;
  pw_wage_level: string;
  annual_offered_wage: number | null;
  annual_prevailing_wage: number | null;
  wage_floor_delta: number | null;
  wage_anomaly: boolean;
}

interface InternalFiling extends FilingItem {
  worksite_lat: number | null;
  worksite_lon: number | null;
  is_watchlist: boolean;
  emp_trailing_12m_external: number;
  emp_exemption_60k: number;
}

interface GeoIndexEntry {
  kind: string;
  value: string;
  label: string;
  state: string;
  search_key: string;
  certified_direct_filings: number;
}

interface GeoShardMeta {
  state: string;
  count: number;
  min_lat: number | null;
  max_lat: number | null;
  min_lon: number | null;
  max_lon: number | null;
}

interface GeoShardsManifest {
  shards: Record<string, GeoShardMeta>;
  zip3_to_shards: Record<string, string[]>;
}

interface EmployerDossier {
  snapshot_version: string;
  legal_entity_id: string;
  parent_group_id: string;
  display_name: string;
  corporate_domain: string | null;
  hq_address: string | null;
  hq_city: string | null;
  hq_state: string | null;
  hq_zip5: string | null;
  poc_name: string | null;
  poc_title: string | null;
  poc_email: string | null;
  poc_email_is_direct: boolean;
  poc_phone: string | null;
  primary_naics: string | null;
  direct_employer_score: number;
  score_band: string;
  watchlist_tags: string[];
  score_factors: Array<{ code: string; penalty: number; value: number }>;
  total_filings: number;
  certified_filings: number;
  withdrawn_or_denied_filings: number;
  certified_external_filings: number;
  trailing_90d_external_filings: number;
  trailing_12m_external_filings: number;
  secondary_entity_rate: number;
  h1b_dependent_rate: number;
  willful_violator_rate: number;
  exemption_60k_filings: number;
  bare_minimum_filings: number;
  bare_minimum_share: number;
  distinct_worksite_states: number;
  distinct_worksite_zips: number;
  level_1_2_share: number;
  median_offered_wage_usd: number | null;
  median_prevailing_wage_usd: number | null;
  median_wage_floor_delta_usd: number | null;
  latest_decision_date: string | null;
  uscis_crosscheck: {
    initial_approvals: number;
    initial_denials: number;
    continuing_approvals: number;
    continuing_denials: number;
    approval_rate: number | null;
  } | null;
  careers_links: {
    official_careers_search_url: string;
    direct_ats_search_url: string;
  };
  local_talent_brief: {
    employer_name: string;
    role_title: string;
    location_label: string;
    recipient_name: string | null;
    recipient_title: string | null;
    recipient_email: string | null;
    recipient_email_is_direct: boolean;
    recipient_phone: string | null;
    attested_wage_usd: number | null;
    prevailing_wage_usd: number | null;
    pw_wage_level: string;
    wage_floor_delta_usd: number | null;
    email_subject: string;
    email_body: string;
    key_advantages: string[];
  };
  wage_level_breakdown: Array<{ level: string; count: number; pct: number }>;
  top_roles: Array<{
    soc_code: string | null;
    soc_title: string | null;
    sample_job_title: string | null;
    filing_count: number;
    external_count: number;
    median_offered_wage_usd: number | null;
    median_wage_floor_delta_usd: number | null;
  }>;
  top_locations: Array<{
    worksite_address: string | null;
    worksite_city: string | null;
    worksite_state: string | null;
    zip5: string | null;
    filing_count: number;
    external_count: number;
  }>;
  recent_filings: FilingItem[];
}

const EMPTY_AREA_SUMMARY: AreaSummaryMetrics = {
  matching_employers: 0,
  direct_email_employers: 0,
  new_and_transfer_filings: 0,
  entry_junior_filings: 0,
  entry_junior_pct: 0.0,
  bare_minimum_filings: 0,
  bare_minimum_pct: 0.0,
  exemption_60k_filings: 0,
};

function parseBoolParam(raw: string | undefined, defaultVal: boolean): boolean {
  if (raw === undefined || raw === "") return defaultVal;
  const low = raw.trim().toLowerCase();
  return low === "true" || low === "1" || low === "yes";
}

function parseIntParam(raw: string | undefined, defaultVal: number, min: number, max: number): number {
  if (raw === undefined || raw === "") return defaultVal;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return defaultVal;
  return Math.max(min, Math.min(max, n));
}

function parseOptionalInt(raw: string | undefined, min: number, max: number): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

function parseOptionalFloat(raw: string | undefined, min: number): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n) || n < min) return null;
  return n;
}

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const res = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(res * 100) / 100;
}

function modeString(values: Array<string | null>): string | null {
  const counts = new Map<string, number>();
  let best: string | null = null;
  let bestCount = 0;
  for (const v of values) {
    if (!v) continue;
    const c = (counts.get(v) ?? 0) + 1;
    counts.set(v, c);
    if (c > bestCount) {
      bestCount = c;
      best = v;
    }
  }
  return best;
}

function fmtUsd(amount: number | null): string {
  if (amount === null) return "competitive market pay";
  return `$${Math.round(amount).toLocaleString("en-US")}/year`;
}

function buildCareersLinks(
  displayName: string,
  corporateDomain: string | null,
  jobTitle: string | null,
  city: string | null
): { official_careers_search_url: string; direct_ats_search_url: string } {
  const rolePart = jobTitle && jobTitle.trim() ? ` ${jobTitle.trim()}` : "";
  const cityPart = city && city.trim() ? ` ${city.trim()}` : "";
  const officialQ = corporateDomain
    ? `site:${corporateDomain} careers${rolePart}${cityPart}`
    : `"${displayName}" careers${rolePart}${cityPart}`;
  const atsQ = `(site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.lever.co OR site:myworkdayjobs.com OR site:ashbyhq.com) "${displayName}"${rolePart}${cityPart}`;
  return {
    official_careers_search_url: `https://www.google.com/search?q=${encodeURIComponent(officialQ)}`,
    direct_ats_search_url: `https://www.google.com/search?q=${encodeURIComponent(atsQ)}`,
  };
}

function csvEscape(val: unknown): string {
  if (val === null || val === undefined) return "";
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function computeEtag(snapshotVersion: string, urlStr: string): Promise<string> {
  const data = new TextEncoder().encode(`${snapshotVersion}:${urlStr}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(hash))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `"${snapshotVersion}-${hex}"`;
}

async function fetchAssetText(env: Env, origin: string, assetPath: string): Promise<string | null> {
  const res = await env.ASSETS.fetch(new URL(assetPath, origin));
  if (!res.ok) return null;
  return await res.text();
}

async function fetchAssetJson<T>(env: Env, origin: string, assetPath: string): Promise<T | null> {
  const text = await fetchAssetText(env, origin, assetPath);
  if (!text) return null;
  return JSON.parse(text) as T;
}

async function lookupZctaCoords(env: Env, origin: string, zip5: string): Promise<[number, number] | null> {
  if (zip5.length < 2 || !/^\d{5}$/.test(zip5)) return null;
  const bucket = await fetchAssetJson<Record<string, [number, number]>>(
    env,
    origin,
    `/_data/zcta/${zip5.slice(0, 2)}.json`
  );
  return bucket?.[zip5] ?? null;
}

async function getSnapshotMeta(env: Env, origin: string): Promise<SnapshotMeta> {
  try {
    const row = await env.DB.prepare("SELECT payload_json FROM meta_snapshot WHERE id = 1").first<{
      payload_json: string;
    }>();
    if (row?.payload_json) {
      return JSON.parse(row.payload_json) as SnapshotMeta;
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "d1_meta_fallback",
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
  const fallback = await fetchAssetJson<SnapshotMeta>(env, origin, "/_data/meta.json");
  if (!fallback) {
    throw new Error("Snapshot metadata unavailable in both D1 and static assets.");
  }
  return fallback;
}

function rowToInternalFiling(r: unknown[]): InternalFiling {
  return {
    case_number: String(r[0]),
    case_status: String(r[1]),
    visa_class: (r[2] as string | null) ?? null,
    source_quarter: (r[3] as string | null) ?? null,
    received_date: (r[4] as string | null) ?? null,
    decision_date: (r[5] as string | null) ?? null,
    begin_date: (r[6] as string | null) ?? null,
    job_title: (r[7] as string | null) ?? null,
    soc_code: (r[8] as string | null) ?? null,
    soc_title: (r[9] as string | null) ?? null,
    legal_entity_id: String(r[10]),
    employer_name: String(r[11]),
    corporate_domain: (r[12] as string | null) ?? null,
    poc_name: (r[13] as string | null) ?? null,
    poc_title: (r[14] as string | null) ?? null,
    poc_email: (r[15] as string | null) ?? null,
    poc_email_is_direct: Boolean(r[16]),
    poc_phone: (r[17] as string | null) ?? null,
    direct_employer_score: Number(r[18]),
    score_band: String(r[19]),
    worksite_address: (r[20] as string | null) ?? null,
    worksite_city: (r[21] as string | null) ?? null,
    worksite_state: (r[22] as string | null) ?? null,
    zip5: (r[23] as string | null) ?? null,
    is_external_or_transfer: Boolean(r[24]),
    uses_60k_exemption: Boolean(r[25]),
    at_minimum_floor: Boolean(r[26]),
    intent_tier: String(r[27]),
    pw_wage_level: String(r[28]),
    annual_offered_wage: r[29] === null ? null : Number(r[29]),
    annual_prevailing_wage: r[30] === null ? null : Number(r[30]),
    wage_floor_delta: r[31] === null ? null : Number(r[31]),
    wage_anomaly: Boolean(r[32]),
    worksite_lat: r[33] === null ? null : Number(r[33]),
    worksite_lon: r[34] === null ? null : Number(r[34]),
    is_watchlist: Boolean(r[35]),
    emp_trailing_12m_external: Number(r[36] ?? 0),
    emp_exemption_60k: Number(r[37] ?? 0),
  };
}

function stripInternalFiling(f: InternalFiling): FilingItem {
  const {
    worksite_lat: _lat,
    worksite_lon: _lon,
    is_watchlist: _wl,
    emp_trailing_12m_external: _t12,
    emp_exemption_60k: _e60,
    ...publicItem
  } = f;
  return publicItem;
}

function stripInternalEmployer(e: EmployerSearchRecord): EmployerSummaryItem {
  const {
    _is_watchlist: _w,
    _l12_count: _l,
    _bare_min_count: _b,
    _local_60k_count: _k,
    _local_has_direct_email: _d,
    _wage_levels: _wl,
    ...clean
  } = e;
  return clean;
}

/**
 * Find the single line starting with `${key}\t` inside a JSONL text using C++ indexOf.
 * Zero full-file splitting or JSON.parse on unrelated lines.
 */
function extractKeyedLinePayload<T>(text: string, key: string): T | null {
  const needle = `${key}\t`;
  let idx = text.startsWith(needle) ? 0 : text.indexOf(`\n${needle}`);
  if (idx === -1) return null;
  const start = idx === 0 ? needle.length : idx + 1 + needle.length;
  const end = text.indexOf("\n", start);
  const jsonStr = end === -1 ? text.slice(start) : text.slice(start, end);
  return JSON.parse(jsonStr) as T;
}

interface CompactEmployerHit {
  eid: string;
  score: number;
  matchedFilings: number;
  matchedExternal: number;
  directEmail: boolean;
  isWatchlist: boolean;
  l12Count: number;
  bareMinCount: number;
  ex60k: number;
  medWage: number | null;
  medDelta: number | null;
}

function scanEmployerSearchTsv(
  text: string,
  opts: {
    qLow: string | null;
    socLow: string | null;
    wageLevels: string[];
    minScore: number;
    maxScore: number;
    intentOnly: boolean;
    directEmailOnly: boolean;
    watchlistOnly: boolean;
    minWage: number | null;
  }
): CompactEmployerHit[] {
  const results: CompactEmployerHit[] = [];
  const levelSet = opts.wageLevels.length > 0 ? new Set(opts.wageLevels) : null;
  const primaryNeedle = opts.qLow ?? opts.socLow;

  const acceptLine = (line: string): void => {
    const parts = line.split("\t");
    if (parts.length < 13) return;
    const tokens = parts[0];
    if (opts.qLow && !tokens.includes(opts.qLow)) return;
    if (opts.socLow && !tokens.includes(opts.socLow)) return;

    const score = Number.parseInt(parts[2], 10);
    const matchedFilings = Number.parseInt(parts[3], 10);
    const matchedExternal = Number.parseInt(parts[4], 10);
    const directEmail = parts[5] === "1";
    const isWatchlist = parts[6] === "1";
    const l12Count = Number.parseInt(parts[7], 10);
    const bareMinCount = Number.parseInt(parts[8], 10);
    const ex60k = Number.parseInt(parts[9], 10);
    const medWage = parts[10] === "" ? null : Number.parseFloat(parts[10]);
    const medDelta = parts[11] === "" ? null : Number.parseFloat(parts[11]);

    if (matchedFilings <= 0) return;
    if (score < opts.minScore || score > opts.maxScore) return;
    if (opts.intentOnly && matchedExternal <= 0) return;
    if (opts.directEmailOnly && !directEmail) return;
    if (opts.watchlistOnly && !isWatchlist) return;
    if (opts.minWage !== null && (medWage === null || medWage < opts.minWage)) return;
    if (levelSet) {
      const lvls = parts[12] ? parts[12].split(",") : [];
      if (!lvls.some((l) => levelSet.has(l))) return;
    }

    results.push({
      eid: parts[1],
      score,
      matchedFilings,
      matchedExternal,
      directEmail,
      isWatchlist,
      l12Count,
      bareMinCount,
      ex60k,
      medWage,
      medDelta,
    });
  };

  if (primaryNeedle) {
    let pos = 0;
    let lastLineStart = -1;
    let parsedCount = 0;
    while (pos < text.length && parsedCount < MAX_SEARCH_LINES_PARSED) {
      const hit = text.indexOf(primaryNeedle, pos);
      if (hit === -1) break;
      const lineStart = text.lastIndexOf("\n", hit) + 1;
      const lineEnd = text.indexOf("\n", hit);
      const nextPos = lineEnd === -1 ? text.length : lineEnd + 1;
      if (lineStart !== lastLineStart) {
        lastLineStart = lineStart;
        const line = lineEnd === -1 ? text.slice(lineStart) : text.slice(lineStart, lineEnd);
        acceptLine(line);
        parsedCount += 1;
      }
      pos = nextPos;
    }
    return results;
  }

  let start = 0;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const line = end === -1 ? text.slice(start) : text.slice(start, end);
    if (line.length > 0) acceptLine(line);
    if (end === -1) break;
    start = end + 1;
  }
  return results;
}

/**
 * Scan `<tokens>\t<json>` JSONL text using C++ indexOf when a keyword needle is present,
 * parsing ONLY matching lines to stay well under the 10 ms Free Worker CPU limit.
 */
function scanEmployerJsonl(
  text: string,
  opts: {
    qLow: string | null;
    socLow: string | null;
    wageLevels: string[];
    minScore: number;
    maxScore: number;
    intentOnly: boolean;
    directEmailOnly: boolean;
    watchlistOnly: boolean;
    minWage: number | null;
  }
): EmployerSearchRecord[] {
  const results: EmployerSearchRecord[] = [];
  const levelSet = opts.wageLevels.length > 0 ? new Set(opts.wageLevels) : null;
  const primaryNeedle = opts.qLow ?? opts.socLow;

  const maybeAcceptLine = (line: string): void => {
    const tabIdx = line.indexOf("\t");
    if (tabIdx === -1) return;
    const tokens = line.slice(0, tabIdx);
    if (opts.qLow && !tokens.includes(opts.qLow)) return;
    if (opts.socLow && !tokens.includes(opts.socLow)) return;

    const rec = JSON.parse(line.slice(tabIdx + 1)) as EmployerSearchRecord;
    if (rec.matched_filings <= 0) return;
    if (rec.direct_employer_score < opts.minScore || rec.direct_employer_score > opts.maxScore) return;
    if (opts.intentOnly && rec.matched_external_filings <= 0) return;
    if (opts.directEmailOnly && !(rec._local_has_direct_email ?? rec.poc_email_is_direct)) return;
    if (opts.watchlistOnly && !rec._is_watchlist) return;
    if (opts.minWage !== null && (rec.median_offered_wage_usd === null || rec.median_offered_wage_usd < opts.minWage)) {
      return;
    }
    if (levelSet && rec._wage_levels && !rec._wage_levels.some((lvl) => levelSet.has(lvl))) return;
    results.push(rec);
  };

  if (primaryNeedle) {
    let pos = 0;
    let lastLineStart = -1;
    let parsedCount = 0;
    while (pos < text.length && parsedCount < MAX_SEARCH_LINES_PARSED) {
      const hit = text.indexOf(primaryNeedle, pos);
      if (hit === -1) break;
      const lineStart = text.lastIndexOf("\n", hit) + 1;
      const lineEnd = text.indexOf("\n", hit);
      const nextPos = lineEnd === -1 ? text.length : lineEnd + 1;
      if (lineStart !== lastLineStart) {
        lastLineStart = lineStart;
        const line = lineEnd === -1 ? text.slice(lineStart) : text.slice(lineStart, lineEnd);
        maybeAcceptLine(line);
        parsedCount += 1;
      }
      pos = nextPos;
    }
    return results;
  }

  let start = 0;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const line = end === -1 ? text.slice(start) : text.slice(start, end);
    if (line.length > 0) {
      maybeAcceptLine(line);
    }
    if (end === -1) break;
    start = end + 1;
  }
  return results;
}

interface FilingFilterSpec {
  states: string[];
  zip5: string | null;
  zipPrefix: string | null;
  radiusMiles: number | null;
  q: string | null;
  soc: string | null;
  wageLevels: string[];
  minScore: number;
  maxScore: number;
  intentOnly: boolean;
  directEmailOnly: boolean;
  watchlistOnly: boolean;
  minWage: number | null;
  employerId: string | null;
  caseStatus: "CERTIFIED" | "ALL";
}

function matchesFilingFilter(
  f: InternalFiling,
  spec: FilingFilterSpec,
  geoBox: {
    centerLat: number | null;
    centerLon: number | null;
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  },
  qLow: string | null,
  socPrefix: string | null,
  levelSet: Set<string> | null
): boolean {
  if (spec.caseStatus === "CERTIFIED" && f.case_status !== "CERTIFIED") return false;
  if (f.direct_employer_score < spec.minScore || f.direct_employer_score > spec.maxScore) return false;
  if (spec.intentOnly && !f.is_external_or_transfer) return false;
  if (spec.directEmailOnly && !f.poc_email_is_direct) return false;
  if (spec.watchlistOnly && !f.is_watchlist) return false;
  if (spec.employerId && f.legal_entity_id !== spec.employerId) return false;
  if (spec.states.length > 0 && (!f.worksite_state || !spec.states.includes(f.worksite_state))) return false;

  if (spec.zip5) {
    if (geoBox.centerLat !== null && geoBox.centerLon !== null && spec.radiusMiles) {
      if (f.worksite_lat === null || f.worksite_lon === null) return false;
      if (
        f.worksite_lat < geoBox.minLat ||
        f.worksite_lat > geoBox.maxLat ||
        f.worksite_lon < geoBox.minLon ||
        f.worksite_lon > geoBox.maxLon
      ) {
        return false;
      }
      if (haversineMiles(geoBox.centerLat, geoBox.centerLon, f.worksite_lat, f.worksite_lon) > spec.radiusMiles) {
        return false;
      }
    } else if (f.zip5 !== spec.zip5) {
      return false;
    }
  }

  if (spec.zipPrefix && (!f.zip5 || !f.zip5.startsWith(spec.zipPrefix))) return false;
  if (socPrefix && (!f.soc_code || !f.soc_code.toLowerCase().startsWith(socPrefix))) return false;
  if (levelSet && !levelSet.has(f.pw_wage_level)) return false;
  if (
    spec.minWage !== null &&
    (f.wage_anomaly || f.annual_offered_wage === null || f.annual_offered_wage < spec.minWage)
  ) {
    return false;
  }
  if (qLow) {
    const hit =
      (f.employer_name && f.employer_name.toLowerCase().includes(qLow)) ||
      (f.corporate_domain && f.corporate_domain.toLowerCase().includes(qLow)) ||
      (f.job_title && f.job_title.toLowerCase().includes(qLow)) ||
      (f.soc_title && f.soc_title.toLowerCase().includes(qLow)) ||
      (f.worksite_city && f.worksite_city.toLowerCase().includes(qLow));
    if (!hit) return false;
  }
  return true;
}

function scanFilingJsonlText(
  text: string,
  spec: FilingFilterSpec,
  geoBox: {
    centerLat: number | null;
    centerLon: number | null;
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  },
  out: InternalFiling[]
): void {
  const qLow = spec.q ? spec.q.toLowerCase() : null;
  const socPrefix = spec.soc ? spec.soc.toLowerCase() : null;
  const levelSet = spec.wageLevels.length > 0 ? new Set(spec.wageLevels) : null;
  const exactZipNeedle = spec.zip5 && !(spec.radiusMiles && spec.radiusMiles > 0) ? `"${spec.zip5}"` : null;

  let start = 0;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const line = end === -1 ? text.slice(start) : text.slice(start, end);
    if (line.length > 2) {
      if (exactZipNeedle && !line.includes(exactZipNeedle)) {
        if (end === -1) break;
        start = end + 1;
        continue;
      }
      if (qLow && !line.toLowerCase().includes(qLow)) {
        if (end === -1) break;
        start = end + 1;
        continue;
      }
      if (socPrefix && !line.toLowerCase().includes(socPrefix)) {
        if (end === -1) break;
        start = end + 1;
        continue;
      }
      const f = rowToInternalFiling(JSON.parse(line) as unknown[]);
      if (matchesFilingFilter(f, spec, geoBox, qLow, socPrefix, levelSet)) {
        out.push(f);
      }
    }
    if (end === -1) break;
    start = end + 1;
  }
}

async function queryFilingsByGeoShards(
  env: Env,
  origin: string,
  spec: FilingFilterSpec
): Promise<{ zipFound: boolean; filings: InternalFiling[] }> {
  const geoBox = {
    centerLat: null as number | null,
    centerLon: null as number | null,
    minLat: -90,
    maxLat: 90,
    minLon: -180,
    maxLon: 180,
  };

  if (spec.zip5 && spec.radiusMiles && spec.radiusMiles > 0) {
    const coords = await lookupZctaCoords(env, origin, spec.zip5);
    if (!coords) {
      return { zipFound: false, filings: [] };
    }
    geoBox.centerLat = coords[0];
    geoBox.centerLon = coords[1];
    const latDelta = spec.radiusMiles / 69.0;
    const cosLat = Math.max(Math.cos((coords[0] * Math.PI) / 180), 0.1);
    const lonDelta = spec.radiusMiles / (69.172 * cosLat);
    geoBox.minLat = coords[0] - latDelta;
    geoBox.maxLat = coords[0] + latDelta;
    geoBox.minLon = coords[1] - lonDelta;
    geoBox.maxLon = coords[1] + lonDelta;
  }

  const manifest = await fetchAssetJson<GeoShardsManifest>(env, origin, "/_data/geo_shards_manifest.json");
  if (!manifest) return { zipFound: true, filings: [] };

  let shardIds: string[] = [];
  if (spec.zip5 && !(spec.radiusMiles && spec.radiusMiles > 0)) {
    shardIds = manifest.zip3_to_shards[spec.zip5.slice(0, 3)] ?? [];
  } else if (geoBox.centerLat !== null && geoBox.centerLon !== null) {
    const cLat = geoBox.centerLat;
    const cLon = geoBox.centerLon;
    const candidates: Array<{ id: string; dist: number }> = [];
    for (const [id, m] of Object.entries(manifest.shards)) {
      if (spec.states.length > 0 && !spec.states.includes(m.state)) continue;
      if (m.min_lat === null || m.max_lat === null || m.min_lon === null || m.max_lon === null) continue;
      if (m.max_lat < geoBox.minLat || m.min_lat > geoBox.maxLat) continue;
      if (m.max_lon < geoBox.minLon || m.min_lon > geoBox.maxLon) continue;
      const midLat = (m.min_lat + m.max_lat) / 2;
      const midLon = (m.min_lon + m.max_lon) / 2;
      candidates.push({ id, dist: haversineMiles(cLat, cLon, midLat, midLon) });
    }
    candidates.sort((a, b) => a.dist - b.dist);
    shardIds = candidates.slice(0, MAX_GEO_SHARDS).map((c) => c.id);
  } else if (spec.zipPrefix) {
    const matchedSet = new Set<string>();
    for (const [z3, sids] of Object.entries(manifest.zip3_to_shards)) {
      if (z3.startsWith(spec.zipPrefix.slice(0, 3))) {
        for (const sid of sids) matchedSet.add(sid);
      }
    }
    shardIds = [...matchedSet].slice(0, MAX_GEO_SHARDS);
  }

  const texts = await Promise.all(
    shardIds.map((sid) => fetchAssetText(env, origin, `/_data/geo_shards/${sid}.jsonl`))
  );
  const matched: InternalFiling[] = [];
  for (const text of texts) {
    if (text) scanFilingJsonlText(text, spec, geoBox, matched);
  }
  matched.sort((a, b) => (b.decision_date ?? "").localeCompare(a.decision_date ?? ""));
  return { zipFound: true, filings: matched };
}

async function hydrateEmployerSummariesByIds(
  env: Env,
  origin: string,
  ids: string[]
): Promise<Map<string, EmployerSummaryItem>> {
  const result = new Map<string, EmployerSummaryItem>();
  if (ids.length === 0) return result;

  // Fast path: 1 single indexed D1 query for ONLY the paginated page IDs (<= 100 rows)
  try {
    const placeholders = ids.map(() => "?").join(",");
    const rows = await env.DB.prepare(
      `SELECT legal_entity_id, summary_json FROM dim_employer WHERE legal_entity_id IN (${placeholders})`
    )
      .bind(...ids)
      .all<{ legal_entity_id: string; summary_json: string }>();
    for (const r of rows.results ?? []) {
      result.set(r.legal_entity_id, JSON.parse(r.summary_json) as EmployerSummaryItem);
    }
    if (result.size === ids.length) return result;
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "d1_hydrate_fallback",
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }

  // Fallback for missing IDs (e.g., local tests with empty D1): read only needed dossier buckets
  const missing = ids.filter((id) => !result.has(id));
  const buckets = new Set(missing.map((id) => id.slice(0, 2).toLowerCase()));
  const shardTexts = await Promise.all(
    [...buckets].slice(0, 20).map(async (b2) => ({
      b2,
      map: await fetchAssetJson<Record<string, EmployerDossier>>(env, origin, `/_data/dossiers/${b2}.json`),
    }))
  );
  const byBucket = new Map(shardTexts.map((s) => [s.b2, s.map]));
  for (const eid of missing) {
    const d = byBucket.get(eid.slice(0, 2).toLowerCase())?.[eid];
    if (!d) continue;
    result.set(eid, {
      legal_entity_id: d.legal_entity_id,
      parent_group_id: d.parent_group_id,
      display_name: d.display_name,
      corporate_domain: d.corporate_domain,
      hq_address: d.hq_address,
      hq_city: d.hq_city,
      hq_state: d.hq_state,
      hq_zip5: d.hq_zip5,
      poc_name: d.poc_name,
      poc_title: d.poc_title,
      poc_email: d.poc_email,
      poc_email_is_direct: d.poc_email_is_direct,
      poc_phone: d.poc_phone,
      primary_naics: d.primary_naics,
      direct_employer_score: d.direct_employer_score,
      score_band: d.score_band,
      watchlist_tags: d.watchlist_tags,
      matched_filings: d.certified_filings,
      matched_external_filings: d.certified_external_filings,
      trailing_90d_external_filings: d.trailing_90d_external_filings,
      trailing_12m_external_filings: d.trailing_12m_external_filings,
      distinct_worksite_states: d.distinct_worksite_states,
      level_1_2_share: d.level_1_2_share,
      bare_minimum_share: d.bare_minimum_share,
      exemption_60k_filings: d.exemption_60k_filings,
      median_offered_wage_usd: d.median_offered_wage_usd,
      median_prevailing_wage_usd: d.median_prevailing_wage_usd,
      median_wage_floor_delta_usd: d.median_wage_floor_delta_usd,
      latest_decision_date: d.latest_decision_date,
      sample_job_titles: [],
      sample_worksite_cities: [],
    });
  }
  return result;
}

export function createApiApp(): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();

  app.get("/api/v1/health", async (c) => {
    const origin = new URL(c.req.url).origin;
    const meta = await getSnapshotMeta(c.env, origin);
    return c.json({ status: "ok", snapshot_version: meta.snapshot_version });
  });

  app.get("/api/v1/meta", async (c) => {
    const origin = new URL(c.req.url).origin;
    const meta = await getSnapshotMeta(c.env, origin);
    const etag = await computeEtag(meta.snapshot_version, c.req.url);
    if (c.req.header("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "public, max-age=300" },
      });
    }
    return c.json(meta, 200, { ETag: etag, "Cache-Control": "public, max-age=300" });
  });

  app.get("/api/v1/geo/suggest", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    if (!q) {
      return c.json({ detail: "Query parameter 'q' is required." }, 422);
    }
    const limit = parseIntParam(c.req.query("limit"), 10, 1, 25);
    const origin = new URL(c.req.url).origin;
    const meta = await getSnapshotMeta(c.env, origin);
    const entries = (await fetchAssetJson<GeoIndexEntry[]>(c.env, origin, "/_data/geo_index.json")) ?? [];
    const needle = q.toLowerCase();
    const prefixMatches: GeoIndexEntry[] = [];
    const substrMatches: GeoIndexEntry[] = [];
    for (const entry of entries) {
      if (entry.search_key.startsWith(needle) || entry.value.toLowerCase().startsWith(needle)) {
        prefixMatches.push(entry);
      } else if (entry.search_key.includes(needle)) {
        substrMatches.push(entry);
      }
      if (prefixMatches.length >= limit * 2) break;
    }
    const combined = [...prefixMatches, ...substrMatches].slice(0, limit).map((e) => ({
      kind: e.kind,
      value: e.value,
      label: e.label,
      state: e.state,
      certified_direct_filings: e.certified_direct_filings,
    }));
    return c.json({
      snapshot_version: meta.snapshot_version,
      query: q,
      items: combined,
    });
  });

  app.get("/api/v1/employers", async (c) => {
    const origin = new URL(c.req.url).origin;
    const meta = await getSnapshotMeta(c.env, origin);
    const etag = await computeEtag(meta.snapshot_version, c.req.url);
    if (c.req.header("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "public, max-age=300" },
      });
    }

    const stateParam = c.req.query("state");
    const zip5Param = c.req.query("zip5")?.trim().slice(0, 5) || null;
    const zipPrefixParam = c.req.query("zip_prefix")?.trim().slice(0, 5) || null;
    const radiusMiles = parseOptionalInt(c.req.query("radius_miles"), 1, 250);
    const qParam = c.req.query("q")?.trim() || null;
    const socParam = c.req.query("soc")?.trim() || null;
    const wageLevelParam = c.req.query("wage_level");
    const minScore = parseIntParam(c.req.query("min_score"), 70, 0, 100);
    const maxScore = parseIntParam(c.req.query("max_score"), 100, 0, 100);
    const intentOnly = parseBoolParam(c.req.query("intent_only"), true);
    const directEmailOnly = parseBoolParam(c.req.query("direct_email_only"), false);
    const watchlistOnly = parseBoolParam(c.req.query("watchlist_only"), false);
    const minWage = parseOptionalFloat(c.req.query("min_wage"), 0);
    const sortParam = c.req.query("sort") ?? "intent_desc";
    const limit = parseIntParam(c.req.query("limit"), 25, 1, 100);
    const offset = parseIntParam(c.req.query("offset"), 0, 0, 100_000);

    const states = stateParam
      ? stateParam
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];
    const wageLevels = wageLevelParam
      ? wageLevelParam
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];

    // Path A: ZIP / Radius / ZIP-prefix -> fine-grained geo_shards (<= 18 subrequests, < 3 ms CPU)
    if (zip5Param || zipPrefixParam) {
      const { zipFound, filings } = await queryFilingsByGeoShards(c.env, origin, {
        states,
        zip5: zip5Param,
        zipPrefix: zipPrefixParam,
        radiusMiles,
        q: qParam,
        soc: socParam,
        wageLevels,
        minScore,
        maxScore,
        intentOnly,
        directEmailOnly,
        watchlistOnly,
        minWage,
        employerId: null,
        caseStatus: "CERTIFIED",
      });

      if (!zipFound) {
        return c.json(
          {
            snapshot_version: meta.snapshot_version,
            total: 0,
            limit,
            offset,
            zip_found: false,
            area_summary: EMPTY_AREA_SUMMARY,
            items: [],
          },
          200,
          { ETag: etag, "Cache-Control": "public, max-age=300" }
        );
      }

      interface GeoAgg {
        eid: string;
        matchedFilings: number;
        matchedExternal: number;
        l12Count: number;
        floorCount: number;
        ex60kCount: number;
        hasDirectEmail: boolean;
        directScore: number;
        empTrailing12m: number;
        empEx60k: number;
        wages: number[];
        pws: number[];
        deltas: number[];
        medWage: number | null;
        medPw: number | null;
        medDelta: number | null;
        latestDate: string | null;
        sampleTitle: string | null;
        sampleCity: string | null;
      }

      const byEmp = new Map<string, GeoAgg>();
      for (const f of filings) {
        let b = byEmp.get(f.legal_entity_id);
        if (!b) {
          b = {
            eid: f.legal_entity_id,
            matchedFilings: 0,
            matchedExternal: 0,
            l12Count: 0,
            floorCount: 0,
            ex60kCount: 0,
            hasDirectEmail: false,
            directScore: f.direct_employer_score,
            empTrailing12m: f.emp_trailing_12m_external,
            empEx60k: f.emp_exemption_60k,
            wages: [],
            pws: [],
            deltas: [],
            medWage: null,
            medPw: null,
            medDelta: null,
            latestDate: f.decision_date,
            sampleTitle: f.job_title,
            sampleCity: f.worksite_city && f.worksite_state ? `${f.worksite_city}, ${f.worksite_state}` : null,
          };
          byEmp.set(f.legal_entity_id, b);
        }
        b.matchedFilings += 1;
        if (f.is_external_or_transfer) b.matchedExternal += 1;
        if (f.pw_wage_level === "I" || f.pw_wage_level === "II") b.l12Count += 1;
        if (f.at_minimum_floor) b.floorCount += 1;
        if (f.uses_60k_exemption) b.ex60kCount += 1;
        if (f.poc_email_is_direct) b.hasDirectEmail = true;
        if (!f.wage_anomaly) {
          if (f.annual_offered_wage !== null) b.wages.push(f.annual_offered_wage);
          if (f.annual_prevailing_wage !== null) b.pws.push(f.annual_prevailing_wage);
          if (f.wage_floor_delta !== null) b.deltas.push(f.wage_floor_delta);
        }
        if (f.decision_date && (!b.latestDate || f.decision_date > b.latestDate)) {
          b.latestDate = f.decision_date;
        }
      }

      const aggs = [...byEmp.values()];
      let directEmailEmps = 0;
      let newAndTransfer = 0;
      let totalMatched = 0;
      let entryJunior = 0;
      let bareMin = 0;
      let ex60k = 0;
      for (const a of aggs) {
        if (a.hasDirectEmail) directEmailEmps += 1;
        newAndTransfer += a.matchedExternal;
        totalMatched += a.matchedFilings;
        entryJunior += a.l12Count;
        bareMin += a.floorCount;
        ex60k += a.ex60kCount;
        a.medWage = median(a.wages);
        a.medPw = median(a.pws);
        a.medDelta = median(a.deltas);
      }

      aggs.sort((a, b) => {
        switch (sortParam) {
          case "wage_delta_asc": {
            const ad = a.medDelta ?? Number.POSITIVE_INFINITY;
            const bd = b.medDelta ?? Number.POSITIVE_INFINITY;
            return ad - bd || b.matchedExternal - a.matchedExternal;
          }
          case "wage_desc": {
            const aw = a.medWage ?? Number.NEGATIVE_INFINITY;
            const bw = b.medWage ?? Number.NEGATIVE_INFINITY;
            return bw - aw || b.matchedExternal - a.matchedExternal;
          }
          case "score_desc":
            return b.directScore - a.directScore || b.matchedExternal - a.matchedExternal;
          case "exemption_desc":
            return b.empEx60k - a.empEx60k || b.matchedFilings - a.matchedFilings;
          default:
            return b.matchedExternal - a.matchedExternal || b.matchedFilings - a.matchedFilings || b.directScore - a.directScore;
        }
      });

      const pageAggs = aggs.slice(offset, offset + limit);
      const hydrated = await hydrateEmployerSummariesByIds(
        c.env,
        origin,
        pageAggs.map((a) => a.eid)
      );

      const items: EmployerSummaryItem[] = [];
      for (const a of pageAggs) {
        const base = hydrated.get(a.eid);
        if (!base) continue;
        items.push({
          ...base,
          matched_filings: a.matchedFilings,
          matched_external_filings: a.matchedExternal,
          level_1_2_share: Math.round((10000 * a.l12Count) / Math.max(a.matchedFilings, 1)) / 10000,
          bare_minimum_share: Math.round((10000 * a.floorCount) / Math.max(a.matchedFilings, 1)) / 10000,
          median_offered_wage_usd: a.medWage,
          median_prevailing_wage_usd: a.medPw,
          median_wage_floor_delta_usd: a.medDelta,
          latest_decision_date: a.latestDate,
          sample_job_titles: a.sampleTitle ? [a.sampleTitle] : base.sample_job_titles,
          sample_worksite_cities: a.sampleCity ? [a.sampleCity] : base.sample_worksite_cities,
        });
      }

      const denom = Math.max(totalMatched, 1);
      const areaSummary: AreaSummaryMetrics =
        aggs.length === 0
          ? EMPTY_AREA_SUMMARY
          : {
              matching_employers: aggs.length,
              direct_email_employers: directEmailEmps,
              new_and_transfer_filings: newAndTransfer,
              entry_junior_filings: entryJunior,
              entry_junior_pct: Math.round((1000 * entryJunior) / denom) / 10,
              bare_minimum_filings: bareMin,
              bare_minimum_pct: Math.round((1000 * bareMin) / denom) / 10,
              exemption_60k_filings: ex60k,
            };

      return c.json(
        {
          snapshot_version: meta.snapshot_version,
          total: aggs.length,
          limit,
          offset,
          zip_found: true,
          area_summary: areaSummary,
          items,
        },
        200,
        { ETag: etag, "Cache-Control": "public, max-age=300" }
      );
    }

    // Path B: State filter (without ZIP) -> pre-aggregated _data/state_employers/{STATE}.jsonl
    if (states.length > 0) {
      const targetStates = states.slice(0, 8);
      const texts = await Promise.all(
        targetStates.map((st) => fetchAssetText(c.env, origin, `/_data/state_employers/${st}.jsonl`))
      );
      const mergedMap = new Map<string, EmployerSearchRecord>();
      for (const text of texts) {
        if (!text) continue;
        const rows = scanEmployerJsonl(text, {
          qLow: qParam ? qParam.toLowerCase() : null,
          socLow: socParam ? socParam.toLowerCase() : null,
          wageLevels,
          minScore,
          maxScore,
          intentOnly,
          directEmailOnly,
          watchlistOnly,
          minWage,
        });
        for (const r of rows) {
          const prev = mergedMap.get(r.legal_entity_id);
          if (!prev) {
            mergedMap.set(r.legal_entity_id, r);
          } else {
            prev.matched_filings += r.matched_filings;
            prev.matched_external_filings += r.matched_external_filings;
            prev._l12_count = (prev._l12_count ?? 0) + (r._l12_count ?? 0);
            prev._bare_min_count = (prev._bare_min_count ?? 0) + (r._bare_min_count ?? 0);
            prev._local_60k_count = (prev._local_60k_count ?? 0) + (r._local_60k_count ?? 0);
          }
        }
      }
      const matched = [...mergedMap.values()];
      const areaSummary = computeAreaSummaryFromEmployers(matched);
      sortEmployers(matched, sortParam);
      return c.json(
        {
          snapshot_version: meta.snapshot_version,
          total: matched.length,
          limit,
          offset,
          zip_found: true,
          area_summary: areaSummary,
          items: matched.slice(offset, offset + limit).map(stripInternalEmployer),
        },
        200,
        { ETag: etag, "Cache-Control": "public, max-age=300" }
      );
    }

    // Path C: Nationwide (no state, no ZIP) -> D1 SQL fast-path (0 ms Worker CPU for SQLite scan!)
    const canTryD1 = !socParam && wageLevels.length === 0;
    if (canTryD1) {
      const d1Result = await queryEmployersFromD1(c.env, {
        minScore,
        maxScore,
        intentOnly,
        directEmailOnly,
        watchlistOnly,
        minWage,
        q: qParam,
        sort: sortParam,
        limit,
        offset,
      });
      // Return D1 immediately if unfiltered OR if D1 found matching companies for q (e.g. q=Amazon)
      if (d1Result !== null && (!qParam || d1Result.total > 0)) {
        return c.json(
          {
            snapshot_version: meta.snapshot_version,
            total: d1Result.total,
            limit,
            offset,
            zip_found: true,
            area_summary: d1Result.areaSummary,
            items: d1Result.items,
          },
          200,
          { ETag: etag, "Cache-Control": "public, max-age=300" }
        );
      }
    }

    // Path D: Nationwide role/SOC/job-title search or empty-D1 fallback -> C++ indexOf over compact _data/employers_search.tsv
    const searchText = await fetchAssetText(c.env, origin, "/_data/employers_search.tsv");
    const hits = searchText
      ? scanEmployerSearchTsv(searchText, {
          qLow: qParam ? qParam.toLowerCase() : null,
          socLow: socParam ? socParam.toLowerCase() : null,
          wageLevels,
          minScore,
          maxScore,
          intentOnly,
          directEmailOnly,
          watchlistOnly,
          minWage,
        })
      : [];

    let directEmail = 0;
    let newAndTransfer = 0;
    let totalCert = 0;
    let entryJunior = 0;
    let bareMin = 0;
    let ex60k = 0;
    for (const h of hits) {
      if (h.directEmail) directEmail += 1;
      newAndTransfer += h.matchedExternal;
      totalCert += h.matchedFilings;
      entryJunior += h.l12Count;
      bareMin += h.bareMinCount;
      ex60k += h.ex60k;
    }
    const denom = Math.max(totalCert, 1);
    const areaSummary: AreaSummaryMetrics =
      hits.length === 0
        ? EMPTY_AREA_SUMMARY
        : {
            matching_employers: hits.length,
            direct_email_employers: directEmail,
            new_and_transfer_filings: newAndTransfer,
            entry_junior_filings: entryJunior,
            entry_junior_pct: Math.round((1000 * entryJunior) / denom) / 10,
            bare_minimum_filings: bareMin,
            bare_minimum_pct: Math.round((1000 * bareMin) / denom) / 10,
            exemption_60k_filings: ex60k,
          };

    hits.sort((a, b) => {
      switch (sortParam) {
        case "wage_delta_asc": {
          const ad = a.medDelta ?? Number.POSITIVE_INFINITY;
          const bd = b.medDelta ?? Number.POSITIVE_INFINITY;
          return ad - bd || b.matchedExternal - a.matchedExternal;
        }
        case "wage_desc": {
          const aw = a.medWage ?? Number.NEGATIVE_INFINITY;
          const bw = b.medWage ?? Number.NEGATIVE_INFINITY;
          return bw - aw || b.matchedExternal - a.matchedExternal;
        }
        case "score_desc":
          return b.score - a.score || b.matchedExternal - a.matchedExternal;
        case "exemption_desc":
          return b.ex60k - a.ex60k || b.matchedFilings - a.matchedFilings;
        default:
          return b.matchedExternal - a.matchedExternal || b.matchedFilings - a.matchedFilings || b.score - a.score;
      }
    });

    const pageHits = hits.slice(offset, offset + limit);
    const hydrated = await hydrateEmployerSummariesByIds(
      c.env,
      origin,
      pageHits.map((h) => h.eid)
    );
    const items = pageHits
      .map((h) => hydrated.get(h.eid))
      .filter((item): item is EmployerSummaryItem => item !== undefined);

    return c.json(
      {
        snapshot_version: meta.snapshot_version,
        total: hits.length,
        limit,
        offset,
        zip_found: true,
        area_summary: areaSummary,
        items,
      },
      200,
      { ETag: etag, "Cache-Control": "public, max-age=300" }
    );
  });

  app.get("/api/v1/employers/:employer_id", async (c) => {
    const employerId = c.req.param("employer_id").trim();
    const origin = new URL(c.req.url).origin;
    const meta = await getSnapshotMeta(c.env, origin);
    const etag = await computeEtag(meta.snapshot_version, c.req.url);
    if (c.req.header("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "public, max-age=300" },
      });
    }

    const prefix2 = employerId.length >= 2 ? employerId.slice(0, 2).toLowerCase() : "";
    if (!/^[0-9a-f]{2}$/.test(prefix2)) {
      return c.json({ detail: `Employer '${employerId}' not found.` }, 404);
    }
    const shard = await fetchAssetJson<Record<string, EmployerDossier>>(
      c.env,
      origin,
      `/_data/dossiers/${prefix2}.json`
    );
    const dossier = shard?.[employerId];
    if (!dossier) {
      return c.json({ detail: `Employer '${employerId}' not found.` }, 404);
    }

    const stateParam = c.req.query("state");
    const zip5Param = c.req.query("zip5")?.trim().slice(0, 5) || null;
    const radiusMiles = parseOptionalInt(c.req.query("radius_miles"), 1, 250);
    const states = stateParam
      ? stateParam
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];

    if (states.length === 0 && !zip5Param) {
      return c.json(dossier, 200, { ETag: etag, "Cache-Control": "public, max-age=300" });
    }

    // Geo-scoped dossier: fetch ONLY this employer's line from _data/emp_filings/{prefix2}.jsonl (1 subrequest!)
    const geoBox = {
      centerLat: null as number | null,
      centerLon: null as number | null,
      minLat: -90,
      maxLat: 90,
      minLon: -180,
      maxLon: 180,
    };
    if (zip5Param && radiusMiles && radiusMiles > 0) {
      const coords = await lookupZctaCoords(c.env, origin, zip5Param);
      if (coords) {
        geoBox.centerLat = coords[0];
        geoBox.centerLon = coords[1];
        const latDelta = radiusMiles / 69.0;
        const cosLat = Math.max(Math.cos((coords[0] * Math.PI) / 180), 0.1);
        const lonDelta = radiusMiles / (69.172 * cosLat);
        geoBox.minLat = coords[0] - latDelta;
        geoBox.maxLat = coords[0] + latDelta;
        geoBox.minLon = coords[1] - lonDelta;
        geoBox.maxLon = coords[1] + lonDelta;
      }
    }

    const empFilingsText = await fetchAssetText(c.env, origin, `/_data/emp_filings/${prefix2}.jsonl`);
    const rawTuples = empFilingsText ? extractKeyedLinePayload<unknown[][]>(empFilingsText, employerId) ?? [] : [];
    const filterSpec: FilingFilterSpec = {
      states,
      zip5: zip5Param,
      zipPrefix: null,
      radiusMiles,
      q: null,
      soc: null,
      wageLevels: [],
      minScore: 0,
      maxScore: 100,
      intentOnly: false,
      directEmailOnly: false,
      watchlistOnly: false,
      minWage: null,
      employerId,
      caseStatus: "CERTIFIED",
    };

    const filings: InternalFiling[] = [];
    for (const tup of rawTuples) {
      const f = rowToInternalFiling(tup);
      if (matchesFilingFilter(f, filterSpec, geoBox, null, null, null)) {
        filings.push(f);
      }
    }

    const wlCounts = new Map<string, number>();
    const roleMap = new Map<
      string,
      {
        soc_code: string | null;
        socTitles: Array<string | null>;
        jobTitles: Array<string | null>;
        count: number;
        ext: number;
        wages: number[];
        deltas: number[];
      }
    >();
    const locMap = new Map<
      string,
      {
        addresses: Array<string | null>;
        city: string | null;
        state: string | null;
        zip5: string | null;
        count: number;
        ext: number;
      }
    >();

    for (const f of filings) {
      wlCounts.set(f.pw_wage_level, (wlCounts.get(f.pw_wage_level) ?? 0) + 1);
      const rk = f.soc_code ?? "";
      let rb = roleMap.get(rk);
      if (!rb) {
        rb = { soc_code: f.soc_code, socTitles: [], jobTitles: [], count: 0, ext: 0, wages: [], deltas: [] };
        roleMap.set(rk, rb);
      }
      rb.count += 1;
      if (f.is_external_or_transfer) rb.ext += 1;
      rb.socTitles.push(f.soc_title);
      rb.jobTitles.push(f.job_title);
      if (!f.wage_anomaly) {
        if (f.annual_offered_wage !== null) rb.wages.push(f.annual_offered_wage);
        if (f.wage_floor_delta !== null) rb.deltas.push(f.wage_floor_delta);
      }

      const lk = `${f.worksite_city ?? ""}|${f.worksite_state ?? ""}|${f.zip5 ?? ""}`;
      let lb = locMap.get(lk);
      if (!lb) {
        lb = { addresses: [], city: f.worksite_city, state: f.worksite_state, zip5: f.zip5, count: 0, ext: 0 };
        locMap.set(lk, lb);
      }
      lb.count += 1;
      if (f.is_external_or_transfer) lb.ext += 1;
      lb.addresses.push(f.worksite_address);
    }

    const wlTotal = filings.length || 1;
    const wageLevelBreakdown = [...wlCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([level, count]) => ({ level, count, pct: Math.round((10000 * count) / wlTotal) / 100 }));

    const topRoles = [...roleMap.values()]
      .sort((a, b) => b.ext - a.ext || b.count - a.count)
      .slice(0, 10)
      .map((r) => ({
        soc_code: r.soc_code,
        soc_title: modeString(r.socTitles),
        sample_job_title: modeString(r.jobTitles),
        filing_count: r.count,
        external_count: r.ext,
        median_offered_wage_usd: median(r.wages),
        median_wage_floor_delta_usd: median(r.deltas),
      }));

    const topLocations = [...locMap.values()]
      .sort((a, b) => b.ext - a.ext || b.count - a.count)
      .slice(0, 10)
      .map((l) => ({
        worksite_address: modeString(l.addresses),
        worksite_city: l.city,
        worksite_state: l.state,
        zip5: l.zip5,
        filing_count: l.count,
        external_count: l.ext,
      }));

    const recentFilings = [...filings]
      .sort(
        (a, b) =>
          Number(b.is_external_or_transfer) - Number(a.is_external_or_transfer) ||
          (b.decision_date ?? "").localeCompare(a.decision_date ?? "")
      )
      .slice(0, 25)
      .map(stripInternalFiling);

    const leadRole = topRoles[0]?.sample_job_title || "Specialty Occupation";
    const leadCity = topLocations[0]?.worksite_city ?? dossier.hq_city;
    const leadState = topLocations[0]?.worksite_state ?? dossier.hq_state;
    const leadZip = topLocations[0]?.zip5 ?? dossier.hq_zip5;
    const locLabel = [leadCity, leadState, leadZip].filter(Boolean).join(", ") || "United States";
    const leadFiling = recentFilings[0] ?? null;
    const attestedWage = leadFiling?.annual_offered_wage ?? dossier.median_offered_wage_usd;
    const pwWage = leadFiling?.annual_prevailing_wage ?? dossier.median_prevailing_wage_usd;
    const pwLevel = leadFiling?.pw_wage_level ?? "UNSPECIFIED";
    const wageDelta = leadFiling?.wage_floor_delta ?? dossier.median_wage_floor_delta_usd;

    const greeting = dossier.poc_name ? `Hello ${dossier.poc_name},` : `Hello ${dossier.display_name} Recruiting Team,`;
    const scoped: EmployerDossier = {
      ...dossier,
      careers_links: buildCareersLinks(dossier.display_name, dossier.corporate_domain, leadRole, leadCity),
      local_talent_brief: {
        ...dossier.local_talent_brief,
        role_title: leadRole,
        location_label: locLabel,
        attested_wage_usd: attestedWage,
        prevailing_wage_usd: pwWage,
        pw_wage_level: pwLevel,
        wage_floor_delta_usd: wageDelta,
        email_subject: `Local U.S. Applicant - ${leadRole} (${locLabel})`,
        email_body:
          `${greeting}\n\n` +
          `I saw in public U.S. Department of Labor filings that ${dossier.display_name} filed for ${leadRole} roles ` +
          `in ${locLabel} (listed at ${fmtUsd(attestedWage)}).\n\n` +
          `I am a local, U.S. work-authorized candidate and would like to apply directly for current or ` +
          `upcoming openings on this team, with immediate start and no visa sponsorship or third-party recruiter fees.\n\n` +
          `Could you share the direct application link or connect me with the hiring manager? ` +
          `My resume is attached.\n\n` +
          `Thank you,\n[Your Name]\n[Your Phone / LinkedIn]`,
      },
      wage_level_breakdown: wageLevelBreakdown,
      top_roles: topRoles,
      top_locations: topLocations,
      recent_filings: recentFilings,
    };

    return c.json(scoped, 200, { ETag: etag, "Cache-Control": "public, max-age=300" });
  });

  app.get("/api/v1/filings", async (c) => {
    const origin = new URL(c.req.url).origin;
    const meta = await getSnapshotMeta(c.env, origin);
    const etag = await computeEtag(meta.snapshot_version, c.req.url);
    if (c.req.header("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "public, max-age=300" },
      });
    }

    const stateParam = c.req.query("state");
    const zip5Param = c.req.query("zip5")?.trim().slice(0, 5) || null;
    const zipPrefixParam = c.req.query("zip_prefix")?.trim().slice(0, 5) || null;
    const radiusMiles = parseOptionalInt(c.req.query("radius_miles"), 1, 250);
    const qParam = c.req.query("q")?.trim() || null;
    const socParam = c.req.query("soc")?.trim() || null;
    const wageLevelParam = c.req.query("wage_level");
    const employerId = c.req.query("employer_id")?.trim() || null;
    const minScore = parseIntParam(c.req.query("min_score"), 70, 0, 100);
    const maxScore = parseIntParam(c.req.query("max_score"), 100, 0, 100);
    const intentOnly = parseBoolParam(c.req.query("intent_only"), true);
    const directEmailOnly = parseBoolParam(c.req.query("direct_email_only"), false);
    const watchlistOnly = parseBoolParam(c.req.query("watchlist_only"), false);
    const minWage = parseOptionalFloat(c.req.query("min_wage"), 0);
    const caseStatus = (c.req.query("case_status") ?? "CERTIFIED").toUpperCase() === "ALL" ? "ALL" : "CERTIFIED";
    const format = (c.req.query("format") ?? "json").toLowerCase() === "csv" ? "csv" : "json";
    const limit = parseIntParam(c.req.query("limit"), 50, 1, 200);
    const offset = parseIntParam(c.req.query("offset"), 0, 0, 100_000);

    const states = stateParam
      ? stateParam
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];
    const wageLevels = wageLevelParam
      ? wageLevelParam
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];

    const spec: FilingFilterSpec = {
      states,
      zip5: zip5Param,
      zipPrefix: zipPrefixParam,
      radiusMiles,
      q: qParam,
      soc: socParam,
      wageLevels,
      minScore,
      maxScore,
      intentOnly,
      directEmailOnly,
      watchlistOnly,
      minWage,
      employerId,
      caseStatus,
    };

    let zipFound = true;
    let filings: InternalFiling[] = [];

    if (employerId && employerId.length >= 2) {
      const prefix2 = employerId.slice(0, 2).toLowerCase();
      const text = await fetchAssetText(c.env, origin, `/_data/emp_filings/${prefix2}.jsonl`);
      const tups = text ? extractKeyedLinePayload<unknown[][]>(text, employerId) ?? [] : [];
      const geoBox = { centerLat: null, centerLon: null, minLat: -90, maxLat: 90, minLon: -180, maxLon: 180 };
      const qLow = qParam ? qParam.toLowerCase() : null;
      const socLow = socParam ? socParam.toLowerCase() : null;
      const levelSet = wageLevels.length > 0 ? new Set(wageLevels) : null;
      for (const tup of tups) {
        const f = rowToInternalFiling(tup);
        if (matchesFilingFilter(f, spec, geoBox, qLow, socLow, levelSet)) filings.push(f);
      }
    } else if (zip5Param || zipPrefixParam) {
      const geoRes = await queryFilingsByGeoShards(c.env, origin, spec);
      zipFound = geoRes.zipFound;
      filings = geoRes.filings;
    } else if (states.length > 0) {
      const pagesManifest =
        (await fetchAssetJson<Record<string, number>>(c.env, origin, "/_data/state_pages_manifest.json")) ?? {};
      const geoBox = { centerLat: null, centerLon: null, minLat: -90, maxLat: 90, minLon: -180, maxLon: 180 };
      const pagePaths: string[] = [];
      for (const st of states.slice(0, 4)) {
        const totalPages = Math.min(pagesManifest[st] ?? 0, Math.ceil(MAX_STATE_PAGES_SCAN / Math.min(states.length, 4)));
        for (let p = 0; p < totalPages; p += 1) {
          pagePaths.push(`/_data/state_pages/${st}_${p}.jsonl`);
        }
      }
      const texts = await Promise.all(pagePaths.slice(0, MAX_STATE_PAGES_SCAN).map((p) => fetchAssetText(c.env, origin, p)));
      for (const text of texts) {
        if (text) scanFilingJsonlText(text, spec, geoBox, filings);
      }
    } else {
      const geoBox = { centerLat: null, centerLon: null, minLat: -90, maxLat: 90, minLon: -180, maxLon: 180 };
      const pagePaths = Array.from({ length: MAX_RECENT_PAGES_SCAN }, (_, i) => `/_data/filings_recent/${i}.jsonl`);
      const texts = await Promise.all(pagePaths.map((p) => fetchAssetText(c.env, origin, p)));
      for (const text of texts) {
        if (text) scanFilingJsonlText(text, spec, geoBox, filings);
      }
    }

    if (!zipFound) {
      if (format === "csv") {
        return new Response("case_number,case_status,decision_date,employer_name,job_title,poc_email\n", {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="lca_filings.csv"',
            ETag: etag,
          },
        });
      }
      return c.json(
        { snapshot_version: meta.snapshot_version, total: 0, limit, offset, zip_found: false, items: [] },
        200,
        { ETag: etag, "Cache-Control": "public, max-age=300" }
      );
    }

    if (format === "csv") {
      const headers: Array<keyof FilingItem> = [
        "case_number",
        "case_status",
        "visa_class",
        "source_quarter",
        "received_date",
        "decision_date",
        "begin_date",
        "job_title",
        "soc_code",
        "soc_title",
        "legal_entity_id",
        "employer_name",
        "corporate_domain",
        "poc_name",
        "poc_title",
        "poc_email",
        "poc_email_is_direct",
        "poc_phone",
        "direct_employer_score",
        "score_band",
        "worksite_address",
        "worksite_city",
        "worksite_state",
        "zip5",
        "is_external_or_transfer",
        "uses_60k_exemption",
        "at_minimum_floor",
        "intent_tier",
        "pw_wage_level",
        "annual_offered_wage",
        "annual_prevailing_wage",
        "wage_floor_delta",
        "wage_anomaly",
      ];
      const lines = [headers.join(",")];
      for (const f of filings.slice(0, MAX_CSV_ROWS)) {
        const clean = stripInternalFiling(f);
        lines.push(headers.map((h) => csvEscape(clean[h])).join(","));
      }
      return new Response(`${lines.join("\n")}\n`, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="localhire_filings_${meta.snapshot_version}.csv"`,
          ETag: etag,
        },
      });
    }

    const pageItems = filings.slice(offset, offset + limit).map(stripInternalFiling);
    return c.json(
      {
        snapshot_version: meta.snapshot_version,
        total: filings.length,
        limit,
        offset,
        zip_found: true,
        items: pageItems,
      },
      200,
      { ETag: etag, "Cache-Control": "public, max-age=300" }
    );
  });

  return app;
}

function computeAreaSummaryFromEmployers(items: EmployerSearchRecord[]): AreaSummaryMetrics {
  if (items.length === 0) return EMPTY_AREA_SUMMARY;
  let directEmail = 0;
  let newAndTransfer = 0;
  let totalCert = 0;
  let entryJunior = 0;
  let bareMin = 0;
  let ex60k = 0;
  for (const e of items) {
    if (e._local_has_direct_email ?? e.poc_email_is_direct) directEmail += 1;
    newAndTransfer += e.matched_external_filings;
    totalCert += e.matched_filings;
    entryJunior += e._l12_count ?? 0;
    bareMin += e._bare_min_count ?? 0;
    ex60k += e._local_60k_count ?? e.exemption_60k_filings;
  }
  const denom = Math.max(totalCert, 1);
  return {
    matching_employers: items.length,
    direct_email_employers: directEmail,
    new_and_transfer_filings: newAndTransfer,
    entry_junior_filings: entryJunior,
    entry_junior_pct: Math.round((1000 * entryJunior) / denom) / 10,
    bare_minimum_filings: bareMin,
    bare_minimum_pct: Math.round((1000 * bareMin) / denom) / 10,
    exemption_60k_filings: ex60k,
  };
}

function sortEmployers(items: EmployerSummaryItem[], sort: string): void {
  items.sort((a, b) => {
    switch (sort) {
      case "wage_delta_asc": {
        const ad = a.median_wage_floor_delta_usd ?? Number.POSITIVE_INFINITY;
        const bd = b.median_wage_floor_delta_usd ?? Number.POSITIVE_INFINITY;
        return ad - bd || b.matched_external_filings - a.matched_external_filings;
      }
      case "wage_desc": {
        const aw = a.median_offered_wage_usd ?? Number.NEGATIVE_INFINITY;
        const bw = b.median_offered_wage_usd ?? Number.NEGATIVE_INFINITY;
        return bw - aw || b.matched_external_filings - a.matched_external_filings;
      }
      case "score_desc":
        return b.direct_employer_score - a.direct_employer_score || b.matched_external_filings - a.matched_external_filings;
      case "exemption_desc":
        return b.exemption_60k_filings - a.exemption_60k_filings || b.matched_filings - a.matched_filings;
      default:
        return (
          b.matched_external_filings - a.matched_external_filings ||
          b.matched_filings - a.matched_filings ||
          b.direct_employer_score - a.direct_employer_score
        );
    }
  });
}

async function queryEmployersFromD1(
  env: Env,
  opts: {
    minScore: number;
    maxScore: number;
    intentOnly: boolean;
    directEmailOnly: boolean;
    watchlistOnly: boolean;
    minWage: number | null;
    q: string | null;
    sort: string;
    limit: number;
    offset: number;
  }
): Promise<{ total: number; areaSummary: AreaSummaryMetrics; items: EmployerSummaryItem[] } | null> {
  try {
    const countCheck = await env.DB.prepare("SELECT COUNT(*) AS n FROM dim_employer").first<{ n: number }>();
    if (!countCheck || Number(countCheck.n) === 0) {
      return null;
    }

    const clauses = ["direct_employer_score BETWEEN ? AND ?", "certified_filings > 0"];
    const params: Array<number | string> = [opts.minScore, opts.maxScore];
    if (opts.intentOnly) clauses.push("certified_external_filings > 0");
    if (opts.directEmailOnly) clauses.push("poc_email_is_direct = 1");
    if (opts.watchlistOnly) clauses.push("is_watchlist = 1");
    if (opts.minWage !== null) {
      clauses.push("median_offered_wage_usd IS NOT NULL AND median_offered_wage_usd >= ?");
      params.push(opts.minWage);
    }
    if (opts.q) {
      clauses.push("LOWER(summary_json) LIKE ?");
      params.push(`%${opts.q.toLowerCase()}%`);
    }
    const whereSql = clauses.join(" AND ");

    const orderMap: Record<string, string> = {
      intent_desc: "id ASC",
      wage_delta_asc: "median_wage_floor_delta_usd ASC NULLS LAST, id ASC",
      wage_desc: "median_offered_wage_usd DESC NULLS LAST, id ASC",
      score_desc: "direct_employer_score DESC, id ASC",
      exemption_desc: "exemption_60k_filings DESC, bare_minimum_filings DESC, id ASC",
    };
    const orderBy = orderMap[opts.sort] ?? "id ASC";

    const summaryRow = await env.DB.prepare(
      `SELECT
          COUNT(*) AS matching_employers,
          COUNT(*) FILTER (WHERE poc_email_is_direct = 1) AS direct_email_employers,
          COALESCE(SUM(certified_external_filings), 0) AS new_and_transfer_filings,
          COALESCE(SUM(certified_filings), 0) AS total_cert,
          COALESCE(SUM(level_1_count + level_2_count), 0) AS entry_junior_filings,
          COALESCE(SUM(bare_minimum_filings), 0) AS bare_minimum_filings,
          COALESCE(SUM(exemption_60k_filings), 0) AS exemption_60k_filings
       FROM dim_employer
       WHERE ${whereSql}`
    )
      .bind(...params)
      .first<{
        matching_employers: number;
        direct_email_employers: number;
        new_and_transfer_filings: number;
        total_cert: number;
        entry_junior_filings: number;
        bare_minimum_filings: number;
        exemption_60k_filings: number;
      }>();

    if (!summaryRow) return null;
    const total = Number(summaryRow.matching_employers);
    const denom = Math.max(Number(summaryRow.total_cert), 1);
    const areaSummary: AreaSummaryMetrics = {
      matching_employers: total,
      direct_email_employers: Number(summaryRow.direct_email_employers),
      new_and_transfer_filings: Number(summaryRow.new_and_transfer_filings),
      entry_junior_filings: Number(summaryRow.entry_junior_filings),
      entry_junior_pct: total > 0 ? Math.round((1000 * Number(summaryRow.entry_junior_filings)) / denom) / 10 : 0,
      bare_minimum_filings: Number(summaryRow.bare_minimum_filings),
      bare_minimum_pct: total > 0 ? Math.round((1000 * Number(summaryRow.bare_minimum_filings)) / denom) / 10 : 0,
      exemption_60k_filings: Number(summaryRow.exemption_60k_filings),
    };

    const pageRes = await env.DB.prepare(
      `SELECT summary_json FROM dim_employer WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`
    )
      .bind(...params, opts.limit, opts.offset)
      .all<{ summary_json: string }>();

    const items = (pageRes.results ?? []).map((r) => JSON.parse(r.summary_json) as EmployerSummaryItem);
    return { total, areaSummary, items };
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "d1_employers_fallback",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return null;
  }
}
