"""Unified CLI for LocalHire Ledger: sync, build-snapshot, and serve."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import uvicorn

from backend.config import MANIFEST_PATH, PROC_DIR, RAW_DIR, ROOT_DIR, SNAPSHOTS_DIR
from backend.export.cloudflare_bundle import (
    check_d1_upstream_status,
    export_cloudflare_bundle,
    find_d1_database_id,
    resolve_or_create_d1_database,
    sync_d1_http,
)
from backend.ingestion.calamine_stream import stream_xlsx_to_staging_parquet
from backend.ingestion.manifest import check_and_sync_manifest, compute_remote_dol_fingerprint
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


def cmd_export_cloudflare(args: argparse.Namespace) -> int:
    summary = export_cloudflare_bundle(
        snapshots_dir=SNAPSHOTS_DIR,
        out_assets_dir=Path(args.out_dir),
        frontend_dist_dir=Path(args.frontend_dist) if args.frontend_dist else None,
        archive_path=Path(args.archive) if args.archive else None,
    )
    print(json.dumps(summary, indent=2))
    return 0


def cmd_check_upstream(args: argparse.Namespace) -> int:
    remote_fp = compute_remote_dol_fingerprint(
        trailing_fys=args.trailing_fys,
        all_quarters=not args.latest_quarter_only,
    )
    account_id = args.account_id or os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    api_token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if account_id and api_token:
        db_id = (
            args.database_id
            or os.environ.get("CLOUDFLARE_D1_DATABASE_ID", "")
            or find_d1_database_id(account_id, args.database_name, api_token)
        )
        status = check_d1_upstream_status(account_id, db_id, api_token, remote_fp)
    else:
        status = {"up_to_date": False, "reason": "no_cloudflare_credentials", **remote_fp}

    if args.github_output:
        out_path = Path(args.github_output)
        with out_path.open("a", encoding="utf-8") as fh:
            fh.write(f"up_to_date={'true' if status['up_to_date'] else 'false'}\n")
            fh.write(f"snapshot_version={status['snapshot_version']}\n")
            fh.write(f"dol_fingerprint={status['fingerprint']}\n")

    print(json.dumps(status, indent=2))
    return 0


def cmd_sync_d1(args: argparse.Namespace) -> int:
    account_id = args.account_id or os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    database_id = args.database_id or os.environ.get("CLOUDFLARE_D1_DATABASE_ID", "")
    api_token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not account_id or not api_token:
        raise RuntimeError("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set.")
    if not database_id:
        database_id = resolve_or_create_d1_database(account_id, args.database_name, api_token)
    summary = sync_d1_http(
        account_id=account_id,
        database_id=database_id,
        api_token=api_token,
        snapshots_dir=SNAPSHOTS_DIR,
        max_writes=args.max_writes,
        include_filings=args.include_filings,
        dol_fingerprint=args.dol_fingerprint,
    )
    print(json.dumps(summary, indent=2))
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

    p_cf = sub.add_parser("export-cloudflare", help="Export PII-free static asset shards for Cloudflare Workers")
    p_cf.add_argument("--out-dir", default=str(ROOT_DIR / ".cloudflare-assets"))
    p_cf.add_argument("--frontend-dist", default=str(ROOT_DIR / "frontend" / "dist"))
    p_cf.add_argument("--archive", default=None, help="Optional .tar.gz path for _data shards release asset")
    p_cf.set_defaults(func=cmd_export_cloudflare)

    p_chk = sub.add_parser("check-upstream", help="Compare DOL HTTP HEAD fingerprint against live D1 (0 writes)")
    p_chk.add_argument("--trailing-fys", type=int, default=2)
    p_chk.add_argument("--latest-quarter-only", action="store_true")
    p_chk.add_argument("--account-id", default=None)
    p_chk.add_argument("--database-id", default=None)
    p_chk.add_argument("--database-name", default="localhire-db")
    p_chk.add_argument("--github-output", default=None)
    p_chk.set_defaults(func=cmd_check_upstream)

    p_d1 = sub.add_parser("sync-d1", help="Quota-safe incremental sync of active snapshot into Cloudflare D1")
    p_d1.add_argument("--account-id", default=None)
    p_d1.add_argument("--database-id", default=None)
    p_d1.add_argument("--database-name", default="localhire-db")
    p_d1.add_argument("--max-writes", type=int, default=88_000)
    p_d1.add_argument("--include-filings", action="store_true", help="Also sync lca_filings rows into D1")
    p_d1.add_argument("--dol-fingerprint", default=None, help="Remote DOL HTTP HEAD fingerprint to store in sync_state")
    p_d1.set_defaults(func=cmd_sync_d1)

    args = parser.parse_args()
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
