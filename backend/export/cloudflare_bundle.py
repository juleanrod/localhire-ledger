"""Compile PII-free Cloudflare Static Asset shards and quota-safe D1 SQL sync batches."""

from __future__ import annotations

import json
import math
import re
import shutil
import tarfile
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

import duckdb

from backend.scoring.domain_filters import build_careers_links
from backend.scoring.pii_guard import FORBIDDEN_COLUMN_SUBSTRINGS, RAW_FEIN_VALUE_RE, PiiLeakError

MAX_STATIC_ASSET_BYTES = 24 * 1024 * 1024  # Cloudflare Workers Static Assets limit is 25 MiB
MAX_D1_STATEMENT_BYTES = 65_000  # Cloudflare D1 statement limit is 100,000 bytes
GEO_SHARD_MAX_ROWS = 2_500
STATE_PAGE_SIZE = 1_000
RECENT_FILINGS_PAGES = 20

FORBIDDEN_JSON_KEY_RE = re.compile(
    r'"[^"]*(?:' + "|".join(re.escape(tok) for tok in FORBIDDEN_COLUMN_SUBSTRINGS) + r')[^"]*"\s*:',
    re.IGNORECASE,
)

# 38-element compact filing tuple stored per line in geo_shards, state_pages, filings_recent, and emp_filings
FILING_TUPLE_COLUMNS: list[str] = [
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
    "worksite_lat",
    "worksite_lon",
    "is_watchlist",
    "emp_trailing_12m_external",
    "emp_exemption_60k",
]


def _fmt_usd(amount: float | None) -> str:
    if amount is None:
        return "competitive market pay"
    return f"${amount:,.0f}/year"


def _clean_float(val: Any, digits: int | None = None) -> float | None:
    if val is None:
        return None
    f = float(val)
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, digits) if digits is not None else f


def _sql_lit(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, int):
        return str(val)
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return "NULL"
        return repr(val)
    escaped = str(val).replace("'", "''")
    return f"'{escaped}'"


def _resolve_active_snapshot(snapshots_dir: Path) -> tuple[Path, dict[str, Any]]:
    latest_path = snapshots_dir / "latest.json"
    if not latest_path.exists():
        raise FileNotFoundError(
            f"Active snapshot pointer not found at {latest_path}. Run 'python -m backend.cli build-snapshot' first."
        )
    pointer = json.loads(latest_path.read_text(encoding="utf-8"))
    snap_dir = snapshots_dir / pointer["path"]
    meta = json.loads((snap_dir / "meta_snapshot.json").read_text(encoding="utf-8"))
    return snap_dir, meta


def _assert_text_pii_free(name: str, text: str) -> None:
    """Verify serialized text has zero forbidden keys and zero raw FEIN values."""
    if RAW_FEIN_VALUE_RE.search(text):
        raise PiiLeakError(f"Raw FEIN pattern detected in exported shard {name}")
    bad_key = FORBIDDEN_JSON_KEY_RE.search(text)
    if bad_key:
        raise PiiLeakError(f"Forbidden key '{bad_key.group(0)}' detected in {name}")


def _write_text_checked(path: Path, text: str) -> int:
    """Validate text for zero PII, enforce the 24 MiB ceiling, and write plain UTF-8."""
    _assert_text_pii_free(path.name, text)
    raw_bytes = text.encode("utf-8")
    if len(raw_bytes) > MAX_STATIC_ASSET_BYTES:
        raise ValueError(
            f"Static asset shard {path.name} is {len(raw_bytes) / (1024 * 1024):.2f} MiB, "
            f"exceeding the 24 MiB safety ceiling (Cloudflare limit: 25 MiB)."
        )
    path.write_bytes(raw_bytes)
    return len(raw_bytes)


def _write_json_checked(path: Path, payload: Any) -> int:
    return _write_text_checked(path, json.dumps(payload, separators=(",", ":")))


def _build_local_talent_brief(
    emp_name: str,
    lead_role: str,
    loc_label: str,
    recipient_name: str | None,
    recipient_title: str | None,
    recipient_email: str | None,
    recipient_is_direct: bool,
    recipient_phone: str | None,
    attested_wage: float | None,
    pw_wage: float | None,
    pw_level: str,
    wage_delta: float | None,
) -> dict[str, Any]:
    greeting = f"Hello {recipient_name}," if recipient_name else f"Hello {emp_name} Recruiting Team,"
    email_subject = f"Local U.S. Applicant - {lead_role} ({loc_label})"
    email_body = (
        f"{greeting}\n\n"
        f"I saw in public U.S. Department of Labor filings that {emp_name} filed for {lead_role} roles "
        f"in {loc_label} (listed at {_fmt_usd(attested_wage)}).\n\n"
        f"I am a local, U.S. work-authorized candidate and would like to apply directly for current or "
        f"upcoming openings on this team, with immediate start and no visa sponsorship or third-party recruiter fees.\n\n"
        f"Could you share the direct application link or connect me with the hiring manager? "
        f"My resume is attached.\n\n"
        f"Thank you,\n[Your Name]\n[Your Phone / LinkedIn]"
    )
    return {
        "employer_name": emp_name,
        "role_title": lead_role,
        "location_label": loc_label,
        "recipient_name": recipient_name,
        "recipient_title": recipient_title,
        "recipient_email": recipient_email,
        "recipient_email_is_direct": recipient_is_direct,
        "recipient_phone": recipient_phone,
        "attested_wage_usd": attested_wage,
        "prevailing_wage_usd": pw_wage,
        "pw_wage_level": pw_level,
        "wage_floor_delta_usd": wage_delta,
        "email_subject": email_subject,
        "email_body": email_body,
        "key_advantages": [
            "Local U.S. work-authorized applicant ready to start immediately.",
            "No USCIS filing fees, immigration attorney fees, or recruiter commissions.",
            "No H-1B lottery uncertainty or visa transfer wait times.",
        ],
    }


def _clean_search_tokens(*parts: str | None) -> str:
    tokens: list[str] = []
    seen: set[str] = set()
    for p in parts:
        if not p:
            continue
        norm = " ".join(p.lower().replace("\t", " ").replace("\n", " ").split())
        if norm and norm not in seen:
            seen.add(norm)
            tokens.append(norm)
    return " | ".join(tokens)


def export_cloudflare_bundle(
    snapshots_dir: Path,
    out_assets_dir: Path,
    frontend_dist_dir: Path | None = None,
    archive_path: Path | None = None,
) -> dict[str, Any]:
    """Export compiled frontend + fine-grained plain UTF-8 _data shards for sub-3ms Worker CPU."""
    snap_dir, meta = _resolve_active_snapshot(snapshots_dir)
    ver = str(meta["snapshot_version"])

    out_assets_dir.mkdir(parents=True, exist_ok=True)
    data_dir = out_assets_dir / "_data"
    if data_dir.exists():
        shutil.rmtree(data_dir)
    for sub in ("zcta", "dossiers", "emp_filings", "geo_shards", "state_employers", "state_pages", "filings_recent"):
        (data_dir / sub).mkdir(parents=True, exist_ok=True)

    # Copy Vite SPA dist into out_assets_dir if provided
    if frontend_dist_dir is not None and frontend_dist_dir.exists():
        for item in frontend_dist_dir.iterdir():
            dest = out_assets_dir / item.name
            if item.is_dir():
                if dest.exists():
                    shutil.rmtree(dest)
                shutil.copytree(item, dest)
            else:
                shutil.copy2(item, dest)

    con = duckdb.connect(":memory:")
    try:
        dim_emp = str(snap_dir / meta["files"]["dim_employer"]).replace("'", "''")
        lca_serv = str(snap_dir / meta["files"]["lca_serving"]).replace("'", "''")
        lca_all = str(snap_dir / meta["files"]["lca_all_statuses"]).replace("'", "''")
        dim_zcta = str(snap_dir / meta["files"]["dim_zcta"]).replace("'", "''")

        con.execute(f"CREATE TABLE dim_employer AS SELECT * FROM read_parquet('{dim_emp}')")
        con.execute(f"CREATE TABLE lca_serving AS SELECT * FROM read_parquet('{lca_serv}')")
        con.execute(f"CREATE TABLE lca_all_statuses AS SELECT * FROM read_parquet('{lca_all}')")
        con.execute(f"CREATE TABLE dim_zcta AS SELECT * FROM read_parquet('{dim_zcta}')")

        # 1. _data/meta.json
        public_meta = {k: v for k, v in meta.items() if k != "files"}
        _write_json_checked(data_dir / "meta.json", public_meta)

        # 2. _data/zcta/{00..99}.json (100 tiny plain JSON files, ~11 KB each)
        zcta_buckets: dict[str, dict[str, list[float]]] = defaultdict(dict)
        for z, lat, lon in con.execute("SELECT zip5, lat, lon FROM dim_zcta").fetchall():
            z_str = str(z)
            if len(z_str) >= 2:
                zcta_buckets[z_str[:2]][z_str] = [round(float(lat), 4), round(float(lon), 4)]
        for prefix2, bmap in zcta_buckets.items():
            _write_json_checked(data_dir / "zcta" / f"{prefix2}.json", bmap)

        # 3. _data/geo_index.json (plain JSON, ~550 KB, zero gunzip CPU)
        geo_items: list[dict[str, Any]] = []
        for st, cnt in con.execute(
            """
            SELECT worksite_state, COUNT(*) AS n
            FROM lca_serving
            WHERE direct_employer_score >= 70 AND worksite_state IS NOT NULL AND worksite_state != ''
            GROUP BY 1 ORDER BY 2 DESC
            """
        ).fetchall():
            geo_items.append(
                {
                    "kind": "STATE",
                    "value": st,
                    "label": st,
                    "state": st,
                    "search_key": st.lower(),
                    "certified_direct_filings": int(cnt),
                }
            )
        for zip5, city, st, cnt in con.execute(
            """
            SELECT zip5, MODE(worksite_city) AS city, MODE(worksite_state) AS st, COUNT(*) AS n
            FROM lca_serving
            WHERE direct_employer_score >= 70 AND zip5 IS NOT NULL AND LENGTH(zip5) = 5
            GROUP BY 1 ORDER BY 4 DESC LIMIT 5000
            """
        ).fetchall():
            lbl = f"{zip5} - {city}, {st}" if city else f"{zip5} - {st}"
            geo_items.append(
                {
                    "kind": "ZIP5",
                    "value": zip5,
                    "label": lbl,
                    "state": st or "",
                    "search_key": f"{zip5} {(city or '').lower()} {(st or '').lower()}",
                    "certified_direct_filings": int(cnt),
                }
            )
        for city, st, cnt in con.execute(
            """
            SELECT worksite_city, worksite_state, COUNT(*) AS n
            FROM lca_serving
            WHERE direct_employer_score >= 70 AND worksite_city IS NOT NULL AND worksite_city != ''
            GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 3000
            """
        ).fetchall():
            lbl = f"{city}, {st}"
            geo_items.append(
                {
                    "kind": "CITY",
                    "value": lbl,
                    "label": lbl,
                    "state": st or "",
                    "search_key": f"{city.lower()} {(st or '').lower()}",
                    "certified_direct_filings": int(cnt),
                }
            )
        _write_json_checked(data_dir / "geo_index.json", geo_items)

        # 4. Pre-aggregate per-employer breakdowns from lca_serving
        wl_by_emp: dict[str, list[tuple[str, int]]] = defaultdict(list)
        for eid, lvl, cnt in con.execute(
            "SELECT legal_entity_id, pw_wage_level, COUNT(*) AS n FROM lca_serving GROUP BY 1, 2 ORDER BY 1, 3 DESC"
        ).fetchall():
            wl_by_emp[eid].append((lvl, int(cnt)))

        roles_by_emp: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row in con.execute(
            """
            SELECT
                legal_entity_id, soc_code, MODE(soc_title), MODE(job_title),
                COUNT(*) AS n,
                COUNT(*) FILTER (WHERE is_external_or_transfer) AS ext_n,
                ROUND(MEDIAN(annual_offered_wage) FILTER (WHERE NOT wage_anomaly), 2),
                ROUND(MEDIAN(wage_floor_delta) FILTER (WHERE NOT wage_anomaly), 2)
            FROM lca_serving
            GROUP BY legal_entity_id, soc_code
            QUALIFY ROW_NUMBER() OVER (PARTITION BY legal_entity_id ORDER BY ext_n DESC, n DESC) <= 10
            """
        ).fetchall():
            roles_by_emp[row[0]].append(
                {
                    "soc_code": row[1],
                    "soc_title": row[2],
                    "sample_job_title": row[3],
                    "filing_count": int(row[4]),
                    "external_count": int(row[5]),
                    "median_offered_wage_usd": _clean_float(row[6], 2),
                    "median_wage_floor_delta_usd": _clean_float(row[7], 2),
                }
            )

        locs_by_emp: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row in con.execute(
            """
            SELECT
                legal_entity_id, MODE(worksite_address), worksite_city, worksite_state, zip5,
                COUNT(*) AS n,
                COUNT(*) FILTER (WHERE is_external_or_transfer) AS ext_n
            FROM lca_serving
            GROUP BY legal_entity_id, worksite_city, worksite_state, zip5
            QUALIFY ROW_NUMBER() OVER (PARTITION BY legal_entity_id ORDER BY ext_n DESC, n DESC) <= 10
            """
        ).fetchall():
            locs_by_emp[row[0]].append(
                {
                    "worksite_address": row[1],
                    "worksite_city": row[2],
                    "worksite_state": row[3],
                    "zip5": row[4],
                    "filing_count": int(row[5]),
                    "external_count": int(row[6]),
                }
            )

        recent_by_emp: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for r in con.execute(
            """
            SELECT
                case_number, case_status, visa_class, source_quarter,
                received_date::VARCHAR, decision_date::VARCHAR, begin_date::VARCHAR,
                job_title, soc_code, soc_title, legal_entity_id, employer_name,
                corporate_domain, poc_name, poc_title, poc_email, poc_email_is_direct, poc_phone,
                direct_employer_score, score_band,
                worksite_address, worksite_city, worksite_state, zip5,
                is_external_or_transfer, uses_60k_exemption, at_minimum_floor,
                intent_tier, pw_wage_level, annual_offered_wage,
                annual_prevailing_wage, wage_floor_delta, wage_anomaly
            FROM lca_serving
            QUALIFY ROW_NUMBER() OVER (
                PARTITION BY legal_entity_id
                ORDER BY is_external_or_transfer DESC, decision_date DESC
            ) <= 25
            """
        ).fetchall():
            recent_by_emp[r[10]].append(
                {
                    "case_number": r[0],
                    "case_status": r[1],
                    "visa_class": r[2],
                    "source_quarter": r[3],
                    "received_date": r[4],
                    "decision_date": r[5],
                    "begin_date": r[6],
                    "job_title": r[7],
                    "soc_code": r[8],
                    "soc_title": r[9],
                    "legal_entity_id": r[10],
                    "employer_name": r[11],
                    "corporate_domain": r[12],
                    "poc_name": r[13],
                    "poc_title": r[14],
                    "poc_email": r[15],
                    "poc_email_is_direct": bool(r[16]),
                    "poc_phone": r[17],
                    "direct_employer_score": int(r[18]),
                    "score_band": r[19],
                    "worksite_address": r[20],
                    "worksite_city": r[21],
                    "worksite_state": r[22],
                    "zip5": r[23],
                    "is_external_or_transfer": bool(r[24]),
                    "uses_60k_exemption": bool(r[25]),
                    "at_minimum_floor": bool(r[26]),
                    "intent_tier": r[27],
                    "pw_wage_level": r[28],
                    "annual_offered_wage": _clean_float(r[29], 2),
                    "annual_prevailing_wage": _clean_float(r[30], 2),
                    "wage_floor_delta": _clean_float(r[31], 2),
                    "wage_anomaly": bool(r[32]),
                }
            )

        # 5. Build 256 plain JSON dossier shards (_data/dossiers/{00..ff}.json) + compact _data/employers_search.tsv
        dossier_shards: dict[str, dict[str, Any]] = defaultdict(dict)
        emp_search_lines: list[str] = []
        emp_meta_map: dict[str, dict[str, Any]] = {}

        emp_rows = con.execute(
            """
            SELECT
                legal_entity_id, parent_group_id, display_name, corporate_domain,
                hq_address, hq_city, hq_state, hq_zip5,
                poc_name, poc_title, poc_email, poc_email_is_direct, poc_phone,
                primary_naics, direct_employer_score, score_band, watchlist_tags_json,
                score_factors_json, total_filings, certified_filings, withdrawn_or_denied_filings,
                certified_external_filings, trailing_90d_external_filings, trailing_12m_external_filings,
                secondary_entity_rate, h1b_dependent_rate, willful_violator_rate,
                exemption_60k_filings, bare_minimum_filings, bare_minimum_share,
                distinct_worksite_states, distinct_worksite_zips,
                level_1_count, level_2_count, level_1_2_share,
                median_offered_wage_usd, median_prevailing_wage_usd, median_wage_floor_delta_usd,
                latest_decision_date::VARCHAR,
                uscis_initial_approvals, uscis_initial_denials,
                uscis_continuing_approvals, uscis_continuing_denials, uscis_approval_rate,
                is_watchlist
            FROM dim_employer
            ORDER BY trailing_12m_external_filings DESC, certified_filings DESC
            """
        ).fetchall()

        for emp in emp_rows:
            eid = emp[0]
            watchlist_tags = json.loads(emp[16]) if emp[16] else []
            score_factors = json.loads(emp[17]) if emp[17] else []
            wl_list = wl_by_emp.get(eid, [])
            wl_total = sum(c for _, c in wl_list) or 1
            wage_levels = [
                {"level": lvl, "count": cnt, "pct": round(100.0 * cnt / wl_total, 2)}
                for lvl, cnt in wl_list
            ]
            top_roles = roles_by_emp.get(eid, [])
            top_locs = locs_by_emp.get(eid, [])
            recent_filings = recent_by_emp.get(eid, [])

            sample_titles = [r["sample_job_title"] for r in top_roles[:3] if r.get("sample_job_title")]
            sample_cities = [
                f"{l['worksite_city']}, {l['worksite_state']}"
                for l in top_locs[:3]
                if l.get("worksite_city") and l.get("worksite_state")
            ]

            summary_item = {
                "legal_entity_id": eid,
                "parent_group_id": emp[1],
                "display_name": emp[2],
                "corporate_domain": emp[3],
                "hq_address": emp[4],
                "hq_city": emp[5],
                "hq_state": emp[6],
                "hq_zip5": emp[7],
                "poc_name": emp[8],
                "poc_title": emp[9],
                "poc_email": emp[10],
                "poc_email_is_direct": bool(emp[11]),
                "poc_phone": emp[12],
                "primary_naics": emp[13],
                "direct_employer_score": int(emp[14]),
                "score_band": emp[15],
                "watchlist_tags": watchlist_tags,
                "matched_filings": int(emp[19]),
                "matched_external_filings": int(emp[21]),
                "trailing_90d_external_filings": int(emp[22]),
                "trailing_12m_external_filings": int(emp[23]),
                "distinct_worksite_states": int(emp[30]),
                "level_1_2_share": float(emp[34] or 0.0),
                "bare_minimum_share": float(emp[29] or 0.0),
                "exemption_60k_filings": int(emp[27] or 0),
                "median_offered_wage_usd": _clean_float(emp[35], 2),
                "median_prevailing_wage_usd": _clean_float(emp[36], 2),
                "median_wage_floor_delta_usd": _clean_float(emp[37], 2),
                "latest_decision_date": emp[38],
                "sample_job_titles": sample_titles,
                "sample_worksite_cities": sample_cities,
                "_is_watchlist": bool(emp[44]),
                "_l12_count": int(emp[32] or 0) + int(emp[33] or 0),
                "_bare_min_count": int(emp[28] or 0),
                "_wage_levels": [lvl for lvl, _ in wl_list],
            }
            emp_meta_map[eid] = summary_item

            search_tokens = _clean_search_tokens(
                emp[2],
                emp[3],
                emp[5],
                emp[6],
                *[r.get("sample_job_title") for r in top_roles[:5]],
                *[r.get("soc_title") for r in top_roles[:4]],
                *[r.get("soc_code") for r in top_roles[:5]],
                *[l.get("worksite_city") for l in top_locs[:4]],
            )
            med_w = _clean_float(emp[35], 2)
            med_d = _clean_float(emp[37], 2)
            emp_search_lines.append(
                "\t".join(
                    [
                        search_tokens,
                        eid,
                        str(int(emp[14])),
                        str(int(emp[19])),
                        str(int(emp[21])),
                        "1" if emp[11] else "0",
                        "1" if emp[44] else "0",
                        str(int(emp[32] or 0) + int(emp[33] or 0)),
                        str(int(emp[28] or 0)),
                        str(int(emp[27] or 0)),
                        "" if med_w is None else str(med_w),
                        "" if med_d is None else str(med_d),
                        ",".join(lvl for lvl, _ in wl_list),
                    ]
                )
            )

            uscis_obj = None
            if emp[39] is not None:
                uscis_obj = {
                    "initial_approvals": int(emp[39]),
                    "initial_denials": int(emp[40] or 0),
                    "continuing_approvals": int(emp[41] or 0),
                    "continuing_denials": int(emp[42] or 0),
                    "approval_rate": _clean_float(emp[43], 4),
                }

            lead_role = (
                top_roles[0]["sample_job_title"]
                if top_roles and top_roles[0].get("sample_job_title")
                else "Specialty Occupation"
            )
            lead_city = top_locs[0]["worksite_city"] if top_locs else emp[5]
            lead_state = top_locs[0]["worksite_state"] if top_locs else emp[6]
            lead_zip = top_locs[0]["zip5"] if top_locs else emp[7]
            loc_parts = [p for p in (lead_city, lead_state, lead_zip) if p]
            loc_label = ", ".join(loc_parts) if loc_parts else "United States"

            lead_filing = recent_filings[0] if recent_filings else None
            attested_wage = lead_filing["annual_offered_wage"] if lead_filing else _clean_float(emp[35], 2)
            pw_wage = lead_filing["annual_prevailing_wage"] if lead_filing else _clean_float(emp[36], 2)
            pw_level = lead_filing["pw_wage_level"] if lead_filing else "UNSPECIFIED"
            wage_delta = lead_filing["wage_floor_delta"] if lead_filing else _clean_float(emp[37], 2)

            dossier = {
                "snapshot_version": ver,
                "legal_entity_id": eid,
                "parent_group_id": emp[1],
                "display_name": emp[2],
                "corporate_domain": emp[3],
                "hq_address": emp[4],
                "hq_city": emp[5],
                "hq_state": emp[6],
                "hq_zip5": emp[7],
                "poc_name": emp[8],
                "poc_title": emp[9],
                "poc_email": emp[10],
                "poc_email_is_direct": bool(emp[11]),
                "poc_phone": emp[12],
                "primary_naics": emp[13],
                "direct_employer_score": int(emp[14]),
                "score_band": emp[15],
                "watchlist_tags": watchlist_tags,
                "score_factors": score_factors,
                "total_filings": int(emp[18]),
                "certified_filings": int(emp[19]),
                "withdrawn_or_denied_filings": int(emp[20]),
                "certified_external_filings": int(emp[21]),
                "trailing_90d_external_filings": int(emp[22]),
                "trailing_12m_external_filings": int(emp[23]),
                "secondary_entity_rate": float(emp[24] or 0.0),
                "h1b_dependent_rate": float(emp[25] or 0.0),
                "willful_violator_rate": float(emp[26] or 0.0),
                "exemption_60k_filings": int(emp[27] or 0),
                "bare_minimum_filings": int(emp[28] or 0),
                "bare_minimum_share": float(emp[29] or 0.0),
                "distinct_worksite_states": int(emp[30]),
                "distinct_worksite_zips": int(emp[31]),
                "level_1_2_share": float(emp[34] or 0.0),
                "median_offered_wage_usd": _clean_float(emp[35], 2),
                "median_prevailing_wage_usd": _clean_float(emp[36], 2),
                "median_wage_floor_delta_usd": _clean_float(emp[37], 2),
                "latest_decision_date": emp[38],
                "uscis_crosscheck": uscis_obj,
                "careers_links": build_careers_links(
                    display_name=emp[2],
                    corporate_domain=emp[3],
                    job_title=lead_role,
                    city=lead_city,
                ),
                "local_talent_brief": _build_local_talent_brief(
                    emp_name=emp[2],
                    lead_role=lead_role,
                    loc_label=loc_label,
                    recipient_name=emp[8],
                    recipient_title=emp[9],
                    recipient_email=emp[10],
                    recipient_is_direct=bool(emp[11]),
                    recipient_phone=emp[12],
                    attested_wage=attested_wage,
                    pw_wage=pw_wage,
                    pw_level=pw_level,
                    wage_delta=wage_delta,
                ),
                "wage_level_breakdown": wage_levels,
                "top_roles": top_roles,
                "top_locations": top_locs,
                "recent_filings": recent_filings,
            }
            bucket2 = eid[:2].lower() if len(eid) >= 2 else "00"
            dossier_shards[bucket2][eid] = dossier

        _write_text_checked(data_dir / "employers_search.tsv", "\n".join(emp_search_lines) + "\n")
        for bucket2, bucket_map in dossier_shards.items():
            _write_json_checked(data_dir / "dossiers" / f"{bucket2}.json", bucket_map)

        # 6. Pre-aggregate per-state employer rollups (_data/state_employers/{STATE}.jsonl)
        state_emp_lines: dict[str, list[str]] = defaultdict(list)
        for row in con.execute(
            """
            SELECT
                f.worksite_state,
                f.legal_entity_id,
                COUNT(*) AS matched_filings,
                COUNT(*) FILTER (WHERE f.is_external_or_transfer) AS matched_external_filings,
                COUNT(*) FILTER (WHERE f.pw_wage_level IN ('I', 'II')) AS local_l12_count,
                COUNT(*) FILTER (WHERE f.at_minimum_floor) AS local_floor_count,
                COUNT(*) FILTER (WHERE f.uses_60k_exemption) AS local_60k_count,
                BOOL_OR(f.poc_email_is_direct) AS local_has_direct_email,
                ROUND(AVG(CASE WHEN f.pw_wage_level IN ('I', 'II') THEN 1.0 ELSE 0.0 END), 4) AS local_l12_share,
                ROUND(AVG(CASE WHEN f.at_minimum_floor THEN 1.0 ELSE 0.0 END), 4) AS local_floor_share,
                ROUND(MEDIAN(f.annual_offered_wage) FILTER (WHERE NOT f.wage_anomaly), 2) AS local_med_wage,
                ROUND(MEDIAN(f.annual_prevailing_wage) FILTER (WHERE NOT f.wage_anomaly), 2) AS local_med_pw,
                ROUND(MEDIAN(f.wage_floor_delta) FILTER (WHERE NOT f.wage_anomaly), 2) AS local_med_delta,
                MAX(f.decision_date)::VARCHAR AS local_latest_date,
                LIST(DISTINCT f.job_title)[1:5] AS sample_titles,
                LIST(DISTINCT f.soc_code)[1:6] AS sample_socs,
                LIST(DISTINCT f.soc_title)[1:5] AS sample_soc_titles,
                LIST(DISTINCT f.worksite_city)[1:5] AS sample_cities,
                LIST(DISTINCT f.pw_wage_level) AS wage_levels
            FROM lca_serving f
            WHERE f.worksite_state IS NOT NULL AND LENGTH(TRIM(f.worksite_state)) = 2
            GROUP BY f.worksite_state, f.legal_entity_id
            ORDER BY f.worksite_state, matched_external_filings DESC, matched_filings DESC
            """
        ).fetchall():
            st = str(row[0]).strip().upper()
            eid = str(row[1])
            base = emp_meta_map.get(eid)
            if not base:
                continue
            titles = [t for t in (row[14] or []) if t]
            socs = [s for s in (row[15] or []) if s]
            soc_titles = [s for s in (row[16] or []) if s]
            cities = [c for c in (row[17] or []) if c]
            wlvls = [w for w in (row[18] or []) if w]
            st_item = {
                **base,
                "matched_filings": int(row[2]),
                "matched_external_filings": int(row[3]),
                "level_1_2_share": float(row[8] or 0.0),
                "bare_minimum_share": float(row[9] or 0.0),
                "median_offered_wage_usd": _clean_float(row[10], 2),
                "median_prevailing_wage_usd": _clean_float(row[11], 2),
                "median_wage_floor_delta_usd": _clean_float(row[12], 2),
                "latest_decision_date": row[13],
                "sample_job_titles": titles[:2],
                "sample_worksite_cities": [f"{c}, {st}" for c in cities[:2]],
                "_l12_count": int(row[4]),
                "_bare_min_count": int(row[5]),
                "_local_60k_count": int(row[6]),
                "_local_has_direct_email": bool(row[7]),
                "_wage_levels": wlvls,
            }
            tokens = _clean_search_tokens(
                base["display_name"],
                base["corporate_domain"],
                *titles,
                *socs,
                *soc_titles,
                *cities,
            )
            state_emp_lines[st].append(f"{tokens}\t{json.dumps(st_item, separators=(',', ':'))}")

        for st, lines in state_emp_lines.items():
            _write_text_checked(data_dir / "state_employers" / f"{st}.jsonl", "\n".join(lines) + "\n")

        # 7. Stream all filings into:
        #    (a) emp_filings/{00..ff}.jsonl (for fast geo-scoped dossiers & employer_id ledger)
        #    (b) geo_shards/{shard_id}.jsonl (<= 2,500 rows/shard partitioned by state+zip3)
        #    (c) state_pages/{STATE}_{page}.jsonl (1,000 rows/page newest-first)
        #    (d) filings_recent/{0..19}.jsonl (top 20,000 newest filings nationwide)
        emp_filings_by_id: dict[str, list[list[Any]]] = defaultdict(list)
        filings_by_state_zip3: dict[tuple[str, str], list[list[Any]]] = defaultdict(list)
        filings_by_state: dict[str, list[list[Any]]] = defaultdict(list)
        recent_all: list[list[Any]] = []

        all_filings_cur = con.execute(
            """
            SELECT
                a.case_number,
                a.case_status,
                a.visa_class,
                a.source_quarter,
                a.received_date::VARCHAR,
                a.decision_date::VARCHAR,
                a.begin_date::VARCHAR,
                a.job_title,
                a.soc_code,
                a.soc_title,
                a.legal_entity_id,
                a.employer_name,
                a.corporate_domain,
                a.poc_name,
                a.poc_title,
                a.poc_email,
                a.poc_email_is_direct,
                a.poc_phone,
                a.direct_employer_score,
                a.score_band,
                a.worksite_address,
                a.worksite_city,
                a.worksite_state,
                a.zip5,
                a.is_external_or_transfer,
                a.uses_60k_exemption,
                a.at_minimum_floor,
                COALESCE(s.intent_tier, a.intent_tier) AS intent_tier,
                a.pw_wage_level,
                a.annual_offered_wage,
                a.annual_prevailing_wage,
                a.wage_floor_delta,
                a.wage_anomaly,
                a.worksite_lat,
                a.worksite_lon,
                a.is_watchlist,
                e.trailing_12m_external_filings,
                e.exemption_60k_filings
            FROM lca_all_statuses a
            LEFT JOIN lca_serving s ON a.case_number = s.case_number
            JOIN dim_employer e ON a.legal_entity_id = e.legal_entity_id
            ORDER BY a.decision_date DESC NULLS LAST, a.case_number
            """
        )

        max_recent = RECENT_FILINGS_PAGES * STATE_PAGE_SIZE
        for r in all_filings_cur.fetchall():
            tup = [
                r[0],
                r[1],
                r[2],
                r[3],
                r[4],
                r[5],
                r[6],
                r[7],
                r[8],
                r[9],
                r[10],
                r[11],
                r[12],
                r[13],
                r[14],
                r[15],
                1 if r[16] else 0,
                r[17],
                int(r[18]),
                r[19],
                r[20],
                r[21],
                r[22],
                r[23],
                1 if r[24] else 0,
                1 if r[25] else 0,
                1 if r[26] else 0,
                r[27],
                r[28],
                _clean_float(r[29], 2),
                _clean_float(r[30], 2),
                _clean_float(r[31], 2),
                1 if r[32] else 0,
                _clean_float(r[33], 4),
                _clean_float(r[34], 4),
                1 if r[35] else 0,
                int(r[36] or 0),
                int(r[37] or 0),
            ]
            eid = str(r[10])
            emp_filings_by_id[eid].append(tup)
            st_raw = (r[22] or "").strip().upper()
            st_key = st_raw if (len(st_raw) == 2 and st_raw.isalpha()) else "_OTHER"
            z3 = str(r[23])[:3] if (r[23] and len(str(r[23])) >= 3) else "000"
            filings_by_state_zip3[(st_key, z3)].append(tup)
            filings_by_state[st_key].append(tup)
            if len(recent_all) < max_recent:
                recent_all.append(tup)

        # (a) Write 256 _data/emp_filings/{00..ff}.jsonl shards
        emp_filings_buckets: dict[str, list[str]] = defaultdict(list)
        for eid, flist in emp_filings_by_id.items():
            b2 = eid[:2].lower() if len(eid) >= 2 else "00"
            emp_filings_buckets[b2].append(f"{eid}\t{json.dumps(flist, separators=(',', ':'))}")
        for b2, lines in emp_filings_buckets.items():
            _write_text_checked(data_dir / "emp_filings" / f"{b2}.jsonl", "\n".join(lines) + "\n")

        # (b) Pack (state, zip3) groups into <= 2,500-row _data/geo_shards/{shard_id}.jsonl files
        geo_shards_meta: dict[str, dict[str, Any]] = {}
        zip3_to_shards: dict[str, list[str]] = defaultdict(list)
        keys_by_state: dict[str, list[str]] = defaultdict(list)
        for st_key, z3 in sorted(filings_by_state_zip3.keys()):
            keys_by_state[st_key].append(z3)

        def flush_geo_shard(st_key: str, idx: int, rows_buf: list[list[Any]], z3s_buf: set[str]) -> None:
            shard_id = f"{st_key}_{idx:02d}"
            text = "\n".join(json.dumps(row, separators=(",", ":")) for row in rows_buf) + "\n"
            _write_text_checked(data_dir / "geo_shards" / f"{shard_id}.jsonl", text)
            lats = [row[33] for row in rows_buf if row[33] is not None]
            lons = [row[34] for row in rows_buf if row[34] is not None]
            geo_shards_meta[shard_id] = {
                "state": st_key,
                "count": len(rows_buf),
                "min_lat": min(lats) if lats else None,
                "max_lat": max(lats) if lats else None,
                "min_lon": min(lons) if lons else None,
                "max_lon": max(lons) if lons else None,
            }
            for z3_val in z3s_buf:
                if shard_id not in zip3_to_shards[z3_val]:
                    zip3_to_shards[z3_val].append(shard_id)

        for st_key, z3_list in sorted(keys_by_state.items()):
            shard_idx = 0
            cur_rows: list[list[Any]] = []
            cur_z3s: set[str] = set()
            for z3 in z3_list:
                group_rows = filings_by_state_zip3[(st_key, z3)]
                if len(group_rows) > GEO_SHARD_MAX_ROWS:
                    if cur_rows:
                        flush_geo_shard(st_key, shard_idx, cur_rows, cur_z3s)
                        shard_idx += 1
                        cur_rows = []
                        cur_z3s = set()
                    for off in range(0, len(group_rows), GEO_SHARD_MAX_ROWS):
                        flush_geo_shard(st_key, shard_idx, group_rows[off : off + GEO_SHARD_MAX_ROWS], {z3})
                        shard_idx += 1
                    continue
                if cur_rows and len(cur_rows) + len(group_rows) > GEO_SHARD_MAX_ROWS:
                    flush_geo_shard(st_key, shard_idx, cur_rows, cur_z3s)
                    shard_idx += 1
                    cur_rows = []
                    cur_z3s = set()
                cur_rows.extend(group_rows)
                cur_z3s.add(z3)
            if cur_rows:
                flush_geo_shard(st_key, shard_idx, cur_rows, cur_z3s)

        _write_json_checked(
            data_dir / "geo_shards_manifest.json",
            {"shards": geo_shards_meta, "zip3_to_shards": dict(zip3_to_shards)},
        )

        # (c) Write 1,000-row _data/state_pages/{STATE}_{page}.jsonl + manifest
        state_pages_manifest: dict[str, int] = {}
        for st_key, rows_list in sorted(filings_by_state.items()):
            pages = 0
            for off in range(0, len(rows_list), STATE_PAGE_SIZE):
                chunk = rows_list[off : off + STATE_PAGE_SIZE]
                text = "\n".join(json.dumps(row, separators=(",", ":")) for row in chunk) + "\n"
                _write_text_checked(data_dir / "state_pages" / f"{st_key}_{pages}.jsonl", text)
                pages += 1
            state_pages_manifest[st_key] = pages
        _write_json_checked(data_dir / "state_pages_manifest.json", state_pages_manifest)

        # (d) Write top 20,000 newest filings nationwide in 20 x 1,000-row chunks
        for page_idx in range(0, RECENT_FILINGS_PAGES):
            off = page_idx * STATE_PAGE_SIZE
            chunk = recent_all[off : off + STATE_PAGE_SIZE]
            if not chunk:
                break
            text = "\n".join(json.dumps(row, separators=(",", ":")) for row in chunk) + "\n"
            _write_text_checked(data_dir / "filings_recent" / f"{page_idx}.jsonl", text)
    finally:
        con.close()

    archive_mb = None
    if archive_path is not None:
        archive_path.parent.mkdir(parents=True, exist_ok=True)
        with tarfile.open(archive_path, "w:gz") as tar:
            tar.add(data_dir, arcname="_data")
        archive_mb = round(archive_path.stat().st_size / (1024 * 1024), 2)

    all_files = [p for p in out_assets_dir.rglob("*") if p.is_file()]
    max_file = max(all_files, key=lambda p: p.stat().st_size)
    return {
        "snapshot_version": ver,
        "out_assets_dir": str(out_assets_dir),
        "total_asset_files": len(all_files),
        "dossier_shards": len(dossier_shards),
        "geo_shards": len(geo_shards_meta),
        "state_shards": len(filings_by_state),
        "largest_file": max_file.name,
        "largest_file_mb": round(max_file.stat().st_size / (1024 * 1024), 2),
        "archive_path": str(archive_path) if archive_path else None,
        "archive_mb": archive_mb,
    }


def iter_d1_employer_statements(
    snapshots_dir: Path,
    start_offset: int = 0,
    max_statement_bytes: int = MAX_D1_STATEMENT_BYTES,
) -> Iterator[tuple[int, int, str]]:
    """Yield (next_offset, row_count, sql) multi-row INSERT OR REPLACE batches for dim_employer."""
    snap_dir, meta = _resolve_active_snapshot(snapshots_dir)
    con = duckdb.connect(":memory:")
    try:
        dim_emp = str(snap_dir / meta["files"]["dim_employer"]).replace("'", "''")
        lca_serv = str(snap_dir / meta["files"]["lca_serving"]).replace("'", "''")
        rows = con.execute(
            f"""
            WITH emp_samples AS (
                SELECT
                    legal_entity_id,
                    LIST(DISTINCT job_title)[1:3] AS sample_titles,
                    LIST(DISTINCT (worksite_city || ', ' || worksite_state))[1:3] AS sample_cities
                FROM read_parquet('{lca_serv}')
                GROUP BY legal_entity_id
            )
            SELECT
                ROW_NUMBER() OVER (ORDER BY e.trailing_12m_external_filings DESC, e.certified_filings DESC) AS rid,
                e.legal_entity_id, e.parent_group_id, e.display_name, e.corporate_domain,
                e.hq_address, e.hq_city, e.hq_state, e.hq_zip5,
                e.poc_name, e.poc_title, e.poc_email, e.poc_email_is_direct, e.poc_phone,
                e.primary_naics, e.direct_employer_score, e.score_band, e.watchlist_tags_json,
                e.certified_filings, e.certified_external_filings,
                e.trailing_90d_external_filings, e.trailing_12m_external_filings,
                e.distinct_worksite_states, e.level_1_count, e.level_2_count, e.level_1_2_share,
                e.bare_minimum_filings, e.bare_minimum_share, e.exemption_60k_filings,
                e.median_offered_wage_usd, e.median_prevailing_wage_usd, e.median_wage_floor_delta_usd,
                e.latest_decision_date::VARCHAR, e.is_watchlist,
                s.sample_titles, s.sample_cities
            FROM read_parquet('{dim_emp}') e
            LEFT JOIN emp_samples s ON e.legal_entity_id = s.legal_entity_id
            ORDER BY rid
            OFFSET {int(start_offset)}
            """
        ).fetchall()
    finally:
        con.close()

    prefix = (
        "INSERT OR REPLACE INTO dim_employer ("
        "id,legal_entity_id,direct_employer_score,certified_filings,certified_external_filings,"
        "trailing_90d_external_filings,trailing_12m_external_filings,poc_email_is_direct,is_watchlist,"
        "level_1_count,level_2_count,bare_minimum_filings,exemption_60k_filings,"
        "median_offered_wage_usd,median_prevailing_wage_usd,median_wage_floor_delta_usd,summary_json"
        ") VALUES "
    )

    chunk: list[str] = []
    chunk_bytes = len(prefix)
    cur_offset = start_offset

    for r in rows:
        summary = {
            "legal_entity_id": r[1],
            "parent_group_id": r[2],
            "display_name": r[3],
            "corporate_domain": r[4],
            "hq_address": r[5],
            "hq_city": r[6],
            "hq_state": r[7],
            "hq_zip5": r[8],
            "poc_name": r[9],
            "poc_title": r[10],
            "poc_email": r[11],
            "poc_email_is_direct": bool(r[12]),
            "poc_phone": r[13],
            "primary_naics": r[14],
            "direct_employer_score": int(r[15]),
            "score_band": r[16],
            "watchlist_tags": json.loads(r[17]) if r[17] else [],
            "matched_filings": int(r[18]),
            "matched_external_filings": int(r[19]),
            "trailing_90d_external_filings": int(r[20]),
            "trailing_12m_external_filings": int(r[21]),
            "distinct_worksite_states": int(r[22]),
            "level_1_2_share": float(r[25] or 0.0),
            "bare_minimum_share": float(r[27] or 0.0),
            "exemption_60k_filings": int(r[28] or 0),
            "median_offered_wage_usd": _clean_float(r[29], 2),
            "median_prevailing_wage_usd": _clean_float(r[30], 2),
            "median_wage_floor_delta_usd": _clean_float(r[31], 2),
            "latest_decision_date": r[32],
            "sample_job_titles": [t for t in (r[34] or []) if t],
            "sample_worksite_cities": [c for c in (r[35] or []) if c],
        }
        tuple_sql = (
            "("
            + ",".join(
                [
                    _sql_lit(int(r[0])),
                    _sql_lit(r[1]),
                    _sql_lit(int(r[15])),
                    _sql_lit(int(r[18])),
                    _sql_lit(int(r[19])),
                    _sql_lit(int(r[20])),
                    _sql_lit(int(r[21])),
                    _sql_lit(bool(r[12])),
                    _sql_lit(bool(r[33])),
                    _sql_lit(int(r[23] or 0)),
                    _sql_lit(int(r[24] or 0)),
                    _sql_lit(int(r[26] or 0)),
                    _sql_lit(int(r[28] or 0)),
                    _sql_lit(_clean_float(r[29], 2)),
                    _sql_lit(_clean_float(r[30], 2)),
                    _sql_lit(_clean_float(r[31], 2)),
                    _sql_lit(json.dumps(summary, separators=(",", ":"))),
                ]
            )
            + ")"
        )
        t_bytes = len(tuple_sql.encode("utf-8")) + 1
        if chunk and (chunk_bytes + t_bytes > max_statement_bytes or len(chunk) >= 100):
            yield cur_offset, len(chunk), prefix + ",".join(chunk) + ";"
            chunk = []
            chunk_bytes = len(prefix)
        chunk.append(tuple_sql)
        chunk_bytes += t_bytes
        cur_offset += 1

    if chunk:
        yield cur_offset, len(chunk), prefix + ",".join(chunk) + ";"


def iter_d1_filing_statements(
    snapshots_dir: Path,
    start_offset: int = 0,
    max_statement_bytes: int = MAX_D1_STATEMENT_BYTES,
) -> Iterator[tuple[int, int, str]]:
    """Yield (next_offset, row_count, sql) priority-ordered batches for unified lca_filings."""
    snap_dir, meta = _resolve_active_snapshot(snapshots_dir)
    con = duckdb.connect(":memory:")
    try:
        lca_serv = str(snap_dir / meta["files"]["lca_serving"]).replace("'", "''")
        lca_all = str(snap_dir / meta["files"]["lca_all_statuses"]).replace("'", "''")
        rows = con.execute(
            f"""
            WITH merged AS (
                SELECT
                    a.case_number, a.case_status, a.visa_class, a.source_quarter,
                    a.received_date::VARCHAR AS received_date,
                    a.decision_date::VARCHAR AS decision_date,
                    a.begin_date::VARCHAR AS begin_date,
                    a.job_title, a.soc_code, a.soc_title,
                    a.legal_entity_id, a.employer_name, a.corporate_domain,
                    a.poc_name, a.poc_title, a.poc_email, a.poc_email_is_direct, a.poc_phone,
                    a.direct_employer_score, a.score_band,
                    a.worksite_address, a.worksite_city, a.worksite_state, a.zip5,
                    a.worksite_lat, a.worksite_lon, a.is_watchlist,
                    a.is_external_or_transfer, a.uses_60k_exemption, a.at_minimum_floor,
                    COALESCE(s.intent_tier, a.intent_tier) AS intent_tier,
                    a.pw_wage_level, a.annual_offered_wage, a.annual_prevailing_wage,
                    a.wage_floor_delta, a.wage_anomaly,
                    CASE
                        WHEN a.case_status = 'CERTIFIED' AND a.is_external_or_transfer AND a.direct_employer_score >= 70 THEN 1
                        WHEN a.case_status = 'CERTIFIED' THEN 2
                        ELSE 3
                    END AS priority_tier
                FROM read_parquet('{lca_all}') a
                LEFT JOIN read_parquet('{lca_serv}') s ON a.case_number = s.case_number
            )
            SELECT
                ROW_NUMBER() OVER (ORDER BY priority_tier ASC, decision_date DESC NULLS LAST, case_number ASC) AS rid,
                *
            FROM merged
            ORDER BY rid
            OFFSET {int(start_offset)}
            """
        ).fetchall()
    finally:
        con.close()

    prefix = (
        "INSERT OR REPLACE INTO lca_filings ("
        "id,case_number,legal_entity_id,case_status,worksite_state,zip5,worksite_lat,worksite_lon,"
        "direct_employer_score,is_external_or_transfer,poc_email_is_direct,is_watchlist,"
        "uses_60k_exemption,at_minimum_floor,pw_wage_level,annual_offered_wage,"
        "annual_prevailing_wage,wage_floor_delta,wage_anomaly,decision_date,soc_code,search_text,payload_json"
        ") VALUES "
    )

    chunk: list[str] = []
    chunk_bytes = len(prefix)
    cur_offset = start_offset

    for r in rows:
        item = {
            "case_number": r[1],
            "case_status": r[2],
            "visa_class": r[3],
            "source_quarter": r[4],
            "received_date": r[5],
            "decision_date": r[6],
            "begin_date": r[7],
            "job_title": r[8],
            "soc_code": r[9],
            "soc_title": r[10],
            "legal_entity_id": r[11],
            "employer_name": r[12],
            "corporate_domain": r[13],
            "poc_name": r[14],
            "poc_title": r[15],
            "poc_email": r[16],
            "poc_email_is_direct": bool(r[17]),
            "poc_phone": r[18],
            "direct_employer_score": int(r[19]),
            "score_band": r[20],
            "worksite_address": r[21],
            "worksite_city": r[22],
            "worksite_state": r[23],
            "zip5": r[24],
            "is_external_or_transfer": bool(r[28]),
            "uses_60k_exemption": bool(r[29]),
            "at_minimum_floor": bool(r[30]),
            "intent_tier": r[31],
            "pw_wage_level": r[32],
            "annual_offered_wage": _clean_float(r[33], 2),
            "annual_prevailing_wage": _clean_float(r[34], 2),
            "wage_floor_delta": _clean_float(r[35], 2),
            "wage_anomaly": bool(r[36]),
        }
        search_text = " ".join(p.lower() for p in (r[12], r[13], r[8], r[10], r[22]) if p)
        tuple_sql = (
            "("
            + ",".join(
                [
                    _sql_lit(int(r[0])),
                    _sql_lit(r[1]),
                    _sql_lit(r[11]),
                    _sql_lit(r[2]),
                    _sql_lit(r[23]),
                    _sql_lit(r[24]),
                    _sql_lit(_clean_float(r[25], 4)),
                    _sql_lit(_clean_float(r[26], 4)),
                    _sql_lit(int(r[19])),
                    _sql_lit(bool(r[28])),
                    _sql_lit(bool(r[17])),
                    _sql_lit(bool(r[27])),
                    _sql_lit(bool(r[29])),
                    _sql_lit(bool(r[30])),
                    _sql_lit(r[32]),
                    _sql_lit(_clean_float(r[33], 2)),
                    _sql_lit(_clean_float(r[34], 2)),
                    _sql_lit(_clean_float(r[35], 2)),
                    _sql_lit(bool(r[36])),
                    _sql_lit(r[6]),
                    _sql_lit(r[9]),
                    _sql_lit(search_text),
                    _sql_lit(json.dumps(item, separators=(",", ":"))),
                ]
            )
            + ")"
        )
        t_bytes = len(tuple_sql.encode("utf-8")) + 1
        if chunk and (chunk_bytes + t_bytes > max_statement_bytes or len(chunk) >= 80):
            yield cur_offset, len(chunk), prefix + ",".join(chunk) + ";"
            chunk = []
            chunk_bytes = len(prefix)
        chunk.append(tuple_sql)
        chunk_bytes += t_bytes
        cur_offset += 1

    if chunk:
        yield cur_offset, len(chunk), prefix + ",".join(chunk) + ";"


def find_d1_database_id(account_id: str, database_name: str, api_token: str) -> str | None:
    """Look up an existing D1 database UUID by name without creating one."""
    base_url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database"
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }
    req = urllib.request.Request(f"{base_url}?name={database_name}", method="GET", headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    for db in data.get("result") or []:
        if db.get("name") == database_name and db.get("uuid"):
            return str(db["uuid"])
    return None


def resolve_or_create_d1_database(account_id: str, database_name: str, api_token: str) -> str:
    """Resolve an existing D1 database UUID by name, or create it automatically."""
    existing = find_d1_database_id(account_id, database_name, api_token)
    if existing:
        return existing

    base_url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database"
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }
    create_body = json.dumps({"name": database_name, "primary_location_hint": "wnam"}).encode("utf-8")
    create_req = urllib.request.Request(base_url, data=create_body, method="POST", headers=headers)
    with urllib.request.urlopen(create_req, timeout=30) as resp:
        created = json.loads(resp.read().decode("utf-8"))
    if not created.get("success") or not (created.get("result") or {}).get("uuid"):
        raise RuntimeError(f"Failed to create D1 database '{database_name}': {created.get('errors')}")
    return str(created["result"]["uuid"])


def get_today_d1_rows_written(account_id: str, api_token: str) -> int | None:
    """Return total account-wide D1 rows_written since 00:00:00 UTC today, or None if unavailable."""
    now = datetime.now(timezone.utc)
    since = now.replace(hour=0, minute=0, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")
    until = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}"
        f"/d1/insights/databases?since={since}&until={until}"
    )
    req = urllib.request.Request(
        url,
        method="GET",
        headers={
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        if not payload.get("success"):
            return None
        return sum(int(db.get("rows_written") or 0) for db in (payload.get("result") or []))
    except Exception:
        return None


def _d1_http_query(account_id: str, database_id: str, api_token: str, sql: str) -> dict[str, Any]:
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database/{database_id}/query"
    body = json.dumps({"sql": sql}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Cloudflare D1 HTTP {exc.code}: {err_body}") from exc
    if not payload.get("success"):
        raise RuntimeError(f"Cloudflare D1 query error: {payload.get('errors')}")
    return payload


def check_d1_upstream_status(
    account_id: str,
    database_id: str | None,
    api_token: str,
    remote_fp: dict[str, Any],
) -> dict[str, Any]:
    """Compare remote DOL HTTP HEAD fingerprint against live D1 sync_state and meta_snapshot (0 writes)."""
    if not database_id:
        return {"up_to_date": False, "reason": "database_not_found", **remote_fp}

    try:
        sync_res = _d1_http_query(
            account_id,
            database_id,
            api_token,
            "SELECT snapshot_version, employers_loaded, employers_total, manifest_json FROM sync_state WHERE id = 1;",
        )
        meta_res = _d1_http_query(
            account_id,
            database_id,
            api_token,
            "SELECT snapshot_version, payload_json FROM meta_snapshot WHERE id = 1;",
        )
    except Exception:
        return {"up_to_date": False, "reason": "tables_not_initialized", **remote_fp}

    sync_rows = (sync_res.get("result") or [{}])[0].get("results") or []
    meta_rows = (meta_res.get("result") or [{}])[0].get("results") or []
    if not sync_rows:
        return {"up_to_date": False, "reason": "sync_state_empty", **remote_fp}

    sync_row = sync_rows[0]
    meta_row = meta_rows[0] if meta_rows else {}
    emp_loaded = int(sync_row.get("employers_loaded") or 0)
    emp_total = int(sync_row.get("employers_total") or 0)
    emp_ready = emp_total > 0 and emp_loaded >= emp_total

    try:
        manifest_obj = json.loads(sync_row.get("manifest_json") or "{}")
    except Exception:
        manifest_obj = {}
    try:
        meta_obj = json.loads(meta_row.get("payload_json") or "{}")
    except Exception:
        meta_obj = {}

    d1_ver = sync_row.get("snapshot_version")
    d1_fp = manifest_obj.get("dol_fingerprint")
    d1_quarters = sorted(meta_obj.get("fiscal_quarters_loaded") or [])
    remote_quarters = sorted(remote_fp.get("quarters") or [])

    up_to_date = False
    reason = "new_dol_release_detected"
    if not emp_ready:
        reason = "employers_incomplete"
    elif d1_ver == remote_fp["snapshot_version"]:
        up_to_date = True
        reason = "snapshot_version_match"
    elif d1_fp and d1_fp == remote_fp["fingerprint"]:
        up_to_date = True
        reason = "dol_fingerprint_match"
    elif not d1_fp and d1_quarters and d1_quarters == remote_quarters:
        up_to_date = True
        reason = "quarters_bootstrap_match"

    return {
        "up_to_date": up_to_date,
        "reason": reason,
        "d1_snapshot_version": d1_ver,
        "employers_loaded": emp_loaded,
        "employers_total": emp_total,
        **remote_fp,
    }


def sync_d1_http(
    account_id: str,
    database_id: str,
    api_token: str,
    snapshots_dir: Path,
    max_writes: int = 88_000,
    include_filings: bool = False,
    dol_fingerprint: str | None = None,
    daily_account_cap: int = 90_000,
) -> dict[str, Any]:
    """Quota-safe resumable D1 sync monitoring real-time meta.rows_written and daily account cap."""
    _, meta = _resolve_active_snapshot(snapshots_dir)
    ver = str(meta["snapshot_version"])
    emp_total = int(meta["resolved_employer_count"])
    filings_total = int(meta["total_unique_filings"])
    now_iso = datetime.now(timezone.utc).isoformat()
    public_meta = {k: v for k, v in meta.items() if k != "files"}
    manifest_str = json.dumps({"dol_fingerprint": dol_fingerprint}, separators=(",", ":")) if dol_fingerprint else "{}"

    state_res = _d1_http_query(
        account_id,
        database_id,
        api_token,
        "SELECT snapshot_version, employers_loaded, filings_loaded, filings_complete FROM sync_state WHERE id = 1;",
    )
    rows = state_res["result"][0].get("results") or []
    same_version = bool(rows and rows[0]["snapshot_version"] == ver)
    if same_version:
        emp_loaded = int(rows[0]["employers_loaded"])
        filings_loaded = int(rows[0]["filings_loaded"])
        filings_complete = int(rows[0]["filings_complete"])
    else:
        emp_loaded = 0
        filings_loaded = 0
        filings_complete = 0

    target_done = (emp_loaded >= emp_total) and (not include_filings or filings_loaded >= filings_total)
    if same_version and target_done:
        return {
            "snapshot_version": ver,
            "rows_written_this_run": 0,
            "max_writes_budget": max_writes,
            "employers_loaded": emp_loaded,
            "employers_total": emp_total,
            "filings_loaded": filings_loaded,
            "filings_total": filings_total,
            "filings_complete": bool(filings_complete or not include_filings),
            "skipped_already_synced": True,
            "paused_daily_quota": False,
        }

    today_written = get_today_d1_rows_written(account_id, api_token)
    effective_budget = (
        max_writes if today_written is None else max(0, min(max_writes, daily_account_cap - today_written))
    )
    if effective_budget <= 0:
        return {
            "snapshot_version": ver,
            "rows_written_this_run": 0,
            "max_writes_budget": effective_budget,
            "already_written_today": today_written,
            "employers_loaded": emp_loaded,
            "employers_total": emp_total,
            "filings_loaded": filings_loaded,
            "filings_total": filings_total,
            "filings_complete": bool(filings_complete),
            "skipped_already_synced": False,
            "paused_daily_quota": True,
        }

    total_written = 0

    def run_sql(sql: str) -> int:
        nonlocal total_written
        res = _d1_http_query(account_id, database_id, api_token, sql)
        written = sum(int((r.get("meta") or {}).get("rows_written", 0)) for r in res.get("result", []))
        total_written += written
        return written

    def save_checkpoint() -> None:
        done_flag = 1 if (emp_loaded >= emp_total and (not include_filings or filings_loaded >= filings_total)) else 0
        run_sql(
            "INSERT OR REPLACE INTO sync_state ("
            "id, snapshot_version, employers_loaded, employers_total, "
            "filings_loaded, filings_total, filings_complete, manifest_json, updated_at"
            f") VALUES (1, {_sql_lit(ver)}, {emp_loaded}, {emp_total}, "
            f"{filings_loaded}, {filings_total}, {done_flag}, {_sql_lit(manifest_str)}, {_sql_lit(now_iso)});"
        )

    run_sql(
        "INSERT OR REPLACE INTO meta_snapshot (id, snapshot_version, payload_json, updated_at) "
        f"VALUES (1, {_sql_lit(ver)}, {_sql_lit(json.dumps(public_meta, separators=(',', ':')))}, {_sql_lit(now_iso)});"
    )

    if emp_loaded < emp_total and total_written < effective_budget:
        batches = 0
        for next_off, _, sql in iter_d1_employer_statements(snapshots_dir, start_offset=emp_loaded):
            if total_written >= effective_budget:
                break
            run_sql(sql)
            emp_loaded = next_off
            batches += 1
            if batches % 20 == 0:
                save_checkpoint()
        save_checkpoint()

    if include_filings and emp_loaded >= emp_total and filings_loaded < filings_total and total_written < effective_budget:
        batches = 0
        for next_off, _, sql in iter_d1_filing_statements(snapshots_dir, start_offset=filings_loaded):
            if total_written >= effective_budget:
                break
            run_sql(sql)
            filings_loaded = next_off
            batches += 1
            if batches % 20 == 0:
                save_checkpoint()
        save_checkpoint()

    filings_complete = 1 if (emp_loaded >= emp_total and (not include_filings or filings_loaded >= filings_total)) else 0
    return {
        "snapshot_version": ver,
        "rows_written_this_run": total_written,
        "max_writes_budget": effective_budget,
        "already_written_today": today_written,
        "employers_loaded": emp_loaded,
        "employers_total": emp_total,
        "filings_loaded": filings_loaded,
        "filings_total": filings_total,
        "filings_complete": bool(filings_complete),
        "skipped_already_synced": False,
        "paused_daily_quota": False,
    }
