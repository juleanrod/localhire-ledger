"""Central configuration and filesystem paths for LocalHire Ledger."""

from __future__ import annotations

import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("LOCALHIRE_DATA_DIR", str(ROOT_DIR / "data")))
RAW_DIR = DATA_DIR / "raw"
PROC_DIR = DATA_DIR / "processed"
SNAPSHOTS_DIR = Path(os.environ.get("LOCALHIRE_SNAPSHOTS_DIR", str(DATA_DIR / "snapshots")))
LATEST_POINTER = SNAPSHOTS_DIR / "latest.json"
MANIFEST_PATH = RAW_DIR / "ingested_manifest.json"

# Deterministic default salt ensures legal_entity_id hashes stay stable across
# quarterly refreshes so browser localStorage bookmarks remain valid.
ENTITY_HASH_SALT = os.environ.get("LOCALHIRE_ENTITY_SALT", "localhire-civic-ledger-v1")
