"""Dynamic DOL LCA HTTP/2 release discovery and idempotent manifest sync (FR-ING-01, FR-ING-02)."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup

DOL_PERFORMANCE_URL = "https://www.dol.gov/agencies/eta/foreign-labor/performance"
LCA_MAIN_RE = re.compile(r"LCA_Disclosure_Data_FY(\d{4})(?:_Q([1-4]))?\.xlsx$", re.IGNORECASE)
LCA_COMPANION_RE = re.compile(r"LCA_(?:Worksites|Appendix_A|Record_Layout)_FY(\d{4}).*\.(?:xlsx|pdf)$", re.IGNORECASE)


@dataclass(frozen=True)
class DolReleaseFile:
    fiscal_year: int
    quarter: int
    filename: str
    url: str


@dataclass
class SyncResult:
    status: str  # "NO_CHANGES" | "UPDATED" | "DRY_RUN"
    checked_files: int
    downloaded_files: list[str]
    skipped_files: list[str]
    manifest_path: str


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def curl_get_text(url: str, timeout_sec: int = 60) -> str:
    # Native HTTP/2 curl without spoofed User-Agent passes dol.gov Akamai cleanly.
    res = subprocess.run(
        ["curl", "-fsSL", "--max-time", str(timeout_sec), url],
        capture_output=True,
        text=True,
        check=True,
    )
    return res.stdout


def curl_head_metadata(url: str, timeout_sec: int = 30) -> dict:
    res = subprocess.run(
        ["curl", "-fsSIL", "--max-time", str(timeout_sec), url],
        capture_output=True,
        text=True,
        check=True,
    )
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
        "etag": headers.get("etag"),
        "last_modified": headers.get("last-modified"),
        "bytes": total_bytes,
    }


def discover_dol_releases_from_html(
    html: str,
    base_url: str = DOL_PERFORMANCE_URL,
    trailing_fys: int = 2,
    all_quarters: bool = True,
) -> list[DolReleaseFile]:
    """Parse DOL performance page HTML and return LCA disclosure .xlsx links for trailing FYs."""
    soup = BeautifulSoup(html, "html.parser")
    by_fy: dict[int, dict[tuple[int, str], DolReleaseFile]] = {}

    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        full_url = urljoin(base_url, href)
        filename = full_url.split("/")[-1].split("?")[0]
        if LCA_COMPANION_RE.search(filename):
            continue
        m = LCA_MAIN_RE.search(filename)
        if not m:
            continue
        fy = int(m.group(1))
        quarter = int(m.group(2)) if m.group(2) else 4
        by_fy.setdefault(fy, {})[(quarter, filename)] = DolReleaseFile(
            fiscal_year=fy,
            quarter=quarter,
            filename=filename,
            url=full_url,
        )

    if not by_fy:
        raise RuntimeError("No LCA_Disclosure_Data_FY*.xlsx links found in DOL performance page HTML.")

    selected_fys = sorted(by_fy.keys(), reverse=True)[:trailing_fys]
    selected: list[DolReleaseFile] = []
    for fy in selected_fys:
        entries = sorted(by_fy[fy].values(), key=lambda r: (r.quarter, r.filename), reverse=True)
        selected.extend(entries if all_quarters else [entries[0]])
    return selected


def is_manifest_entry_unchanged(existing_entry: dict | None, remote_head: dict) -> bool:
    """Return True if remote HTTP HEAD metadata matches the previously ingested manifest record."""
    if not existing_entry:
        return False
    if remote_head.get("etag") and existing_entry.get("etag") == remote_head["etag"]:
        return True
    if (
        remote_head.get("last_modified")
        and remote_head.get("bytes")
        and existing_entry.get("last_modified") == remote_head["last_modified"]
        and existing_entry.get("bytes") == remote_head["bytes"]
    ):
        return True
    return False


def check_and_sync_manifest(
    manifest_path: Path,
    raw_dir: Path,
    trailing_fys: int = 2,
    all_quarters: bool = True,
    dry_run: bool = False,
    head_fn=curl_head_metadata,
    fetch_html_fn=curl_get_text,
) -> SyncResult:
    """Check DOL performance page, skip unchanged files via HTTP HEAD, and download new releases."""
    existing_manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    existing_by_name = {
        entry["filename"]: entry for entry in existing_manifest.get("dol_lca", {}).get("files", [])
    }

    html = fetch_html_fn(DOL_PERFORMANCE_URL)
    releases = discover_dol_releases_from_html(
        html,
        base_url=DOL_PERFORMANCE_URL,
        trailing_fys=trailing_fys,
        all_quarters=all_quarters,
    )

    downloaded: list[str] = []
    skipped: list[str] = []
    updated_entries: list[dict] = []

    for rel in releases:
        head = head_fn(rel.url)
        prior = existing_by_name.get(rel.filename)
        if is_manifest_entry_unchanged(prior, head):
            skipped.append(rel.filename)
            updated_entries.append(prior)
            continue

        if dry_run:
            downloaded.append(rel.filename)
            continue

        raw_dir.mkdir(parents=True, exist_ok=True)
        dest = raw_dir / rel.filename
        tmp_path = dest.with_suffix(dest.suffix + ".part")
        subprocess.run(
            ["curl", "-fsSL", "--max-time", "600", "-o", str(tmp_path), rel.url],
            check=True,
        )
        tmp_path.replace(dest)
        entry = {
            **asdict(rel),
            "path": str(dest),
            "bytes": dest.stat().st_size,
            "sha256": sha256_file(dest),
            "etag": head.get("etag"),
            "last_modified": head.get("last_modified"),
            "downloaded_at": datetime.now(timezone.utc).isoformat(),
            "cached": False,
        }
        downloaded.append(rel.filename)
        updated_entries.append(entry)

    if dry_run:
        return SyncResult(
            status="DRY_RUN",
            checked_files=len(releases),
            downloaded_files=downloaded,
            skipped_files=skipped,
            manifest_path=str(manifest_path),
        )

    if downloaded:
        existing_manifest.setdefault("dol_lca", {})
        existing_manifest["generated_at"] = datetime.now(timezone.utc).isoformat()
        existing_manifest["dol_lca"]["source_page"] = DOL_PERFORMANCE_URL
        existing_manifest["dol_lca"]["selected_fys"] = sorted({r.fiscal_year for r in releases}, reverse=True)
        existing_manifest["dol_lca"]["files"] = updated_entries
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(json.dumps(existing_manifest, indent=2))
        status = "UPDATED"
    else:
        status = "NO_CHANGES"

    return SyncResult(
        status=status,
        checked_files=len(releases),
        downloaded_files=downloaded,
        skipped_files=skipped,
        manifest_path=str(manifest_path),
    )


def compute_remote_dol_fingerprint(
    trailing_fys: int = 2,
    all_quarters: bool = True,
    head_fn=curl_head_metadata,
    fetch_html_fn=curl_get_text,
) -> dict:
    """Fetch DOL performance page + HTTP HEAD metadata and compute a deterministic release fingerprint."""
    html = fetch_html_fn(DOL_PERFORMANCE_URL)
    releases = discover_dol_releases_from_html(
        html,
        base_url=DOL_PERFORMANCE_URL,
        trailing_fys=trailing_fys,
        all_quarters=all_quarters,
    )
    sorted_releases = sorted(releases, key=lambda r: (r.fiscal_year, r.quarter, r.filename), reverse=True)
    files_meta: list[dict] = []
    for rel in sorted_releases:
        head = head_fn(rel.url)
        files_meta.append(
            {
                "fiscal_year": rel.fiscal_year,
                "quarter": rel.quarter,
                "quarter_label": f"FY{rel.fiscal_year}_Q{rel.quarter}",
                "filename": rel.filename,
                "url": rel.url,
                "etag": head.get("etag"),
                "last_modified": head.get("last_modified"),
                "bytes": head.get("bytes"),
            }
        )
    canonical_payload = json.dumps(
        [
            {
                "filename": f["filename"],
                "etag": f["etag"] or "",
                "last_modified": f["last_modified"] or "",
                "bytes": f["bytes"] or 0,
            }
            for f in files_meta
        ],
        separators=(",", ":"),
        sort_keys=True,
    )
    digest = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()[:12]
    quarters = [f["quarter_label"] for f in files_meta]
    q_slug = "_".join(q.replace("_", "") for q in quarters[:4]) or "DOL"
    return {
        "fingerprint": digest,
        "snapshot_version": f"v_{q_slug}_{digest}",
        "quarters": quarters,
        "files": files_meta,
    }
