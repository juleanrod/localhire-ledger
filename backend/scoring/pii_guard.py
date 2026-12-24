"""Redaction guard for serving Parquet artifacts: blocks raw FEINs and outside attorney/preparer PII."""

from __future__ import annotations

import re
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq


class PiiLeakError(AssertionError):
    """Raised when a serving Parquet file leaks raw FEINs or third-party attorney/preparer columns."""


# Raw tax IDs (FEIN) and outside immigration lawyer / preparer fields must NEVER enter serving Parquet.
# Official DOL public employer point-of-contact fields (poc_email, poc_phone, poc_name, hq_address,
# worksite_address) are intentionally preserved from Form ETA-9035 public disclosures so American
# job seekers can reach out to employers directly.
FORBIDDEN_COLUMN_SUBSTRINGS: tuple[str, ...] = (
    "fein",
    "attorney",
    "preparer",
    "lawfirm",
)

RAW_FEIN_VALUE_RE = re.compile(r"\b\d{2}-\d{7}\b")


def assert_parquet_pii_free(parquet_path: Path, sample_rows: int = 2000) -> None:
    """Inspect schema and sampled string cells; raise PiiLeakError if raw FEIN or attorney/preparer leaks."""
    schema = pq.read_schema(str(parquet_path))
    bad_cols: list[str] = []
    for field in schema:
        lower = field.name.lower()
        if any(tok in lower for tok in FORBIDDEN_COLUMN_SUBSTRINGS):
            bad_cols.append(field.name)
    if bad_cols:
        raise PiiLeakError(f"Forbidden raw FEIN/attorney columns in {parquet_path.name}: {', '.join(bad_cols)}")

    string_cols = [
        field.name for field in schema if pa.types.is_string(field.type) or pa.types.is_large_string(field.type)
    ]
    if not string_cols:
        return

    pf = pq.ParquetFile(str(parquet_path))
    checked = 0
    for batch in pf.iter_batches(batch_size=min(sample_rows, 1000), columns=string_cols):
        for col_name, col_arr in zip(string_cols, batch.columns):
            for val in col_arr.to_pylist():
                if not val or not isinstance(val, str):
                    continue
                if RAW_FEIN_VALUE_RE.search(val):
                    raise PiiLeakError(f"Raw FEIN value detected in {parquet_path.name} column '{col_name}'")
        checked += batch.num_rows
        if checked >= sample_rows:
            break
