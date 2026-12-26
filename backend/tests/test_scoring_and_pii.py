"""Layer 2 tests: domain extraction, zero-PII enforcement, and empirical classifier precision."""

from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from backend.config import SNAPSHOTS_DIR
from backend.scoring.domain_filters import (
    build_careers_links,
    canonicalize_employer_stem,
    extract_registrable_corporate_domain,
)
from backend.scoring.pii_guard import PiiLeakError, assert_parquet_pii_free


def _active_snapshot_dir() -> Path:
    latest_path = SNAPSHOTS_DIR / "latest.json"
    if not latest_path.exists():
        pytest.skip("Local data/snapshots/latest.json not present in CI environment.")
    latest = json.loads(latest_path.read_text())
    return SNAPSHOTS_DIR / latest["path"]


def test_registrable_corporate_domain_extraction() -> None:
    assert extract_registrable_corporate_domain("hr@ny.email.gs.com") == "gs.com"
    assert extract_registrable_corporate_domain("mobility@us.ibm.com") == "ibm.com"
    assert extract_registrable_corporate_domain("recruiting@stripe.com") == "stripe.com"
    assert extract_registrable_corporate_domain("hr@barclays.co.uk") == "barclays.co.uk"
    # Law firms and free webmail must resolve to None
    assert extract_registrable_corporate_domain("lawyer@fragomen.com") is None
    assert extract_registrable_corporate_domain("team@bal.com") is None
    assert extract_registrable_corporate_domain("owner@gmail.com") is None
    assert extract_registrable_corporate_domain("not-an-email") is None


def test_canonicalize_employer_stem_and_careers_links() -> None:
    assert canonicalize_employer_stem("Google LLC") == "GOOGLE"
    assert canonicalize_employer_stem("Google, Inc.") == "GOOGLE"
    assert canonicalize_employer_stem("NVIDIA Corporation") == "NVIDIA"

    links = build_careers_links("Stripe, Inc.", "stripe.com", job_title="Software Engineer", city="San Francisco")
    assert "site%3Astripe.com" in links["official_careers_search_url"]
    assert "boards.greenhouse.io" in links["direct_ats_search_url"]


def test_pii_guard_catches_fein_and_attorney_leaks(tmp_path: Path) -> None:
    # 1. Forbidden outside-attorney / preparer / raw FEIN column name
    bad_col_pq = tmp_path / "bad_col.parquet"
    pq.write_table(pa.table({"employer_name": ["Acme"], "agent_attorney_email": ["law@firm.com"]}), str(bad_col_pq))
    with pytest.raises(PiiLeakError, match="agent_attorney_email"):
        assert_parquet_pii_free(bad_col_pq)

    bad_fein_col_pq = tmp_path / "bad_fein_col.parquet"
    pq.write_table(pa.table({"employer_name": ["Acme"], "employer_fein": ["12-3456789"]}), str(bad_fein_col_pq))
    with pytest.raises(PiiLeakError, match="employer_fein"):
        assert_parquet_pii_free(bad_fein_col_pq)

    # 2. Raw FEIN hidden inside generic column
    bad_fein_pq = tmp_path / "bad_fein.parquet"
    pq.write_table(pa.table({"notes": ["Tax ID 12-3456789"]}), str(bad_fein_pq))
    with pytest.raises(PiiLeakError, match="Raw FEIN"):
        assert_parquet_pii_free(bad_fein_pq)

    # 3. Official DOL public employer contact columns are explicitly permitted
    ok_pq = tmp_path / "ok_public_contact.parquet"
    pq.write_table(pa.table({"employer_name": ["Acme"], "poc_email": ["hr@acme.com"], "poc_phone": ["(212) 555-0100"]}), str(ok_pq))
    assert_parquet_pii_free(ok_pq)


def test_real_compiled_snapshot_parquets_pass_zero_pii_gate() -> None:
    snap_dir = _active_snapshot_dir()
    for name in ("dim_employer.parquet", "lca_serving.parquet", "lca_all_statuses.parquet", "dim_zcta.parquet"):
        assert_parquet_pii_free(snap_dir / name, sample_rows=3000)


def test_real_snapshot_direct_employer_classifier_precision() -> None:
    snap_dir = _active_snapshot_dir()
    con = duckdb.connect(":memory:")
    dim_emp = str(snap_dir / "dim_employer.parquet")

    # Known major IT staffing/outsourcing body shops must score < 40 (STAFFING)
    body_shops = [
        "COGNIZANT TECHNOLOGY SOLUTIONS US CORP",
        "INFOSYS LIMITED",
        "TATA CONSULTANCY SERVICES LIMITED",
        "COMPUNNEL SOFTWARE GROUP, INC",
        "HCL AMERICA INC",
        "WIPRO LIMITED",
        "RANDSTAD DIGITAL, LLC",
        "KFORCE INC.",
    ]
    for name in body_shops:
        row = con.execute(
            "SELECT direct_employer_score, score_band, score_factors_json FROM read_parquet(?) "
            "WHERE UPPER(display_name) = UPPER(?) ORDER BY total_filings DESC LIMIT 1",
            [dim_emp, name],
        ).fetchone()
        assert row is not None, f"Expected employer not found: {name}"
        assert row[0] < 40, f"Expected {name} to score < 40, got {row[0]}"
        assert row[1] == "STAFFING"
        factors = json.loads(row[2])
        assert len(factors) >= 1

    # Known direct product/enterprise employers must score >= 70 (DIRECT)
    direct_employers = [
        "Amazon.com Services LLC",
        "Google LLC",
        "Apple Inc.",
        "NVIDIA Corporation",
        "Microsoft Corporation",
        "Meta Platforms, Inc",
        "Tesla, Inc.",
    ]
    for name in direct_employers:
        row = con.execute(
            "SELECT direct_employer_score, score_band, corporate_domain FROM read_parquet(?) "
            "WHERE UPPER(display_name) = UPPER(?) ORDER BY total_filings DESC LIMIT 1",
            [dim_emp, name],
        ).fetchone()
        assert row is not None, f"Expected direct employer not found: {name}"
        assert row[0] >= 70, f"Expected {name} to score >= 70, got {row[0]}"
        assert row[1] == "DIRECT"
        assert row[2] is not None and "." in row[2]

    # Verify Goldman Sachs subdomain collapsed to registrable root gs.com
    gs_row = con.execute(
        "SELECT corporate_domain FROM read_parquet(?) WHERE UPPER(display_name) LIKE 'GOLDMAN SACHS%' "
        "ORDER BY total_filings DESC LIMIT 1",
        [dim_emp],
    ).fetchone()
    assert gs_row is not None and gs_row[0] == "gs.com"
    con.close()


def test_real_snapshot_wage_anomaly_quarantine_and_anchor_dates() -> None:
    snap_dir = _active_snapshot_dir()
    meta = json.loads((snap_dir / "meta_snapshot.json").read_text())
    assert meta["dataset_max_decision_date"] == "2026-09-30"
    assert meta["total_unique_filings"] == 237122
    assert meta["total_certified_filings"] == 212694

    con = duckdb.connect(":memory:")
    serving = str(snap_dir / "lca_serving.parquet")
    bad_non_anomalies = con.execute(
        "SELECT COUNT(*) FROM read_parquet(?) "
        "WHERE wage_anomaly = FALSE AND (annual_offered_wage < 15000 OR annual_offered_wage > 2000000)",
        [serving],
    ).fetchone()[0]
    assert bad_non_anomalies == 0
    con.close()
