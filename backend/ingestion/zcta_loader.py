"""U.S. Census National ZCTA Gazetteer loader with delimiter auto-detection (FR-ING-06)."""

from __future__ import annotations

from pathlib import Path

import duckdb


def detect_zcta_delimiter(txt_path: Path) -> str:
    """Detect pipe ('|', used in 2025+) vs tab ('\\t', used in <=2024) Gazetteer delimiter."""
    with txt_path.open("r", encoding="utf-8", errors="ignore") as f:
        header = f.readline()
    return "|" if header.count("|") > header.count("\t") else "\t"


def load_zcta_table(con: duckdb.DuckDBPyConnection, txt_path: Path) -> int:
    """Create dim_zcta(zip5, lat, lon) in DuckDB and return loaded ZCTA5 row count."""
    delim = detect_zcta_delimiter(txt_path)
    con.execute(
        f"""
        CREATE OR REPLACE TABLE dim_zcta AS
        SELECT
            LPAD(TRIM(GEOID), 5, '0') AS zip5,
            TRY_CAST(TRIM(INTPTLAT) AS DOUBLE) AS lat,
            TRY_CAST(TRIM(INTPTLONG) AS DOUBLE) AS lon
        FROM read_csv(
            ?,
            delim='{delim}',
            header=true,
            all_varchar=true,
            ignore_errors=true
        )
        WHERE TRIM(GEOID) IS NOT NULL
          AND LENGTH(TRIM(GEOID)) = 5
          AND TRY_CAST(TRIM(INTPTLAT) AS DOUBLE) IS NOT NULL
          AND TRY_CAST(TRIM(INTPTLONG) AS DOUBLE) IS NOT NULL
        """,
        [str(txt_path)],
    )
    return int(con.execute("SELECT COUNT(*) FROM dim_zcta").fetchone()[0])
