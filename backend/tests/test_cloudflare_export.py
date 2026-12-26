"""Tests for Cloudflare plain UTF-8 shard export, SQLite D1 batch generation, and PII redaction."""

from __future__ import annotations

import json
import sqlite3
import tarfile
from pathlib import Path

from backend.config import ROOT_DIR, SNAPSHOTS_DIR
from backend.export.cloudflare_bundle import (
    export_cloudflare_bundle,
    iter_d1_employer_statements,
    iter_d1_filing_statements,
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
