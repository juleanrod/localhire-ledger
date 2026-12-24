"""Resilient USCIS H-1B Employer Data Hub loader (FR-ING-07)."""

from __future__ import annotations

import csv
import tempfile
from dataclasses import dataclass
from pathlib import Path

import duckdb


@dataclass(frozen=True)
class UscisLoadStatus:
    available: bool
    files_loaded: int
    total_rows: int
    distinct_employers: int


def _create_empty_uscis_table(con: duckdb.DuckDBPyConnection) -> None:
    con.execute(
        """
        CREATE OR REPLACE TABLE agg_uscis_employer (
            canonical_name_stem VARCHAR,
            initial_approvals BIGINT,
            initial_denials BIGINT,
            continuing_approvals BIGINT,
            continuing_denials BIGINT,
            approval_rate DOUBLE
        )
        """
    )


def _normalize_csv_to_utf8(src_path: Path, dst_path: Path) -> list[str]:
    raw_head = src_path.read_bytes()[:4096]
    encoding = "utf-16" if raw_head.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    text_head = raw_head.decode(encoding, errors="ignore")
    delim = "\t" if text_head.count("\t") > text_head.count(",") else ","

    headers: list[str] = []
    with (
        src_path.open("r", encoding=encoding, errors="replace", newline="") as src,
        dst_path.open("w", encoding="utf-8", newline="") as dst,
    ):
        reader = csv.reader(src, delimiter=delim)
        writer = csv.writer(dst)
        for idx, row in enumerate(reader):
            if idx == 0:
                headers = [c.strip() for c in row]
            writer.writerow(row)
    return headers


def load_uscis_hub_table(con: duckdb.DuckDBPyConnection, uscis_paths: list[Path] | None) -> UscisLoadStatus:
    """Load USCIS H-1B Employer Data Hub CSV files into agg_uscis_employer, degrading cleanly if absent."""
    valid_paths = [p for p in (uscis_paths or []) if p.exists() and p.is_file()]
    if not valid_paths:
        _create_empty_uscis_table(con)
        return UscisLoadStatus(available=False, files_loaded=0, total_rows=0, distinct_employers=0)

    union_queries: list[str] = []
    with tempfile.TemporaryDirectory(prefix="localhire_uscis_") as tmp_dir:
        for idx, path in enumerate(valid_paths):
            utf8_csv = Path(tmp_dir) / f"uscis_{idx}.csv"
            headers = _normalize_csv_to_utf8(path, utf8_csv)
            cols_map = {h.lower(): h for h in headers}

            emp_col = next((v for k, v in cols_map.items() if "employer" in k and "petition" in k), None) or next(
                (v for k, v in cols_map.items() if "employer" in k), None
            )
            init_app = next((v for k, v in cols_map.items() if "initial" in k and "approv" in k), None)
            init_den = next((v for k, v in cols_map.items() if "initial" in k and "deni" in k), None)
            cont_app = next((v for k, v in cols_map.items() if "continu" in k and "approv" in k), None)
            cont_den = next((v for k, v in cols_map.items() if "continu" in k and "deni" in k), None)
            if not emp_col:
                continue

            tname = f"raw_uscis_{idx}"
            con.execute(
                f"CREATE OR REPLACE TEMP TABLE {tname} AS SELECT * FROM read_csv_auto(?, all_varchar=true, header=true)",
                [str(utf8_csv)],
            )

            def q(col: str | None) -> str:
                return f'"{col}"' if col else "NULL"

            union_queries.append(
                f"""
                SELECT
                    TRIM(REGEXP_REPLACE(
                        REGEXP_REPLACE(
                            REGEXP_REPLACE(UPPER(COALESCE({q(emp_col)}, '')), '[^A-Z0-9 ]', ' ', 'g'),
                            '\\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|LP|LLP|PC|PLLC|NA|USA|US)\\b',
                            '', 'g'
                        ),
                        '\\s+', ' ', 'g'
                    )) AS canonical_name_stem,
                    COALESCE(TRY_CAST(REPLACE({q(init_app)}, ',', '') AS BIGINT), 0) AS initial_approvals,
                    COALESCE(TRY_CAST(REPLACE({q(init_den)}, ',', '') AS BIGINT), 0) AS initial_denials,
                    COALESCE(TRY_CAST(REPLACE({q(cont_app)}, ',', '') AS BIGINT), 0) AS continuing_approvals,
                    COALESCE(TRY_CAST(REPLACE({q(cont_den)}, ',', '') AS BIGINT), 0) AS continuing_denials
                FROM {tname}
                WHERE {q(emp_col)} IS NOT NULL AND TRIM({q(emp_col)}) != ''
                """
            )

        if not union_queries:
            _create_empty_uscis_table(con)
            return UscisLoadStatus(available=False, files_loaded=0, total_rows=0, distinct_employers=0)

        con.execute(
            f"""
            CREATE OR REPLACE TABLE agg_uscis_employer AS
            WITH raw_u AS ({' UNION ALL '.join(union_queries)}),
            grouped AS (
                SELECT
                    canonical_name_stem,
                    SUM(initial_approvals) AS initial_approvals,
                    SUM(initial_denials) AS initial_denials,
                    SUM(continuing_approvals) AS continuing_approvals,
                    SUM(continuing_denials) AS continuing_denials
                FROM raw_u
                WHERE canonical_name_stem != ''
                GROUP BY canonical_name_stem
            )
            SELECT
                canonical_name_stem,
                initial_approvals,
                initial_denials,
                continuing_approvals,
                continuing_denials,
                CASE
                    WHEN (initial_approvals + initial_denials + continuing_approvals + continuing_denials) > 0
                    THEN ROUND(
                        CAST(initial_approvals + continuing_approvals AS DOUBLE) /
                        CAST(initial_approvals + initial_denials + continuing_approvals + continuing_denials AS DOUBLE),
                        4
                    )
                    ELSE NULL
                END AS approval_rate
            FROM grouped
            """
        )

    distinct_emp = int(con.execute("SELECT COUNT(*) FROM agg_uscis_employer").fetchone()[0])
    total_rows = int(
        con.execute(
            "SELECT COALESCE(SUM(initial_approvals + initial_denials + continuing_approvals + continuing_denials), 0) "
            "FROM agg_uscis_employer"
        ).fetchone()[0]
    )
    return UscisLoadStatus(
        available=distinct_emp > 0,
        files_loaded=len(union_queries),
        total_rows=total_rows,
        distinct_employers=distinct_emp,
    )
