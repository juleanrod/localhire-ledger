"""Thread-safe DuckDB snapshot store reading ZSTD Parquet files with auto-reload."""

from __future__ import annotations

import json
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import duckdb


class SnapshotStore:
    """Manages an in-memory DuckDB instance backed by the active versioned Parquet snapshot."""

    def __init__(self, snapshots_dir: Path) -> None:
        self._snapshots_dir = snapshots_dir
        self._lock = threading.RLock()
        self._con: duckdb.DuckDBPyConnection | None = None
        self._latest_mtime: float = -1.0
        self.meta: dict = {}
        self.zcta_coords: dict[str, tuple[float, float]] = {}
        self.geo_index: list[dict] = []
        self._load_if_needed()

    def _load_if_needed(self) -> None:
        latest_path = self._snapshots_dir / "latest.json"
        if not latest_path.exists():
            raise FileNotFoundError(
                f"Active snapshot pointer not found at {latest_path}. Run 'python -m backend.cli build-snapshot' first."
            )
        mtime = latest_path.stat().st_mtime
        if self._con is not None and mtime == self._latest_mtime:
            return

        with self._lock:
            mtime = latest_path.stat().st_mtime
            if self._con is not None and mtime == self._latest_mtime:
                return

            pointer = json.loads(latest_path.read_text())
            snap_dir = self._snapshots_dir / pointer["path"]
            meta = json.loads((snap_dir / "meta_snapshot.json").read_text())

            new_con = duckdb.connect(":memory:")
            dim_emp = str(snap_dir / meta["files"]["dim_employer"]).replace("'", "''")
            lca_serv = str(snap_dir / meta["files"]["lca_serving"]).replace("'", "''")
            lca_all = str(snap_dir / meta["files"]["lca_all_statuses"]).replace("'", "''")
            dim_zcta = str(snap_dir / meta["files"]["dim_zcta"]).replace("'", "''")

            # Materialize hot serving tables (~11 MB Parquet) into in-memory DuckDB for sub-15ms queries
            new_con.execute(f"CREATE TABLE dim_employer AS SELECT * FROM read_parquet('{dim_emp}')")
            new_con.execute(f"CREATE TABLE lca_serving AS SELECT * FROM read_parquet('{lca_serv}')")
            new_con.execute(f"CREATE VIEW lca_all_statuses AS SELECT * FROM read_parquet('{lca_all}')")
            new_con.execute(f"CREATE TABLE dim_zcta AS SELECT * FROM read_parquet('{dim_zcta}')")

            # Load ZCTA coordinates into RAM (< 2 MB) for O(1) radius center lookups
            zcta_rows = new_con.execute("SELECT zip5, lat, lon FROM dim_zcta").fetchall()
            zcta_map = {str(z): (float(lat), float(lon)) for z, lat, lon in zcta_rows}

            # Precompute lightweight geo autocomplete index (states, top ZIPs, top cities)
            geo_items: list[dict] = []
            for st, cnt in new_con.execute(
                """
                SELECT worksite_state, COUNT(*) AS n
                FROM lca_serving
                WHERE direct_employer_score >= 70 AND worksite_state IS NOT NULL AND worksite_state != ''
                GROUP BY 1 ORDER BY 2 DESC
                """
            ).fetchall():
                geo_items.append(
                    {
                        "kind": "STATE",
                        "value": st,
                        "label": st,
                        "state": st,
                        "search_key": st.lower(),
                        "certified_direct_filings": int(cnt),
                    }
                )
            for zip5, city, st, cnt in new_con.execute(
                """
                SELECT zip5, MODE(worksite_city) AS city, MODE(worksite_state) AS st, COUNT(*) AS n
                FROM lca_serving
                WHERE direct_employer_score >= 70 AND zip5 IS NOT NULL AND LENGTH(zip5) = 5
                GROUP BY 1 ORDER BY 4 DESC LIMIT 5000
                """
            ).fetchall():
                lbl = f"{zip5} — {city}, {st}" if city else f"{zip5} — {st}"
                geo_items.append(
                    {
                        "kind": "ZIP5",
                        "value": zip5,
                        "label": lbl,
                        "state": st or "",
                        "search_key": f"{zip5} {(city or '').lower()} {(st or '').lower()}",
                        "certified_direct_filings": int(cnt),
                    }
                )
            for city, st, cnt in new_con.execute(
                """
                SELECT worksite_city, worksite_state, COUNT(*) AS n
                FROM lca_serving
                WHERE direct_employer_score >= 70 AND worksite_city IS NOT NULL AND worksite_city != ''
                GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 3000
                """
            ).fetchall():
                lbl = f"{city}, {st}"
                geo_items.append(
                    {
                        "kind": "CITY",
                        "value": lbl,
                        "label": lbl,
                        "state": st or "",
                        "search_key": f"{city.lower()} {(st or '').lower()}",
                        "certified_direct_filings": int(cnt),
                    }
                )

            old_con = self._con
            self._con = new_con
            self.meta = meta
            self.zcta_coords = zcta_map
            self.geo_index = geo_items
            self._latest_mtime = mtime
            if old_con is not None:
                old_con.close()

    @property
    def snapshot_version(self) -> str:
        self._load_if_needed()
        return str(self.meta["snapshot_version"])

    @contextmanager
    def cursor(self) -> Iterator[duckdb.DuckDBPyConnection]:
        self._load_if_needed()
        assert self._con is not None
        cur = self._con.cursor()
        try:
            yield cur
        finally:
            cur.close()

    def close(self) -> None:
        with self._lock:
            if self._con is not None:
                self._con.close()
                self._con = None
