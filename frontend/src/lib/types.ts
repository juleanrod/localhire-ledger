export type ViewKey = "triage" | "board" | "ledger";

export type ScoreBand = "DIRECT" | "MIXED" | "STAFFING";
export type IntentTier = "HIGH" | "MEDIUM" | "LOW" | "EXCLUDED";
export type WageLevel = "I" | "II" | "III" | "IV" | "UNSPECIFIED";
export type OutreachStage = "saved" | "applied" | "interviewing" | "outcome";

export interface SnapshotMeta {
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

export interface ScoreFactor {
  code: string;
  penalty: number;
  value: number;
}

export interface CareersLinks {
  official_careers_search_url: string;
  direct_ats_search_url: string;
}

export interface AreaSummaryMetrics {
  matching_employers: number;
  direct_email_employers: number;
  new_and_transfer_filings: number;
  entry_junior_filings: number;
  entry_junior_pct: number;
  bare_minimum_filings: number;
  bare_minimum_pct: number;
  exemption_60k_filings: number;
}

export interface EmployerSummary {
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
  score_band: ScoreBand;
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

export interface EmployerListResponse {
  snapshot_version: string;
  total: number;
  limit: number;
  offset: number;
  zip_found: boolean;
  area_summary: AreaSummaryMetrics;
  items: EmployerSummary[];
}

export interface WageLevelBreakdown {
  level: WageLevel;
  count: number;
  pct: number;
}

export interface RoleSummary {
  soc_code: string | null;
  soc_title: string | null;
  sample_job_title: string | null;
  filing_count: number;
  external_count: number;
  median_offered_wage_usd: number | null;
  median_wage_floor_delta_usd: number | null;
}

export interface LocationSummary {
  worksite_address: string | null;
  worksite_city: string | null;
  worksite_state: string | null;
  zip5: string | null;
  filing_count: number;
  external_count: number;
}

export interface UscisCrosscheck {
  initial_approvals: number;
  initial_denials: number;
  continuing_approvals: number;
  continuing_denials: number;
  approval_rate: number | null;
}

export interface LocalTalentBriefData {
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
  pw_wage_level: WageLevel;
  wage_floor_delta_usd: number | null;
  estimated_fee_savings_range_usd: string;
  email_subject: string;
  email_body: string;
  key_advantages: string[];
}

export interface FilingItem {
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
  score_band: ScoreBand;
  worksite_address: string | null;
  worksite_city: string | null;
  worksite_state: string | null;
  zip5: string | null;
  is_external_or_transfer: boolean;
  uses_60k_exemption: boolean;
  at_minimum_floor: boolean;
  intent_tier: IntentTier;
  pw_wage_level: WageLevel;
  annual_offered_wage: number | null;
  annual_prevailing_wage: number | null;
  wage_floor_delta: number | null;
  wage_anomaly: boolean;
}

export interface EmployerDossier {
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
  score_band: ScoreBand;
  watchlist_tags: string[];
  score_factors: ScoreFactor[];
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
  uscis_crosscheck: UscisCrosscheck | null;
  careers_links: CareersLinks;
  local_talent_brief: LocalTalentBriefData;
  wage_level_breakdown: WageLevelBreakdown[];
  top_roles: RoleSummary[];
  top_locations: LocationSummary[];
  recent_filings: FilingItem[];
}

export interface FilingListResponse {
  snapshot_version: string;
  total: number;
  limit: number;
  offset: number;
  zip_found: boolean;
  items: FilingItem[];
}

export interface GeoSuggestion {
  kind: "STATE" | "ZIP5" | "CITY";
  value: string;
  label: string;
  state: string;
  certified_direct_filings: number;
}

export interface GeoSuggestResponse {
  snapshot_version: string;
  query: string;
  items: GeoSuggestion[];
}

export interface FilterState {
  state: string;
  zip5: string;
  radiusMiles: string;
  q: string;
  soc: string;
  wageLevel: string;
  minScore: string;
  intentOnly: boolean;
  directEmailOnly: boolean;
  watchlistOnly: boolean;
  sort: "intent_desc" | "wage_delta_asc" | "wage_desc" | "score_desc" | "exemption_desc";
  employerId: string;
  caseStatus: "CERTIFIED" | "ALL";
}

export interface TrackedLead {
  id: string;
  legal_entity_id: string;
  display_name: string;
  corporate_domain: string | null;
  poc_name?: string | null;
  poc_email?: string | null;
  poc_phone?: string | null;
  stage: OutreachStage;
  target_role: string;
  location_label: string;
  attested_wage_usd: number | null;
  pw_wage_level: WageLevel;
  direct_employer_score: number;
  careers_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
  history: Array<{ at: string; action: string }>;
}
