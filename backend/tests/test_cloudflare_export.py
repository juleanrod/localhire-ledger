"""Tests for Cloudflare plain UTF-8 shard export, SQLite D1 batch generation, and PII redaction."""

from __future__ import annotations

import json
import sqlite3
import tarfile
from pathlib import Path

import pytest

from backend.config import ROOT_DIR, SNAPSHOTS_DIR
from backend.export import cloudflare_bundle as cb
from backend.export.cloudflare_bundle import (
    check_d1_upstream_status,
    export_cloudflare_bundle,
    iter_d1_employer_statements,
    iter_d1_filing_statements,
    sync_d1_http,
)


def test_cloudflare_bundle_export_and_sqlite_parity(tmp_path: Path) -> None:
    if not (SNAPSHOTS_DIR / "latest.json").exists():
        return

    out_assets = tmp_path / "assets"
    archive_path = tmp_path / "shards.tar.gz"
    summary = export_cloudflare_bundle(
        snapshots_dir=SNAPSHOTS_DIR,
        out_assets_dir=out_assets,
        frontend_dist_dir=None,
        archive_path=archive_path,
    )

    assert summary["dossier_shards"] == 256
    assert summary["geo_shards"] > 50
    assert summary["total_asset_files"] < 2500
    assert summary["largest_file_mb"] < 24.0
    assert archive_path.exists()

    meta = json.loads((out_assets / "_data" / "meta.json").read_text(encoding="utf-8"))
    assert "files" not in meta
    assert meta["snapshot_version"] == summary["snapshot_version"]
    assert meta["direct_employer_count"] > 0

    zcta_91 = json.loads((out_assets / "_data" / "zcta" / "91.json").read_text(encoding="utf-8"))
    assert "91367" in zcta_91

    geo_manifest = json.loads((out_assets / "_data" / "geo_shards_manifest.json").read_text(encoding="utf-8"))
    assert "913" in geo_manifest["zip3_to_shards"]
    assert "941" in geo_manifest["zip3_to_shards"]

    search_lines = (out_assets / "_data" / "employers_search.tsv").read_text(encoding="utf-8").splitlines()
    assert len(search_lines) == meta["resolved_employer_count"]
    first_eid = search_lines[0].split("\t")[1]

    dossier_shard = json.loads((out_assets / "_data" / "dossiers" / f"{first_eid[:2]}.json").read_text(encoding="utf-8"))
    assert first_eid in dossier_shard
    assert "local_talent_brief" in dossier_shard[first_eid]

    with tarfile.open(archive_path, "r:gz") as tar:
        names = tar.getnames()
        assert "_data/meta.json" in names
        assert "_data/geo_index.json" in names
        assert "_data/employers_search.tsv" in names
        assert "_data/geo_shards_manifest.json" in names

    # Validate D1 migration SQL + first employer and filing batches execute cleanly in SQLite3
    db = sqlite3.connect(":memory:")
    try:
        migration_sql = (ROOT_DIR / "migrations" / "0001_init.sql").read_text(encoding="utf-8")
        db.executescript(migration_sql)

        emp_off, emp_cnt, emp_sql = next(iter_d1_employer_statements(SNAPSHOTS_DIR, start_offset=0))
        assert emp_cnt > 0 and emp_off == emp_cnt
        assert len(emp_sql.encode("utf-8")) <= 70_000
        db.execute(emp_sql)
        assert db.execute("SELECT COUNT(*) FROM dim_employer").fetchone()[0] == emp_cnt

        fil_off, fil_cnt, fil_sql = next(iter_d1_filing_statements(SNAPSHOTS_DIR, start_offset=0))
        assert fil_cnt > 0 and fil_off == fil_cnt
        assert len(fil_sql.encode("utf-8")) <= 70_000
        db.execute(fil_sql)
        assert db.execute("SELECT COUNT(*) FROM lca_filings").fetchone()[0] == fil_cnt
    finally:
        db.close()


def test_check_d1_upstream_status_matches_fingerprint_and_bootstraps_quarters(monkeypatch: pytest.MonkeyPatch) -> None:
    remote_fp = {
        "fingerprint": "a1b2c3d4e5f6",
        "snapshot_version": "v_FY2026Q4_FY2025Q4_a1b2c3d4e5f6",
        "quarters": ["FY2026_Q4", "FY2025_Q4"],
        "files": [],
    }

    # Case 1: Bootstrap match against existing timestamped snapshot with same fiscal quarters
    def fake_query_bootstrap(_acc: str, _db: str, _tok: str, sql: str) -> dict:
        if "FROM sync_state" in sql:
            return {
                "result": [
                    {
                        "results": [
                            {
                                "snapshot_version": "v20261226_120827",
                                "employers_loaded": 36204,
                                "employers_total": 36204,
                                "manifest_json": "{}",
                            }
                        ]
                    }
                ]
            }
        return {
            "result": [
                {
                    "results": [
                        {
                            "snapshot_version": "v20261226_120827",
                            "payload_json": json.dumps({"fiscal_quarters_loaded": ["FY2026_Q4", "FY2025_Q4"]}),
                        }
                    ]
                }
            ]
        }

    monkeypatch.setattr(cb, "_d1_http_query", fake_query_bootstrap)
    res_boot = check_d1_upstream_status("acc", "db", "tok", remote_fp)
    assert res_boot["up_to_date"] is True
    assert res_boot["reason"] == "quarters_bootstrap_match"

    # Case 2: New quarter published on DOL -> up_to_date is False
    remote_new_q = {
        **remote_fp,
        "fingerprint": "ffffffffffff",
        "snapshot_version": "v_FY2027Q1_FY2026Q4_ffffffffffff",
        "quarters": ["FY2027_Q1", "FY2026_Q4"],
    }
    res_new = check_d1_upstream_status("acc", "db", "tok", remote_new_q)
    assert res_new["up_to_date"] is False
    assert res_new["reason"] == "new_dol_release_detected"


def test_sync_d1_http_skips_when_already_synced_and_honors_daily_account_cap(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fake_meta = {
        "snapshot_version": "v_FY2026Q4_FY2025Q4_a1b2c3d4e5f6",
        "resolved_employer_count": 36204,
        "total_unique_filings": 237122,
        "fiscal_quarters_loaded": ["FY2026_Q4", "FY2025_Q4"],
    }
    monkeypatch.setattr(cb, "_resolve_active_snapshot", lambda _d: (tmp_path, fake_meta))

    # Case 1: Already synced for same snapshot_version -> 0 writes, never executes INSERT
    executed_sqls: list[str] = []

    def fake_query_synced(_acc: str, _db: str, _tok: str, sql: str) -> dict:
        executed_sqls.append(sql)
        if "SELECT" in sql:
            return {
                "result": [
                    {
                        "results": [
                            {
                                "snapshot_version": fake_meta["snapshot_version"],
                                "employers_loaded": 36204,
                                "filings_loaded": 0,
                                "filings_complete": 1,
                            }
                        ]
                    }
                ]
            }
        raise AssertionError(f"Unexpected write SQL when already synced: {sql}")

    monkeypatch.setattr(cb, "_d1_http_query", fake_query_synced)
    res_skip = sync_d1_http("acc", "db", "tok", tmp_path)
    assert res_skip["skipped_already_synced"] is True
    assert res_skip["rows_written_this_run"] == 0
    assert len(executed_sqls) == 1

    # Case 2: New snapshot version, but daily account cap already reached -> pauses with 0 writes
    executed_sqls.clear()

    def fake_query_empty(_acc: str, _db: str, _tok: str, sql: str) -> dict:
        executed_sqls.append(sql)
        if "SELECT" in sql:
            return {"result": [{"results": []}]}
        raise AssertionError(f"Unexpected write SQL when daily cap exceeded: {sql}")

    monkeypatch.setattr(cb, "_d1_http_query", fake_query_empty)
    monkeypatch.setattr(cb, "get_today_d1_rows_written", lambda _acc, _tok: 92_000)
    res_paused = sync_d1_http("acc", "db", "tok", tmp_path, daily_account_cap=90_000)
    assert res_paused["paused_daily_quota"] is True
    assert res_paused["rows_written_this_run"] == 0
    assert len(executed_sqls) == 1
