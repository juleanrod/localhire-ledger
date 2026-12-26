-- LocalHire Ledger Cloudflare D1 Schema (SQLite)
-- Engineered for Tier A Free Plan (100,000 rows_written/day, 5M rows_read/day):
--   - INTEGER PRIMARY KEY uses native SQLite rowid (0 extra PK index writes)
--   - Minimal secondary indexes keep write amplification low (<= 3x on lca_filings, 2x on dim_employer)

CREATE TABLE IF NOT EXISTS meta_snapshot (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    snapshot_version TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    snapshot_version TEXT NOT NULL,
    employers_loaded INTEGER NOT NULL DEFAULT 0,
    employers_total INTEGER NOT NULL DEFAULT 0,
    filings_loaded INTEGER NOT NULL DEFAULT 0,
    filings_total INTEGER NOT NULL DEFAULT 0,
    filings_complete INTEGER NOT NULL DEFAULT 0,
    manifest_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dim_employer (
    id INTEGER PRIMARY KEY,
    legal_entity_id TEXT NOT NULL,
    direct_employer_score INTEGER NOT NULL,
    certified_filings INTEGER NOT NULL,
    certified_external_filings INTEGER NOT NULL,
    trailing_90d_external_filings INTEGER NOT NULL,
    trailing_12m_external_filings INTEGER NOT NULL,
    poc_email_is_direct INTEGER NOT NULL,
    is_watchlist INTEGER NOT NULL,
    level_1_count INTEGER NOT NULL,
    level_2_count INTEGER NOT NULL,
    bare_minimum_filings INTEGER NOT NULL,
    exemption_60k_filings INTEGER NOT NULL,
    median_offered_wage_usd REAL,
    median_prevailing_wage_usd REAL,
    median_wage_floor_delta_usd REAL,
    summary_json TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dim_employer_entity
    ON dim_employer(legal_entity_id);

CREATE TABLE IF NOT EXISTS lca_filings (
    id INTEGER PRIMARY KEY,
    case_number TEXT NOT NULL,
    legal_entity_id TEXT NOT NULL,
    case_status TEXT NOT NULL,
    worksite_state TEXT,
    zip5 TEXT,
    worksite_lat REAL,
    worksite_lon REAL,
    direct_employer_score INTEGER NOT NULL,
    is_external_or_transfer INTEGER NOT NULL,
    poc_email_is_direct INTEGER NOT NULL,
    is_watchlist INTEGER NOT NULL,
    uses_60k_exemption INTEGER NOT NULL,
    at_minimum_floor INTEGER NOT NULL,
    pw_wage_level TEXT NOT NULL,
    annual_offered_wage REAL,
    annual_prevailing_wage REAL,
    wage_floor_delta REAL,
    wage_anomaly INTEGER NOT NULL,
    decision_date TEXT,
    soc_code TEXT,
    search_text TEXT NOT NULL,
    payload_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_filings_state_status
    ON lca_filings(worksite_state, case_status, is_external_or_transfer, direct_employer_score DESC);

CREATE INDEX IF NOT EXISTS idx_filings_zip_status
    ON lca_filings(zip5, case_status, is_external_or_transfer);
