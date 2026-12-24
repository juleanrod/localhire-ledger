# 03 — Functional & Non-Functional Requirements

All requirements below are uniquely numbered and directly testable in CI (`pytest` for backend/pipeline, `sloplint.mjs` + `tsc -b` + Playwright/keyboard checks for frontend).

---

## 1. Data Ingestion & Schema Validation (`FR-ING`)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| `FR-ING-01` | **Dynamic DOL Release Discovery (All 4 Quarters per FY):** The ingestion job shall scrape `https://www.dol.gov/agencies/eta/foreign-labor/performance` using native HTTP/2 (`curl` or HTTP/2 client without spoofed browser UA) and resolve all `LCA_Disclosure_Data_FY{YYYY}_Q{1-4}.xlsx` links for the **trailing 2 Fiscal Years** (all available quarters `Q1`–`Q4` per FY, because empirical profiling proved FY2025/FY2026 `_Q4.xlsx` files are standalone single quarters and DOL shifted URLs from `/sites/dolgov/files/ETA/oflc/pdfs/` to `/media/`). | Given live DOL HTML, parser discovers every quarter file for the 2 latest FYs regardless of URL path prefix, excluding `Worksites` and `Appendix_A` archives. |
| `FR-ING-02` | **Idempotent Manifest & Change Detection:** Before downloading any `.xlsx`, the job shall issue an HTTP `HEAD` request and compare `ETag`, `Last-Modified`, and `Content-Length` against `ingested_manifest.json` (or GCS manifest). Unchanged files shall be skipped in `< 2 seconds`. | Re-running ingestion when no new DOL drop exists performs `0` full file downloads and exits `0` with `status="NO_CHANGES"`. |
| `FR-ING-03` | **Schema-Drift Mapping & Loud Contract Failure:** Every parsed `.xlsx` shall pass `validate_schema(headers, fiscal_year)` mapping known column aliases to canonical internal names. If any required core column (e.g., `CASE_NUMBER`, `CASE_STATUS`, `DECISION_DATE`, `EMPLOYER_NAME`, `WORKSITE_POSTAL_CODE`, `WAGE_RATE_OF_PAY_FROM`, `PREVAILING_WAGE`, `SECONDARY_ENTITY`, `H_1B_DEPENDENT`) is missing, the pipeline shall **abort with non-zero exit code** and never overwrite the active serving snapshot. | Unit test with a renamed or dropped required header raises `SchemaDriftError` and leaves the previous `latest.json` pointer untouched. |
| `FR-ING-04` | **Low-Memory Streaming `.xlsx` Parser:** The ingestion job shall stream `.xlsx` rows in `50,000`-row batches using `python-calamine` into `pa.string()` staging Parquet files (`ZSTD`) before SQL type casting in DuckDB. | Parsing two `76 MB` `.xlsx` files completes in `< 60s` with peak RSS `< 1.5 GB` and zero Arrow type-inference crashes on dirty cells. |
| `FR-ING-05` | **Deterministic Deduplication & Boolean Normalization:** Records across all ingested quarterly files shall deduplicate on `CASE_NUMBER` keeping the row with the latest `DECISION_DATE` (tie-break: latest `RECEIVED_DATE`). Boolean DOL columns (`SECONDARY_ENTITY`, `H_1B_DEPENDENT`, `WILLFUL_VIOLATOR`) shall normalize `UPPER(TRIM(v)) IN ('Y', 'YES')` -> `TRUE`, else `FALSE`. | Duplicate `CASE_NUMBER` rows produce exactly `1` output row; both `'Yes'` (FY25/26) and `'Y'` (legacy) map identically to `TRUE`. |
| `FR-ING-06` | **Census ZCTA5 Geography Ingestion:** The pipeline shall download and parse the latest U.S. Census National ZCTA Gazetteer (`2025_Gaz_zcta_national.zip`), auto-detecting pipe `\|` vs. tab `\t` delimiters, and load `(zip5, lat, lon)` for all `33,791+` ZCTAs. Worksite and HQ postal codes shall extract leading 5 digits (`^([0-9]{5})`); malformed ZIPs shall be logged and counted in metadata. | `>= 97%` of certified DOL worksites match a valid ZCTA5 centroid with non-null `lat`/`lon`. |
| `FR-ING-07` | **USCIS H-1B Employer Data Hub Cross-Check (Resilient):** The pipeline shall support ingesting USCIS H-1B Employer Data Hub annual CSV/XLSX files (auto-detecting UTF-16 vs. UTF-8 and `\t` vs. `,`) from either a verified direct URL or a pre-staged GCS/local folder (`data/raw/uscis/`), cross-joining employer-level `initial_approvals`, `initial_denials`, `continuing_approvals`, and `continuing_denials`. If `uscis.gov` blocks automated scraping, DOL ingestion shall still succeed and set `uscis_crosscheck_available = false` in `/api/v1/meta`. | Pipeline completes cleanly whether USCIS files are present or absent; when present, USCIS totals attach to matched `dim_employer` records. |

---

## 2. Entity Resolution, Zero-PII & Enrichment (`FR-ENT`)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| `FR-ENT-01` | **Legal-Entity Hashing & Subsidiary Parent Grouping:** Compute `legal_entity_id = SUBSTR(SHA256(salt \|\| TRIM(EMPLOYER_FEIN)), 1, 16)` when `EMPLOYER_FEIN` is present (fallback: `canonical_name_stem \|\| '|' \|\| hq_zip5`). Compute `parent_group_id = COALESCE(corporate_domain, legal_entity_id)` so multi-FEIN corporate families (e.g., Amazon subsidiaries) can be aggregated cleanly. | `100%` of filings receive a deterministic `legal_entity_id` and `parent_group_id`; raw `EMPLOYER_FEIN` never appears in output tables. |
| `FR-ENT-02` | **Corporate Domain Extraction & Exclusion Filter:** Extract domain from `EMPLOYER_POC_EMAIL`, discarding known immigration law firms (configurable blocklist in `backend/scoring/domain_filters.py`) and free webmail providers (`gmail.com`, `yahoo.com`, `outlook.com`, etc.). | Law-firm domains (e.g., `fragomen.com`, `bal.com`, `envoyglobal.com`) and `gmail.com` resolve to `corporate_domain = NULL`. |
| `FR-ENT-03` | **Hard Zero-PII Output Assertion:** Before atomic snapshot publication, an automated gate shall inspect every column name and sample values of `lca_serving.parquet` and `dim_employer.parquet`, failing the build if any column contains `poc`, `attorney`, `preparer`, `email`, `phone`, `first_name`, `last_name`, or `fein`. | Automated `pytest` PII audit passes `100%` on every generated serving Parquet; zero personal contact fields exist in any HTTP API response. |
| `FR-ENT-04` | **Official Careers & Direct-ATS Search Routing:** For every employer entity, generate deterministic external search URLs: (a) official domain careers search (`https://www.google.com/search?q=site:{corporate_domain}+careers+{job_title}+{city}` when `corporate_domain` is present), and (b) direct ATS search (`site:boards.greenhouse.io OR site:jobs.lever.co OR site:myworkdayjobs.com "{display_name}" {city}`). | Every Employer Dossier renders at least one working direct-hire search link with properly URL-encoded query parameters and `rel="noopener noreferrer"`. |

---

## 3. Scoring, Wage Normalization & Velocity (`FR-SCR`)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| `FR-SCR-01` | **Pay-Unit Annualization & Anomaly Quarantine:** Convert `WAGE_RATE_OF_PAY_FROM`, `WAGE_RATE_OF_PAY_TO`, and `PREVAILING_WAGE` to annual USD (`Year: *1`, `Month: *12`, `Bi-Weekly: *26`, `Week: *52`, `Hour: *2080`). Flag rows with `annual_offered_wage < 15000` or `> 2000000` as `wage_anomaly = true` and exclude them from aggregate medians. | Unit tests verify exact annualization across all 5 units and verify `wage_anomaly = true` rows do not skew employer median pay. |
| `FR-SCR-02` | **Wage Floor Delta & Level I/II Concentration:** Compute `wage_floor_delta = annual_offered_wage - annual_prevailing_wage`, `wage_floor_delta_pct`, and employer-level `level_1_2_share` (proportion of certified filings at `PW_WAGE_LEVEL` `I` or `II`). | Non-anomalous certified rows with valid prevailing wages expose numeric `wage_floor_delta` and `pw_wage_level` (`I`, `II`, `III`, `IV`, `UNSPECIFIED`). |
| `FR-SCR-03` | **Transparent `0–100` Direct-Employer Classifier:** Compute `direct_employer_score` per `legal_entity_id` (and weighted average per `parent_group_id`) using the weighted formula in PRD `§3.2`, storing a structured `score_factors` array (e.g., `[{"code": "SECONDARY_ENTITY_RATE", "delta": -44, "value": 0.988}]`) so users can inspect *why* any company received its score. | Top-15 known staffing/body-shop firms score `< 40`; major direct product employers (Amazon, Apple, Microsoft, Google, Meta, NVIDIA) score `>= 70`; every employer returns non-empty `score_factors` when `< 100`. |
| `FR-SCR-04` | **Sponsorship Intent Confidence Tier:** Assign `HIGH`, `MEDIUM`, `LOW`, or `EXCLUDED` per PRD `§3.1`. Default Triage views show `HIGH` and `MEDIUM` (`CASE_STATUS = 'CERTIFIED'` and `NEW_EMPLOYMENT > 0 OR CHANGE_EMPLOYER > 0`). | Pure renewal (`CONTINUED_EMPLOYMENT`) and amendment (`AMENDED_PETITION`) rows are tagged `LOW` and hidden by default in Triage. |
| `FR-SCR-05` | **Dataset-Anchored Trailing Velocity Windows:** Compute `trailing_90d_external` and `trailing_12m_external` filing counts anchored strictly to **`dataset_max_decision_date`** (`MAX(decision_date)` of the loaded snapshot), **never** wall-clock `CURRENT_DATE`, so quarterly DOL lag never artificially decays counts to zero. | Velocity counts remain invariant when the system clock advances between quarterly DOL releases; UI displays the exact anchor date. |

---

## 4. Geographic Search (`FR-GEO`)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| `FR-GEO-01` | **State & Multi-State Filtering:** Support filtering employers and filings by one or more 2-letter U.S. state/territory codes (`CA`, `TX`, `NY`, etc.). | Query with `state=CA,TX` returns only worksites in `CA` or `TX`. |
| `FR-GEO-02` | **ZIP5 & 3-Digit Metro Prefix Filtering:** Support exact 5-digit ZIP (`zip=94105`) and 3-digit SCF metro prefix (`zip_prefix=941`). | Exact ZIP and 3-digit prefix queries return matching worksites in `< 30 ms` p95. |
| `FR-GEO-03` | **ZCTA Mile-Radius Search:** Given a valid `zip5` and `radius_miles` (`10`, `25`, `50`, `100`), apply a lat/lon bounding-box pre-filter followed by exact Haversine distance (`<= radius_miles`) against `dim_zcta` centroids. | Radius query around `94105` (`25 mi`) returns San Francisco, Oakland, San Mateo, and Redwood City worksites while excluding San Jose (`> 40 mi`) and executes in `< 50 ms` p95. |
| `FR-GEO-04` | **ZIP/City Autocomplete:** Provide `/api/v1/geo/suggest?q=...` returning matching states, ZIP5 codes, and top worksite cities with certified direct-employer counts. | Returns top 10 suggestions in `< 20 ms`. |

---

## 5. Read-Only HTTP API Contracts (`FR-API`)

| ID | Endpoint | Behavior & Caching |
|---|---|---|
| `FR-API-01` | `GET /api/v1/meta` | Returns `snapshot_version`, `dataset_min_decision_date`, `dataset_max_decision_date`, `fiscal_quarters_loaded`, `total_certified_filings`, `direct_employer_count`, `uscis_crosscheck_available`, and `generated_at`. |
| `FR-API-02` | `GET /api/v1/employers` | Paginated, ranked list of resolved employers filtered by `state`, `zip5`, `radius_miles`, `q` (employer/job title), `soc`, `wage_level` (`I..IV`), `min_score` (default `70`), `intent_only` (default `true`), `min_wage`, `sort` (`intent_desc`, `wage_delta_asc`, `wage_desc`, `score_desc`). Includes `ETag` keyed to `snapshot_version`. |
| `FR-API-03` | `GET /api/v1/employers/{employer_id}` | Full Employer Dossier: entity profile, `direct_employer_score` + `score_factors`, `corporate_domain`, generated Careers/ATS URLs, Wage Level I–IV distribution, top SOC roles & worksite ZIPs, USCIS Hub summary (when available), and recent certified filings sample. |
| `FR-API-04` | `GET /api/v1/filings` | Paginated underlying DOL filings ledger supporting all `FR-API-02` filters plus `case_status` (`CERTIFIED`, `ALL`) and `format=json\|csv` (capped at `5,000` rows per CSV download to protect memory). |
| `FR-API-05` | `GET /api/v1/geo/suggest` | Fast prefix/substring autocomplete across states, ZCTA5 codes, and worksite cities. |

---

## 6. Frontend Civic Cockpit & Local Tracker (`FR-UI`)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| `FR-UI-01` | **Centralized Vocabulary (`src/lib/discourse.ts`, `FE-UX-2`):** Map every backend enum (`HIGH`, `MEDIUM`, `LOW`, `CERTIFIED`, `CERTIFIED - WITHDRAWN`, `I`–`IV`, `SECONDARY_ENTITY_RATE`, etc.) to approved human-readable UI labels. | Zero raw `UPPER_SNAKE` or `snake_case` backend strings render in badges, table cells, or selects. |
| `FR-UI-02` | **Triage Cockpit (`/` · `lg:h-dvh` Split-Pane, `FE-LAY-1`):** Independent scrolling left queue (2-zone cards, `FE-UX-4`) and right Employer Dossier (`divide-y` sections) with `<search>` filter toolbar locked to `h-8` (`FE-UX-3`) and custom top-layer `popover="manual"` `<Select>` controls (`FE-WEB-2`). | At `1440px` desktop with `50+` queue items, left and right panes scroll independently; `0px` horizontal overflow at `375px` mobile. |
| `FR-UI-03` | **Copyable Local-Talent Value Brief:** Employer Dossier includes a structured "Local-Talent Pitch Brief" showing the selected employer's local role title, attested wage floor, and employer value of local work-authorized hiring (immediate start, \$0 sponsorship/legal cost, zero lottery risk), with a one-click Copy button announcing via `role="status" aria-live="polite"`. | Clicking Copy writes plain-text brief to clipboard and announces confirmation to screen readers. |
| `FR-UI-04` | **Browser-Local Outreach & Application Board (`/board`):** Versioned `localStorage` (`localhire_board_v1`) Kanban tracker (`Saved`, `Applied`, `Interviewing`, `Outcome`) with 2-zone cards, quiet `24px` stage-move controls, slide-over `Sheet` drawer for notes/history, and JSON Export / Import backup. | All tracker mutations persist across page reloads with zero backend write requests; exporting and re-importing JSON restores exact state. |
| `FR-UI-05` | **Sticky Container-Query Filing Ledger (`/ledger`, `FE-WEB-3`):** Semantic `<table>` (`<caption>`, `<th scope="col">`, sticky `<thead>`) inside a focusable `container-type: inline-size` scroll region with `tabular-nums slashed-zero` numeric alignment, native `<details><summary>` row metadata disclosure, and CSV export. | Keyboard-focusable scroll container; `<thead>` stays pinned during vertical scroll. |
| `FR-UI-06` | **Global `⌘K` Command Palette (`FE-WEB-1`):** Native `<dialog>.showModal()` modal with backdrop light-dismiss, `Esc` focus restoration, and instant search across employers, ZIP5 codes, states, and SOC roles. | Pressing `⌘K` / `Ctrl+K` opens top-layer `<dialog>`; `Esc` restores focus to previous element. |
| `FR-UI-07` | **URL-Synced Shareable Filters & Freshness Telemetry (`F09`):** Active Triage/Ledger filters serialize cleanly to URL query parameters. Header bar renders live `dataset_max_decision_date` and loaded fiscal quarters from `/api/v1/meta` (zero hardcoded placeholder KPIs). | Copying a filtered URL opens the exact same state/ZIP/score view in a new tab. |
| `FR-UI-08` | **Worker Rights & Discrimination Reporting Drawer:** Accessible from the secondary rail and Employer Dossier, providing factual guidance on `8 U.S.C. § 1324b` and direct links to the DOJ Civil Rights Division (IER) complaint portal and DOL WHD Form WH-4. | Drawer opens via native dialog/sheet with accurate statutory citations and official `.gov` links. |

---

## 7. Non-Functional Requirements (`NFR`)

| ID | Category | Measurable Target |
|---|---|---|
| `NFR-01` | **Query Latency** | `p50 <= 25 ms`, `p95 <= 60 ms` for all `/api/v1/employers` and `/api/v1/filings` queries over a full 8-quarter (`~950k` row) ZSTD Parquet snapshot in DuckDB (baseline measured on 2 quarters: `18.73 ms` p50 / `40.99 ms` p95). |
| `NFR-02` | **Ingestion Efficiency** | Daily check completes in `< 5s` when unchanged; full quarter parse uses `< 2 GB` RAM (`1.28 GB` measured on 2 quarters) so a `4 GB` Cloud Run Job runs with >2x headroom. |
| `NFR-03` | **Anti-Slop Static Gate** | `node scripts/sloplint.mjs src --strict` exits `0` (`FAIL=0 REFLEX=0 STATUS=CLEAN`) on every commit; `tsc -b && vite build` exits `0` with `noUnusedLocals` and `noUnusedParameters`. |
| `NFR-04` | **WCAG Accessibility** | Primary text contrast `>= 7.0:1`, secondary/muted text and accent buttons `>= 4.5:1` across all 4 stepped surfaces (verified mathematically by `sloplint` Gate `F02`); full keyboard navigation; `@media (prefers-reduced-motion: reduce)` and `@media (forced-colors: active)` support. |
| `NFR-05` | **Zero-PII & Security** | Zero personal names, emails, phone numbers, or raw FEINs in any serving Parquet or API response; read-only HTTP methods (`GET` only) eliminate CSRF/write-injection surfaces; parameterized DuckDB queries prevent SQL injection. |
| `NFR-06` | **Operating Cost** | Cloud Run (`min-instances=0`) + GCS Parquet + daily Cloud Run Job stays within `\$0–\$3/month` at early-public traffic without Cloud SQL or BigQuery. |
