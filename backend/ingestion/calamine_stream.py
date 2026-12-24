"""Low-memory streaming .xlsx to ZSTD Parquet converter using python-calamine (FR-ING-04)."""

from __future__ import annotations

import time
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
from python_calamine import CalamineWorkbook

from backend.ingestion.schema_contract import validate_schema


def stream_xlsx_to_staging_parquet(
    xlsx_path: Path,
    out_parquet: Path,
    batch_size: int = 50_000,
    reuse_existing: bool = True,
) -> dict:
    """Validate DOL schema on row 0 and stream batches into a string-typed ZSTD Parquet file."""
    if reuse_existing and out_parquet.exists() and out_parquet.stat().st_size > 0:
        schema_names = pq.read_schema(str(out_parquet)).names
        validate_schema(schema_names, source_name=out_parquet.name)
        meta = pq.read_metadata(str(out_parquet))
        return {
            "source_xlsx": xlsx_path.name,
            "staging_parquet": str(out_parquet),
            "row_count": meta.num_rows,
            "column_count": len(schema_names),
            "reused": True,
            "parse_seconds": 0.0,
        }

    t0 = time.perf_counter()
    wb = CalamineWorkbook.from_path(str(xlsx_path))
    sheet_name = wb.sheet_names[0]
    rows_iter = iter(wb.get_sheet_by_name(sheet_name).to_python())

    raw_header = next(rows_iter)
    headers = [str(c).strip().upper() if c is not None else f"COL_{i}" for i, c in enumerate(raw_header)]
    # Fail fast before streaming if required columns drifted.
    validate_schema(headers, source_name=xlsx_path.name)

    seen: dict[str, int] = {}
    unique_headers: list[str] = []
    for h in headers:
        if h in seen:
            seen[h] += 1
            unique_headers.append(f"{h}_{seen[h]}")
        else:
            seen[h] = 0
            unique_headers.append(h)

    schema = pa.schema([(col, pa.string()) for col in unique_headers])
    num_cols = len(unique_headers)

    out_parquet.parent.mkdir(parents=True, exist_ok=True)
    tmp_parquet = out_parquet.with_suffix(".parquet.part")
    writer = pq.ParquetWriter(str(tmp_parquet), schema, compression="zstd")
    total_rows = 0
    buf: list[list[str | None]] = [[] for _ in range(num_cols)]

    def flush() -> None:
        nonlocal buf
        arrays = [pa.array(col_vals, type=pa.string()) for col_vals in buf]
        writer.write_batch(pa.RecordBatch.from_arrays(arrays, schema=schema))
        buf = [[] for _ in range(num_cols)]

    try:
        for row in rows_iter:
            if not any(v is not None and str(v).strip() != "" for v in row):
                continue
            rlen = len(row)
            for i in range(num_cols):
                val = row[i] if i < rlen else None
                if val is None:
                    buf[i].append(None)
                else:
                    s = str(val).strip()
                    buf[i].append(s if s != "" else None)
            total_rows += 1
            if total_rows % batch_size == 0:
                flush()
        if buf[0]:
            flush()
    finally:
        writer.close()

    tmp_parquet.replace(out_parquet)
    return {
        "source_xlsx": xlsx_path.name,
        "staging_parquet": str(out_parquet),
        "row_count": total_rows,
        "column_count": num_cols,
        "reused": False,
        "parse_seconds": round(time.perf_counter() - t0, 2),
    }
