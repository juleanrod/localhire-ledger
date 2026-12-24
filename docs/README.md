# Documentation Index — Civic Labor & Direct-Hire Transparency Ledger

This directory contains the empirically grounded specification suite for the platform. Every data volume, schema, scoring, storage, and latency claim is derived directly from real U.S. DOL LCA disclosure files (`FY2026_Q4` & `FY2025_Q4`) and the 2025 U.S. Census ZCTA gazetteer profiled locally in `data/processed/empirical_profile.json`.

| Document | Purpose |
|---|---|
| [01-executive-summary.md](./01-executive-summary.md) | Mission for American job seekers, legal/defamation & zero-PII guardrails, measured DOL/Census baseline table, and serverless cost overview. |
| [02-prd.md](./02-prd.md) | Product Requirements Document: persona, non-goals, Sponsorship Intent Confidence Tiers, `0–100` Direct-Employer Classifier, Wage Floor Delta, entity resolution, and 3-view Civic Cockpit UX. |
| [03-functional-requirements.md](./03-functional-requirements.md) | Numbered, CI-testable Functional (`FR-ING`, `FR-ENT`, `FR-SCR`, `FR-GEO`, `FR-API`, `FR-UI`) and Non-Functional (`NFR`) requirements. |
| [04-bottom-up-plan.md](./04-bottom-up-plan.md) | Bottom-up technical plan (Layers 0 -> 6), technology stack rationale, and 4 Mermaid architecture/schema/pipeline/cloud sequence diagrams. |
| [05-frontend-ui-standards.md](./05-frontend-ui-standards.md) | Reusable Frontend Architecture, UI Engineering DNA, `sloplint` Tier 1 & Tier 2 gates, and the pre-verified Light-Only Civic Data Ledger `:root` CSS token matrix. |

### Profiling Scripts & Raw Evidence
- [`download_federal_data.py`](../scripts/download_federal_data.py) — HTTP/2 discovery, `--dry-run` size check, and manifest-tracked downloader.
- [`profile_dol_data.py`](../scripts/profile_dol_data.py) — `python-calamine` streaming Parquet converter, DuckDB schema/entity/score profiler, and 50-query latency benchmark.
- `data/processed/empirical_profile.json` *(generated locally; gitignored)* — Complete JSON record of measured counts, schema audit, scored employer samples, Parquet compression, and DuckDB `p50`/`p95` latencies.
