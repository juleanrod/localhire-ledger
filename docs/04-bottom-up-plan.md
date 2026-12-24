# 04 — Bottom-Up Technical Architecture & Implementation Plan

This plan builds the platform **strictly bottom-up**, starting from our completed **Layer 0 empirical baseline** (`data/raw/` + `data/processed/empirical_profile.json`) so every upper layer rests on verified schemas, real latency budgets, and automated quality gates.

---

## 1. Technology Stack & Rationale (Grounded in Empirical Measurements)

| Layer | Technology | Version / Spec | Why This Choice (Measured Evidence) |
|---|---|---|---|
| **HTTP Acquisition** | Native `curl` (HTTP/2) + `BeautifulSoup4` | System `curl`, `bs4 4.15` | `dol.gov` Akamai/CloudFront rejects HTTP/1.1 `httpx` and spoofed UAs (`403` / exit `56`), while native HTTP/2 `curl` fetches `dol.gov` (`200 OK`) and `www2.census.gov` reliably and catches FY2025 vs. FY2026 URL path shifts dynamically. |
| **Excel Streaming** | `python-calamine` + `pyarrow` | Python `3.12`, `calamine 0.11`, `pyarrow 27` | Streams `151.91 MB` of `.xlsx` (`237,787` rows × `98` cols) into typed ZSTD staging Parquet in `49.16s` at `1.28 GB` peak RSS (vs. `5+ GB` RAM / `4+ min` in `openpyxl`). |
| **Analytical Engine & Storage** | `DuckDB` + `Parquet (ZSTD)` | `duckdb 2.0.1` | Compresses `151.91 MB` raw `.xlsx` into **`7.79 MB`** PII-free serving Parquet (`~31 MB` for full 8-quarter trailing 2-FY window) with **`18.73 ms` p50 / `40.99 ms` p95** across 50 geo/wage/score queries. Eliminates always-on Cloud SQL (`\$40+/mo`) and BigQuery query costs. |
| **Read-Only API** | `FastAPI` + `Uvicorn` + `Pydantic v2` | Python `3.12` | Stateless `GET`-only REST service reading an in-process read-only DuckDB connection over the local/GCS Parquet snapshot; automatic OpenAPI contracts and `ETag` caching. |
| **Frontend Cockpit** | `Vite` + `React` + `TypeScript` (`strict`) + `Tailwind CSS v4` | Node `25`, TS `strict`, `@theme inline` | Satisfies `05-frontend-ui-standards.md` directly: single-source `:root` tokens, zero external font CDN blocking, native `<dialog>` & `popover="manual"` `<Select>`, container-query sticky `<table>`, and zero-backend `localStorage` Kanban tracker. |
| **Static Quality Gate** | `scripts/sloplint.mjs --strict` + `pytest` | Zero-dep Node ESM + `pytest` | Enforces Tier 1 (`F01`–`F10`) & Tier 2 (`R01`–`R04`) frontend anti-slop gates, WCAG contrast math, schema-drift failures, and zero-PII Parquet assertions in CI. |
| **Serverless Cloud** | **Google Cloud Storage + Cloud Run Service + Cloud Run Job + Cloud Scheduler** | GCP Free/Low Tier | Daily Cloud Scheduler triggers a transient Cloud Run Job (`2 vCPU / 4 GB RAM`) to check DOL `ETag`s and atomically swap a GCS `latest.json` snapshot pointer; public API/UI runs on Cloud Run (`min-instances=0`) for `\$0–\$3/month`. |

---

## 2. System Architecture & Data-Flow Diagrams

### 2.1 Bottom-Up Layered Architecture

```mermaid
flowchart TD
    L0["Layer 0: Federal Data Baseline (DOL LCA xlsx, Census ZCTA, USCIS Hub CSV)"]
    L1["Layer 1: Schema Contract, Calamine Streamer and Geo Normalizer (Python 3.12)"]
    L2["Layer 2: Hashed-FEIN Entity Resolver, PII Stripper and Direct-Employer Scorer (DuckDB)"]
    L3["Layer 3: PII-Free ZSTD Parquet Snapshot and Stateless FastAPI Read API"]
    L4["Layer 4: Civic Light Design System, discourse.ts, Native Web Primitives and sloplint.mjs"]
    L5["Layer 5: Workflow Cockpit Views (Triage Split-Pane, localStorage Board, Filing Ledger)"]
    L6["Layer 6: Serverless GCP Packaging (GCS Atomic Pointer, Cloud Run Job, Cloud Run Service)"]
    QG["Continuous Quality Gates (pytest Schema/PII Tests + sloplint --strict + tsc -b)"]

    L0 --> L1
    L1 --> L2
    L2 --> L3
    L3 --> L4
    L4 --> L5
    L5 --> L6
    L1 -.-> QG
    L2 -.-> QG
    L4 -.-> QG
    L5 -.-> QG
```

### 2.2 Analytical & Serving Data Model

```mermaid
erDiagram
    META_SNAPSHOT {
        string snapshot_version PK
        date dataset_min_decision_date
        date dataset_max_decision_date
        string fiscal_quarters_loaded
        int total_certified_filings
        int direct_employer_count
        boolean uscis_crosscheck_available
    }

    DIM_EMPLOYER {
        string legal_entity_id PK
        string parent_group_id
        string display_name
        string canonical_name_stem
        string corporate_domain
        string hq_state
        string hq_zip5
        string primary_naics
        int direct_employer_score
        string score_factors_json
        float secondary_entity_rate
        float h1b_dependent_rate
        float level_1_2_share
        int trailing_12m_external_filings
        float median_wage_floor_delta_usd
    }

    FACT_LCA_FILING {
        string case_number PK
        string legal_entity_id FK
        string zip5 FK
        string case_status
        string visa_class
        date received_date
        date decision_date
        date begin_date
        string job_title
        string soc_code
        string soc_title
        string worksite_city
        string worksite_state
        boolean is_external_or_transfer
        string intent_tier
        string pw_wage_level
        float annual_offered_wage
        float annual_prevailing_wage
        float wage_floor_delta
        boolean wage_anomaly
    }

    DIM_ZCTA {
        string zip5 PK
        float lat
        float lon
    }

    AGG_USCIS_EMPLOYER {
        string canonical_name_stem PK
        int fiscal_year PK
        int initial_approvals
        int initial_denials
        int continuing_approvals
        int continuing_denials
    }

    LOCAL_OUTREACH_ITEM {
        string id PK
        string legal_entity_id
        string stage
        string target_role
        string notes
        string updated_at
    }

    DIM_EMPLOYER ||--o{ FACT_LCA_FILING : "files"
    DIM_ZCTA ||--o{ FACT_LCA_FILING : "locates"
    DIM_EMPLOYER ||--o{ AGG_USCIS_EMPLOYER : "corroborates"
    DIM_EMPLOYER ||--o{ LOCAL_OUTREACH_ITEM : "tracked_in_browser"
```

### 2.3 Ingestion, PII-Stripping & Direct-Employer Scoring Pipeline

```mermaid
flowchart LR
    RAW_DOL["DOL Quarterly LCA xlsx (Q1 to Q4 x 2 FYs)"]
    RAW_ZCTA["Census ZCTA5 Gazetteer (Pipe-Delimited txt)"]
    RAW_USCIS["USCIS H-1B Hub CSV (Optional Cross-Check)"]

    VAL["Schema-Drift Contract Validator (Hard Fail on Missing Core Cols)"]
    CAL["Calamine 50k-Row Streamer (pa.string Staging Parquet)"]
    DEDUP["DuckDB CASE_NUMBER Dedup + Yes/No Flag & Unit Wage Normalizer"]
    PII["Server-Side Domain Extractor + SHA-256 FEIN Hash + Hard PII Drop"]
    SCORE["Direct-Employer Classifier (0-100 Score + Factors) + Intent Tier"]
    GATE["Zero-PII Column Assertion Gate"]
    OUT["ZSTD Serving Parquet (lca_serving.parquet + dim_employer.parquet)"]

    RAW_DOL --> VAL --> CAL --> DEDUP
    RAW_ZCTA --> DEDUP
    RAW_USCIS --> SCORE
    DEDUP --> PII --> SCORE --> GATE --> OUT
```

### 2.4 Serverless Google Cloud Refresh & Zero-Database Serving Sequence

```mermaid
sequenceDiagram
    participant CS as Cloud Scheduler (Daily 06:00 UTC)
    participant JOB as Cloud Run Job (Ingest Container)
    participant DOL as DOL Performance Portal
    participant GCS as Cloud Storage Bucket
    participant API as Cloud Run Service (FastAPI + DuckDB)
    participant UI as Browser Civic Cockpit (localStorage)

    CS->>JOB: Trigger daily release check
    JOB->>DOL: HTTP/2 GET performance page + HEAD xlsx files
    JOB->>GCS: Compare ETag/Last-Modified with manifest.json
    alt No new DOL quarterly drop
        JOB-->>CS: Exit 0 (NO_CHANGES in < 5s)
    else New or revised DOL quarter detected
        JOB->>DOL: Stream download changed quarter xlsx
        JOB->>JOB: Validate schema, strip PII, score entities, build ZSTD Parquet
        JOB->>GCS: Upload snapshots/vYYYYMMDD/lca_serving.parquet + dim_employer.parquet
        JOB->>GCS: Atomically overwrite latest.json pointer
    end
    UI->>API: GET /api/v1/employers?zip5=94105&radius_miles=25&min_score=70
    API->>GCS: Check latest.json pointer (cached in memory / local /tmp)
    API->>API: Query read-only DuckDB over ZSTD Parquet (< 45 ms p95)
    API-->>UI: 200 OK JSON + ETag (snapshot_version)
```

---

## 3. Bottom-Up Build Sequence (Starting Post-Download)

### Layer 0 — Empirical Data Baseline (Completed)
* **Artifacts in place:** `scripts/download_federal_data.py`, `scripts/profile_dol_data.py`, `data/raw/ingested_manifest.json`, `data/processed/empirical_profile.json`.
* **Key baseline findings carried forward:** DOL FY2025/FY2026 `_Q4.xlsx` files are standalone single quarters (`~119k` rows/quarter); URL path moved to `/media/` in FY2026; boolean flags use `'Yes'`/`'No'`; `EMPLOYER_FEIN` is `100%` populated (hash it, never expose raw); 2025 Census ZCTA uses pipe `|` delimiter.

### Layer 1 — Production Ingestion, Schema Contract & Geo/USCIS Loaders (`backend/ingestion/`)
* **Modules to build:**
  - `backend/ingestion/manifest.py`: Dynamic DOL HTTP/2 discovery for **all 4 quarters (`Q1`–`Q4`) across trailing 2 FYs** with `ETag`/`Last-Modified` skip logic.
  - `backend/ingestion/schema_contract.py`: Explicit FY column alias map + `validate_schema()` that raises `SchemaDriftError` loudly on missing required columns.
  - `backend/ingestion/calamine_stream.py`: Reusable `50,000`-row `python-calamine` -> `pa.string()` ZSTD staging Parquet writer.
  - `backend/ingestion/zcta_loader.py` & `backend/ingestion/uscis_loader.py`: Delimiter-detecting Census ZCTA5 loader (`|` vs `\t`) and resilient USCIS Hub CSV/XLSX loader (`UTF-16`/`UTF-8`).
* **Verification Gate:** `pytest backend/tests/test_ingestion.py` verifies schema-drift failure on tampered headers, `'Yes'`/`'Y'` boolean parity, pay-unit annualization, and `>= 97%` ZCTA match rate.

### Layer 2 — Entity Resolution, PII Sanitizer & Direct-Employer Scoring (`backend/scoring/`)
* **Modules to build:**
  - `backend/scoring/domain_filters.py`: Configurable law-firm & free-webmail exclusion lists + curated outsourcing/staffing vendor seed list.
  - `backend/scoring/entity_resolver.py`: Salted `SHA-256` `legal_entity_id` from `EMPLOYER_FEIN` (with canonical name + HQ ZIP5 fallback) and `parent_group_id` via `corporate_domain`.
  - `backend/scoring/classifier.py`: Deterministic `0–100` `direct_employer_score` with itemized `score_factors_json`, Sponsorship Intent Confidence Tier (`HIGH`/`MEDIUM`/`LOW`/`EXCLUDED`), and `dataset_max_decision_date`-anchored `trailing_90d` / `trailing_12m` velocity.
  - `backend/scoring/build_snapshot.py`: Compiles `dim_employer.parquet`, `lca_serving.parquet`, `lca_all_statuses.parquet`, and `meta_snapshot.json`, enforcing the **Hard Zero-PII Column Assertion**.
* **Verification Gate:** `pytest backend/tests/test_scoring.py` asserts `0` PII/FEIN columns in serving Parquets, confirms top-15 known body shops score `< 40`, confirms top direct employers score `>= 70`, and prints a spot-check precision table.

### Layer 3 — Stateless FastAPI + In-Process Read-Only DuckDB Server (`backend/api/`)
* **Modules to build:**
  - `backend/api/db.py`: Read-only DuckDB connection manager querying ZSTD Parquet snapshots (auto-refreshing when `latest.json` changes).
  - `backend/api/schemas.py`: Strict Pydantic v2 response models + Careers/ATS deep-search URL builder.
  - `backend/api/routes.py`: Implements `GET /api/v1/meta`, `/api/v1/employers`, `/api/v1/employers/{employer_id}`, `/api/v1/filings` (`json` and capped `csv`), and `/api/v1/geo/suggest`, with parameterized SQL and `ETag` response headers.
* **Verification Gate:** `pytest backend/tests/test_api.py` + 50-query latency load test confirming `p95 <= 60 ms` and `0` PII keys in JSON payloads.

### Layer 4 — Frontend Foundation, `sloplint.mjs` & Native Web Primitives (`frontend/`)
* **Build BEFORE any page views:**
  - Scaffold `Vite + React + TypeScript (strict, noUnusedLocals, noUnusedParameters) + Tailwind CSS v4`.
  - Author `scripts/sloplint.mjs --strict` implementing all Tier 1 (`F01`–`F10`) and Tier 2 (`R01`–`R04`) checks from [05-frontend-ui-standards.md](./05-frontend-ui-standards.md).
  - Author `frontend/src/index.css` with our pre-verified **Light-Only Civic Data Ledger** `:root` tokens (`@theme inline`), `overflow-x: clip`, `:focus-visible` 2px outline, `@media (prefers-reduced-motion: reduce)`, and `@media (forced-colors: active)`.
  - Author `frontend/src/lib/discourse.ts` mapping every backend enum to approved civic copy.
  - Build reusable native primitives: `DialogModal` (`<dialog>.showModal()`), `TopLayerSelect` (`popover="manual"` + viewport-aware flip + combobox/listbox keyboard nav), `SheetDrawer`, and `StickyDataTable` (`container-type: inline-size` + sticky `<thead>`).
* **Verification Gate:** `node scripts/sloplint.mjs frontend/src --strict` exits `0` (`FAIL=0 REFLEX=0 STATUS=CLEAN`) and `tsc -b && vite build` exits `0`.

### Layer 5 — Civic Cockpit Views & Browser-Local Outreach Tracker (`frontend/src/views/`)
* **Modules to build:**
  - `AppShell.tsx`: Sticky `[`-collapsible rail (`240px` ↔ `56px`), live Data Freshness header bar from `/api/v1/meta`, and global `⌘K` Command Palette (`<dialog>`).
  - `TriageCockpit.tsx`: `lg:h-dvh` split-pane with `h-8` `<search>` filter horizon (URL-synced), 2-zone employer queue cards, and right-pane `EmployerDossier` (score breakdown, Wage Floor Delta table, copyable **Local-Talent Value Brief** with `aria-live="polite"`, and single primary `Search Official Careers` CTA).
  - `OutreachBoard.tsx`: Browser `localStorage` (`localhire_board_v1`) Kanban board (`Saved`, `Applied`, `Interviewing`, `Outcome`) with 2-zone cards, `24px` micro-controls, slide-over notes `Sheet`, JSON Export/Import, and **Worker Rights Drawer** (DOJ IER `8 U.S.C. § 1324b` & DOL WHD Form WH-4 links).
  - `FilingLedger.tsx`: Document-scroll semantic `<table>` with `tabular-nums slashed-zero`, `<details><summary>` row metadata disclosures, and filtered CSV export.
* **Verification Gate:** `sloplint.mjs --strict`, `tsc -b && vite build`, keyboard-only audit (`Tab`, `Esc`, Arrow keys, `[`, `⌘K`), and responsive checks at `1440px` (`100dvh` split containment) and `375px` (`0px` horizontal overflow).

### Layer 6 — Containerization & Serverless Google Cloud Deployment (`deploy/`)
* **Artifacts to build:**
  - `deploy/Dockerfile.app`: Multi-stage build compiling Vite static bundle into FastAPI (`StaticFiles`) for single-container Cloud Run deployment (`min-instances=0`, `1 vCPU / 512 MB–1 GB RAM`).
  - `deploy/Dockerfile.ingest`: Python 3.12 + `curl` + `calamine` + `duckdb` Cloud Run Job image (`2 vCPU / 4 GB RAM`).
  - `deploy/gcp_setup.sh`: Idempotent `gcloud` script provisioning the GCS snapshot bucket, Cloud Run Service, Cloud Run Job, and daily `06:00 UTC` Cloud Scheduler trigger.
* **Verification Gate:** Local Docker smoke test against `lca_serving.parquet`, followed by Cloud Run deployment and live `/api/v1/meta` + p95 latency verification.
