"""Pydantic v2 response schemas for LocalHire Ledger HTTP API (FR-API-01..05)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = "ok"
    snapshot_version: str


class SnapshotMetaResponse(BaseModel):
    snapshot_version: str
    generated_at: str
    dataset_min_decision_date: str | None
    dataset_max_decision_date: str | None
    fiscal_quarters_loaded: list[str]
    total_unique_filings: int
    total_certified_filings: int
    certified_external_direct_filings: int
    resolved_employer_count: int
    direct_employer_count: int
    zcta5_count: int
    uscis_crosscheck_available: bool
    serving_parquet_mb: float
    dim_employer_parquet_mb: float


class ScoreFactor(BaseModel):
    code: str
    penalty: int
    value: float


class CareersLinks(BaseModel):
    official_careers_search_url: str
    direct_ats_search_url: str


class AreaSummaryMetrics(BaseModel):
    matching_employers: int
    direct_email_employers: int
    new_and_transfer_filings: int
    entry_junior_filings: int
    entry_junior_pct: float
    bare_minimum_filings: int
    bare_minimum_pct: float
    exemption_60k_filings: int


class EmployerSummaryItem(BaseModel):
    legal_entity_id: str
    parent_group_id: str
    display_name: str
    corporate_domain: str | None = None
    hq_address: str | None = None
    hq_city: str | None = None
    hq_state: str | None = None
    hq_zip5: str | None = None
    poc_name: str | None = None
    poc_title: str | None = None
    poc_email: str | None = None
    poc_email_is_direct: bool = False
    poc_phone: str | None = None
    primary_naics: str | None = None
    direct_employer_score: int = Field(ge=0, le=100)
    score_band: str
    watchlist_tags: list[str] = Field(default_factory=list)
    matched_filings: int
    matched_external_filings: int
    trailing_90d_external_filings: int
    trailing_12m_external_filings: int
    distinct_worksite_states: int
    level_1_2_share: float
    bare_minimum_share: float = 0.0
    exemption_60k_filings: int = 0
    median_offered_wage_usd: float | None = None
    median_prevailing_wage_usd: float | None = None
    median_wage_floor_delta_usd: float | None = None
    latest_decision_date: str | None = None
    sample_job_titles: list[str] = Field(default_factory=list)
    sample_worksite_cities: list[str] = Field(default_factory=list)


class EmployerListResponse(BaseModel):
    snapshot_version: str
    total: int
    limit: int
    offset: int
    zip_found: bool = True
    area_summary: AreaSummaryMetrics
    items: list[EmployerSummaryItem]


class WageLevelBreakdown(BaseModel):
    level: str
    count: int
    pct: float


class RoleSummary(BaseModel):
    soc_code: str | None = None
    soc_title: str | None = None
    sample_job_title: str | None = None
    filing_count: int
    external_count: int
    median_offered_wage_usd: float | None = None
    median_wage_floor_delta_usd: float | None = None


class LocationSummary(BaseModel):
    worksite_address: str | None = None
    worksite_city: str | None = None
    worksite_state: str | None = None
    zip5: str | None = None
    filing_count: int
    external_count: int


class UscisCrosscheckSummary(BaseModel):
    initial_approvals: int
    initial_denials: int
    continuing_approvals: int
    continuing_denials: int
    approval_rate: float | None = None


class LocalTalentBriefData(BaseModel):
    employer_name: str
    role_title: str
    location_label: str
    recipient_name: str | None = None
    recipient_title: str | None = None
    recipient_email: str | None = None
    recipient_email_is_direct: bool = False
    recipient_phone: str | None = None
    attested_wage_usd: float | None = None
    prevailing_wage_usd: float | None = None
    pw_wage_level: str
    wage_floor_delta_usd: float | None = None
    estimated_fee_savings_range_usd: str = "$5,000-$15,000+"
    email_subject: str
    email_body: str
    key_advantages: list[str]


class FilingItem(BaseModel):
    case_number: str
    case_status: str
    visa_class: str | None = None
    source_quarter: str | None = None
    received_date: str | None = None
    decision_date: str | None = None
    begin_date: str | None = None
    job_title: str | None = None
    soc_code: str | None = None
    soc_title: str | None = None
    legal_entity_id: str
    employer_name: str
    corporate_domain: str | None = None
    poc_name: str | None = None
    poc_title: str | None = None
    poc_email: str | None = None
    poc_email_is_direct: bool = False
    poc_phone: str | None = None
    direct_employer_score: int
    score_band: str
    worksite_address: str | None = None
    worksite_city: str | None = None
    worksite_state: str | None = None
    zip5: str | None = None
    is_external_or_transfer: bool
    uses_60k_exemption: bool = False
    at_minimum_floor: bool = False
    intent_tier: str
    pw_wage_level: str
    annual_offered_wage: float | None = None
    annual_prevailing_wage: float | None = None
    wage_floor_delta: float | None = None
    wage_anomaly: bool = False


class EmployerDossierResponse(BaseModel):
    snapshot_version: str
    legal_entity_id: str
    parent_group_id: str
    display_name: str
    corporate_domain: str | None = None
    hq_address: str | None = None
    hq_city: str | None = None
    hq_state: str | None = None
    hq_zip5: str | None = None
    poc_name: str | None = None
    poc_title: str | None = None
    poc_email: str | None = None
    poc_email_is_direct: bool = False
    poc_phone: str | None = None
    primary_naics: str | None = None
    direct_employer_score: int
    score_band: str
    watchlist_tags: list[str] = Field(default_factory=list)
    score_factors: list[ScoreFactor]
    total_filings: int
    certified_filings: int
    withdrawn_or_denied_filings: int
    certified_external_filings: int
    trailing_90d_external_filings: int
    trailing_12m_external_filings: int
    secondary_entity_rate: float
    h1b_dependent_rate: float
    willful_violator_rate: float
    exemption_60k_filings: int = 0
    bare_minimum_filings: int = 0
    bare_minimum_share: float = 0.0
    distinct_worksite_states: int
    distinct_worksite_zips: int
    level_1_2_share: float
    median_offered_wage_usd: float | None = None
    median_prevailing_wage_usd: float | None = None
    median_wage_floor_delta_usd: float | None = None
    latest_decision_date: str | None = None
    uscis_crosscheck: UscisCrosscheckSummary | None = None
    careers_links: CareersLinks
    local_talent_brief: LocalTalentBriefData
    wage_level_breakdown: list[WageLevelBreakdown]
    top_roles: list[RoleSummary]
    top_locations: list[LocationSummary]
    recent_filings: list[FilingItem]


class FilingListResponse(BaseModel):
    snapshot_version: str
    total: int
    limit: int
    offset: int
    zip_found: bool = True
    items: list[FilingItem]


class GeoSuggestion(BaseModel):
    kind: str  # "STATE" | "ZIP5" | "CITY"
    value: str
    label: str
    state: str
    certified_direct_filings: int


class GeoSuggestResponse(BaseModel):
    snapshot_version: str
    query: str
    items: list[GeoSuggestion]
