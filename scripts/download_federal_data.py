#!/usr/bin/env python3
"""Discover and download trailing 2 FY DOL LCA, USCIS H-1B Hub, and Census ZCTA datasets."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
MANIFEST_PATH = RAW_DIR / "ingested_manifest.json"

DOL_PERF_URL = "https://www.dol.gov/agencies/eta/foreign-labor/performance"
USCIS_HUB_FILES_URL = "https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub-files"
USCIS_DATA_LIB_URL = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data"
CENSUS_ZCTA_CANDIDATES = [
    ("2025", "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_zcta_national.zip"),
    ("2024", "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip"),
    ("2023", "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_zcta_national.zip"),
]

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

LCA_MAIN_RE = re.compile(r"LCA_Disclosure_Data_FY(\d{4})(?:_Q([1-4]))?\.xlsx$", re.IGNORECASE)
LCA_COMPANION_RE = re.compile(r"LCA_(?:Worksites|Appendix_A|Record_Layout)_FY(\d{4}).*\.(?:xlsx|pdf)$", re.IGNORECASE)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_text(url: str) -> str:
    res = subprocess.run(
        ["curl", "-fsSL", "--max-time", "60", url],
        capture_output=True,
        text=True,
        check=True,
    )
    return res.stdout


def head_size(url: str) -> dict:
    res = subprocess.run(
        ["curl", "-fsSIL", "--max-time", "30", url],
        capture_output=True,
        text=True,
        check=True,
    )
    # Parse the final HTTP response headers after any redirects
    blocks = [b for b in res.stdout.strip().split("\r\n\r\n") if b.strip()]
    if not blocks:
        blocks = [b for b in res.stdout.strip().split("\n\n") if b.strip()]
    last_headers = blocks[-1] if blocks else ""
    headers: dict[str, str] = {}
    for line in last_headers.splitlines()[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    cl = headers.get("content-length")
    total_bytes = int(cl) if cl and cl.isdigit() else None
    return {
        "url": url,
        "filename": url.split("/")[-1].split("?")[0],
        "bytes": total_bytes,
        "mb": round(total_bytes / (1024 * 1024), 2) if total_bytes else None,
        "etag": headers.get("etag"),
        "last_modified": headers.get("last-modified"),
    }


def stream_download(url: str, dest: Path, force: bool = False, dry_run: bool = False) -> dict:
    if dry_run:
        info = head_size(url)
        print(f"  [HEAD] {info['filename']}: {info['mb']} MB (last-modified: {info['last_modified']})")
        return info
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0 and not force:
        print(f"  [skip] {dest.name} already exists ({dest.stat().st_size / 1e6:.2f} MB)")
        return {
            "url": url,
            "filename": dest.name,
            "path": str(dest),
            "bytes": dest.stat().st_size,
            "sha256": sha256_file(dest),
            "etag": None,
            "last_modified": None,
            "downloaded_at": datetime.now(timezone.utc).isoformat(),
            "cached": True,
        }

    print(f"  [GET]  {url} -> {dest.name}")
    meta_head = head_size(url)
    tmp_path = dest.with_suffix(dest.suffix + ".part")
    subprocess.run(
        ["curl", "-fsSL", "--max-time", "600", "-o", str(tmp_path), url],
        check=True,
    )
    tmp_path.replace(dest)
    total_bytes = dest.stat().st_size
    print(f"  [done] {dest.name} ({total_bytes / (1024 * 1024):.2f} MB)")
    return {
        "url": url,
        "filename": dest.name,
        "path": str(dest),
        "bytes": total_bytes,
        "sha256": sha256_file(dest),
        "etag": meta_head.get("etag"),
        "last_modified": meta_head.get("last_modified"),
        "downloaded_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
    }


def discover_and_download_dol(
    all_quarters_for: set[int],
    force: bool,
    dry_run: bool = False,
) -> dict:
    print(f"\n[1/3] Discovering DOL LCA files from {DOL_PERF_URL}")
    html = fetch_text(DOL_PERF_URL)
    soup = BeautifulSoup(html, "html.parser")

    by_fy: dict[int, list[tuple[int, str, str]]] = {}
    companion_urls: list[str] = []

    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        full_url = urljoin(DOL_PERF_URL, href)
        filename = full_url.split("/")[-1].split("?")[0]
        if LCA_COMPANION_RE.search(filename):
            if full_url not in companion_urls:
                companion_urls.append(full_url)
            continue
        m = LCA_MAIN_RE.search(filename)
        if m:
            fy = int(m.group(1))
            q = int(m.group(2)) if m.group(2) else 4
            by_fy.setdefault(fy, []).append((q, filename, full_url))

    if not by_fy:
        raise RuntimeError("No LCA_Disclosure_Data_FY*.xlsx links found on DOL performance page.")

    sorted_fys = sorted(by_fy.keys(), reverse=True)
    target_fys = sorted_fys[:2]
    print(f"  Discovered FYs: {sorted_fys[:6]} -> selecting trailing 2 FYs: {target_fys}")

    downloaded = []
    for fy in target_fys:
        entries = sorted(set(by_fy[fy]), key=lambda x: x[0], reverse=True)
        selected = entries if fy in all_quarters_for else [entries[0]]
        for q, filename, url in selected:
            meta = stream_download(url, RAW_DIR / filename, force=force, dry_run=dry_run)
            meta["fiscal_year"] = fy
            meta["quarter"] = q
            downloaded.append(meta)

    return {
        "source_page": DOL_PERF_URL,
        "available_fys": sorted_fys,
        "selected_fys": target_fys,
        "files": downloaded,
        "companion_urls": sorted(companion_urls)[:20],
    }


def download_census_zcta(force: bool, dry_run: bool = False) -> dict:
    print("\n[2/3] Checking U.S. Census National ZCTA Gazetteer" if dry_run else "\n[2/3] Downloading U.S. Census National ZCTA Gazetteer")
    for year, url in CENSUS_ZCTA_CANDIDATES:
        zip_name = url.split("/")[-1]
        dest = RAW_DIR / zip_name
        try:
            meta = stream_download(url, dest, force=force, dry_run=dry_run)
            if dry_run:
                meta["year"] = int(year)
                return meta
            extracted_txt = None
            with zipfile.ZipFile(dest, "r") as zf:
                for member in zf.namelist():
                    if member.endswith(".txt"):
                        out_txt = RAW_DIR / Path(member).name
                        if not out_txt.exists() or force:
                            with zf.open(member) as src, out_txt.open("wb") as dst:
                                dst.write(src.read())
                        extracted_txt = str(out_txt)
                        break
            meta["year"] = int(year)
            meta["extracted_txt"] = extracted_txt
            return meta
        except subprocess.CalledProcessError:
            print(f"  [warn] {year} ZCTA unavailable, trying fallback...")
    raise RuntimeError("Could not download any Census ZCTA Gazetteer archive.")


def discover_and_download_uscis(force: bool, dry_run: bool = False) -> dict:
    print("\n[3/3] Discovering USCIS H-1B Employer Data Hub files")
    discovered: list[tuple[int, str, str]] = []
    pages_checked = []

    for page_url in (USCIS_HUB_FILES_URL, USCIS_DATA_LIB_URL):
        try:
            html = fetch_text(page_url)
            pages_checked.append(page_url)
            soup = BeautifulSoup(html, "html.parser")
            for a in soup.find_all("a", href=True):
                href = a["href"].strip()
                text = (a.get_text(" ", strip=True) or "").lower()
                full_url = urljoin(page_url, href)
                lower_url = full_url.lower()
                if not any(lower_url.endswith(ext) for ext in (".csv", ".xlsx")):
                    continue
                if not any(tok in lower_url or tok in text for tok in ("h1b_datahub", "employer-data-hub", "h-1b", "h1b")):
                    continue
                m = re.search(r"(202\d|201\d)", lower_url) or re.search(r"(202\d|201\d)", text)
                fy = int(m.group(1)) if m else 0
                fname = full_url.split("/")[-1].split("?")[0]
                if "export" in lower_url or "hub" in lower_url or "hub" in text or "employer" in lower_url or "employer" in text:
                    discovered.append((fy, fname, full_url))
        except Exception as exc:
            print(f"  [warn] Failed to inspect {page_url}: {exc}")

    unique: dict[str, tuple[int, str, str]] = {}
    for fy, fname, url in discovered:
        unique[url] = (fy, fname, url)
    ranked = sorted(unique.values(), key=lambda x: (x[0], x[1]), reverse=True)
    print(f"  Found {len(ranked)} USCIS H-1B hub candidate files: {[(r[0], r[1]) for r in ranked[:6]]}")

    downloaded = []
    seen_fys: set[int] = set()
    for fy, fname, url in ranked:
        if fy in seen_fys and fy != 0:
            continue
        try:
            head_meta = head_size(url)
            if head_meta.get("bytes") and head_meta["bytes"] > 30 * 1024 * 1024:
                print(f"  [skip] USCIS file {fname} exceeds 30 MB cap ({head_meta['mb']} MB)")
                continue
            meta = stream_download(url, RAW_DIR / fname, force=force, dry_run=dry_run)
            meta["fiscal_year"] = fy
            downloaded.append(meta)
            seen_fys.add(fy)
            if len(downloaded) >= 2:
                break
        except Exception as exc:
            print(f"  [warn] Failed checking/downloading USCIS file {url}: {exc}")

    return {
        "pages_checked": pages_checked,
        "candidates_found": len(ranked),
        "files": downloaded,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all-quarters-for", type=int, nargs="*", default=[], help="Download all quarters for listed FYs")
    parser.add_argument("--force", action="store_true", help="Re-download existing files")
    parser.add_argument("--dry-run", action="store_true", help="Check remote file sizes via HTTP HEAD without downloading")
    args = parser.parse_args()

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    dol_info = discover_and_download_dol(set(args.all_quarters_for), force=args.force, dry_run=args.dry_run)
    zcta_info = download_census_zcta(force=args.force, dry_run=args.dry_run)
    uscis_info = discover_and_download_uscis(force=args.force, dry_run=args.dry_run)

    total_bytes = sum((f.get("bytes") or 0) for f in dol_info["files"]) + (zcta_info.get("bytes") or 0) + sum(
        (f.get("bytes") or 0) for f in uscis_info["files"]
    )
    if args.dry_run:
        print(f"\n[DRY-RUN TOTAL] {total_bytes / (1024 * 1024):.2f} MB across all remote files (0 bytes downloaded).")
        return 0

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dol_lca": dol_info,
        "census_zcta": zcta_info,
        "uscis_hub": uscis_info,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2))
    print(f"\nSaved manifest to {MANIFEST_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
