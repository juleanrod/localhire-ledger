"""Read-only HTTP API routes for LocalHire Ledger (FR-API-01..05, FR-GEO-01..04)."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import math
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse

from backend.api.db import SnapshotStore
from backend.api.schemas import (
    AreaSummaryMetrics,
    CareersLinks,
    EmployerDossierResponse,
    EmployerListResponse,
    EmployerSummaryItem,
    FilingItem,
    FilingListResponse,
    GeoSuggestion,
    GeoSuggestResponse,
    HealthResponse,
    LocalTalentBriefData,
    LocationSummary,
    RoleSummary,
    ScoreFactor,
    SnapshotMetaResponse,
    UscisCrosscheckSummary,
    WageLevelBreakdown,
)
from backend.scoring.domain_filters import build_careers_links

MAX_CSV_ROWS = 5_000

EMPTY_AREA_SUMMARY = AreaSummaryMetrics(
    matching_employers=0,
    direct_email_employers=0,
    new_and_transfer_filings=0,
    entry_junior_filings=0,
    entry_junior_pct=0.0,
    bare_minimum_filings=0,
    bare_minimum_pct=0.0,
    exemption_60k_filings=0,
)


def _compute_etag(snapshot_version: str, url_str: str) -> str:
    digest = hashlib.sha256(f"{snapshot_version}:{url_str}".encode("utf-8")).hexdigest()[:16]
    return f'"{snapshot_version}-{digest}"'


def _check_not_modified(request: Request, response: Response, snapshot_version: str) -> Response | None:
    etag = _compute_etag(snapshot_version, str(request.url))
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = "public, max-age=300"
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag, "Cache-Control": "public, max-age=300"})
    return None


def _fmt_usd(amount: float | None) -> str:
    if amount is None:
        return "competitive market pay"
    return f"${amount:,.0f}/year"


def _build_geo_and_filing_filters(
    store: SnapshotStore,
    table_alias: str,
    state: str | None,
    zip5: str | None,
    zip_prefix: str | None,
    radius_miles: int | None,
    q: str | None,
    soc: str | None,
    wage_level: str | None,
    min_score: int,
    max_score: int,
    intent_only: bool,
    min_wage: float | None,
    direct_email_only: bool = False,
    watchlist_only: bool = False,
    employer_id: str | None = None,
) -> tuple[list[str], list, bool]:
    """Build parameterized SQL WHERE clauses; returns (clauses, params, zip_found)."""
    p = f"{table_alias}." if table_alias else ""
    clauses: list[str] = [
        f"{p}direct_employer_score BETWEEN ? AND ?",
    ]
    params: list = [min_score, max_score]
    zip_found = True

    if intent_only:
        clauses.append(f"{p}is_external_or_transfer = TRUE")

    if direct_email_only:
        clauses.append(f"{p}poc_email_is_direct = TRUE")

    if watchlist_only:
        clauses.append(f"{p}is_watchlist = TRUE")

    if employer_id:
        clauses.append(f"{p}legal_entity_id = ?")
        params.append(employer_id.strip())

    if state:
        states = [s.strip().upper() for s in state.split(",") if s.strip()]
        if states:
            ph = ", ".join("?" for _ in states)
            clauses.append(f"{p}worksite_state IN ({ph})")
            params.extend(states)

    if zip5 and zip5.strip():
        clean_zip = zip5.strip()[:5]
        if radius_miles and radius_miles > 0:
            coords = store.zcta_coords.get(clean_zip)
            if coords is None:
                zip_found = False
                clauses.append("1 = 0")
            else:
                lat0, lon0 = coords
                lat_delta = radius_miles / 69.0
                cos_lat = max(math.cos(math.radians(lat0)), 0.1)
                lon_delta = radius_miles / (69.172 * cos_lat)
                clauses.append(
                    f"({p}worksite_lat BETWEEN ? AND ? AND {p}worksite_lon BETWEEN ? AND ? "
                    f"AND (3958.8 * 2 * ASIN(SQRT(POWER(SIN(RADIANS({p}worksite_lat - ?) / 2), 2) + "
                    f"COS(RADIANS(?)) * COS(RADIANS({p}worksite_lat)) * POWER(SIN(RADIANS({p}worksite_lon - ?) / 2), 2)))) <= ?)"
                )
                params.extend(
                    [
                        lat0 - lat_delta,
                        lat0 + lat_delta,
                        lon0 - lon_delta,
                        lon0 + lon_delta,
                        lat0,
                        lat0,
                        lon0,
                        float(radius_miles),
                    ]
                )
        else:
            clauses.append(f"{p}zip5 = ?")
            params.append(clean_zip)

    if zip_prefix and zip_prefix.strip():
        clauses.append(f"{p}zip5 LIKE ?")
        params.append(f"{zip_prefix.strip()[:5]}%")

    if soc and soc.strip():
        clauses.append(f"{p}soc_code LIKE ?")
        params.append(f"{soc.strip()}%")

    if wage_level:
        levels = [lvl.strip().upper() for lvl in wage_level.split(",") if lvl.strip()]
        if levels:
            ph = ", ".join("?" for _ in levels)
            clauses.append(f"{p}pw_wage_level IN ({ph})")
            params.extend(levels)

    if min_wage is not None:
        clauses.append(f"({p}wage_anomaly = FALSE AND {p}annual_offered_wage >= ?)")
        params.append(min_wage)

    if q and q.strip():
        pat = f"%{q.strip().lower()}%"
        clauses.append(
            f"(LOWER(COALESCE({p}employer_name, '')) LIKE ? OR LOWER(COALESCE({p}corporate_domain, '')) LIKE ? "
            f"OR LOWER(COALESCE({p}job_title, '')) LIKE ? OR LOWER(COALESCE({p}soc_title, '')) LIKE ? "
            f"OR LOWER(COALESCE({p}worksite_city, '')) LIKE ?)"
        )
        params.extend([pat, pat, pat, pat, pat])

    return clauses, params, zip_found


def create_router(store: SnapshotStore) -> APIRouter:
    router = APIRouter(prefix="/api/v1")

    @router.get("/health", response_model=HealthResponse)
    def get_health() -> HealthResponse:
        return HealthResponse(status="ok", snapshot_version=store.snapshot_version)

    @router.get("/meta", response_model=SnapshotMetaResponse)
    def get_meta(request: Request, response: Response):
        ver = store.snapshot_version
        cached = _check_not_modified(request, response, ver)
        if cached is not None:
            return cached
        return SnapshotMetaResponse(**store.meta)

    @router.get("/employers", response_model=EmployerListResponse)
    def list_employers(
        request: Request,
        response: Response,
        state: str | None = Query(default=None, description="Comma-separated 2-letter US state codes"),
        zip5: str | None = Query(default=None, min_length=5, max_length=10),
        zip_prefix: str | None = Query(default=None, min_length=3, max_length=5),
        radius_miles: int | None = Query(default=None, ge=1, le=250),
        q: str | None = Query(default=None, max_length=120),
        soc: str | None = Query(default=None, max_length=16),
        wage_level: str | None = Query(default=None, description="Comma-separated I,II,III,IV"),
        min_score: int = Query(default=70, ge=0, le=100),
        max_score: int = Query(default=100, ge=0, le=100),
        intent_only: bool = Query(default=True),
        direct_email_only: bool = Query(default=False),
        watchlist_only: bool = Query(default=False),
        min_wage: float | None = Query(default=None, ge=0),
        sort: Literal["intent_desc", "wage_delta_asc", "wage_desc", "score_desc", "exemption_desc"] = Query(
            default="intent_desc"
        ),
        limit: int = Query(default=25, ge=1, le=100),
        offset: int = Query(default=0, ge=0),
    ):
        ver = store.snapshot_version
        cached = _check_not_modified(request, response, ver)
        if cached is not None:
            return cached

        has_filing_filters = any(
            v is not None and (not isinstance(v, str) or v.strip() != "")
            for v in (state, zip5, zip_prefix, soc, wage_level, min_wage, q)
        )

        # Fast path: no geographic/role/wage filter -> query pre-aggregated dim_employer directly (< 10 ms)
        if not has_filing_filters:
            where_parts = ["direct_employer_score BETWEEN ? AND ?", "certified_filings > 0"]
            params: list = [min_score, max_score]
            if intent_only:
                where_parts.append("certified_external_filings > 0")
            if direct_email_only:
                where_parts.append("poc_email_is_direct = TRUE")
            if watchlist_only:
                where_parts.append("is_watchlist = TRUE")
            where_sql = " AND ".join(where_parts)
            order_map = {
                "intent_desc": "trailing_12m_external_filings DESC, certified_filings DESC",
                "wage_delta_asc": "median_wage_floor_delta_usd ASC NULLS LAST, trailing_12m_external_filings DESC",
                "wage_desc": "median_offered_wage_usd DESC NULLS LAST, trailing_12m_external_filings DESC",
                "score_desc": "direct_employer_score DESC, trailing_12m_external_filings DESC",
                "exemption_desc": "exemption_60k_filings DESC, bare_minimum_filings DESC, certified_filings DESC",
            }
            with store.cursor() as cur:
                summary_row = cur.execute(
                    f"""
                    SELECT
                        COUNT(*) AS matching_employers,
                        COUNT(*) FILTER (WHERE poc_email_is_direct) AS direct_email_employers,
                        COALESCE(SUM(certified_external_filings), 0) AS new_and_transfer_filings,
                        COALESCE(SUM(certified_filings), 0) AS total_cert,
                        COALESCE(SUM(level_1_count + level_2_count), 0) AS entry_junior_filings,
                        COALESCE(SUM(bare_minimum_filings), 0) AS bare_minimum_filings,
                        COALESCE(SUM(exemption_60k_filings), 0) AS exemption_60k_filings
                    FROM dim_employer
                    WHERE {where_sql}
                    """,
                    params,
                ).fetchone()
                total = int(summary_row[0])
                tot_cert = max(int(summary_row[3]), 1)
                area_summary = AreaSummaryMetrics(
                    matching_employers=total,
                    direct_email_employers=int(summary_row[1]),
                    new_and_transfer_filings=int(summary_row[2]),
                    entry_junior_filings=int(summary_row[4]),
                    entry_junior_pct=round(100.0 * int(summary_row[4]) / tot_cert, 1) if total > 0 else 0.0,
                    bare_minimum_filings=int(summary_row[5]),
                    bare_minimum_pct=round(100.0 * int(summary_row[5]) / tot_cert, 1) if total > 0 else 0.0,
                    exemption_60k_filings=int(summary_row[6]),
                )

                rows = cur.execute(
                    f"""
                    SELECT
                        legal_entity_id, parent_group_id, display_name, corporate_domain,
                        hq_address, hq_city, hq_state, hq_zip5,
                        poc_name, poc_title, poc_email, poc_email_is_direct, poc_phone,
                        primary_naics, direct_employer_score, score_band, watchlist_tags_json,
                        certified_filings, certified_external_filings,
                        trailing_90d_external_filings, trailing_12m_external_filings,
                        distinct_worksite_states, level_1_2_share, bare_minimum_share, exemption_60k_filings,
                        median_offered_wage_usd, median_prevailing_wage_usd, median_wage_floor_delta_usd,
                        latest_decision_date::VARCHAR
                    FROM dim_employer
                    WHERE {where_sql}
                    ORDER BY {order_map[sort]}
                    LIMIT ? OFFSET ?
                    """,
                    [*params, limit, offset],
                ).fetchall()

            items = [
                EmployerSummaryItem(
                    legal_entity_id=r[0],
                    parent_group_id=r[1],
                    display_name=r[2],
                    corporate_domain=r[3],
                    hq_address=r[4],
                    hq_city=r[5],
                    hq_state=r[6],
                    hq_zip5=r[7],
                    poc_name=r[8],
                    poc_title=r[9],
                    poc_email=r[10],
                    poc_email_is_direct=bool(r[11]),
                    poc_phone=r[12],
                    primary_naics=r[13],
                    direct_employer_score=int(r[14]),
                    score_band=r[15],
                    watchlist_tags=json.loads(r[16]) if r[16] else [],
                    matched_filings=int(r[17]),
                    matched_external_filings=int(r[18]),
                    trailing_90d_external_filings=int(r[19]),
                    trailing_12m_external_filings=int(r[20]),
                    distinct_worksite_states=int(r[21]),
                    level_1_2_share=float(r[22] or 0.0),
                    bare_minimum_share=float(r[23] or 0.0),
                    exemption_60k_filings=int(r[24] or 0),
                    median_offered_wage_usd=r[25],
                    median_prevailing_wage_usd=r[26],
                    median_wage_floor_delta_usd=r[27],
                    latest_decision_date=r[28],
                )
                for r in rows
            ]
            return EmployerListResponse(
                snapshot_version=ver,
                total=total,
                limit=limit,
                offset=offset,
                zip_found=True,
                area_summary=area_summary,
                items=items,
            )

        # Filtered path: aggregate matching certified filings from lca_serving joined to dim_employer
        clauses, params, zip_found = _build_geo_and_filing_filters(
            store=store,
            table_alias="f",
            state=state,
            zip5=zip5,
            zip_prefix=zip_prefix,
            radius_miles=radius_miles,
            q=q,
            soc=soc,
            wage_level=wage_level,
            min_score=min_score,
            max_score=max_score,
            intent_only=intent_only,
            min_wage=min_wage,
            direct_email_only=direct_email_only,
            watchlist_only=watchlist_only,
        )
        if not zip_found:
            return EmployerListResponse(
                snapshot_version=ver,
                total=0,
                limit=limit,
                offset=offset,
                zip_found=False,
                area_summary=EMPTY_AREA_SUMMARY,
                items=[],
            )

        where_sql = " AND ".join(clauses)
        order_map = {
            "intent_desc": "m.matched_external_filings DESC, m.matched_filings DESC, e.direct_employer_score DESC",
            "wage_delta_asc": "m.local_med_delta ASC NULLS LAST, m.matched_external_filings DESC",
            "wage_desc": "m.local_med_wage DESC NULLS LAST, m.matched_external_filings DESC",
            "score_desc": "e.direct_employer_score DESC, m.matched_external_filings DESC",
            "exemption_desc": "e.exemption_60k_filings DESC, m.matched_filings DESC",
        }
        with store.cursor() as cur:
            rows = cur.execute(
                f"""
                WITH matched AS (
                    SELECT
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
                        ANY_VALUE(f.job_title) AS sample_title,
                        ANY_VALUE(f.worksite_city || ', ' || f.worksite_state) AS sample_city
                    FROM lca_serving f
                    WHERE {where_sql}
                    GROUP BY f.legal_entity_id
                ),
                totals AS (
                    SELECT
                        COUNT(*) AS matching_employers,
                        COUNT(*) FILTER (WHERE local_has_direct_email) AS direct_email_employers,
                        COALESCE(SUM(matched_external_filings), 0) AS new_and_transfer_filings,
                        COALESCE(SUM(matched_filings), 0) AS total_matched_filings,
                        COALESCE(SUM(local_l12_count), 0) AS entry_junior_filings,
                        COALESCE(SUM(local_floor_count), 0) AS bare_minimum_filings,
                        COALESCE(SUM(local_60k_count), 0) AS exemption_60k_filings
                    FROM matched
                )
                SELECT
                    e.legal_entity_id, e.parent_group_id, e.display_name, e.corporate_domain,
                    e.hq_address, e.hq_city, e.hq_state, e.hq_zip5,
                    e.poc_name, e.poc_title, e.poc_email, e.poc_email_is_direct, e.poc_phone,
                    e.primary_naics, e.direct_employer_score, e.score_band, e.watchlist_tags_json,
                    m.matched_filings, m.matched_external_filings,
                    e.trailing_90d_external_filings, e.trailing_12m_external_filings,
                    e.distinct_worksite_states, m.local_l12_share, m.local_floor_share, e.exemption_60k_filings,
                    m.local_med_wage, m.local_med_pw, m.local_med_delta,
                    m.local_latest_date, m.sample_title, m.sample_city,
                    t.matching_employers, t.direct_email_employers, t.new_and_transfer_filings,
                    t.total_matched_filings, t.entry_junior_filings, t.bare_minimum_filings, t.exemption_60k_filings
                FROM matched m
                JOIN dim_employer e ON m.legal_entity_id = e.legal_entity_id
                CROSS JOIN totals t
                ORDER BY {order_map[sort]}
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()

        if rows:
            t_emp = int(rows[0][31])
            tot_matched = max(int(rows[0][34]), 1)
            total = t_emp
            area_summary = AreaSummaryMetrics(
                matching_employers=t_emp,
                direct_email_employers=int(rows[0][32]),
                new_and_transfer_filings=int(rows[0][33]),
                entry_junior_filings=int(rows[0][35]),
                entry_junior_pct=round(100.0 * int(rows[0][35]) / tot_matched, 1),
                bare_minimum_filings=int(rows[0][36]),
                bare_minimum_pct=round(100.0 * int(rows[0][36]) / tot_matched, 1),
                exemption_60k_filings=int(rows[0][37]),
            )
        else:
            total = 0
            area_summary = EMPTY_AREA_SUMMARY

        items = [
            EmployerSummaryItem(
                legal_entity_id=r[0],
                parent_group_id=r[1],
                display_name=r[2],
                corporate_domain=r[3],
                hq_address=r[4],
                hq_city=r[5],
                hq_state=r[6],
                hq_zip5=r[7],
                poc_name=r[8],
                poc_title=r[9],
                poc_email=r[10],
                poc_email_is_direct=bool(r[11]),
                poc_phone=r[12],
                primary_naics=r[13],
                direct_employer_score=int(r[14]),
                score_band=r[15],
                watchlist_tags=json.loads(r[16]) if r[16] else [],
                matched_filings=int(r[17]),
                matched_external_filings=int(r[18]),
                trailing_90d_external_filings=int(r[19]),
                trailing_12m_external_filings=int(r[20]),
                distinct_worksite_states=int(r[21]),
                level_1_2_share=float(r[22] or 0.0),
                bare_minimum_share=float(r[23] or 0.0),
                exemption_60k_filings=int(r[24] or 0),
                median_offered_wage_usd=r[25],
                median_prevailing_wage_usd=r[26],
                median_wage_floor_delta_usd=r[27],
                latest_decision_date=r[28],
                sample_job_titles=[r[29]] if r[29] else [],
                sample_worksite_cities=[r[30]] if r[30] else [],
            )
            for r in rows
        ]
        return EmployerListResponse(
            snapshot_version=ver,
            total=total,
            limit=limit,
            offset=offset,
            zip_found=True,
            area_summary=area_summary,
            items=items,
        )

    @router.get("/employers/{employer_id}", response_model=EmployerDossierResponse)
    def get_employer_dossier(
        employer_id: str,
        request: Request,
        response: Response,
        state: str | None = Query(default=None),
        zip5: str | None = Query(default=None),
        radius_miles: int | None = Query(default=None, ge=1, le=250),
    ):
        ver = store.snapshot_version
        cached = _check_not_modified(request, response, ver)
        if cached is not None:
            return cached

        with store.cursor() as cur:
            emp = cur.execute(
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
                    distinct_worksite_states, distinct_worksite_zips, level_1_2_share,
                    median_offered_wage_usd, median_prevailing_wage_usd, median_wage_floor_delta_usd,
                    latest_decision_date::VARCHAR,
                    uscis_initial_approvals, uscis_initial_denials,
                    uscis_continuing_approvals, uscis_continuing_denials, uscis_approval_rate
                FROM dim_employer
                WHERE legal_entity_id = ?
                """,
                [employer_id.strip()],
            ).fetchone()
            if emp is None:
                raise HTTPException(status_code=404, detail=f"Employer '{employer_id}' not found.")

            f_clauses, f_params, _ = _build_geo_and_filing_filters(
                store=store,
                table_alias="f",
                state=state,
                zip5=zip5,
                zip_prefix=None,
                radius_miles=radius_miles,
                q=None,
                soc=None,
                wage_level=None,
                min_score=0,
                max_score=100,
                intent_only=False,
                min_wage=None,
                employer_id=employer_id,
            )
            f_where = " AND ".join(f_clauses)

            wl_rows = cur.execute(
                f"SELECT pw_wage_level, COUNT(*) FROM lca_serving f WHERE {f_where} GROUP BY 1 ORDER BY 2 DESC",
                f_params,
            ).fetchall()
            wl_total = sum(int(r[1]) for r in wl_rows) or 1
            wage_levels = [
                WageLevelBreakdown(level=r[0], count=int(r[1]), pct=round(100.0 * int(r[1]) / wl_total, 2))
                for r in wl_rows
            ]

            role_rows = cur.execute(
                f"""
                SELECT
                    soc_code, MODE(soc_title), MODE(job_title),
                    COUNT(*) AS n,
                    COUNT(*) FILTER (WHERE is_external_or_transfer) AS ext_n,
                    ROUND(MEDIAN(annual_offered_wage) FILTER (WHERE NOT wage_anomaly), 2),
                    ROUND(MEDIAN(wage_floor_delta) FILTER (WHERE NOT wage_anomaly), 2)
                FROM lca_serving f
                WHERE {f_where}
                GROUP BY soc_code
                ORDER BY ext_n DESC, n DESC
                LIMIT 10
                """,
                f_params,
            ).fetchall()
            top_roles = [
                RoleSummary(
                    soc_code=r[0],
                    soc_title=r[1],
                    sample_job_title=r[2],
                    filing_count=int(r[3]),
                    external_count=int(r[4]),
                    median_offered_wage_usd=r[5],
                    median_wage_floor_delta_usd=r[6],
                )
                for r in role_rows
            ]

            loc_rows = cur.execute(
                f"""
                SELECT
                    MODE(worksite_address), worksite_city, worksite_state, zip5,
                    COUNT(*) AS n,
                    COUNT(*) FILTER (WHERE is_external_or_transfer) AS ext_n
                FROM lca_serving f
                WHERE {f_where}
                GROUP BY worksite_city, worksite_state, zip5
                ORDER BY ext_n DESC, n DESC
                LIMIT 10
                """,
                f_params,
            ).fetchall()
            top_locations = [
                LocationSummary(
                    worksite_address=r[0],
                    worksite_city=r[1],
                    worksite_state=r[2],
                    zip5=r[3],
                    filing_count=int(r[4]),
                    external_count=int(r[5]),
                )
                for r in loc_rows
            ]

            recent_rows = cur.execute(
                f"""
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
                FROM lca_serving f
                WHERE {f_where}
                ORDER BY is_external_or_transfer DESC, decision_date DESC
                LIMIT 25
                """,
                f_params,
            ).fetchall()

        recent_filings = [
            FilingItem(
                case_number=r[0],
                case_status=r[1],
                visa_class=r[2],
                source_quarter=r[3],
                received_date=r[4],
                decision_date=r[5],
                begin_date=r[6],
                job_title=r[7],
                soc_code=r[8],
                soc_title=r[9],
                legal_entity_id=r[10],
                employer_name=r[11],
                corporate_domain=r[12],
                poc_name=r[13],
                poc_title=r[14],
                poc_email=r[15],
                poc_email_is_direct=bool(r[16]),
                poc_phone=r[17],
                direct_employer_score=int(r[18]),
                score_band=r[19],
                worksite_address=r[20],
                worksite_city=r[21],
                worksite_state=r[22],
                zip5=r[23],
                is_external_or_transfer=bool(r[24]),
                uses_60k_exemption=bool(r[25]),
                at_minimum_floor=bool(r[26]),
                intent_tier=r[27],
                pw_wage_level=r[28],
                annual_offered_wage=r[29],
                annual_prevailing_wage=r[30],
                wage_floor_delta=r[31],
                wage_anomaly=bool(r[32]),
            )
            for r in recent_rows
        ]

        watchlist_tags = json.loads(emp[16]) if emp[16] else []
        raw_factors = json.loads(emp[17]) if emp[17] else []
        score_factors = [ScoreFactor(**f) for f in raw_factors]

        uscis_obj = None
        if emp[37] is not None:
            uscis_obj = UscisCrosscheckSummary(
                initial_approvals=int(emp[37]),
                initial_denials=int(emp[38] or 0),
                continuing_approvals=int(emp[39] or 0),
                continuing_denials=int(emp[40] or 0),
                approval_rate=emp[41],
            )

        lead_role = top_roles[0].sample_job_title if top_roles and top_roles[0].sample_job_title else "Specialty Occupation"
        lead_city = top_locations[0].worksite_city if top_locations else emp[5]
        lead_state = top_locations[0].worksite_state if top_locations else emp[6]
        lead_zip = top_locations[0].zip5 if top_locations else emp[7]
        loc_parts = [p for p in (lead_city, lead_state, lead_zip) if p]
        loc_label = ", ".join(loc_parts) if loc_parts else "United States"

        lead_filing = recent_filings[0] if recent_filings else None
        attested_wage = lead_filing.annual_offered_wage if lead_filing else emp[33]
        pw_wage = lead_filing.annual_prevailing_wage if lead_filing else emp[34]
        pw_level = lead_filing.pw_wage_level if lead_filing else "UNSPECIFIED"
        wage_delta = lead_filing.wage_floor_delta if lead_filing else emp[35]

        recipient_name = emp[8]
        recipient_title = emp[9]
        recipient_email = emp[10]
        recipient_is_direct = bool(emp[11])
        recipient_phone = emp[12]

        greeting = f"Hello {recipient_name}," if recipient_name else f"Hello {emp[2]} Recruiting Team,"
        email_subject = f"Local U.S. Applicant — {lead_role} ({loc_label}) — Immediate Start, No Visa Sponsorship Needed"
        email_body = (
            f"{greeting}\n\n"
            f"I saw from public U.S. Department of Labor filings that {emp[2]} is hiring for {lead_role} roles "
            f"in {loc_label} (around {_fmt_usd(attested_wage)}).\n\n"
            f"I am a qualified, U.S. work-authorized professional based locally and would love to be considered directly "
            f"for current or upcoming openings on this team—without any third-party recruiters, visa lottery delays, or "
            f"$5,000-$15,000+ in sponsorship and legal fees.\n\n"
            f"Could you please connect me with the hiring manager or share the direct application link for this role? "
            f"I have attached my resume and am available to start immediately.\n\n"
            f"Thank you,\n[Your Name]\n[Your Phone / LinkedIn]"
        )

        careers_links = CareersLinks(
            **build_careers_links(
                display_name=emp[2],
                corporate_domain=emp[3],
                job_title=lead_role,
                city=lead_city,
            )
        )
        brief = LocalTalentBriefData(
            employer_name=emp[2],
            role_title=lead_role,
            location_label=loc_label,
            recipient_name=recipient_name,
            recipient_title=recipient_title,
            recipient_email=recipient_email,
            recipient_email_is_direct=recipient_is_direct,
            recipient_phone=recipient_phone,
            attested_wage_usd=attested_wage,
            prevailing_wage_usd=pw_wage,
            pw_wage_level=pw_level,
            wage_floor_delta_usd=wage_delta,
            email_subject=email_subject,
            email_body=email_body,
            key_advantages=[
                "Local U.S. work-authorized applicant ready to start immediately.",
                "Saves $5,000-$15,000+ in USCIS filing and immigration attorney fees.",
                "Zero H-1B lottery uncertainty or visa transfer wait times.",
            ],
        )

        return EmployerDossierResponse(
            snapshot_version=ver,
            legal_entity_id=emp[0],
            parent_group_id=emp[1],
            display_name=emp[2],
            corporate_domain=emp[3],
            hq_address=emp[4],
            hq_city=emp[5],
            hq_state=emp[6],
            hq_zip5=emp[7],
            poc_name=recipient_name,
            poc_title=recipient_title,
            poc_email=recipient_email,
            poc_email_is_direct=recipient_is_direct,
            poc_phone=recipient_phone,
            primary_naics=emp[13],
            direct_employer_score=int(emp[14]),
            score_band=emp[15],
            watchlist_tags=watchlist_tags,
            score_factors=score_factors,
            total_filings=int(emp[18]),
            certified_filings=int(emp[19]),
            withdrawn_or_denied_filings=int(emp[20]),
            certified_external_filings=int(emp[21]),
            trailing_90d_external_filings=int(emp[22]),
            trailing_12m_external_filings=int(emp[23]),
            secondary_entity_rate=float(emp[24] or 0.0),
            h1b_dependent_rate=float(emp[25] or 0.0),
            willful_violator_rate=float(emp[26] or 0.0),
            exemption_60k_filings=int(emp[27] or 0),
            bare_minimum_filings=int(emp[28] or 0),
            bare_minimum_share=float(emp[29] or 0.0),
            distinct_worksite_states=int(emp[30]),
            distinct_worksite_zips=int(emp[31]),
            level_1_2_share=float(emp[32] or 0.0),
            median_offered_wage_usd=emp[33],
            median_prevailing_wage_usd=emp[34],
            median_wage_floor_delta_usd=emp[35],
            latest_decision_date=emp[36],
            uscis_crosscheck=uscis_obj,
            careers_links=careers_links,
            local_talent_brief=brief,
            wage_level_breakdown=wage_levels,
            top_roles=top_roles,
            top_locations=top_locations,
            recent_filings=recent_filings,
        )

    @router.get("/filings")
    def list_filings(
        request: Request,
        response: Response,
        state: str | None = Query(default=None),
        zip5: str | None = Query(default=None, min_length=5, max_length=10),
        zip_prefix: str | None = Query(default=None, min_length=3, max_length=5),
        radius_miles: int | None = Query(default=None, ge=1, le=250),
        q: str | None = Query(default=None, max_length=120),
        soc: str | None = Query(default=None, max_length=16),
        wage_level: str | None = Query(default=None),
        employer_id: str | None = Query(default=None),
        min_score: int = Query(default=70, ge=0, le=100),
        max_score: int = Query(default=100, ge=0, le=100),
        intent_only: bool = Query(default=True),
        direct_email_only: bool = Query(default=False),
        watchlist_only: bool = Query(default=False),
        min_wage: float | None = Query(default=None, ge=0),
        case_status: Literal["CERTIFIED", "ALL"] = Query(default="CERTIFIED"),
        format: Literal["json", "csv"] = Query(default="json"),
        limit: int = Query(default=50, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
    ):
        ver = store.snapshot_version
        cached = _check_not_modified(request, response, ver)
        if cached is not None:
            return cached

        table_name = "lca_serving" if case_status == "CERTIFIED" else "lca_all_statuses"
        clauses, params, zip_found = _build_geo_and_filing_filters(
            store=store,
            table_alias="f",
            state=state,
            zip5=zip5,
            zip_prefix=zip_prefix,
            radius_miles=radius_miles,
            q=q,
            soc=soc,
            wage_level=wage_level,
            min_score=min_score,
            max_score=max_score,
            intent_only=intent_only,
            min_wage=min_wage,
            direct_email_only=direct_email_only,
            watchlist_only=watchlist_only,
            employer_id=employer_id,
        )
        if not zip_found:
            if format == "csv":
                return StreamingResponse(
                    iter(["case_number,case_status,decision_date,employer_name,job_title,poc_email\n"]),
                    media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="lca_filings.csv"'},
                )
            return FilingListResponse(snapshot_version=ver, total=0, limit=limit, offset=offset, zip_found=False, items=[])

        where_sql = " AND ".join(clauses)
        select_cols = """
            case_number, case_status, visa_class, source_quarter,
            received_date::VARCHAR, decision_date::VARCHAR, begin_date::VARCHAR,
            job_title, soc_code, soc_title, legal_entity_id, employer_name,
            corporate_domain, poc_name, poc_title, poc_email, poc_email_is_direct, poc_phone,
            direct_employer_score, score_band,
            worksite_address, worksite_city, worksite_state, zip5,
            is_external_or_transfer, uses_60k_exemption, at_minimum_floor,
            intent_tier, pw_wage_level, annual_offered_wage,
            annual_prevailing_wage, wage_floor_delta, wage_anomaly
        """

        if format == "csv":
            with store.cursor() as cur:
                rows = cur.execute(
                    f"SELECT {select_cols} FROM {table_name} f WHERE {where_sql} ORDER BY decision_date DESC LIMIT ?",
                    [*params, MAX_CSV_ROWS],
                ).fetchall()

            headers = [
                "case_number", "case_status", "visa_class", "source_quarter",
                "received_date", "decision_date", "begin_date",
                "job_title", "soc_code", "soc_title", "legal_entity_id", "employer_name",
                "corporate_domain", "poc_name", "poc_title", "poc_email", "poc_email_is_direct", "poc_phone",
                "direct_employer_score", "score_band",
                "worksite_address", "worksite_city", "worksite_state", "zip5",
                "is_external_or_transfer", "uses_60k_exemption", "at_minimum_floor",
                "intent_tier", "pw_wage_level", "annual_offered_wage",
                "annual_prevailing_wage", "wage_floor_delta", "wage_anomaly",
            ]
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(headers)
            writer.writerows(rows)
            return StreamingResponse(
                iter([buf.getvalue()]),
                media_type="text/csv; charset=utf-8",
                headers={
                    "Content-Disposition": f'attachment; filename="localhire_filings_{ver}.csv"',
                    "ETag": response.headers["ETag"],
                },
            )

        with store.cursor() as cur:
            total = int(cur.execute(f"SELECT COUNT(*) FROM {table_name} f WHERE {where_sql}", params).fetchone()[0])
            rows = cur.execute(
                f"SELECT {select_cols} FROM {table_name} f WHERE {where_sql} ORDER BY decision_date DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()

        items = [
            FilingItem(
                case_number=r[0],
                case_status=r[1],
                visa_class=r[2],
                source_quarter=r[3],
                received_date=r[4],
                decision_date=r[5],
                begin_date=r[6],
                job_title=r[7],
                soc_code=r[8],
                soc_title=r[9],
                legal_entity_id=r[10],
                employer_name=r[11],
                corporate_domain=r[12],
                poc_name=r[13],
                poc_title=r[14],
                poc_email=r[15],
                poc_email_is_direct=bool(r[16]),
                poc_phone=r[17],
                direct_employer_score=int(r[18]),
                score_band=r[19],
                worksite_address=r[20],
                worksite_city=r[21],
                worksite_state=r[22],
                zip5=r[23],
                is_external_or_transfer=bool(r[24]),
                uses_60k_exemption=bool(r[25]),
                at_minimum_floor=bool(r[26]),
                intent_tier=r[27],
                pw_wage_level=r[28],
                annual_offered_wage=r[29],
                annual_prevailing_wage=r[30],
                wage_floor_delta=r[31],
                wage_anomaly=bool(r[32]),
            )
            for r in rows
        ]
        return FilingListResponse(snapshot_version=ver, total=total, limit=limit, offset=offset, zip_found=True, items=items)

    @router.get("/geo/suggest", response_model=GeoSuggestResponse)
    def suggest_geo(
        q: str = Query(min_length=1, max_length=64),
        limit: int = Query(default=10, ge=1, le=25),
    ) -> GeoSuggestResponse:
        ver = store.snapshot_version
        needle = q.strip().lower()
        prefix_matches: list[dict] = []
        substr_matches: list[dict] = []
        for entry in store.geo_index:
            sk = entry["search_key"]
            if sk.startswith(needle) or entry["value"].lower().startswith(needle):
                prefix_matches.append(entry)
            elif needle in sk:
                substr_matches.append(entry)
            if len(prefix_matches) >= limit * 2:
                break

        combined = (prefix_matches + substr_matches)[:limit]
        return GeoSuggestResponse(
            snapshot_version=ver,
            query=q,
            items=[
                GeoSuggestion(
                    kind=e["kind"],
                    value=e["value"],
                    label=e["label"],
                    state=e["state"],
                    certified_direct_filings=e["certified_direct_filings"],
                )
                for e in combined
            ],
        )

    return router
