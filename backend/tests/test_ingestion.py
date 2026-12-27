"""Layer 1 tests: schema-drift contract, manifest discovery, ZCTA delimiter, and USCIS loader."""

from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pytest

from backend.ingestion.manifest import (
    check_and_sync_manifest,
    compute_remote_dol_fingerprint,
    discover_dol_releases_from_html,
)
from backend.ingestion.schema_contract import (
    REQUIRED_CANONICAL_COLUMNS,
    SchemaDriftError,
    validate_schema,
)
from backend.ingestion.uscis_loader import load_uscis_hub_table
from backend.ingestion.zcta_loader import detect_zcta_delimiter, load_zcta_table


def test_validate_schema_accepts_canonical_and_legacy_aliases() -> None:
    headers = list(REQUIRED_CANONICAL_COLUMNS)
    # Swap two required headers for known legacy aliases
    headers[headers.index("CASE_NUMBER")] = "LCA_CASE_NUMBER"
    headers[headers.index("WAGE_UNIT_OF_PAY")] = "UNIT_OF_PAY"
    headers[headers.index("TOTAL_WORKER_POSITIONS")] = "TOTAL_WORKERS"
    headers.append("EMPLOYER_FEIN")

    mapping = validate_schema(headers, source_name="legacy_fixture.xlsx")
    assert mapping["CASE_NUMBER"] == "LCA_CASE_NUMBER"
    assert mapping["WAGE_UNIT_OF_PAY"] == "UNIT_OF_PAY"
    assert mapping["TOTAL_WORKER_POSITIONS"] == "TOTAL_WORKERS"
    assert mapping["EMPLOYER_FEIN"] == "EMPLOYER_FEIN"
    assert mapping["EMPLOYER_POC_EMAIL"] is None


def test_validate_schema_fails_loudly_on_missing_required_columns() -> None:
    headers = [c for c in REQUIRED_CANONICAL_COLUMNS if c not in ("SECONDARY_ENTITY", "PW_WAGE_LEVEL")]
    with pytest.raises(SchemaDriftError) as exc:
        validate_schema(headers, source_name="drifted_fy2027.xlsx")
    msg = str(exc.value)
    assert "SECONDARY_ENTITY" in msg
    assert "PW_WAGE_LEVEL" in msg
    assert "drifted_fy2027.xlsx" in msg


def test_discover_dol_releases_handles_url_path_drift_and_all_quarters() -> None:
    sample_html = """
    <html><body>
      <a href="/media/LCA_Disclosure_Data_FY2026_Q4.xlsx">FY26 Q4</a>
      <a href="/media/LCA_Disclosure_Data_FY2026_Q3.xlsx">FY26 Q3</a>
      <a href="/media/LCA_Worksites_FY2026_Q4.xlsx">Worksites</a>
      <a href="/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY2025_Q4.xlsx">FY25 Q4</a>
      <a href="/sites/dolgov/files/ETA/oflc/pdfs/LCA_Appendix_A_FY2025_Q4.xlsx">Appendix</a>
      <a href="/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY2024_Q4.xlsx">FY24 Q4</a>
    </body></html>
    """
    all_q = discover_dol_releases_from_html(sample_html, trailing_fys=2, all_quarters=True)
    assert [r.filename for r in all_q] == [
        "LCA_Disclosure_Data_FY2026_Q4.xlsx",
        "LCA_Disclosure_Data_FY2026_Q3.xlsx",
        "LCA_Disclosure_Data_FY2025_Q4.xlsx",
    ]
    assert all_q[0].url == "https://www.dol.gov/media/LCA_Disclosure_Data_FY2026_Q4.xlsx"
    assert all_q[2].url == "https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY2025_Q4.xlsx"

    latest_only = discover_dol_releases_from_html(sample_html, trailing_fys=2, all_quarters=False)
    assert [r.filename for r in latest_only] == [
        "LCA_Disclosure_Data_FY2026_Q4.xlsx",
        "LCA_Disclosure_Data_FY2025_Q4.xlsx",
    ]


def test_manifest_sync_skips_unchanged_etags(tmp_path: Path) -> None:
    manifest_path = tmp_path / "ingested_manifest.json"
    manifest_path.write_text(
        json.dumps(
            {
                "dol_lca": {
                    "files": [
                        {
                            "filename": "LCA_Disclosure_Data_FY2026_Q4.xlsx",
                            "etag": '"abc123"',
                            "last_modified": "Thu, 12 Nov 2026 14:46:23 GMT",
                            "bytes": 80152538,
                        }
                    ]
                }
            }
        )
    )
    html = '<a href="/media/LCA_Disclosure_Data_FY2026_Q4.xlsx">FY26 Q4</a>'
    res = check_and_sync_manifest(
        manifest_path=manifest_path,
        raw_dir=tmp_path / "raw",
        trailing_fys=1,
        all_quarters=True,
        dry_run=False,
        fetch_html_fn=lambda _url: html,
        head_fn=lambda _url: {"etag": '"abc123"', "last_modified": "Thu, 12 Nov 2026 14:46:23 GMT", "bytes": 80152538},
    )
    assert res.status == "NO_CHANGES"
    assert res.downloaded_files == []
    assert res.skipped_files == ["LCA_Disclosure_Data_FY2026_Q4.xlsx"]


def test_compute_remote_dol_fingerprint_is_deterministic_and_detects_etag_change() -> None:
    html = """
    <a href="/media/LCA_Disclosure_Data_FY2026_Q4.xlsx">FY26 Q4</a>
    <a href="/media/LCA_Disclosure_Data_FY2025_Q4.xlsx">FY25 Q4</a>
    """
    heads_v1 = {
        "https://www.dol.gov/media/LCA_Disclosure_Data_FY2026_Q4.xlsx": {
            "etag": '"e1"',
            "last_modified": "Thu, 12 Nov 2026 14:46:23 GMT",
            "bytes": 80152538,
        },
        "https://www.dol.gov/media/LCA_Disclosure_Data_FY2025_Q4.xlsx": {
            "etag": '"e2"',
            "last_modified": "Mon, 03 Nov 2025 12:00:00 GMT",
            "bytes": 75000000,
        },
    }
    fp1 = compute_remote_dol_fingerprint(
        trailing_fys=2,
        all_quarters=False,
        fetch_html_fn=lambda _u: html,
        head_fn=lambda u: heads_v1[u],
    )
    fp2 = compute_remote_dol_fingerprint(
        trailing_fys=2,
        all_quarters=False,
        fetch_html_fn=lambda _u: html,
        head_fn=lambda u: heads_v1[u],
    )
    assert fp1["fingerprint"] == fp2["fingerprint"]
    assert fp1["snapshot_version"] == fp2["snapshot_version"]
    assert fp1["quarters"] == ["FY2026_Q4", "FY2025_Q4"]
    assert fp1["snapshot_version"].startswith("v_FY2026Q4_FY2025Q4_")

    heads_v2 = dict(heads_v1)
    heads_v2["https://www.dol.gov/media/LCA_Disclosure_Data_FY2026_Q4.xlsx"] = {
        "etag": '"e1-updated"',
        "last_modified": "Fri, 13 Nov 2026 14:46:23 GMT",
        "bytes": 80152999,
    }
    fp3 = compute_remote_dol_fingerprint(
        trailing_fys=2,
        all_quarters=False,
        fetch_html_fn=lambda _u: html,
        head_fn=lambda u: heads_v2[u],
    )
    assert fp3["fingerprint"] != fp1["fingerprint"]
    assert fp3["snapshot_version"] != fp1["snapshot_version"]


def test_zcta_loader_supports_pipe_and_tab_delimiters(tmp_path: Path) -> None:
    pipe_file = tmp_path / "zcta_2025.txt"
    pipe_file.write_text("GEOID|ALAND|INTPTLAT|INTPTLONG\n94105|100|37.7897|-122.3942\n10001|200|40.7506|-73.9971\n")
    assert detect_zcta_delimiter(pipe_file) == "|"

    tab_file = tmp_path / "zcta_2024.txt"
    tab_file.write_text("GEOID\tALAND\tINTPTLAT\tINTPTLONG\n78701\t100\t30.2672\t-97.7431\n")
    assert detect_zcta_delimiter(tab_file) == "\t"

    con = duckdb.connect(":memory:")
    assert load_zcta_table(con, pipe_file) == 2
    assert load_zcta_table(con, tab_file) == 1
    con.close()


def test_uscis_loader_utf16_tab_and_empty_fallback(tmp_path: Path) -> None:
    con = duckdb.connect(":memory:")
    empty_status = load_uscis_hub_table(con, [])
    assert empty_status.available is False
    assert con.execute("SELECT COUNT(*) FROM agg_uscis_employer").fetchone()[0] == 0

    utf16_csv = tmp_path / "uscis_fy2025.csv"
    content = (
        "Fiscal Year\tEmployer\tInitial Approval\tInitial Denial\tContinuing Approval\tContinuing Denial\n"
        "2025\tStripe, Inc.\t120\t3\t80\t2\n"
    )
    utf16_csv.write_bytes(content.encode("utf-16"))
    loaded = load_uscis_hub_table(con, [utf16_csv])
    assert loaded.available is True
    assert loaded.distinct_employers == 1
    row = con.execute("SELECT canonical_name_stem, initial_approvals, approval_rate FROM agg_uscis_employer").fetchone()
    assert row[0] == "STRIPE"
    assert row[1] == 120
    assert row[2] == pytest.approx(200 / 205, abs=0.001)
    con.close()
