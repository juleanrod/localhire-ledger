"""Unified CLI for LocalHire Ledger: sync, build-snapshot, and serve."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import uvicorn

from backend.config import MANIFEST_PATH, PROC_DIR, RAW_DIR, SNAPSHOTS_DIR
from backend.ingestion.calamine_stream import stream_xlsx_to_staging_parquet
from backend.ingestion.manifest import check_and_sync_manifest
from backend.scoring.build_snapshot import build_serving_snapshot


def _discover_zcta_txt(raw_dir: Path) -> Path:
    candidates = sorted(raw_dir.glob("*Gaz_zcta_national.txt"), reverse=True)
    if not candidates:
        raise FileNotFoundError(f"No Census ZCTA Gazetteer .txt found in {raw_dir}")
    return candidates[0]


def _discover_staging_parquets(raw_dir: Path, proc_dir: Path, reuse_existing: bool = True) -> list[Path]:
    xlsx_files = sorted(raw_dir.glob("LCA_Disclosure_Data_FY*.xlsx"), reverse=True)
    if xlsx_files:
        out: list[Path] = []
        for xlsx in xlsx_files:
            out_pq = proc_dir / f"staging_{xlsx.stem}.parquet"
            st = stream_xlsx_to_staging_parquet(xlsx, out_pq, reuse_existing=reuse_existing)
            mode = "reused" if st["reused"] else f"parsed in {st['parse_seconds']}s"
            print(f"  [staging] {xlsx.name} -> {out_pq.name} ({st['row_count']:,} rows, {mode})")
            out.append(out_pq)
        return out

    existing_pqs = sorted(proc_dir.glob("staging_LCA_Disclosure_Data_FY*.parquet"), reverse=True)
    if existing_pqs:
        return existing_pqs
    raise FileNotFoundError(f"No DOL LCA .xlsx files in {raw_dir} or staging Parquets in {proc_dir}")


def cmd_sync(args: argparse.Namespace) -> int:
    result = check_and_sync_manifest(
        manifest_path=MANIFEST_PATH,
        raw_dir=RAW_DIR,
        trailing_fys=args.trailing_fys,
        all_quarters=not args.latest_quarter_only,
        dry_run=args.dry_run,
    )
    print(json.dumps(result.__dict__, indent=2))
    return 0


def cmd_build_snapshot(args: argparse.Namespace) -> int:
    zcta_txt = _discover_zcta_txt(RAW_DIR)
    staging = _discover_staging_parquets(RAW_DIR, PROC_DIR, reuse_existing=not args.reparse)
    uscis_dir = RAW_DIR / "uscis"
    uscis_files = sorted(uscis_dir.glob("*.csv")) if uscis_dir.exists() else []
    meta = build_serving_snapshot(
        staging_parquets=staging,
        zcta_txt=zcta_txt,
        snapshots_dir=SNAPSHOTS_DIR,
        uscis_paths=uscis_files,
        snapshot_version=args.version,
    )
    print(json.dumps(meta, indent=2))
    return 0


def cmd_serve(args: argparse.Namespace) -> int:
    uvicorn.run(
        "backend.api.app:get_default_app",
        factory=True,
        host=args.host,
        port=args.port,
        reload=args.reload,
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="localhire", description="LocalHire Ledger backend CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_sync = sub.add_parser("sync", help="Check DOL performance page and download changed quarterly files")
    p_sync.add_argument("--trailing-fys", type=int, default=2)
    p_sync.add_argument("--latest-quarter-only", action="store_true")
    p_sync.add_argument("--dry-run", action="store_true")
    p_sync.set_defaults(func=cmd_sync)

    p_build = sub.add_parser("build-snapshot", help="Compile PII-free ZSTD Parquet snapshot and swap latest.json")
    p_build.add_argument("--version", type=str, default=None)
    p_build.add_argument("--reparse", action="store_true", help="Force re-parsing raw .xlsx files via calamine")
    p_build.set_defaults(func=cmd_build_snapshot)

    p_serve = sub.add_parser("serve", help="Run the FastAPI + DuckDB server")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8000)
    p_serve.add_argument("--reload", action="store_true")
    p_serve.set_defaults(func=cmd_serve)

    args = parser.parse_args()
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
