/**
 * Read-only Cloudflare Edge Worker API routes for LocalHire Ledger.
 * Preserves 1:1 JSON & CSV contract parity with backend/api/routes.py.
 */

import { Hono } from "hono";

const MAX_CSV_ROWS = 5_000;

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
}

interface GeoIndexEntry {
  kind: string;
  value: string;
  label: string;
  state: string;
  search_key: string;
  certified_direct_filings: number;
}

interface StateManifestEntry {
  count: number;
  min_lat: number | null;
  max_lat: number | null;
  min_lon: number | null;
  max_lon: number | null;
}

interface ColumnarTable {
  columns: string[];
  rows: unknown[][];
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

async function fetchAssetJson<T>(env: Env, origin: string, assetPath: string): Promise<T | null> {
  const res = await env.ASSETS.fetch(new URL(assetPath, origin));
  if (!res.ok) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  const isGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  if (isGzip) {
    const ds = new DecompressionStream("gzip");
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    const text = await new Response(stream).text();
    return JSON.parse(text) as T;
  }
  const text = new TextDecoder().decode(buf);
  return JSON.parse(text) as T;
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
  };
}

function stripInternalFiling(f: InternalFiling): FilingItem {
  const { worksite_lat: _lat, worksite_lon: _lon, is_watchlist: _wl, ...publicItem } = f;
  return publicItem;
}

interface EmployerIndexRecord extends EmployerSummaryItem {
  _is_watchlist: boolean;
  _l12_count: number;
  _bare_min_count: number;
}

function rowToEmployerIndexRecord(r: unknown[]): EmployerIndexRecord {
  return {
    legal_entity_id: String(r[0]),
    parent_group_id: String(r[1]),
    display_name: String(r[2]),
    corporate_domain: (r[3] as string | null) ?? null,
    hq_address: (r[4] as string | null) ?? null,
    hq_city: (r[5] as string | null) ?? null,
    hq_state: (r[6] as string | null) ?? null,
    hq_zip5: (r[7] as string | null) ?? null,
    poc_name: (r[8] as string | null) ?? null,
    poc_title: (r[9] as string | null) ?? null,
    poc_email: (r[10] as string | null) ?? null,
    poc_email_is_direct: Boolean(r[11]),
    poc_phone: (r[12] as string | null) ?? null,
    primary_naics: (r[13] as string | null) ?? null,
    direct_employer_score: Number(r[14]),
    score_band: String(r[15]),
    watchlist_tags: Array.isArray(r[16]) ? (r[16] as string[]) : [],
    matched_filings: Number(r[17]),
    matched_external_filings: Number(r[18]),
    trailing_90d_external_filings: Number(r[19]),
    trailing_12m_external_filings: Number(r[20]),
    distinct_worksite_states: Number(r[21]),
    level_1_2_share: Number(r[22] ?? 0),
    bare_minimum_share: Number(r[23] ?? 0),
    exemption_60k_filings: Number(r[24] ?? 0),
    median_offered_wage_usd: r[25] === null ? null : Number(r[25]),
    median_prevailing_wage_usd: r[26] === null ? null : Number(r[26]),
    median_wage_floor_delta_usd: r[27] === null ? null : Number(r[27]),
    latest_decision_date: (r[28] as string | null) ?? null,
    sample_job_titles: [],
    sample_worksite_cities: [],
    _is_watchlist: Boolean(r[29]),
    _l12_count: Number(r[30] ?? 0),
    _bare_min_count: Number(r[31] ?? 0),
  };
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

async function queryFilteredFilingsFromShards(
  env: Env,
  origin: string,
  spec: FilingFilterSpec
): Promise<{ zipFound: boolean; filings: InternalFiling[] }> {
  let centerLat: number | null = null;
  let centerLon: number | null = null;
  let minLat = -90;
  let maxLat = 90;
  let minLon = -180;
  let maxLon = 180;

  if (spec.zip5 && spec.radiusMiles && spec.radiusMiles > 0) {
    const zctaMap = await fetchAssetJson<Record<string, [number, number]>>(env, origin, "/_data/zcta.json.gz");
    const coords = zctaMap?.[spec.zip5];
    if (!coords) {
      return { zipFound: false, filings: [] };
    }
    centerLat = coords[0];
    centerLon = coords[1];
    const latDelta = spec.radiusMiles / 69.0;
    const cosLat = Math.max(Math.cos((centerLat * Math.PI) / 180), 0.1);
    const lonDelta = spec.radiusMiles / (69.172 * cosLat);
    minLat = centerLat - latDelta;
    maxLat = centerLat + latDelta;
    minLon = centerLon - lonDelta;
    maxLon = centerLon + lonDelta;
  }

  const manifest =
    (await fetchAssetJson<Record<string, StateManifestEntry>>(env, origin, "/_data/states_manifest.json")) ?? {};

  let targetStates: string[];
  if (spec.states.length > 0) {
    targetStates = spec.states.filter((st) => st in manifest);
  } else if (centerLat !== null && centerLon !== null) {
    targetStates = Object.entries(manifest)
      .filter(([, m]) => {
        if (m.min_lat === null || m.max_lat === null || m.min_lon === null || m.max_lon === null) return false;
        return m.max_lat >= minLat && m.min_lat <= maxLat && m.max_lon >= minLon && m.min_lon <= maxLon;
      })
      .map(([st]) => st);
  } else {
    targetStates = Object.keys(manifest);
  }

  const qLow = spec.q ? spec.q.toLowerCase() : null;
  const socPrefix = spec.soc ? spec.soc.toLowerCase() : null;
  const levelSet = spec.wageLevels.length > 0 ? new Set(spec.wageLevels) : null;
  const matched: InternalFiling[] = [];

  for (const st of targetStates) {
    const table = await fetchAssetJson<ColumnarTable>(env, origin, `/_data/states/${st}.json.gz`);
    if (!table) continue;
    for (const raw of table.rows) {
      const f = rowToInternalFiling(raw);
      if (spec.caseStatus === "CERTIFIED" && f.case_status !== "CERTIFIED") continue;
      if (f.direct_employer_score < spec.minScore || f.direct_employer_score > spec.maxScore) continue;
      if (spec.intentOnly && !f.is_external_or_transfer) continue;
      if (spec.directEmailOnly && !f.poc_email_is_direct) continue;
      if (spec.watchlistOnly && !f.is_watchlist) continue;
      if (spec.employerId && f.legal_entity_id !== spec.employerId) continue;

      if (spec.zip5) {
        if (centerLat !== null && centerLon !== null && spec.radiusMiles) {
          if (f.worksite_lat === null || f.worksite_lon === null) continue;
          if (
            f.worksite_lat < minLat ||
            f.worksite_lat > maxLat ||
            f.worksite_lon < minLon ||
            f.worksite_lon > maxLon
          ) {
            continue;
          }
          if (haversineMiles(centerLat, centerLon, f.worksite_lat, f.worksite_lon) > spec.radiusMiles) {
            continue;
          }
        } else if (f.zip5 !== spec.zip5) {
          continue;
        }
      }

      if (spec.zipPrefix && (!f.zip5 || !f.zip5.startsWith(spec.zipPrefix))) continue;
      if (socPrefix && (!f.soc_code || !f.soc_code.toLowerCase().startsWith(socPrefix))) continue;
      if (levelSet && !levelSet.has(f.pw_wage_level)) continue;
      if (spec.minWage !== null && (f.wage_anomaly || f.annual_offered_wage === null || f.annual_offered_wage < spec.minWage)) {
        continue;
      }
      if (qLow) {
        const hit =
          (f.employer_name && f.employer_name.toLowerCase().includes(qLow)) ||
          (f.corporate_domain && f.corporate_domain.toLowerCase().includes(qLow)) ||
          (f.job_title && f.job_title.toLowerCase().includes(qLow)) ||
          (f.soc_title && f.soc_title.toLowerCase().includes(qLow)) ||
          (f.worksite_city && f.worksite_city.toLowerCase().includes(qLow));
        if (!hit) continue;
      }
      matched.push(f);
    }
  }

  matched.sort((a, b) => (b.decision_date ?? "").localeCompare(a.decision_date ?? ""));
  return { zipFound: true, filings: matched };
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
    const entries = (await fetchAssetJson<GeoIndexEntry[]>(envFrom(c), origin, "/_data/geo_index.json.gz")) ?? [];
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

    const hasFilingFilters =
      states.length > 0 ||
      Boolean(zip5Param) ||
      Boolean(zipPrefixParam) ||
      Boolean(socParam) ||
      wageLevels.length > 0 ||
      minWage !== null ||
      Boolean(qParam);

    // Unfiltered fast-path: query Cloudflare D1 dim_employer SQL directly (fallback to shard if D1 empty)
    if (!hasFilingFilters) {
      const d1Result = await queryEmployersFromD1(c.env, {
        minScore,
        maxScore,
        intentOnly,
        directEmailOnly,
        watchlistOnly,
        sort: sortParam,
        limit,
        offset,
      });

      if (d1Result !== null) {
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

      // Fallback when D1 has not yet completed initial seed
      const empTable = await fetchAssetJson<ColumnarTable>(c.env, origin, "/_data/employers_index.json.gz");
      const allEmps = (empTable?.rows ?? []).map(rowToEmployerIndexRecord);
      const filtered = allEmps.filter((e) => {
        if (e.matched_filings <= 0) return false;
        if (e.direct_employer_score < minScore || e.direct_employer_score > maxScore) return false;
        if (intentOnly && e.matched_external_filings <= 0) return false;
        if (directEmailOnly && !e.poc_email_is_direct) return false;
        if (watchlistOnly && !e._is_watchlist) return false;
        return true;
      });

      let directEmailCount = 0;
      let newAndTransfer = 0;
      let totalCert = 0;
      let entryJunior = 0;
      let bareMin = 0;
      let ex60k = 0;
      for (const e of filtered) {
        if (e.poc_email_is_direct) directEmailCount += 1;
        newAndTransfer += e.matched_external_filings;
        totalCert += e.matched_filings;
        entryJunior += e._l12_count;
        bareMin += e._bare_min_count;
        ex60k += e.exemption_60k_filings;
      }
      const denom = Math.max(totalCert, 1);
      const areaSummary: AreaSummaryMetrics = {
        matching_employers: filtered.length,
        direct_email_employers: directEmailCount,
        new_and_transfer_filings: newAndTransfer,
        entry_junior_filings: entryJunior,
        entry_junior_pct: filtered.length > 0 ? Math.round((1000 * entryJunior) / denom) / 10 : 0,
        bare_minimum_filings: bareMin,
        bare_minimum_pct: filtered.length > 0 ? Math.round((1000 * bareMin) / denom) / 10 : 0,
        exemption_60k_filings: ex60k,
      };

      sortEmployers(filtered, sortParam);
      const pageItems: EmployerSummaryItem[] = filtered.slice(offset, offset + limit).map((e) => {
        const { _is_watchlist: _w, _l12_count: _l, _bare_min_count: _b, ...clean } = e;
        return clean;
      });

      return c.json(
        {
          snapshot_version: meta.snapshot_version,
          total: filtered.length,
          limit,
          offset,
          zip_found: true,
          area_summary: areaSummary,
          items: pageItems,
        },
        200,
        { ETag: etag, "Cache-Control": "public, max-age=300" }
      );
    }

    // Filtered path: aggregate matching certified filings joined to employers_index
    const { zipFound, filings } = await queryFilteredFilingsFromShards(c.env, origin, {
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

    interface AggBucket {
      matchedFilings: number;
      matchedExternal: number;
      l12Count: number;
      floorCount: number;
      ex60kCount: number;
      hasDirectEmail: boolean;
      wages: number[];
      pws: number[];
      deltas: number[];
      latestDate: string | null;
      sampleTitle: string | null;
      sampleCity: string | null;
    }

    const byEmployer = new Map<string, AggBucket>();
    for (const f of filings) {
      let b = byEmployer.get(f.legal_entity_id);
      if (!b) {
        b = {
          matchedFilings: 0,
          matchedExternal: 0,
          l12Count: 0,
          floorCount: 0,
          ex60kCount: 0,
          hasDirectEmail: false,
          wages: [],
          pws: [],
          deltas: [],
          latestDate: f.decision_date,
          sampleTitle: f.job_title,
          sampleCity: f.worksite_city && f.worksite_state ? `${f.worksite_city}, ${f.worksite_state}` : null,
        };
        byEmployer.set(f.legal_entity_id, b);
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

    if (byEmployer.size === 0) {
      return c.json(
        {
          snapshot_version: meta.snapshot_version,
          total: 0,
          limit,
          offset,
          zip_found: true,
          area_summary: EMPTY_AREA_SUMMARY,
          items: [],
        },
        200,
        { ETag: etag, "Cache-Control": "public, max-age=300" }
      );
    }

    const empTable = await fetchAssetJson<ColumnarTable>(c.env, origin, "/_data/employers_index.json.gz");
    const empMap = new Map<string, EmployerIndexRecord>();
    for (const row of empTable?.rows ?? []) {
      const eid = String(row[0]);
      if (byEmployer.has(eid)) {
        empMap.set(eid, rowToEmployerIndexRecord(row));
      }
    }

    let directEmailEmps = 0;
    let newAndTransfer = 0;
    let totalMatched = 0;
    let entryJunior = 0;
    let bareMin = 0;
    let ex60k = 0;

    const merged: EmployerSummaryItem[] = [];
    for (const [eid, agg] of byEmployer.entries()) {
      const base = empMap.get(eid);
      if (!base) continue;
      if (agg.hasDirectEmail) directEmailEmps += 1;
      newAndTransfer += agg.matchedExternal;
      totalMatched += agg.matchedFilings;
      entryJunior += agg.l12Count;
      bareMin += agg.floorCount;
      ex60k += agg.ex60kCount;

      merged.push({
        legal_entity_id: base.legal_entity_id,
        parent_group_id: base.parent_group_id,
        display_name: base.display_name,
        corporate_domain: base.corporate_domain,
        hq_address: base.hq_address,
        hq_city: base.hq_city,
        hq_state: base.hq_state,
        hq_zip5: base.hq_zip5,
        poc_name: base.poc_name,
        poc_title: base.poc_title,
        poc_email: base.poc_email,
        poc_email_is_direct: base.poc_email_is_direct,
        poc_phone: base.poc_phone,
        primary_naics: base.primary_naics,
        direct_employer_score: base.direct_employer_score,
        score_band: base.score_band,
        watchlist_tags: base.watchlist_tags,
        matched_filings: agg.matchedFilings,
        matched_external_filings: agg.matchedExternal,
        trailing_90d_external_filings: base.trailing_90d_external_filings,
        trailing_12m_external_filings: base.trailing_12m_external_filings,
        distinct_worksite_states: base.distinct_worksite_states,
        level_1_2_share: Math.round((10000 * agg.l12Count) / Math.max(agg.matchedFilings, 1)) / 10000,
        bare_minimum_share: Math.round((10000 * agg.floorCount) / Math.max(agg.matchedFilings, 1)) / 10000,
        exemption_60k_filings: base.exemption_60k_filings,
        median_offered_wage_usd: median(agg.wages),
        median_prevailing_wage_usd: median(agg.pws),
        median_wage_floor_delta_usd: median(agg.deltas),
        latest_decision_date: agg.latestDate,
        sample_job_titles: agg.sampleTitle ? [agg.sampleTitle] : [],
        sample_worksite_cities: agg.sampleCity ? [agg.sampleCity] : [],
      });
    }

    const denom = Math.max(totalMatched, 1);
    const areaSummary: AreaSummaryMetrics = {
      matching_employers: merged.length,
      direct_email_employers: directEmailEmps,
      new_and_transfer_filings: newAndTransfer,
      entry_junior_filings: entryJunior,
      entry_junior_pct: Math.round((1000 * entryJunior) / denom) / 10,
      bare_minimum_filings: bareMin,
      bare_minimum_pct: Math.round((1000 * bareMin) / denom) / 10,
      exemption_60k_filings: ex60k,
    };

    sortEmployers(merged, sortParam);
    return c.json(
      {
        snapshot_version: meta.snapshot_version,
        total: merged.length,
        limit,
        offset,
        zip_found: true,
        area_summary: areaSummary,
        items: merged.slice(offset, offset + limit),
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

    const nibble = employerId.length > 0 ? employerId[0].toLowerCase() : "0";
    if (!/^[0-9a-f]$/.test(nibble)) {
      return c.json({ detail: `Employer '${employerId}' not found.` }, 404);
    }
    const shard = await fetchAssetJson<Record<string, EmployerDossier>>(
      c.env,
      origin,
      `/_data/dossiers/${nibble}.json.gz`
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

    // Re-scope dossier breakdowns to active geographic filter
    const { filings } = await queryFilteredFilingsFromShards(c.env, origin, {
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
    });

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

    const { zipFound, filings } = await queryFilteredFilingsFromShards(c.env, origin, {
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
    });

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

function envFrom(c: { env: Env }): Env {
  return c.env;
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
    const params: Array<number> = [opts.minScore, opts.maxScore];
    if (opts.intentOnly) clauses.push("certified_external_filings > 0");
    if (opts.directEmailOnly) clauses.push("poc_email_is_direct = 1");
    if (opts.watchlistOnly) clauses.push("is_watchlist = 1");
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
