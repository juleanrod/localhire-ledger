"""Compile versioned ZSTD Parquet snapshots with DOL employer contacts, watchlist signals, and scores."""

from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq

from backend.config import ENTITY_HASH_SALT
from backend.ingestion.schema_contract import validate_schema
from backend.ingestion.uscis_loader import load_uscis_hub_table
from backend.ingestion.zcta_loader import load_zcta_table
from backend.scoring.domain_filters import (
    OUTSOURCING_STAFFING_REGEX,
    extract_registrable_corporate_domain,
    is_law_firm_email,
)
from backend.scoring.pii_guard import assert_parquet_pii_free


def _fiscal_quarter_label(path: Path) -> str:
    m = re.search(r"FY(\d{4})(?:_Q([1-4]))?", path.name, re.IGNORECASE)
    if m:
        fy = m.group(1)
        q = m.group(2) or "4"
        return f"FY{fy}_Q{q}"
    return path.stem


def _canonical_projection_sql(parquet_path: Path) -> str:
    """Validate staging Parquet schema and emit a canonical SELECT over its aliased columns."""
    raw_names = pq.read_schema(str(parquet_path)).names
    mapping = validate_schema(raw_names, source_name=parquet_path.name)

    select_exprs: list[str] = []
    for canonical, raw_col in mapping.items():
        if raw_col is not None:
            escaped = raw_col.replace('"', '""')
            select_exprs.append(f'CAST("{escaped}" AS VARCHAR) AS "{canonical}"')
        else:
            select_exprs.append(f'CAST(NULL AS VARCHAR) AS "{canonical}"')

    fq_label = _fiscal_quarter_label(parquet_path).replace("'", "''")
    select_exprs.append(f"'{fq_label}' AS \"SOURCE_QUARTER\"")
    pq_escaped = str(parquet_path).replace("'", "''")
    return f"SELECT {', '.join(select_exprs)} FROM read_parquet('{pq_escaped}')"


def _deterministic_snapshot_version(staging_parquets: list[Path]) -> str:
    """Compute a deterministic content-based version tag from staging Parquet metadata."""
    sorted_pqs = sorted(staging_parquets, key=lambda p: p.name, reverse=True)
    records = []
    for p in sorted_pqs:
        md = pq.read_metadata(str(p))
        records.append(
            {
                "name": p.name,
                "quarter": _fiscal_quarter_label(p),
                "rows": int(md.num_rows),
                "cols": int(md.num_columns),
            }
        )
    digest = hashlib.sha256(json.dumps(records, separators=(",", ":")).encode("utf-8")).hexdigest()[:12]
    q_slug = "_".join(r["quarter"].replace("_", "") for r in records[:4]) or "DOL"
    return f"v_{q_slug}_{digest}"


def build_serving_snapshot(
    staging_parquets: list[Path],
    zcta_txt: Path,
    snapshots_dir: Path,
    uscis_paths: list[Path] | None = None,
    snapshot_version: str | None = None,
    salt: str = ENTITY_HASH_SALT,
) -> dict:
    """Build atomic ZSTD Parquet snapshot with official DOL contacts and swap latest.json pointer."""
    if not staging_parquets:
        raise ValueError("At least one staging Parquet file is required to build a snapshot.")

    version = snapshot_version or _deterministic_snapshot_version(staging_parquets)
    snap_dir = snapshots_dir / version
    snap_dir.mkdir(parents=True, exist_ok=True)

    con = duckdb.connect(":memory:")
    try:
        # 1. Load reference tables
        zcta_count = load_zcta_table(con, zcta_txt)
        uscis_status = load_uscis_hub_table(con, uscis_paths)

        # 2. Validate & union staging Parquets via canonical alias projection
        union_sql = " UNION ALL ".join(_canonical_projection_sql(p) for p in staging_parquets)
        con.execute(f"CREATE TABLE raw_lca_union AS {union_sql}")

        # 3. Deduplicate by CASE_NUMBER keeping latest DECISION_DATE (FR-ING-05)
        con.execute(
            """
            CREATE TABLE lca_dedup AS
            SELECT * FROM raw_lca_union
            WHERE CASE_NUMBER IS NOT NULL AND TRIM(CASE_NUMBER) != ''
            QUALIFY ROW_NUMBER() OVER (
                PARTITION BY TRIM(CASE_NUMBER)
                ORDER BY TRY_CAST(DECISION_DATE AS DATE) DESC NULLS LAST,
                         TRY_CAST(RECEIVED_DATE AS DATE) DESC NULLS LAST
            ) = 1
            """
        )

        # Build fast host classification lookup table (corporate domain + law-firm flag)
        raw_hosts = [
            r[0]
            for r in con.execute(
                "SELECT DISTINCT LOWER(SPLIT_PART(TRIM(EMPLOYER_POC_EMAIL), '@', 2)) "
                "FROM lca_dedup WHERE EMPLOYER_POC_EMAIL IS NOT NULL AND CONTAINS(EMPLOYER_POC_EMAIL, '@')"
            ).fetchall()
            if r[0]
        ]
        domain_arrow = pa.table(
            {
                "raw_host": pa.array(raw_hosts, type=pa.string()),
                "corporate_domain": pa.array(
                    [extract_registrable_corporate_domain(f"x@{h}") for h in raw_hosts],
                    type=pa.string(),
                ),
                "is_law_firm_host": pa.array(
                    [is_law_firm_email(f"x@{h}") for h in raw_hosts],
                    type=pa.bool_(),
                ),
            }
        )
        con.register("map_corp_domain_view", domain_arrow)
        con.execute("CREATE TEMP TABLE map_corp_domain AS SELECT * FROM map_corp_domain_view")

        # 4. Normalize flags, contacts, addresses, geography, wages, and hashed legal_entity_id
        salt_sql = salt.replace("'", "''")
        con.execute(
            f"""
            CREATE TABLE lca_normalized AS
            WITH base AS (
                SELECT
                    TRIM(d.CASE_NUMBER) AS case_number,
                    UPPER(TRIM(d.CASE_STATUS)) AS case_status,
                    TRIM(d.VISA_CLASS) AS visa_class,
                    d.SOURCE_QUARTER AS source_quarter,
                    TRY_CAST(d.RECEIVED_DATE AS DATE) AS received_date,
                    TRY_CAST(d.DECISION_DATE AS DATE) AS decision_date,
                    TRY_CAST(d.BEGIN_DATE AS DATE) AS begin_date,
                    TRY_CAST(d.END_DATE AS DATE) AS end_date,
                    TRIM(d.JOB_TITLE) AS job_title,
                    TRIM(d.SOC_CODE) AS soc_code,
                    TRIM(d.SOC_TITLE) AS soc_title,
                    TRIM(d.EMPLOYER_NAME) AS employer_name_raw,
                    TRIM(REGEXP_REPLACE(
                        REGEXP_REPLACE(
                            REGEXP_REPLACE(UPPER(COALESCE(d.EMPLOYER_NAME, '')), '[^A-Z0-9 ]', ' ', 'g'),
                            '\\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|LP|LLP|PC|PLLC|NA|USA|US)\\b',
                            '', 'g'
                        ),
                        '\\s+', ' ', 'g'
                    )) AS canonical_name_stem,
                    TRIM(COALESCE(d.EMPLOYER_FEIN, '')) AS employer_fein_raw,
                    NULLIF(TRIM(COALESCE(d.EMPLOYER_ADDRESS1, '')), '') AS hq_address,
                    NULLIF(TRIM(COALESCE(d.EMPLOYER_CITY, '')), '') AS hq_city,
                    UPPER(TRIM(d.EMPLOYER_STATE)) AS hq_state,
                    REGEXP_EXTRACT(TRIM(COALESCE(d.EMPLOYER_POSTAL_CODE, '')), '^([0-9]{{5}})', 1) AS hq_zip5,
                    NULLIF(TRIM(COALESCE(d.EMPLOYER_POC_FIRST_NAME, '') || ' ' || COALESCE(d.EMPLOYER_POC_LAST_NAME, '')), '') AS poc_name,
                    NULLIF(TRIM(COALESCE(d.EMPLOYER_POC_JOB_TITLE, '')), '') AS poc_title,
                    NULLIF(LOWER(TRIM(COALESCE(d.EMPLOYER_POC_EMAIL, ''))), '') AS poc_email,
                    (
                        d.EMPLOYER_POC_EMAIL IS NOT NULL
                        AND CONTAINS(d.EMPLOYER_POC_EMAIL, '@')
                        AND NOT COALESCE(dm.is_law_firm_host, FALSE)
                    ) AS poc_email_is_direct,
                    COALESCE(NULLIF(TRIM(d.EMPLOYER_POC_PHONE), ''), NULLIF(TRIM(d.EMPLOYER_PHONE), '')) AS raw_phone,
                    TRIM(d.NAICS_CODE) AS naics_code,
                    CASE WHEN UPPER(TRIM(COALESCE(d.SECONDARY_ENTITY, 'NO'))) IN ('Y', 'YES') THEN TRUE ELSE FALSE END AS is_secondary_entity,
                    CASE WHEN UPPER(TRIM(COALESCE(d.H_1B_DEPENDENT, 'NO'))) IN ('Y', 'YES') THEN TRUE ELSE FALSE END AS is_h1b_dependent,
                    CASE WHEN UPPER(TRIM(COALESCE(d.WILLFUL_VIOLATOR, 'NO'))) IN ('Y', 'YES') THEN TRUE ELSE FALSE END AS is_willful_violator,
                    (TRIM(COALESCE(d.STATUTORY_BASIS, '')) != '') AS uses_60k_exemption,
                    dm.corporate_domain AS corporate_domain,
                    NULLIF(TRIM(COALESCE(d.WORKSITE_ADDRESS1, '')), '') AS worksite_address,
                    TRIM(d.WORKSITE_CITY) AS worksite_city,
                    UPPER(TRIM(d.WORKSITE_STATE)) AS worksite_state,
                    REGEXP_EXTRACT(TRIM(COALESCE(d.WORKSITE_POSTAL_CODE, '')), '^([0-9]{{5}})', 1) AS zip5,
                    COALESCE(TRY_CAST(d.NEW_EMPLOYMENT AS INTEGER), 0) AS new_employment,
                    COALESCE(TRY_CAST(d.CONTINUED_EMPLOYMENT AS INTEGER), 0) AS continued_employment,
                    COALESCE(TRY_CAST(d.CHANGE_EMPLOYER AS INTEGER), 0) AS change_employer,
                    COALESCE(TRY_CAST(d.AMENDED_PETITION AS INTEGER), 0) AS amended_petition,
                    COALESCE(TRY_CAST(d.TOTAL_WORKER_POSITIONS AS INTEGER), 1) AS total_worker_positions,
                    CASE
                        WHEN UPPER(TRIM(COALESCE(d.PW_WAGE_LEVEL, ''))) IN ('I', 'LEVEL I') THEN 'I'
                        WHEN UPPER(TRIM(COALESCE(d.PW_WAGE_LEVEL, ''))) IN ('II', 'LEVEL II') THEN 'II'
                        WHEN UPPER(TRIM(COALESCE(d.PW_WAGE_LEVEL, ''))) IN ('III', 'LEVEL III') THEN 'III'
                        WHEN UPPER(TRIM(COALESCE(d.PW_WAGE_LEVEL, ''))) IN ('IV', 'LEVEL IV') THEN 'IV'
                        ELSE 'UNSPECIFIED'
                    END AS pw_wage_level,
                    TRY_CAST(REPLACE(d.WAGE_RATE_OF_PAY_FROM, ',', '') AS DOUBLE) AS raw_wage_from,
                    TRY_CAST(REPLACE(d.WAGE_RATE_OF_PAY_TO, ',', '') AS DOUBLE) AS raw_wage_to,
                    LOWER(TRIM(COALESCE(d.WAGE_UNIT_OF_PAY, ''))) AS wage_unit,
                    TRY_CAST(REPLACE(d.PREVAILING_WAGE, ',', '') AS DOUBLE) AS raw_pw,
                    LOWER(TRIM(COALESCE(d.PW_UNIT_OF_PAY, ''))) AS pw_unit
                FROM lca_dedup d
                LEFT JOIN map_corp_domain dm
                  ON LOWER(SPLIT_PART(TRIM(COALESCE(d.EMPLOYER_POC_EMAIL, '')), '@', 2)) = dm.raw_host
            ),
            waged AS (
                SELECT
                    *,
                    CASE
                        WHEN employer_fein_raw != ''
                        THEN SUBSTR(SHA256('{salt_sql}:FEIN:' || employer_fein_raw), 1, 16)
                        ELSE SUBSTR(SHA256('{salt_sql}:NAME:' || canonical_name_stem || '|' || COALESCE(NULLIF(hq_zip5, ''), '00000')), 1, 16)
                    END AS legal_entity_id,
                    CASE
                        WHEN LENGTH(REGEXP_REPLACE(COALESCE(raw_phone, ''), '[^0-9]', '', 'g')) = 11
                         AND LEFT(REGEXP_REPLACE(COALESCE(raw_phone, ''), '[^0-9]', '', 'g'), 1) = '1'
                        THEN '(' || SUBSTR(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g'), 2, 3) || ') '
                             || SUBSTR(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g'), 5, 3) || '-'
                             || SUBSTR(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g'), 8, 4)
                        WHEN LENGTH(REGEXP_REPLACE(COALESCE(raw_phone, ''), '[^0-9]', '', 'g')) = 10
                        THEN '(' || SUBSTR(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g'), 1, 3) || ') '
                             || SUBSTR(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g'), 4, 3) || '-'
                             || SUBSTR(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g'), 7, 4)
                        ELSE NULLIF(raw_phone, '')
                    END AS poc_phone,
                    CASE
                        WHEN wage_unit LIKE 'year%' THEN raw_wage_from
                        WHEN wage_unit LIKE 'month%' THEN raw_wage_from * 12.0
                        WHEN wage_unit LIKE 'bi%' THEN raw_wage_from * 26.0
                        WHEN wage_unit LIKE 'week%' THEN raw_wage_from * 52.0
                        WHEN wage_unit LIKE 'hour%' THEN raw_wage_from * 2080.0
                        ELSE NULL
                    END AS annual_offered_wage,
                    CASE
                        WHEN raw_wage_to IS NULL THEN NULL
                        WHEN wage_unit LIKE 'year%' THEN raw_wage_to
                        WHEN wage_unit LIKE 'month%' THEN raw_wage_to * 12.0
                        WHEN wage_unit LIKE 'bi%' THEN raw_wage_to * 26.0
                        WHEN wage_unit LIKE 'week%' THEN raw_wage_to * 52.0
                        WHEN wage_unit LIKE 'hour%' THEN raw_wage_to * 2080.0
                        ELSE NULL
                    END AS annual_offered_wage_to,
                    CASE
                        WHEN pw_unit LIKE 'year%' THEN raw_pw
                        WHEN pw_unit LIKE 'month%' THEN raw_pw * 12.0
                        WHEN pw_unit LIKE 'bi%' THEN raw_pw * 26.0
                        WHEN pw_unit LIKE 'week%' THEN raw_pw * 52.0
                        WHEN pw_unit LIKE 'hour%' THEN raw_pw * 2080.0
                        ELSE NULL
                    END AS annual_prevailing_wage
                FROM base
            )
            SELECT
                w.case_number,
                w.case_status,
                w.visa_class,
                w.source_quarter,
                w.received_date,
                w.decision_date,
                w.begin_date,
                w.end_date,
                w.job_title,
                w.soc_code,
                w.soc_title,
                w.legal_entity_id,
                COALESCE(NULLIF(w.corporate_domain, ''), w.legal_entity_id) AS parent_group_id,
                w.employer_name_raw,
                w.canonical_name_stem,
                w.corporate_domain,
                w.hq_address,
                w.hq_city,
                w.hq_state,
                w.hq_zip5,
                w.poc_name,
                w.poc_title,
                w.poc_email,
                w.poc_email_is_direct,
                w.poc_phone,
                w.naics_code,
                w.is_secondary_entity,
                w.is_h1b_dependent,
                w.is_willful_violator,
                w.uses_60k_exemption,
                w.worksite_address,
                w.worksite_city,
                w.worksite_state,
                w.zip5,
                z.lat AS worksite_lat,
                z.lon AS worksite_lon,
                (z.zip5 IS NOT NULL) AS zcta_matched,
                w.new_employment,
                w.continued_employment,
                w.change_employer,
                w.amended_petition,
                w.total_worker_positions,
                (w.new_employment > 0 OR w.change_employer > 0) AS is_external_or_transfer,
                w.pw_wage_level,
                ROUND(w.annual_offered_wage, 2) AS annual_offered_wage,
                ROUND(w.annual_offered_wage_to, 2) AS annual_offered_wage_to,
                ROUND(w.annual_prevailing_wage, 2) AS annual_prevailing_wage,
                (w.annual_offered_wage IS NULL OR w.annual_offered_wage < 15000.0 OR w.annual_offered_wage > 2000000.0) AS wage_anomaly,
                CASE
                    WHEN w.annual_offered_wage BETWEEN 15000.0 AND 2000000.0
                     AND w.annual_prevailing_wage BETWEEN 15000.0 AND 2000000.0
                    THEN ROUND(w.annual_offered_wage - w.annual_prevailing_wage, 2)
                    ELSE NULL
                END AS wage_floor_delta,
                CASE
                    WHEN w.annual_offered_wage BETWEEN 15000.0 AND 2000000.0
                     AND w.annual_prevailing_wage BETWEEN 15000.0 AND 2000000.0
                     AND w.annual_prevailing_wage > 0
                    THEN ROUND(100.0 * (w.annual_offered_wage - w.annual_prevailing_wage) / w.annual_prevailing_wage, 2)
                    ELSE NULL
                END AS wage_floor_delta_pct,
                CASE
                    WHEN w.annual_offered_wage BETWEEN 15000.0 AND 2000000.0
                     AND w.annual_prevailing_wage BETWEEN 15000.0 AND 2000000.0
                     AND (w.annual_offered_wage - w.annual_prevailing_wage) <= 2500.0
                    THEN TRUE
                    ELSE FALSE
                END AS at_minimum_floor
            FROM waged w
            LEFT JOIN dim_zcta z ON w.zip5 = z.zip5
            """
        )

        # 5. Anchor trailing windows to dataset_max_decision_date (FR-SCR-05)
        min_dec, max_dec = con.execute(
            "SELECT MIN(decision_date)::VARCHAR, MAX(decision_date)::VARCHAR FROM lca_normalized"
        ).fetchone()

        staffing_rx_sql = OUTSOURCING_STAFFING_REGEX.replace("'", "''")

        # 6. Build dim_employer with Direct-Employer Score, official direct contacts, and Watchlist tags
        con.execute(
            f"""
            CREATE TABLE dim_employer AS
            WITH anchor AS (
                SELECT CAST('{max_dec}' AS DATE) AS max_d
            ),
            agg AS (
                SELECT
                    n.legal_entity_id,
                    MODE(n.parent_group_id) AS parent_group_id,
                    MODE(n.employer_name_raw) AS display_name,
                    MODE(n.canonical_name_stem) AS canonical_name_stem,
                    MODE(n.corporate_domain) AS corporate_domain,
                    MODE(n.hq_address) AS hq_address,
                    MODE(n.hq_city) AS hq_city,
                    MODE(n.hq_state) AS hq_state,
                    MODE(n.hq_zip5) AS hq_zip5,
                    COALESCE(MODE(n.poc_name) FILTER (WHERE n.poc_email_is_direct), MODE(n.poc_name)) AS poc_name,
                    COALESCE(MODE(n.poc_title) FILTER (WHERE n.poc_email_is_direct), MODE(n.poc_title)) AS poc_title,
                    COALESCE(MODE(n.poc_email) FILTER (WHERE n.poc_email_is_direct), MODE(n.poc_email)) AS poc_email,
                    BOOL_OR(n.poc_email_is_direct) AS poc_email_is_direct,
                    COALESCE(MODE(n.poc_phone) FILTER (WHERE n.poc_email_is_direct), MODE(n.poc_phone)) AS poc_phone,
                    MODE(n.naics_code) AS primary_naics,
                    COUNT(*) AS total_filings,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED') AS certified_filings,
                    COUNT(*) FILTER (WHERE n.case_status != 'CERTIFIED') AS withdrawn_or_denied_filings,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.is_external_or_transfer) AS certified_external_filings,
                    COUNT(*) FILTER (
                        WHERE n.case_status = 'CERTIFIED'
                          AND n.is_external_or_transfer
                          AND n.decision_date >= a.max_d - INTERVAL 90 DAYS
                    ) AS trailing_90d_external_filings,
                    COUNT(*) FILTER (
                        WHERE n.case_status = 'CERTIFIED'
                          AND n.is_external_or_transfer
                          AND n.decision_date >= a.max_d - INTERVAL 365 DAYS
                    ) AS trailing_12m_external_filings,
                    AVG(CASE WHEN n.is_secondary_entity THEN 1.0 ELSE 0.0 END) AS secondary_entity_rate,
                    AVG(CASE WHEN n.is_h1b_dependent THEN 1.0 ELSE 0.0 END) AS h1b_dependent_rate,
                    AVG(CASE WHEN n.is_willful_violator THEN 1.0 ELSE 0.0 END) AS willful_violator_rate,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.uses_60k_exemption) AS exemption_60k_filings,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.at_minimum_floor) AS bare_minimum_filings,
                    COALESCE(AVG(CASE WHEN n.at_minimum_floor THEN 1.0 ELSE 0.0 END)
                        FILTER (WHERE n.case_status = 'CERTIFIED'), 0.0) AS bare_minimum_share,
                    COUNT(DISTINCT n.worksite_state) AS distinct_worksite_states,
                    COUNT(DISTINCT n.zip5) AS distinct_worksite_zips,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.pw_wage_level = 'I') AS level_1_count,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.pw_wage_level = 'II') AS level_2_count,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.pw_wage_level = 'III') AS level_3_count,
                    COUNT(*) FILTER (WHERE n.case_status = 'CERTIFIED' AND n.pw_wage_level = 'IV') AS level_4_count,
                    COALESCE(AVG(CASE WHEN n.pw_wage_level IN ('I', 'II') THEN 1.0 ELSE 0.0 END)
                        FILTER (WHERE n.case_status = 'CERTIFIED'), 0.0) AS level_1_2_share,
                    ROUND(MEDIAN(n.annual_offered_wage) FILTER (WHERE n.case_status = 'CERTIFIED' AND NOT n.wage_anomaly), 2) AS median_offered_wage_usd,
                    ROUND(MEDIAN(n.annual_prevailing_wage) FILTER (WHERE n.case_status = 'CERTIFIED' AND NOT n.wage_anomaly), 2) AS median_prevailing_wage_usd,
                    ROUND(MEDIAN(n.wage_floor_delta) FILTER (WHERE n.case_status = 'CERTIFIED' AND NOT n.wage_anomaly), 2) AS median_wage_floor_delta_usd,
                    MAX(n.decision_date) FILTER (WHERE n.case_status = 'CERTIFIED') AS latest_decision_date
                FROM lca_normalized n
                CROSS JOIN anchor a
                GROUP BY n.legal_entity_id
            ),
            penalties AS (
                SELECT
                    ag.*,
                    u.initial_approvals AS uscis_initial_approvals,
                    u.initial_denials AS uscis_initial_denials,
                    u.continuing_approvals AS uscis_continuing_approvals,
                    u.continuing_denials AS uscis_continuing_denials,
                    u.approval_rate AS uscis_approval_rate,
                    CAST(ROUND(45.0 * ag.secondary_entity_rate) AS INTEGER) AS pen_secondary,
                    CASE WHEN ag.primary_naics LIKE '5613%' THEN 35 ELSE 0 END AS pen_staffing_naics,
                    CASE
                        WHEN ag.h1b_dependent_rate >= 0.50 THEN 25
                        WHEN ag.h1b_dependent_rate >= 0.10 THEN 10
                        ELSE 0
                    END AS pen_h1b_dep,
                    CASE WHEN ag.willful_violator_rate > 0 THEN 25 ELSE 0 END AS pen_willful,
                    CASE
                        WHEN ag.primary_naics LIKE '54151%' AND ag.distinct_worksite_states >= 15 THEN 20
                        ELSE 0
                    END AS pen_it_dispersion,
                    CASE
                        WHEN REGEXP_MATCHES(UPPER(ag.display_name), '{staffing_rx_sql}') THEN 25
                        ELSE 0
                    END AS pen_vendor_token
                FROM agg ag
                LEFT JOIN agg_uscis_employer u ON ag.canonical_name_stem = u.canonical_name_stem
            ),
            scored AS (
                SELECT
                    *,
                    GREATEST(
                        0,
                        LEAST(
                            100,
                            100 - pen_secondary - pen_staffing_naics - pen_h1b_dep - pen_willful - pen_it_dispersion - pen_vendor_token
                        )
                    ) AS direct_employer_score
                FROM penalties
            ),
            tagged AS (
                SELECT
                    *,
                    LIST_FILTER(
                        [
                            CASE WHEN willful_violator_rate > 0 THEN 'WILLFUL_VIOLATOR' ELSE NULL END,
                            CASE WHEN exemption_60k_filings > 0 THEN 'USES_60K_RECRUITMENT_LOOPHOLE' ELSE NULL END,
                            CASE WHEN h1b_dependent_rate >= 0.50 THEN 'H1B_DEPENDENT_WORKFORCE' ELSE NULL END,
                            CASE WHEN (median_wage_floor_delta_usd IS NOT NULL AND median_wage_floor_delta_usd <= 2500.0) OR bare_minimum_share >= 0.50 THEN 'PAYS_BARE_MINIMUM' ELSE NULL END,
                            CASE WHEN level_1_2_share >= 0.50 AND certified_filings >= 3 THEN 'HEAVY_ENTRY_LEVEL_VISAS' ELSE NULL END,
                            CASE WHEN secondary_entity_rate >= 0.25 OR direct_employer_score < 40 THEN 'THIRD_PARTY_STAFFING' ELSE NULL END
                        ],
                        lambda x: x IS NOT NULL
                    ) AS watchlist_tags
                FROM scored
            )
            SELECT
                legal_entity_id,
                parent_group_id,
                display_name,
                canonical_name_stem,
                corporate_domain,
                hq_address,
                hq_city,
                hq_state,
                hq_zip5,
                poc_name,
                poc_title,
                poc_email,
                COALESCE(poc_email_is_direct, FALSE) AS poc_email_is_direct,
                poc_phone,
                primary_naics,
                total_filings,
                certified_filings,
                withdrawn_or_denied_filings,
                certified_external_filings,
                trailing_90d_external_filings,
                trailing_12m_external_filings,
                ROUND(secondary_entity_rate, 4) AS secondary_entity_rate,
                ROUND(h1b_dependent_rate, 4) AS h1b_dependent_rate,
                ROUND(willful_violator_rate, 4) AS willful_violator_rate,
                exemption_60k_filings,
                bare_minimum_filings,
                ROUND(bare_minimum_share, 4) AS bare_minimum_share,
                distinct_worksite_states,
                distinct_worksite_zips,
                level_1_count,
                level_2_count,
                level_3_count,
                level_4_count,
                ROUND(level_1_2_share, 4) AS level_1_2_share,
                median_offered_wage_usd,
                median_prevailing_wage_usd,
                median_wage_floor_delta_usd,
                latest_decision_date,
                uscis_initial_approvals,
                uscis_initial_denials,
                uscis_continuing_approvals,
                uscis_continuing_denials,
                uscis_approval_rate,
                direct_employer_score,
                CASE
                    WHEN direct_employer_score >= 70 THEN 'DIRECT'
                    WHEN direct_employer_score >= 40 THEN 'MIXED'
                    ELSE 'STAFFING'
                END AS score_band,
                TO_JSON(watchlist_tags) AS watchlist_tags_json,
                (
                    willful_violator_rate > 0
                    OR exemption_60k_filings > 0
                    OR h1b_dependent_rate >= 0.50
                    OR (median_wage_floor_delta_usd IS NOT NULL AND median_wage_floor_delta_usd <= 2500.0)
                    OR bare_minimum_share >= 0.50
                    OR (level_1_2_share >= 0.50 AND certified_filings >= 3)
                ) AS is_watchlist,
                TO_JSON(LIST_FILTER(
                    [
                        CASE WHEN pen_secondary > 0 THEN STRUCT_PACK(code := 'SECONDARY_ENTITY_RATE', penalty := -pen_secondary, value := ROUND(secondary_entity_rate, 3)) ELSE NULL END,
                        CASE WHEN pen_staffing_naics > 0 THEN STRUCT_PACK(code := 'STAFFING_NAICS_5613', penalty := -pen_staffing_naics, value := 1.0) ELSE NULL END,
                        CASE WHEN pen_h1b_dep > 0 THEN STRUCT_PACK(code := 'H1B_DEPENDENT_RATIO', penalty := -pen_h1b_dep, value := ROUND(h1b_dependent_rate, 3)) ELSE NULL END,
                        CASE WHEN pen_willful > 0 THEN STRUCT_PACK(code := 'WILLFUL_VIOLATOR_FLAG', penalty := -pen_willful, value := ROUND(willful_violator_rate, 3)) ELSE NULL END,
                        CASE WHEN pen_it_dispersion > 0 THEN STRUCT_PACK(code := 'IT_SERVICES_MULTISTATE_DISPERSION', penalty := -pen_it_dispersion, value := CAST(distinct_worksite_states AS DOUBLE)) ELSE NULL END,
                        CASE WHEN pen_vendor_token > 0 THEN STRUCT_PACK(code := 'OUTSOURCING_VENDOR_PATTERN', penalty := -pen_vendor_token, value := 1.0) ELSE NULL END
                    ],
                    lambda x: x IS NOT NULL
                )) AS score_factors_json
            FROM tagged
            ORDER BY direct_employer_score DESC, trailing_12m_external_filings DESC
            """
        )

        # 7. Export ZSTD Parquet artifacts
        dim_emp_pq = snap_dir / "dim_employer.parquet"
        lca_serving_pq = snap_dir / "lca_serving.parquet"
        lca_all_pq = snap_dir / "lca_all_statuses.parquet"
        dim_zcta_pq = snap_dir / "dim_zcta.parquet"

        con.execute(f"COPY dim_employer TO '{dim_emp_pq}' (FORMAT PARQUET, COMPRESSION ZSTD)")
        con.execute(f"COPY dim_zcta TO '{dim_zcta_pq}' (FORMAT PARQUET, COMPRESSION ZSTD)")

        con.execute(
            f"""
            COPY (
                WITH anchor AS (SELECT CAST('{max_dec}' AS DATE) AS max_d)
                SELECT
                    n.case_number,
                    n.case_status,
                    n.visa_class,
                    n.source_quarter,
                    n.received_date,
                    n.decision_date,
                    n.begin_date,
                    n.job_title,
                    n.soc_code,
                    n.soc_title,
                    n.legal_entity_id,
                    e.parent_group_id,
                    e.display_name AS employer_name,
                    e.corporate_domain,
                    e.direct_employer_score,
                    e.score_band,
                    e.is_watchlist,
                    n.poc_name,
                    n.poc_title,
                    n.poc_email,
                    n.poc_email_is_direct,
                    n.poc_phone,
                    n.naics_code,
                    n.is_secondary_entity,
                    n.is_h1b_dependent,
                    n.is_willful_violator,
                    n.uses_60k_exemption,
                    n.at_minimum_floor,
                    n.worksite_address,
                    n.worksite_city,
                    n.worksite_state,
                    n.zip5,
                    n.worksite_lat,
                    n.worksite_lon,
                    n.new_employment,
                    n.continued_employment,
                    n.change_employer,
                    n.amended_petition,
                    n.total_worker_positions,
                    n.is_external_or_transfer,
                    CASE
                        WHEN NOT n.is_external_or_transfer THEN 'LOW'
                        WHEN n.decision_date >= a.max_d - INTERVAL 180 DAYS
                         AND (e.trailing_12m_external_filings >= 2 OR COALESCE(e.uscis_initial_approvals, 0) > 0)
                        THEN 'HIGH'
                        ELSE 'MEDIUM'
                    END AS intent_tier,
                    n.pw_wage_level,
                    n.annual_offered_wage,
                    n.annual_offered_wage_to,
                    n.annual_prevailing_wage,
                    n.wage_floor_delta,
                    n.wage_floor_delta_pct,
                    n.wage_anomaly
                FROM lca_normalized n
                JOIN dim_employer e ON n.legal_entity_id = e.legal_entity_id
                CROSS JOIN anchor a
                WHERE n.case_status = 'CERTIFIED'
                ORDER BY n.worksite_state, n.zip5, n.decision_date DESC
            ) TO '{lca_serving_pq}' (FORMAT PARQUET, COMPRESSION ZSTD)
            """
        )

        con.execute(
            f"""
            COPY (
                SELECT
                    n.case_number,
                    n.case_status,
                    n.visa_class,
                    n.source_quarter,
                    n.received_date,
                    n.decision_date,
                    n.begin_date,
                    n.job_title,
                    n.soc_code,
                    n.soc_title,
                    n.legal_entity_id,
                    e.display_name AS employer_name,
                    e.corporate_domain,
                    e.direct_employer_score,
                    e.score_band,
                    e.is_watchlist,
                    n.poc_name,
                    n.poc_title,
                    n.poc_email,
                    n.poc_email_is_direct,
                    n.poc_phone,
                    n.uses_60k_exemption,
                    n.at_minimum_floor,
                    n.worksite_address,
                    n.worksite_city,
                    n.worksite_state,
                    n.zip5,
                    n.worksite_lat,
                    n.worksite_lon,
                    n.is_external_or_transfer,
                    CASE
                        WHEN n.case_status != 'CERTIFIED' THEN 'EXCLUDED'
                        WHEN NOT n.is_external_or_transfer THEN 'LOW'
                        ELSE 'MEDIUM'
                    END AS intent_tier,
                    n.pw_wage_level,
                    n.annual_offered_wage,
                    n.annual_prevailing_wage,
                    n.wage_floor_delta,
                    n.wage_anomaly
                FROM lca_normalized n
                JOIN dim_employer e ON n.legal_entity_id = e.legal_entity_id
                ORDER BY n.worksite_state, n.decision_date DESC
            ) TO '{lca_all_pq}' (FORMAT PARQUET, COMPRESSION ZSTD)
            """
        )

        # 8. Hard Redaction Gate (Zero Raw FEIN, Zero Outside Attorney/Preparer Columns)
        for pq_file in (dim_emp_pq, lca_serving_pq, lca_all_pq, dim_zcta_pq):
            assert_parquet_pii_free(pq_file)

        # 9. Compute honest telemetry metadata
        counts = con.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM lca_normalized) AS total_unique_filings,
                (SELECT COUNT(*) FROM lca_normalized WHERE case_status = 'CERTIFIED') AS total_certified_filings,
                (SELECT COUNT(*) FROM dim_employer) AS resolved_employer_count,
                (SELECT COUNT(*) FROM dim_employer WHERE direct_employer_score >= 70) AS direct_employer_count,
                (SELECT COALESCE(SUM(certified_external_filings), 0) FROM dim_employer WHERE direct_employer_score >= 70) AS cert_ext_direct_filings
            """
        ).fetchone()
        quarters_loaded = sorted({_fiscal_quarter_label(p) for p in staging_parquets}, reverse=True)

        meta = {
            "snapshot_version": version,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "dataset_min_decision_date": min_dec,
            "dataset_max_decision_date": max_dec,
            "fiscal_quarters_loaded": quarters_loaded,
            "total_unique_filings": int(counts[0]),
            "total_certified_filings": int(counts[1]),
            "certified_external_direct_filings": int(counts[4]),
            "resolved_employer_count": int(counts[2]),
            "direct_employer_count": int(counts[3]),
            "zcta5_count": zcta_count,
            "uscis_crosscheck_available": uscis_status.available,
            "serving_parquet_mb": round(lca_serving_pq.stat().st_size / (1024 * 1024), 2),
            "dim_employer_parquet_mb": round(dim_emp_pq.stat().st_size / (1024 * 1024), 2),
            "files": {
                "dim_employer": dim_emp_pq.name,
                "lca_serving": lca_serving_pq.name,
                "lca_all_statuses": lca_all_pq.name,
                "dim_zcta": dim_zcta_pq.name,
            },
        }
        (snap_dir / "meta_snapshot.json").write_text(json.dumps(meta, indent=2))

        # 10. Atomic swap of latest.json pointer
        latest_tmp = snapshots_dir / "latest.json.tmp"
        latest_tmp.write_text(json.dumps({"snapshot_version": version, "path": version}, indent=2))
        latest_tmp.replace(snapshots_dir / "latest.json")
        return meta
    finally:
        con.close()
