import type {
  EmployerDossier,
  EmployerListResponse,
  FilingListResponse,
  FilterState,
  GeoSuggestResponse,
  SnapshotMeta,
} from "./types";

export const DEFAULT_FILTERS: FilterState = {
  state: "",
  zip5: "",
  radiusMiles: "",
  q: "",
  soc: "",
  wageLevel: "",
  minScore: "70",
  intentOnly: true,
  directEmailOnly: false,
  watchlistOnly: false,
  sort: "intent_desc",
  employerId: "",
  caseStatus: "CERTIFIED",
};

export function readFiltersFromUrl(): FilterState {
  const sp = new URLSearchParams(window.location.search);
  const sortVal = sp.get("sort");
  const validSort =
    sortVal === "wage_delta_asc" ||
    sortVal === "wage_desc" ||
    sortVal === "score_desc" ||
    sortVal === "exemption_desc"
      ? sortVal
      : "intent_desc";
  const cs = sp.get("case_status") === "ALL" ? "ALL" : "CERTIFIED";
  return {
    state: (sp.get("state") ?? "").toUpperCase(),
    zip5: (sp.get("zip5") ?? "").slice(0, 5),
    radiusMiles: sp.get("radius_miles") ?? "",
    q: sp.get("q") ?? "",
    soc: sp.get("soc") ?? "",
    wageLevel: sp.get("wage_level") ?? "",
    minScore: sp.get("min_score") ?? "70",
    intentOnly: sp.get("intent_only") !== "false",
    directEmailOnly: sp.get("direct_email_only") === "true",
    watchlistOnly: sp.get("watchlist_only") === "true",
    sort: validSort,
    employerId: sp.get("employer_id") ?? "",
    caseStatus: cs,
  };
}

export function writeFiltersToUrl(filters: FilterState): void {
  const sp = new URLSearchParams();
  if (filters.state) sp.set("state", filters.state);
  if (filters.zip5) sp.set("zip5", filters.zip5);
  if (filters.zip5 && filters.radiusMiles) sp.set("radius_miles", filters.radiusMiles);
  if (filters.q) sp.set("q", filters.q);
  if (filters.soc) sp.set("soc", filters.soc);
  if (filters.wageLevel) sp.set("wage_level", filters.wageLevel);
  if (filters.minScore !== "70") sp.set("min_score", filters.minScore);
  if (!filters.intentOnly) sp.set("intent_only", "false");
  if (filters.directEmailOnly) sp.set("direct_email_only", "true");
  if (filters.watchlistOnly) sp.set("watchlist_only", "true");
  if (filters.sort !== "intent_desc") sp.set("sort", filters.sort);
  if (filters.employerId) sp.set("employer_id", filters.employerId);
  if (filters.caseStatus !== "CERTIFIED") sp.set("case_status", filters.caseStatus);

  const qs = sp.toString();
  const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, "", next);
}

function buildFilterParams(filters: FilterState): URLSearchParams {
  const sp = new URLSearchParams();
  if (filters.state) sp.set("state", filters.state);
  if (filters.zip5.length === 5) {
    sp.set("zip5", filters.zip5);
    if (filters.radiusMiles) sp.set("radius_miles", filters.radiusMiles);
  } else if (filters.zip5.length >= 3) {
    sp.set("zip_prefix", filters.zip5);
  }
  if (filters.q.trim()) sp.set("q", filters.q.trim());
  if (filters.soc) sp.set("soc", filters.soc);
  if (filters.wageLevel) sp.set("wage_level", filters.wageLevel);
  sp.set("min_score", filters.minScore || "70");
  sp.set("intent_only", String(filters.intentOnly));
  if (filters.directEmailOnly) sp.set("direct_email_only", "true");
  if (filters.watchlistOnly) sp.set("watchlist_only", "true");
  return sp;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`API error ${res.status} on ${url}`);
  }
  return (await res.json()) as T;
}

export function fetchMeta(signal?: AbortSignal): Promise<SnapshotMeta> {
  return getJson<SnapshotMeta>("/api/v1/meta", signal);
}

export function fetchEmployers(
  filters: FilterState,
  limit = 25,
  offset = 0,
  signal?: AbortSignal,
): Promise<EmployerListResponse> {
  const sp = buildFilterParams(filters);
  sp.set("sort", filters.sort);
  sp.set("limit", String(limit));
  sp.set("offset", String(offset));
  return getJson<EmployerListResponse>(`/api/v1/employers?${sp.toString()}`, signal);
}

export function fetchEmployerDossier(
  employerId: string,
  filters: FilterState,
  signal?: AbortSignal,
): Promise<EmployerDossier> {
  const sp = new URLSearchParams();
  if (filters.state) sp.set("state", filters.state);
  if (filters.zip5.length === 5) {
    sp.set("zip5", filters.zip5);
    if (filters.radiusMiles) sp.set("radius_miles", filters.radiusMiles);
  }
  const qs = sp.toString();
  const suffix = qs ? `?${qs}` : "";
  return getJson<EmployerDossier>(`/api/v1/employers/${encodeURIComponent(employerId)}${suffix}`, signal);
}

export function fetchFilings(
  filters: FilterState,
  limit = 50,
  offset = 0,
  signal?: AbortSignal,
): Promise<FilingListResponse> {
  const sp = buildFilterParams(filters);
  if (filters.employerId) sp.set("employer_id", filters.employerId);
  sp.set("case_status", filters.caseStatus);
  sp.set("limit", String(limit));
  sp.set("offset", String(offset));
  return getJson<FilingListResponse>(`/api/v1/filings?${sp.toString()}`, signal);
}

export function buildFilingsCsvUrl(filters: FilterState): string {
  const sp = buildFilterParams(filters);
  if (filters.employerId) sp.set("employer_id", filters.employerId);
  sp.set("case_status", filters.caseStatus);
  sp.set("format", "csv");
  return `/api/v1/filings?${sp.toString()}`;
}

export function fetchGeoSuggestions(q: string, limit = 8, signal?: AbortSignal): Promise<GeoSuggestResponse> {
  const sp = new URLSearchParams({ q, limit: String(limit) });
  return getJson<GeoSuggestResponse>(`/api/v1/geo/suggest?${sp.toString()}`, signal);
}
