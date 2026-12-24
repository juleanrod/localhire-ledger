#!/usr/bin/env python3
"""Stream-parse downloaded DOL LCA, Census ZCTA, and USCIS Hub files and emit empirical_profile.json."""

from __future__ import annotations

import csv
import json
import os
import re
import resource
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
from python_calamine import CalamineWorkbook

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
PROC_DIR = ROOT / "data" / "processed"
MANIFEST_PATH = RAW_DIR / "ingested_manifest.json"
PROFILE_OUT = PROC_DIR / "empirical_profile.json"

BATCH_SIZE = 50_000

KNOWN_LAW_FIRM_DOMAINS = {
    "fragomen.com",
    "bal.com",
    "balglobal.com",
    "envoyglobal.com",
    "ogletree.com",
    "ogletreedeakins.com",
    "seyfarth.com",
    "jacksonlewis.com",
    "morganlewis.com",
    "littler.com",
    "fisherphillips.com",
    "gtlaw.com",
    "klaskolaw.com",
    "gibney.com",
    "fosterquan.com",
    "fosterglobal.com",
    "ey.com",
    "us.ey.com",
    "pwc.com",
    "deloitte.com",
    "kpmg.com",
    "mayerbrown.com",
    "reedsmith.com",
    "bakermckenzie.com",
    "cozen.com",
    "dinsmore.com",
    "fredlaw.com",
    "murthy.com",
    "chugh.com",
    "goellaw.com",
    "immigration.com",
    "boundless.com",
    "legalpad.io",
    "deel.com",
}

FREE_WEBMAIL_DOMAINS = {
    "gmail.com",
    "yahoo.com",
    "hotmail.com",
    "outlook.com",
    "aol.com",
    "icloud.com",
    "live.com",
    "msn.com",
    "comcast.net",
    "sbcglobal.net",
    "protonmail.com",
    "me.com",
}


def peak_rss_mb() -> float:
    # macOS ru_maxrss is bytes; Linux is KiB
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if sys.platform == "darwin":
        return round(rss / (1024 * 1024), 2)
    return round(rss / 1024, 2)


def stream_xlsx_to_parquet(xlsx_path: Path, out_parquet: Path) -> dict:
    t0 = time.perf_counter()
    wb = CalamineWorkbook.from_path(str(xlsx_path))
    sheet_name = wb.sheet_names[0]
    rows_iter = iter(wb.get_sheet_by_name(sheet_name).to_python())

    raw_header = next(rows_iter)
    headers = [str(c).strip().upper() if c is not None else f"COL_{i}" for i, c in enumerate(raw_header)]
    # Ensure unique headers
    seen: dict[str, int] = {}
    unique_headers: list[str] = []
    for h in headers:
        if h in seen:
            seen[h] += 1
            unique_headers.append(f"{h}_{seen[h]}")
        else:
            seen[h] = 0
            unique_headers.append(h)

    schema = pa.schema([(col, pa.string()) for col in unique_headers])
    num_cols = len(unique_headers)

    out_parquet.parent.mkdir(parents=True, exist_ok=True)
    writer = pq.ParquetWriter(str(out_parquet), schema, compression="zstd")
    total_rows = 0
    buf: list[list[str | None]] = [[] for _ in range(num_cols)]

    def flush() -> None:
        nonlocal buf
        arrays = [pa.array(col_vals, type=pa.string()) for col_vals in buf]
        writer.write_batch(pa.RecordBatch.from_arrays(arrays, schema=schema))
        buf = [[] for _ in range(num_cols)]

    for row in rows_iter:
        if not any(v is not None and str(v).strip() != "" for v in row):
            continue
        rlen = len(row)
        for i in range(num_cols):
            val = row[i] if i < rlen else None
            if val is None:
                buf[i].append(None)
            else:
                s = str(val).strip()
                buf[i].append(s if s != "" else None)
        total_rows += 1
        if total_rows % BATCH_SIZE == 0:
            flush()

    if buf[0]:
        flush()
    writer.close()
    elapsed = round(time.perf_counter() - t0, 2)
    return {
        "source_xlsx": xlsx_path.name,
        "xlsx_mb": round(xlsx_path.stat().st_size / (1024 * 1024), 2),
        "staging_parquet": out_parquet.name,
        "staging_parquet_mb": round(out_parquet.stat().st_size / (1024 * 1024), 2),
        "sheet_name": sheet_name,
        "row_count": total_rows,
        "column_count": num_cols,
        "columns": unique_headers,
        "parse_seconds": elapsed,
    }


def load_uscis_into_duckdb(con: duckdb.DuckDBPyConnection, uscis_files: list[dict]) -> dict:
    if not uscis_files:
        return {"loaded": False, "reason": "No USCIS Hub files in manifest"}

    loaded_tables = []
    for idx, fmeta in enumerate(uscis_files):
        fpath = Path(fmeta["path"])
        if not fpath.exists():
            continue
        tname = f"raw_uscis_{idx}"
        if fpath.suffix.lower() == ".xlsx":
            pq_path = PROC_DIR / f"staging_uscis_{idx}.parquet"
            info = stream_xlsx_to_parquet(fpath, pq_path)
            con.execute(f"CREATE OR REPLACE TABLE {tname} AS SELECT * FROM read_parquet('{pq_path}')")
            loaded_tables.append({"file": fpath.name, "rows": info["row_count"], "columns": info["columns"]})
        else:
            # Auto-detect encoding (UTF-16 vs UTF-8) and delimiter (\t vs ,)
            raw_head = fpath.read_bytes()[:4096]
            encoding = "utf-16" if raw_head.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
            text_head = raw_head.decode(encoding, errors="ignore")
            delim = "\t" if text_head.count("\t") > text_head.count(",") else ","
            utf8_csv = PROC_DIR / f"staging_uscis_{idx}.csv"
            with fpath.open("r", encoding=encoding, errors="replace", newline="") as src, utf8_csv.open(
                "w", encoding="utf-8", newline=""
            ) as dst:
                reader = csv.reader(src, delimiter=delim)
                writer = csv.writer(dst)
                for row in reader:
                    writer.writerow(row)
            con.execute(
                f"CREATE OR REPLACE TABLE {tname} AS SELECT * FROM read_csv_auto('{utf8_csv}', all_varchar=true, header=true)"
            )
            cnt = con.execute(f"SELECT COUNT(*) FROM {tname}").fetchone()[0]
            cols = [r[0] for r in con.execute(f"DESCRIBE {tname}").fetchall()]
            loaded_tables.append({"file": fpath.name, "rows": cnt, "columns": cols, "encoding": encoding, "delim": repr(delim)})

    if not loaded_tables:
        return {"loaded": False, "reason": "No readable USCIS Hub files"}

    # Normalize employer name & approval columns dynamically
    union_parts = []
    for idx, meta in enumerate(loaded_tables):
        cols_map = {c.strip().lower(): c for c in meta["columns"]}
        emp_col = next((v for k, v in cols_map.items() if "employer" in k and "petition" in k), None) or next(
            (v for k, v in cols_map.items() if "employer" in k), None
        )
        init_app = next((v for k, v in cols_map.items() if "initial" in k and "approv" in k), None)
        init_den = next((v for k, v in cols_map.items() if "initial" in k and "deni" in k), None)
        cont_app = next((v for k, v in cols_map.items() if "continu" in k and "approv" in k), None)
        cont_den = next((v for k, v in cols_map.items() if "continu" in k and "deni" in k), None)
        tax_col = next((v for k, v in cols_map.items() if "tax" in k), None)
        state_col = next((v for k, v in cols_map.items() if "state" in k), None)
        zip_col = next((v for k, v in cols_map.items() if "zip" in k), None)
        fy_col = next((v for k, v in cols_map.items() if "fiscal" in k), None)
        if not emp_col:
            continue

        def q(col: str | None) -> str:
            return f'"{col}"' if col else "NULL"

        union_parts.append(
            f"""
            SELECT
                {q(fy_col)} AS fiscal_year,
                {q(emp_col)} AS employer_name,
                TRY_CAST(REPLACE({q(init_app)}, ',', '') AS BIGINT) AS initial_approvals,
                TRY_CAST(REPLACE({q(init_den)}, ',', '') AS BIGINT) AS initial_denials,
                TRY_CAST(REPLACE({q(cont_app)}, ',', '') AS BIGINT) AS continuing_approvals,
                TRY_CAST(REPLACE({q(cont_den)}, ',', '') AS BIGINT) AS continuing_denials,
                {q(tax_col)} AS tax_id_last4,
                {q(state_col)} AS state,
                REGEXP_EXTRACT(TRIM(COALESCE({q(zip_col)}, '')), '^([0-9]{{5}})', 1) AS zip5
            FROM raw_uscis_{idx}
            WHERE {q(emp_col)} IS NOT NULL
            """
        )

    if not union_parts:
        return {"loaded": False, "tables": loaded_tables, "reason": "Could not identify employer column in USCIS Hub"}

    con.execute("CREATE OR REPLACE TABLE uscis_hub_all AS " + " UNION ALL ".join(union_parts))
    total_uscis_rows = con.execute("SELECT COUNT(*) FROM uscis_hub_all").fetchone()[0]
    distinct_uscis_emp = con.execute(
        """
        SELECT COUNT(DISTINCT TRIM(REGEXP_REPLACE(
            REGEXP_REPLACE(UPPER(employer_name), '[^A-Z0-9 ]', ' ', 'g'),
            '\\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|LP|LLP|PC|PLLC|NA|USA|US)\\b',
            '', 'g'
        ))) FROM uscis_hub_all
        """
    ).fetchone()[0]
    return {
        "loaded": True,
        "tables": loaded_tables,
        "total_rows": total_uscis_rows,
        "distinct_canonical_employers": distinct_uscis_emp,
    }


def main() -> int:
    if not MANIFEST_PATH.exists():
        print(f"Manifest not found: {MANIFEST_PATH}", file=sys.stderr)
        return 1

    manifest = json.loads(MANIFEST_PATH.read_text())
    PROC_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Stream-parse each DOL .xlsx to staging Parquet (reuse existing staging parquet if --reuse-staging)
    reuse_staging = "--reuse-staging" in sys.argv
    prev_profile = json.loads(PROFILE_OUT.read_text()) if (reuse_staging and PROFILE_OUT.exists()) else None
    prev_by_file = {s["source_xlsx"]: s for s in prev_profile.get("dol_files_parsed", [])} if prev_profile else {}
    dol_files = manifest["dol_lca"]["files"]
    parse_stats = []
    staging_paths = []
    for fmeta in dol_files:
        xlsx_path = Path(fmeta["path"])
        stem = xlsx_path.stem
        out_pq = PROC_DIR / f"staging_{stem}.parquet"
        if reuse_staging and out_pq.exists() and xlsx_path.name in prev_by_file:
            st = prev_by_file[xlsx_path.name]
            print(f"[reuse] {out_pq.name} (cached parse_seconds={st['parse_seconds']}s)")
        else:
            print(f"[parse] {xlsx_path.name} -> {out_pq.name}")
            st = stream_xlsx_to_parquet(xlsx_path, out_pq)
            st["fiscal_year"] = fmeta["fiscal_year"]
            st["quarter"] = fmeta["quarter"]
        parse_stats.append(st)
        staging_paths.append(out_pq)

    # Schema drift comparison
    col_sets = [set(s["columns"]) for s in parse_stats]
    common_cols = sorted(set.intersection(*col_sets)) if col_sets else []
    drift = {}
    if len(parse_stats) >= 2:
        newest, older = parse_stats[0], parse_stats[1]
        drift = {
            "newer_file": newest["source_xlsx"],
            "older_file": older["source_xlsx"],
            "added_in_newer": sorted(set(newest["columns"]) - set(older["columns"])),
            "removed_in_newer": sorted(set(older["columns"]) - set(newest["columns"])),
            "common_column_count": len(common_cols),
        }

    all_cols_union = sorted(set.union(*col_sets))
    has_fein = any("FEIN" in c for c in all_cols_union)

    # 2. Load into DuckDB
    db_path = PROC_DIR / "lca_profile.duckdb"
    if db_path.exists():
        db_path.unlink()
    con = duckdb.connect(str(db_path))

    # Check per-file date spans (cumulative verification)
    per_file_dates = []
    for st, pq_path in zip(parse_stats, staging_paths):
        r = con.execute(
            f"""
            SELECT
                MIN(TRY_CAST(DECISION_DATE AS DATE))::VARCHAR,
                MAX(TRY_CAST(DECISION_DATE AS DATE))::VARCHAR,
                MIN(TRY_CAST(RECEIVED_DATE AS DATE))::VARCHAR,
                MAX(TRY_CAST(RECEIVED_DATE AS DATE))::VARCHAR,
                COUNT(*)
            FROM read_parquet('{pq_path}')
            """
        ).fetchone()
        fy = st["fiscal_year"]
        fy_start = f"{fy - 1}-10-01"
        is_cum = bool(r[0] and r[0] <= f"{fy - 1}-10-15")
        per_file_dates.append(
            {
                "file": st["source_xlsx"],
                "fiscal_year": fy,
                "quarter": st["quarter"],
                "rows": r[4],
                "min_decision_date": r[0],
                "max_decision_date": r[1],
                "min_received_date": r[2],
                "max_received_date": r[3],
                "expected_fy_start": fy_start,
                "is_cumulative_from_q1": is_cum,
            }
        )

    pq_list_sql = ", ".join(f"'{p}'" for p in staging_paths)
    con.execute(
        f"""
        CREATE TABLE raw_lca_union AS
        SELECT * FROM read_parquet([{pq_list_sql}], union_by_name=true)
        """
    )

    total_raw_rows = con.execute("SELECT COUNT(*) FROM raw_lca_union").fetchone()[0]

    # Deduplicate on CASE_NUMBER keeping latest DECISION_DATE
    con.execute(
        """
        CREATE TABLE lca_dedup AS
        SELECT * FROM raw_lca_union
        WHERE CASE_NUMBER IS NOT NULL
        QUALIFY ROW_NUMBER() OVER (
            PARTITION BY CASE_NUMBER
            ORDER BY TRY_CAST(DECISION_DATE AS DATE) DESC NULLS LAST,
                     TRY_CAST(RECEIVED_DATE AS DATE) DESC NULLS LAST
        ) = 1
        """
    )
    total_dedup_rows = con.execute("SELECT COUNT(*) FROM lca_dedup").fetchone()[0]

    # Non-null coverage of key columns
    key_cols = [
        "CASE_NUMBER",
        "CASE_STATUS",
        "VISA_CLASS",
        "RECEIVED_DATE",
        "DECISION_DATE",
        "BEGIN_DATE",
        "END_DATE",
        "EMPLOYER_NAME",
        "TRADE_NAME_DBA",
        "EMPLOYER_POSTAL_CODE",
        "EMPLOYER_POC_EMAIL",
        "AGENT_REPRESENTING_EMPLOYER",
        "SECONDARY_ENTITY",
        "SECONDARY_ENTITY_BUSINESS_NAME",
        "H_1B_DEPENDENT",
        "WILLFUL_VIOLATOR",
        "NAICS_CODE",
        "SOC_CODE",
        "SOC_TITLE",
        "JOB_TITLE",
        "PW_WAGE_LEVEL",
        "WAGE_RATE_OF_PAY_FROM",
        "WAGE_RATE_OF_PAY_TO",
        "WAGE_UNIT_OF_PAY",
        "PREVAILING_WAGE",
        "PW_UNIT_OF_PAY",
        "WORKSITE_CITY",
        "WORKSITE_STATE",
        "WORKSITE_POSTAL_CODE",
        "NEW_EMPLOYMENT",
        "CONTINUED_EMPLOYMENT",
        "CHANGE_PREVIOUS_EMPLOYMENT",
        "NEW_CONCURRENT_EMPLOYMENT",
        "CHANGE_EMPLOYER",
        "AMENDED_PETITION",
        "TOTAL_WORKER_POSITIONS",
    ]
    present_cols = {r[0] for r in con.execute("DESCRIBE lca_dedup").fetchall()}
    col_coverage = {}
    for col in key_cols:
        if col in present_cols:
            nn = con.execute(f'SELECT COUNT(*) FROM lca_dedup WHERE "{col}" IS NOT NULL AND TRIM("{col}") != \'\'').fetchone()[0]
            col_coverage[col] = {"present": True, "non_null": nn, "pct": round(100.0 * nn / total_dedup_rows, 2)}
        else:
            col_coverage[col] = {"present": False, "non_null": 0, "pct": 0.0}

    # 3. Load Census ZCTA Gazetteer (2025 switched from tab to pipe delimiter)
    zcta_txt = Path(manifest["census_zcta"]["extracted_txt"])
    zcta_header_line = zcta_txt.read_text(encoding="utf-8", errors="ignore").splitlines()[0]
    zcta_delim = "|" if zcta_header_line.count("|") > zcta_header_line.count("\t") else "\t"
    con.execute(
        f"""
        CREATE TABLE dim_zcta AS
        SELECT
            LPAD(TRIM(GEOID), 5, '0') AS zip5,
            TRY_CAST(TRIM(INTPTLAT) AS DOUBLE) AS lat,
            TRY_CAST(TRIM(INTPTLONG) AS DOUBLE) AS lon
        FROM read_csv('{zcta_txt}', delim='{zcta_delim}', header=true, all_varchar=true, ignore_errors=true)
        WHERE TRIM(GEOID) IS NOT NULL AND LENGTH(TRIM(GEOID)) = 5
        """
    )
    zcta_count = con.execute("SELECT COUNT(*) FROM dim_zcta").fetchone()[0]

    # 4. Build normalized filings table
    law_sql = ", ".join(f"'{d}'" for d in sorted(KNOWN_LAW_FIRM_DOMAINS))
    free_sql = ", ".join(f"'{d}'" for d in sorted(FREE_WEBMAIL_DOMAINS))

    con.execute(
        f"""
        CREATE TABLE lca_normalized AS
        WITH base AS (
            SELECT
                CASE_NUMBER AS case_number,
                UPPER(TRIM(CASE_STATUS)) AS case_status,
                TRIM(VISA_CLASS) AS visa_class,
                TRY_CAST(RECEIVED_DATE AS DATE) AS received_date,
                TRY_CAST(DECISION_DATE AS DATE) AS decision_date,
                TRY_CAST(BEGIN_DATE AS DATE) AS begin_date,
                TRY_CAST(END_DATE AS DATE) AS end_date,
                TRIM(JOB_TITLE) AS job_title,
                TRIM(SOC_CODE) AS soc_code,
                TRIM(SOC_TITLE) AS soc_title,
                TRIM(EMPLOYER_NAME) AS employer_name_raw,
                TRIM(REGEXP_REPLACE(
                    REGEXP_REPLACE(
                        REGEXP_REPLACE(UPPER(COALESCE(EMPLOYER_NAME, '')), '[^A-Z0-9 ]', ' ', 'g'),
                        '\\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|LP|LLP|PC|PLLC|NA|USA|US)\\b',
                        '', 'g'
                    ),
                    '\\s+', ' ', 'g'
                )) AS canonical_name_stem,
                REGEXP_EXTRACT(TRIM(COALESCE(EMPLOYER_POSTAL_CODE, '')), '^([0-9]{{5}})', 1) AS hq_zip5,
                UPPER(TRIM(EMPLOYER_STATE)) AS hq_state,
                TRIM(NAICS_CODE) AS naics_code,
                LEFT(TRIM(COALESCE(NAICS_CODE, '')), 4) AS naics4,
                CASE WHEN UPPER(TRIM(COALESCE(SECONDARY_ENTITY, 'NO'))) IN ('Y', 'YES') THEN 'Y' ELSE 'N' END AS secondary_entity,
                CASE WHEN UPPER(TRIM(COALESCE(H_1B_DEPENDENT, 'NO'))) IN ('Y', 'YES') THEN 'Y' ELSE 'N' END AS h1b_dependent,
                CASE WHEN UPPER(TRIM(COALESCE(WILLFUL_VIOLATOR, 'NO'))) IN ('Y', 'YES') THEN 'Y' ELSE 'N' END AS willful_violator,
                TRIM(COALESCE(EMPLOYER_FEIN, '')) AS employer_fein_raw,
                TRIM(COALESCE(STATUTORY_BASIS, '')) AS statutory_basis,
                UPPER(TRIM(COALESCE(AGENT_REPRESENTING_EMPLOYER, ''))) AS agent_representing,
                LOWER(NULLIF(SPLIT_PART(TRIM(COALESCE(EMPLOYER_POC_EMAIL, '')), '@', 2), '')) AS poc_email_domain,
                TRIM(WORKSITE_CITY) AS worksite_city,
                UPPER(TRIM(WORKSITE_STATE)) AS worksite_state,
                REGEXP_EXTRACT(TRIM(COALESCE(WORKSITE_POSTAL_CODE, '')), '^([0-9]{{5}})', 1) AS zip5,
                TRY_CAST(NEW_EMPLOYMENT AS INTEGER) AS new_employment,
                TRY_CAST(CONTINUED_EMPLOYMENT AS INTEGER) AS continued_employment,
                TRY_CAST(CHANGE_PREVIOUS_EMPLOYMENT AS INTEGER) AS change_previous_employment,
                TRY_CAST(NEW_CONCURRENT_EMPLOYMENT AS INTEGER) AS new_concurrent_employment,
                TRY_CAST(CHANGE_EMPLOYER AS INTEGER) AS change_employer,
                TRY_CAST(AMENDED_PETITION AS INTEGER) AS amended_petition,
                TRY_CAST(TOTAL_WORKER_POSITIONS AS INTEGER) AS total_worker_positions,
                UPPER(TRIM(COALESCE(PW_WAGE_LEVEL, ''))) AS pw_wage_level,
                TRY_CAST(REPLACE(WAGE_RATE_OF_PAY_FROM, ',', '') AS DOUBLE) AS raw_wage_from,
                TRY_CAST(REPLACE(WAGE_RATE_OF_PAY_TO, ',', '') AS DOUBLE) AS raw_wage_to,
                LOWER(TRIM(COALESCE(WAGE_UNIT_OF_PAY, ''))) AS wage_unit,
                TRY_CAST(REPLACE(PREVAILING_WAGE, ',', '') AS DOUBLE) AS raw_pw,
                LOWER(TRIM(COALESCE(PW_UNIT_OF_PAY, ''))) AS pw_unit
            FROM lca_dedup
        ),
        waged AS (
            SELECT
                *,
                CASE
                    WHEN wage_unit LIKE 'year%' THEN raw_wage_from
                    WHEN wage_unit LIKE 'month%' THEN raw_wage_from * 12
                    WHEN wage_unit LIKE 'bi%' THEN raw_wage_from * 26
                    WHEN wage_unit LIKE 'week%' THEN raw_wage_from * 52
                    WHEN wage_unit LIKE 'hour%' THEN raw_wage_from * 2080
                    ELSE NULL
                END AS annual_offered_wage,
                CASE
                    WHEN pw_unit LIKE 'year%' THEN raw_pw
                    WHEN pw_unit LIKE 'month%' THEN raw_pw * 12
                    WHEN pw_unit LIKE 'bi%' THEN raw_pw * 26
                    WHEN pw_unit LIKE 'week%' THEN raw_pw * 52
                    WHEN pw_unit LIKE 'hour%' THEN raw_pw * 2080
                    ELSE NULL
                END AS annual_prevailing_wage,
                CASE
                    WHEN poc_email_domain IS NOT NULL
                         AND poc_email_domain NOT IN ({law_sql})
                         AND poc_email_domain NOT IN ({free_sql})
                         AND poc_email_domain LIKE '%.%'
                    THEN poc_email_domain
                    ELSE NULL
                END AS corporate_domain
            FROM base
        )
        SELECT
            w.*,
            CASE
                WHEN annual_offered_wage IS NULL OR annual_offered_wage < 15000 OR annual_offered_wage > 2000000 THEN TRUE
                ELSE FALSE
            END AS wage_anomaly,
            CASE
                WHEN annual_offered_wage BETWEEN 15000 AND 2000000 AND annual_prevailing_wage BETWEEN 15000 AND 2000000
                THEN annual_offered_wage - annual_prevailing_wage
                ELSE NULL
            END AS wage_floor_delta,
            (COALESCE(new_employment, 0) > 0 OR COALESCE(change_employer, 0) > 0) AS is_external_or_transfer,
            z.lat AS worksite_lat,
            z.lon AS worksite_lon,
            (z.zip5 IS NOT NULL) AS zcta_matched
        FROM waged w
        LEFT JOIN dim_zcta z ON w.zip5 = z.zip5
        """
    )

    # 5. Entity Resolution & Direct-Employer Score (0-100)
    con.execute(
        """
        CREATE TABLE dim_employer_scored AS
        WITH keyed AS (
            SELECT
                *,
                COALESCE(
                    NULLIF(SUBSTR(SHA256(NULLIF(employer_fein_raw, '')), 1, 16), ''),
                    NULLIF(corporate_domain, ''),
                    canonical_name_stem || '|' || COALESCE(NULLIF(hq_zip5, ''), '00000')
                ) AS employer_id
            FROM lca_normalized
        ),
        agg AS (
            SELECT
                employer_id,
                MODE(employer_name_raw) AS display_name,
                MODE(canonical_name_stem) AS canonical_name_stem,
                MODE(corporate_domain) AS corporate_domain,
                MODE(hq_state) AS hq_state,
                MODE(hq_zip5) AS hq_zip5,
                MODE(naics_code) AS primary_naics,
                COUNT(*) AS total_filings,
                COUNT(*) FILTER (WHERE case_status = 'CERTIFIED') AS certified_filings,
                COUNT(*) FILTER (WHERE case_status = 'CERTIFIED' AND is_external_or_transfer) AS certified_external_filings,
                AVG(CASE WHEN secondary_entity = 'Y' THEN 1.0 ELSE 0.0 END) AS secondary_entity_rate,
                AVG(CASE WHEN h1b_dependent = 'Y' THEN 1.0 ELSE 0.0 END) AS h1b_dependent_rate,
                AVG(CASE WHEN willful_violator = 'Y' THEN 1.0 ELSE 0.0 END) AS willful_violator_rate,
                COUNT(DISTINCT worksite_state) AS distinct_worksite_states,
                COUNT(DISTINCT zip5) AS distinct_worksite_zips,
                MEDIAN(wage_floor_delta) FILTER (WHERE case_status = 'CERTIFIED' AND NOT wage_anomaly) AS median_wage_floor_delta,
                AVG(CASE WHEN pw_wage_level IN ('I', 'LEVEL I', 'II', 'LEVEL II') THEN 1.0 ELSE 0.0 END)
                    FILTER (WHERE case_status = 'CERTIFIED') AS level_1_2_share
            FROM keyed
            GROUP BY employer_id
        ),
        scored AS (
            SELECT
                *,
                (
                    primary_naics LIKE '5613%'
                ) AS is_staffing_naics,
                (
                    REGEXP_MATCHES(
                        UPPER(display_name),
                        '\\b(STAFFING|RECRUITING|CONSULTANCY|INFOTECH|MANPOWER|RANDSTAD|INSIGHT GLOBAL|ROBERT HALF|APEX SYSTEMS|KFORCE|TATA CONSULTANCY|INFOSYS|COGNIZANT|WIPRO|CAPGEMINI|TECH MAHINDRA|HCL AMERICA|LTIMINDTREE|MPHASIS|SYNTEL|HEXAWARE|ACCENTURE|DELOITTE CONSULTING|ERNST & YOUNG)\\b'
                    )
                ) AS matches_staffing_token,
                (
                    primary_naics LIKE '54151%' AND distinct_worksite_states >= 15
                ) AS high_dispersion_it_services
            FROM agg
        )
        SELECT
            *,
            GREATEST(
                0,
                LEAST(
                    100,
                    CAST(ROUND(
                        100
                        - (45.0 * secondary_entity_rate)
                        - (CASE WHEN is_staffing_naics THEN 35.0 ELSE 0.0 END)
                        - (CASE WHEN h1b_dependent_rate >= 0.5 THEN 25.0 WHEN h1b_dependent_rate >= 0.1 THEN 10.0 ELSE 0.0 END)
                        - (CASE WHEN willful_violator_rate > 0 THEN 25.0 ELSE 0.0 END)
                        - (CASE WHEN high_dispersion_it_services THEN 20.0 ELSE 0.0 END)
                        - (CASE WHEN matches_staffing_token THEN 25.0 ELSE 0.0 END)
                    ) AS INTEGER)
                )
            ) AS direct_employer_score
        FROM scored
        """
    )

    # 6. Load USCIS Hub & Measure Cross-Join Match Rate
    uscis_summary = load_uscis_into_duckdb(con, manifest["uscis_hub"]["files"])
    if uscis_summary.get("loaded"):
        con.execute(
            """
            CREATE TABLE uscis_emp_canonical AS
            SELECT
                TRIM(REGEXP_REPLACE(
                    REGEXP_REPLACE(
                        REGEXP_REPLACE(UPPER(COALESCE(employer_name, '')), '[^A-Z0-9 ]', ' ', 'g'),
                        '\\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|LP|LLP|PC|PLLC|NA|USA|US)\\b',
                        '', 'g'
                    ),
                    '\\s+', ' ', 'g'
                )) AS canonical_name_stem,
                SUM(COALESCE(initial_approvals, 0)) AS initial_approvals,
                SUM(COALESCE(initial_denials, 0)) AS initial_denials,
                SUM(COALESCE(continuing_approvals, 0)) AS continuing_approvals,
                SUM(COALESCE(continuing_denials, 0)) AS continuing_denials
            FROM uscis_hub_all
            GROUP BY 1
            """
        )
        match_stats = con.execute(
            """
            SELECT
                COUNT(*) AS total_dol_employers,
                COUNT(*) FILTER (WHERE u.canonical_name_stem IS NOT NULL) AS matched_employers,
                SUM(e.certified_filings) AS total_cert_filings,
                SUM(e.certified_filings) FILTER (WHERE u.canonical_name_stem IS NOT NULL) AS matched_cert_filings
            FROM dim_employer_scored e
            LEFT JOIN uscis_emp_canonical u ON e.canonical_name_stem = u.canonical_name_stem
            """
        ).fetchone()
        uscis_summary["dol_employer_match_pct"] = round(100.0 * match_stats[1] / max(match_stats[0], 1), 2)
        uscis_summary["dol_certified_filing_coverage_pct"] = round(100.0 * match_stats[3] / max(match_stats[2], 1), 2)

    # 7. Export PII-free serving Parquet & Full-Status Parquet
    serving_pq = PROC_DIR / "lca_serving.parquet"
    all_status_pq = PROC_DIR / "lca_all_statuses.parquet"

    con.execute(
        f"""
        COPY (
            SELECT
                n.case_number,
                n.case_status,
                n.visa_class,
                n.received_date,
                n.decision_date,
                n.begin_date,
                n.job_title,
                n.soc_code,
                n.soc_title,
                e.employer_id,
                e.display_name AS employer_name,
                e.corporate_domain,
                e.direct_employer_score,
                n.naics_code,
                n.secondary_entity,
                n.h1b_dependent,
                n.willful_violator,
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
                n.pw_wage_level,
                n.annual_offered_wage,
                n.annual_prevailing_wage,
                n.wage_floor_delta,
                n.wage_anomaly
            FROM lca_normalized n
            JOIN dim_employer_scored e
              ON COALESCE(
                    NULLIF(SUBSTR(SHA256(NULLIF(n.employer_fein_raw, '')), 1, 16), ''),
                    NULLIF(n.corporate_domain, ''),
                    n.canonical_name_stem || '|' || COALESCE(NULLIF(n.hq_zip5, ''), '00000')
                 ) = e.employer_id
            WHERE n.case_status = 'CERTIFIED'
            ORDER BY n.worksite_state, n.zip5, n.decision_date DESC
        ) TO '{serving_pq}' (FORMAT PARQUET, COMPRESSION ZSTD)
        """
    )

    con.execute(
        f"""
        COPY (
            SELECT
                case_number, case_status, visa_class, received_date, decision_date,
                job_title, soc_code, canonical_name_stem, worksite_state, zip5,
                is_external_or_transfer, pw_wage_level, annual_offered_wage, annual_prevailing_wage
            FROM lca_normalized
            ORDER BY worksite_state, decision_date DESC
        ) TO '{all_status_pq}' (FORMAT PARQUET, COMPRESSION ZSTD)
        """
    )

    # Verify zero PII or raw FEIN columns in serving_pq
    serving_cols = [f.name for f in pq.read_schema(str(serving_pq))]
    pii_leak = [c for c in serving_cols if any(tok in c.lower() for tok in ("poc", "attorney", "email", "phone", "first_name", "last_name", "fein"))]
    assert not pii_leak, f"PII/FEIN columns leaked into serving parquet: {pii_leak}"

    # 8. 50-Query DuckDB Benchmark directly over lca_serving.parquet
    max_dec = con.execute("SELECT MAX(decision_date)::VARCHAR FROM read_parquet(?)", [str(serving_pq)]).fetchone()[0]
    bench_queries = [
        # State + direct employer score + level I/II
        (
            "SELECT employer_name, COUNT(*) AS n, MEDIAN(annual_offered_wage) FROM read_parquet(?) "
            "WHERE worksite_state = ? AND direct_employer_score >= 70 AND is_external_or_transfer "
            "AND decision_date >= CAST(? AS DATE) - INTERVAL 365 DAYS GROUP BY 1 ORDER BY n DESC LIMIT 25",
            [str(serving_pq), st, max_dec],
        )
        for st in ["CA", "TX", "NY", "WA", "IL", "NJ", "MA", "VA", "NC", "GA", "CO", "FL", "PA", "OH", "MI"]
    ] + [
        # Exact ZIP5 lookup
        (
            "SELECT case_number, employer_name, job_title, annual_offered_wage, wage_floor_delta FROM read_parquet(?) "
            "WHERE zip5 = ? AND direct_employer_score >= 70 ORDER BY decision_date DESC LIMIT 50",
            [str(serving_pq), z],
        )
        for z in ["94105", "10001", "78701", "98109", "60601", "02110", "27601", "94043", "95014", "75024"]
    ] + [
        # 25-mile Haversine radius search around major ZCTAs
        (
            "SELECT employer_name, zip5, COUNT(*) AS n, MEDIAN(wage_floor_delta) FROM read_parquet(?) "
            "WHERE worksite_lat BETWEEN ? - 0.37 AND ? + 0.37 "
            "AND worksite_lon BETWEEN ? - 0.45 AND ? + 0.45 "
            "AND (3958.8 * 2 * ASIN(SQRT(POWER(SIN(RADIANS(worksite_lat - ?) / 2), 2) + "
            "COS(RADIANS(?)) * COS(RADIANS(worksite_lat)) * POWER(SIN(RADIANS(worksite_lon - ?) / 2), 2)))) <= 25 "
            "AND direct_employer_score >= 70 AND is_external_or_transfer "
            "GROUP BY 1, 2 ORDER BY n DESC LIMIT 25",
            [str(serving_pq), lat, lat, lon, lon, lat, lat, lon],
        )
        for (lat, lon) in [
            (37.7897, -122.3942),
            (40.7506, -73.9971),
            (30.2672, -97.7431),
            (47.6289, -122.3457),
            (41.8853, -87.6229),
            (42.3554, -71.0537),
            (35.7796, -78.6382),
            (33.7490, -84.3880),
            (39.7392, -104.9903),
            (38.9072, -77.0369),
            (32.7767, -96.7970),
            (37.3382, -121.8863),
            (40.0150, -105.2705),
            (44.9778, -93.2650),
            (33.4484, -112.0740),
        ]
    ] + [
        # SOC + Wage Level I/II filter across national dataset
        (
            "SELECT worksite_state, COUNT(*) AS n, MEDIAN(annual_offered_wage), MEDIAN(wage_floor_delta) "
            "FROM read_parquet(?) WHERE soc_code LIKE ? AND pw_wage_level IN ('I', 'II', 'LEVEL I', 'LEVEL II') "
            "AND direct_employer_score >= 70 GROUP BY 1 ORDER BY n DESC LIMIT 20",
            [str(serving_pq), soc],
        )
        for soc in ["15-1252%", "15-1211%", "15-2051%", "17-2071%", "17-2141%", "13-2051%", "11-3021%", "15-1244%", "29-1141%", "19-1042%"]
    ]

    # Warm-up 1 query, then time 50 queries
    con.execute(bench_queries[0][0], bench_queries[0][1]).fetchall()
    latencies_ms = []
    for sql, params in bench_queries[:50]:
        t0 = time.perf_counter()
        con.execute(sql, params).fetchall()
        latencies_ms.append(round((time.perf_counter() - t0) * 1000.0, 2))
    latencies_ms.sort()
    p50_ms = latencies_ms[len(latencies_ms) // 2]
    p95_ms = latencies_ms[int(len(latencies_ms) * 0.95)]
    max_ms = latencies_ms[-1]

    # 9. Gather aggregate profile metrics
    status_dist = [
        {"status": r[0], "count": r[1], "pct": round(100.0 * r[1] / total_dedup_rows, 2)}
        for r in con.execute("SELECT case_status, COUNT(*) FROM lca_normalized GROUP BY 1 ORDER BY 2 DESC").fetchall()
    ]
    cert_total = con.execute("SELECT COUNT(*) FROM lca_normalized WHERE case_status = 'CERTIFIED'").fetchone()[0]
    visa_dist = [
        {"visa_class": r[0], "count": r[1], "pct": round(100.0 * r[1] / cert_total, 2)}
        for r in con.execute(
            "SELECT visa_class, COUNT(*) FROM lca_normalized WHERE case_status = 'CERTIFIED' GROUP BY 1 ORDER BY 2 DESC"
        ).fetchall()
    ]
    basis_row = con.execute(
        """
        SELECT
            COUNT(*) FILTER (WHERE is_external_or_transfer) AS ext_or_transfer,
            COUNT(*) FILTER (WHERE NOT is_external_or_transfer) AS renewal_or_amend_only,
            COUNT(*) FILTER (WHERE COALESCE(new_employment, 0) > 0) AS has_new_emp,
            COUNT(*) FILTER (WHERE COALESCE(change_employer, 0) > 0) AS has_change_emp,
            COUNT(*) FILTER (WHERE COALESCE(continued_employment, 0) > 0) AS has_continued,
            COUNT(*) FILTER (WHERE COALESCE(amended_petition, 0) > 0) AS has_amended,
            COUNT(*) FILTER (WHERE secondary_entity = 'Y') AS sec_entity_y,
            COUNT(*) FILTER (WHERE h1b_dependent = 'Y') AS h1b_dep_y,
            COUNT(*) FILTER (WHERE willful_violator = 'Y') AS willful_y,
            COUNT(*) FILTER (WHERE naics_code LIKE '5613%') AS naics_5613,
            COUNT(*) FILTER (WHERE naics_code LIKE '54151%') AS naics_54151,
            COUNT(*) FILTER (WHERE wage_anomaly) AS wage_anomalies,
            COUNT(*) FILTER (WHERE zcta_matched) AS zcta_matched,
            COUNT(*) FILTER (WHERE zip5 IS NULL OR LENGTH(zip5) != 5) AS malformed_zip,
            MEDIAN(annual_offered_wage) FILTER (WHERE NOT wage_anomaly) AS med_offered,
            MEDIAN(annual_prevailing_wage) FILTER (WHERE NOT wage_anomaly) AS med_pw,
            MEDIAN(wage_floor_delta) FILTER (WHERE NOT wage_anomaly) AS med_delta
        FROM lca_normalized
        WHERE case_status = 'CERTIFIED'
        """
    ).fetchone()

    pw_levels = [
        {"level": r[0] or "UNSPECIFIED", "count": r[1], "pct": round(100.0 * r[1] / cert_total, 2)}
        for r in con.execute(
            "SELECT pw_wage_level, COUNT(*) FROM lca_normalized WHERE case_status = 'CERTIFIED' GROUP BY 1 ORDER BY 2 DESC"
        ).fetchall()
    ]

    emp_comp = con.execute(
        """
        SELECT
            (SELECT COUNT(DISTINCT UPPER(TRIM(employer_name_raw))) FROM lca_normalized) AS raw_distinct_names,
            COUNT(*) AS resolved_entities,
            COUNT(*) FILTER (WHERE corporate_domain IS NOT NULL) AS entities_with_corp_domain,
            COUNT(*) FILTER (WHERE direct_employer_score >= 70) AS score_direct_ge70,
            COUNT(*) FILTER (WHERE direct_employer_score BETWEEN 40 AND 69) AS score_mixed_40_69,
            COUNT(*) FILTER (WHERE direct_employer_score < 40) AS score_staffing_lt40,
            SUM(certified_filings) FILTER (WHERE direct_employer_score >= 70) AS cert_filings_direct_ge70,
            SUM(certified_external_filings) FILTER (WHERE direct_employer_score >= 70) AS cert_ext_filings_direct_ge70
        FROM dim_employer_scored
        """
    ).fetchone()

    top_poc_domains = [
        {"domain": r[0], "filings": r[1]}
        for r in con.execute(
            "SELECT poc_email_domain, COUNT(*) FROM lca_normalized WHERE poc_email_domain IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 25"
        ).fetchall()
    ]

    top_direct = [
        {
            "employer": r[0],
            "domain": r[1],
            "score": r[2],
            "cert_external_filings": r[3],
            "total_cert": r[4],
            "states": r[5],
            "sec_rate": round(r[6], 3),
            "level_1_2_share": round(r[7] or 0.0, 3),
            "med_delta_usd": round(r[8] or 0.0, 0),
        }
        for r in con.execute(
            """
            SELECT display_name, corporate_domain, direct_employer_score, certified_external_filings,
                   certified_filings, distinct_worksite_states, secondary_entity_rate, level_1_2_share, median_wage_floor_delta
            FROM dim_employer_scored
            WHERE direct_employer_score >= 70
            ORDER BY certified_external_filings DESC
            LIMIT 15
            """
        ).fetchall()
    ]

    top_staffing = [
        {
            "employer": r[0],
            "naics": r[1],
            "score": r[2],
            "total_cert": r[3],
            "states": r[4],
            "sec_rate": round(r[5], 3),
            "h1b_dep_rate": round(r[6], 3),
        }
        for r in con.execute(
            """
            SELECT display_name, primary_naics, direct_employer_score, certified_filings,
                   distinct_worksite_states, secondary_entity_rate, h1b_dependent_rate
            FROM dim_employer_scored
            WHERE direct_employer_score < 40
            ORDER BY certified_filings DESC
            LIMIT 15
            """
        ).fetchall()
    ]

    profile = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dol_files_parsed": parse_stats,
        "per_file_date_spans": per_file_dates,
        "schema_audit": {
            "has_fein_column": has_fein,
            "drift": drift,
            "key_column_coverage": col_coverage,
        },
        "row_counts": {
            "raw_union_rows": total_raw_rows,
            "deduped_unique_cases": total_dedup_rows,
            "certified_cases": cert_total,
            "dataset_min_decision_date": con.execute("SELECT MIN(decision_date)::VARCHAR FROM lca_normalized").fetchone()[0],
            "dataset_max_decision_date": max_dec,
        },
        "case_status_breakdown": status_dist,
        "certified_breakdown": {
            "visa_classes": visa_dist,
            "external_or_transfer_count": basis_row[0],
            "external_or_transfer_pct": round(100.0 * basis_row[0] / cert_total, 2),
            "renewal_or_amend_only_count": basis_row[1],
            "renewal_or_amend_only_pct": round(100.0 * basis_row[1] / cert_total, 2),
            "has_new_employment": basis_row[2],
            "has_change_employer": basis_row[3],
            "has_continued_employment": basis_row[4],
            "has_amended_petition": basis_row[5],
            "secondary_entity_y_count": basis_row[6],
            "secondary_entity_y_pct": round(100.0 * basis_row[6] / cert_total, 2),
            "h1b_dependent_y_count": basis_row[7],
            "h1b_dependent_y_pct": round(100.0 * basis_row[7] / cert_total, 2),
            "willful_violator_y_count": basis_row[8],
            "naics_5613_count": basis_row[9],
            "naics_5613_pct": round(100.0 * basis_row[9] / cert_total, 2),
            "naics_54151_count": basis_row[10],
            "naics_54151_pct": round(100.0 * basis_row[10] / cert_total, 2),
            "wage_anomaly_count": basis_row[11],
            "wage_anomaly_pct": round(100.0 * basis_row[11] / cert_total, 2),
            "zcta_matched_count": basis_row[12],
            "zcta_matched_pct": round(100.0 * basis_row[12] / cert_total, 2),
            "malformed_zip_count": basis_row[13],
            "median_annual_offered_wage_usd": round(basis_row[14] or 0.0, 2),
            "median_annual_prevailing_wage_usd": round(basis_row[15] or 0.0, 2),
            "median_wage_floor_delta_usd": round(basis_row[16] or 0.0, 2),
            "pw_wage_levels": pw_levels,
        },
        "census_zcta": {
            "gazetteer_file": zcta_txt.name,
            "zcta5_count": zcta_count,
        },
        "entity_resolution_and_scoring": {
            "raw_distinct_employer_names": emp_comp[0],
            "resolved_employer_entities": emp_comp[1],
            "compression_pct": round(100.0 * (1.0 - emp_comp[1] / max(emp_comp[0], 1)), 2),
            "entities_with_corporate_domain": emp_comp[2],
            "entities_direct_ge70": emp_comp[3],
            "entities_mixed_40_69": emp_comp[4],
            "entities_staffing_lt40": emp_comp[5],
            "certified_filings_direct_ge70": emp_comp[6],
            "certified_filings_direct_ge70_pct": round(100.0 * emp_comp[6] / cert_total, 2),
            "certified_external_filings_direct_ge70": emp_comp[7],
            "certified_external_filings_direct_ge70_pct": round(100.0 * emp_comp[7] / cert_total, 2),
            "top_25_poc_email_domains": top_poc_domains,
            "sample_top_15_direct_employers": top_direct,
            "sample_top_15_low_scored_staffing": top_staffing,
        },
        "uscis_hub_crosscheck": uscis_summary,
        "storage_and_performance": {
            "raw_xlsx_total_mb": round(sum(s["xlsx_mb"] for s in parse_stats), 2),
            "serving_certified_parquet_mb": round(serving_pq.stat().st_size / (1024 * 1024), 2),
            "all_status_parquet_mb": round(all_status_pq.stat().st_size / (1024 * 1024), 2),
            "total_parse_seconds": round(sum(s["parse_seconds"] for s in parse_stats), 2),
            "peak_rss_mb": prev_profile["storage_and_performance"]["peak_rss_mb"] if (reuse_staging and prev_profile) else peak_rss_mb(),
            "pii_columns_in_serving_parquet": pii_leak,
            "duckdb_50_query_benchmark": {
                "query_count": len(latencies_ms),
                "p50_ms": p50_ms,
                "p95_ms": p95_ms,
                "max_ms": max_ms,
            },
        },
    }

    PROFILE_OUT.write_text(json.dumps(profile, indent=2))
    print(f"\nWrote empirical profile to {PROFILE_OUT}")
    print(
        f"Summary: dedup={total_dedup_rows:,} | cert={cert_total:,} | "
        f"ext_direct_ge70={emp_comp[7]:,} | serving_pq={profile['storage_and_performance']['serving_certified_parquet_mb']}MB | "
        f"p50={p50_ms}ms p95={p95_ms}ms | peak_rss={profile['storage_and_performance']['peak_rss_mb']}MB"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
