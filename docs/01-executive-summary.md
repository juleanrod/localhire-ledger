# 01 — Executive Summary: Civic Labor & Direct-Hire Transparency Ledger

## Mission & Target Audience
We are building a **public, zero-login Civic Labor & Direct-Hire Transparency Platform for American workers** (U.S. citizens and lawful permanent residents). The platform transforms raw U.S. Department of Labor (DOL) **Labor Condition Application (`Form ETA-9035/9035E`)** public disclosure files, U.S. Census **ZCTA** geographic data, and **USCIS H-1B Employer Data Hub** petition records into a fast, noise-free local job intelligence ledger searchable by **state, 5-digit ZIP code, and mile radius**.

Its goal is straightforward: make it effortless for qualified local American professionals to identify **direct employers** (excluding IT body shops, offshore outsourcers, and third-party staffing agencies) filing specialty-occupation visa sponsorships in their metro area, inspect employer-attested wages against DOL Prevailing Wage floors (Levels I–IV), and apply directly through official company careers channels—highlighting the employer's concrete business upside of hiring local talent (**immediate start, \$0 in USCIS/legal sponsorship fees saving \$5,000–\$15,000+, and zero visa lottery risk**).

---

## Legal Precision & Liability Guardrails
To remain credible, objective, and legally resilient as a public civic platform, the product enforces three non-negotiable framing rules:

1. **Accurate Signal Labeling ("Certified Sponsorship Intent"):** An LCA is a pre-petition wage and worksite attestation, not a guaranteed open job requisition. Routine non-dependent H-1B employers are **not** legally required under `20 CFR § 655.736` to test the U.S. labor market before filing an LCA. The platform **never** labels individual companies' filings "unlawful." Instead, it presents objective public record: **Certified Sponsorship Intent**, **Employer-Attested Wage vs. DOL Prevailing Wage Floor (Levels I–IV)**, and **H-1B Dependency / Statutory Exemption** disclosures.
2. **Lawful Federal Worker-Protection Hooks:**
   - **Wage-Floor Transparency:** Publicly highlights where employers file bulk **Level I (17th percentile)** and **Level II (34th percentile)** sponsorships right at the statutory wage floor.
   - **Anti-Discrimination Rights (`8 U.S.C. § 1324b`):** Connects users to official **DOJ Civil Rights Division (Immigrant and Employee Rights Section)** and **DOL Wage & Hour Division (Form WH-4)** reporting guidance when they encounter unlawful citizenship-status discrimination (such as "H-1B/OPT only" job ads).
   - **Phase 2 Expansion (`PERM Form ETA-9089`):** DOL PERM green-card filings—published on the same DOL portal—are where employers *do* legally attest that no qualified U.S. worker applied; PERM ingestion is scoped cleanly for Phase 2.
3. **Zero Individual PII in Public Outputs:** While DOL spreadsheets contain individual HR/paralegal names, phone numbers, and emails (`EMPLOYER_POC_*`, `AGENT_ATTORNEY_*`) as well as raw `EMPLOYER_FEIN`, our ingestion pipeline uses `EMPLOYER_POC_EMAIL` strictly server-side for corporate domain extraction and hashes `EMPLOYER_FEIN` into an irreversible entity key (`SHA-256`). **Zero personal names, emails, phone numbers, or raw tax IDs ever enter the serving Parquet artifact, API, or UI**, eliminating harassment and anti-spam exposure.

---

## Empirical Baseline (Measured on Real DOL FY2025 Q4 & FY2026 Q4 + 2025 Census Data)
Before writing application code, we downloaded and profiled the two latest published DOL Q4 disclosure files (`LCA_Disclosure_Data_FY2026_Q4.xlsx` and `LCA_Disclosure_Data_FY2025_Q4.xlsx`, totaling `151.91 MB`) plus the `2025_Gaz_zcta_national.txt` Census gazetteer (`33,791` ZCTAs). Every engineering assumption below is backed by `data/processed/empirical_profile.json`:

| Metric | Measured Value (2-Quarter Profile) | Product / Architecture Implication |
|---|---|---|
| **DOL File Cadence** | `FY2026_Q4` (`2026-07-01` to `2026-09-30`, `119,207` rows) & `FY2025_Q4` (`2025-07-01` to `2025-09-30`, `118,580` rows) | **Critical Discovery:** Modern DOL LCA `_Q4.xlsx` files are **standalone single-quarter files**, not cumulative full-year files. A full trailing 2-FY window requires ingesting all 8 quarterly files (`~950k` rows total; `~31 MB` ZSTD serving Parquet). |
| **Schema Stability & URL Drift** | `98` identical columns across FY2025 & FY2026 (`0` column drift), **but URL path shifted** from `/sites/dolgov/files/ETA/oflc/pdfs/` (FY25) to `/media/` (FY26) | Dynamic HTML link discovery + schema-drift contract validation are mandatory; hardcoded URL templates break. |
| **Boolean Flag Format** | `SECONDARY_ENTITY`, `H_1B_DEPENDENT`, `WILLFUL_VIOLATOR` use `'Yes'` / `'No'` (not `'Y'` / `'N'`) | Normalization must accept both `'Y'` and `'Yes'`. |
| **FEIN Availability** | `EMPLOYER_FEIN` is `100.0%` populated (`36,204` unique FEINs across `39,148` raw names) | Enables exact deterministic legal-entity grouping (`SHA-256` hashed, never exposed raw) + parent grouping by corporate domain (`34,187` entities resolved to corporate domains). |
| **Deduplicated & Certified Volume** | `237,122` unique cases; `212,694` (`89.70%`) `CERTIFIED`, `19,209` (`8.10%`) `CERTIFIED - WITHDRAWN`, `3,768` (`1.59%`) `WITHDRAWN`, `1,451` (`0.61%`) `DENIED` | Non-certified and withdrawn cases must be excluded from active intent views and tracked separately. |
| **Renewals vs. External Hiring Intent** | `136,486` (`64.17%`) are renewal/amendment-only; **`76,208` (`35.83%`)** represent `NEW_EMPLOYMENT > 0` or `CHANGE_EMPLOYER > 0` | Filtering out extensions/amendments eliminates nearly two-thirds of non-hiring noise. |
| **Third-Party & Staffing Concentration** | `20.46%` (`43,517`) are `SECONDARY_ENTITY = 'Yes'`; `25.10%` (`53,383`) are `H_1B_DEPENDENT = 'Yes'` (`99.4%` claiming the 1998 `\$60,000`/Master's exemption); only `0.69%` use NAICS `5613*` while `33.16%` use NAICS `54151*` | Proves NAICS `5613*` alone fails. Our multi-factor `0–100` Direct-Employer Classifier scores Cognizant (`12`), Infosys (`0`), TCS (`0`), Compunnel (`0`), Randstad Digital (`10`), and Kforce (`32`) cleanly below `40`, while keeping Amazon (`100`), Apple (`100`), Microsoft (`100`), Google (`80`), Meta (`75`), and NVIDIA (`75`) above `70`. |
| **Wage-Floor Compression** | `50.41%` of certified filings are **Level I (`14.35%`)** or **Level II (`36.06%`)**; median attested wage `\$130,000` vs. prevailing wage `\$115,544` (median delta `\$5,233`; `\$0` at several major filers); `218` (`0.10%`) wage typos quarantined | Wage Level + Wage Floor Delta are high-value transparency metrics for American applicants. |
| **Geographic Match Rate** | `97.48%` (`207,342` / `212,694`) of certified worksites match 2025 Census ZCTA5 centroids (Census 2025 switched delimiter from tab to pipe `\|`) | Supports accurate ZIP5 and mile-radius queries nationwide. |
| **Storage & Query Performance** | Raw `.xlsx` `151.91 MB` -> PII-free ZSTD Parquet **`7.79 MB`** (20x compression); `python-calamine` parse `49.16s` total (`1.28 GB` peak RSS); DuckDB 50-query benchmark **`18.73 ms` p50 / `40.99 ms` p95** | Even a full 8-quarter (2-FY) dataset compresses to `~30–35 MB` Parquet and serves sub-50ms queries directly in DuckDB without Cloud SQL or BigQuery. |

*(Operational finding on USCIS H-1B Employer Data Hub: `uscis.gov` resets non-browser TLS connections on its listing page; USCIS CSV cross-check ingestion will support manual/scheduled browser-export drop or direct verified CSV URLs in Layer 1 without blocking the DOL pipeline.)*

---

## Architecture, UX & Cost Summary
* **Data & Serving Engine:** Python 3.12 ingestion (`curl` HTTP/2 + `python-calamine` + `pyarrow` + `duckdb`) compiles versioned, PII-free ZSTD Parquet snapshots. A stateless **FastAPI + in-process read-only DuckDB** service answers geographic, wage, and employer queries with zero always-on database server.
* **Frontend Civic Cockpit:** **Vite + React + TypeScript (`strict`) + Tailwind CSS v4 (`@theme inline`)** designed as a **Light-Only Civic Data Ledger** (paper/stone stepped surfaces, deep navy/teal accents, verified `>= 7.0:1` primary and `>= 4.5:1` secondary/accent WCAG contrast) enforcing native `<dialog>`, top-layer `popover="manual"` `<Select>`, container-query sticky `<table>`, browser-local (`localStorage`) Kanban outreach tracking, and automated `scripts/sloplint.mjs --strict` verification.
* **Serverless Google Cloud Deployment:** Daily **Cloud Scheduler** triggers a **Cloud Run Job** (`2 vCPU / 4 GB RAM`) to check DOL `ETag`s and atomically publish updated Parquet snapshots to **Cloud Storage (GCS)**. The public dashboard runs on **Cloud Run** (`min-instances=0`, scaling to zero when idle) at an estimated **\$0–\$3/month** under low-to-moderate public traffic.
