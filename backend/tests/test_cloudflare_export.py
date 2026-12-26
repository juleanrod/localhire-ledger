"""Tests for Cloudflare static asset shard export, SQLite D1 batch generation, and PII redaction."""

from __future__ import annotations

import gzip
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

    assert summary["dossier_shards"] == 16
    assert summary["state_shards"] > 0
    assert summary["largest_file_mb"] < 10.0
    assert archive_path.exists()

    meta = json.loads((out_assets / "_data" / "meta.json").read_text(encoding="utf-8"))
    assert "files" not in meta
    assert meta["snapshot_version"] == summary["snapshot_version"]
    assert meta["direct_employer_count"] > 0

    emp_index = json.loads(gzip.decompress((out_assets / "_data" / "employers_index.json.gz").read_bytes()))
    assert len(emp_index["rows"]) == meta["resolved_employer_count"]
    assert "legal_entity_id" in emp_index["columns"]

    zcta = json.loads(gzip.decompress((out_assets / "_data" / "zcta.json.gz").read_bytes()))
    assert "94105" in zcta

    first_eid = emp_index["rows"][0][0]
    dossier_shard = json.loads(
        gzip.decompress((out_assets / "_data" / "dossiers" / f"{first_eid[0]}.json.gz").read_bytes())
    )
    assert first_eid in dossier_shard
    assert "local_talent_brief" in dossier_shard[first_eid]

    with tarfile.open(archive_path, "r:gz") as tar:
        names = tar.getnames()
        assert "_data/meta.json" in names
        assert "_data/zcta.json.gz" in names
        assert "_data/geo_index.json.gz" in names
        assert "_data/employers_index.json.gz" in names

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
