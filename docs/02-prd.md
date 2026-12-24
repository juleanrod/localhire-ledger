# 02 — Product Requirements Document (PRD)

**Product Name:** LocalHire Ledger *(working title — Direct-Hire Civic Transparency Platform)*  
**Primary Audience:** Work-authorized American job seekers (U.S. citizens and lawful permanent residents)  
**Access Model:** Public read-only web application (zero login; browser-local personal shortlist & tracker)  
**Design Standard:** Light-Only Civic Data Ledger governed by [05-frontend-ui-standards.md](./05-frontend-ui-standards.md)

---

## 1. Problem Statement & Empirical Context
Qualified American professionals searching for specialty-occupation roles in technology, engineering, finance, healthcare, and life sciences face two systemic barriers:
1. **Opaque Local Sponsorship Demand:** Employers file hundreds of thousands of Labor Condition Applications (`Form ETA-9035`) annually disclosing exact job titles, worksite ZIP codes, and offered wages, yet raw DOL Excel dumps (`~75 MB` per quarter, `98` columns) are inaccessible to everyday job seekers.
2. **Signal Pollution in Raw Filings:** Our empirical audit of DOL `FY2026_Q4` and `FY2025_Q4` (`237,122` unique cases; see `data/processed/empirical_profile.json`) shows:
   - **`10.30%`** of filings are withdrawn, certified-withdrawn, or denied.
   - **`64.17%`** of certified filings are routine extensions (`CONTINUED_EMPLOYMENT`) or internal location/role changes (`AMENDED_PETITION`) rather than external hiring intent.
   - **`20.46%`** of certified filings place workers at third-party client sites (`SECONDARY_ENTITY = 'Yes'`), and **`25.10%`** are filed by H-1B-dependent employers—nearly all (`99.4%`) claiming the 1998 `\$60,000` / Master's exemption to bypass `20 CFR § 655.739` U.S.-worker recruitment rules.
   - Only **`0.69%`** of certified filings use staffing NAICS `5613*`, while **`33.16%`** use IT services NAICS `54151*` (which mixes legitimate software employers with body shops like Infosys, TCS, Cognizant, Compunnel, and Randstad Digital).
   - **`50.41%`** of certified filings sit at **Prevailing Wage Level I (17th percentile, `14.35%`)** or **Level II (34th percentile, `36.06%`)**, with a median attested wage (`\$130,000`) only **`\$5,233`** above the statutory prevailing wage floor (`\$115,544`).

By isolating **direct employers** (`direct_employer_score >= 70`) with **certified external/transfer hiring intent**, the platform surfaces the cleanest **`26.56%`** (`56,483` of `212,694` certified cases in our 2-quarter sample) of filings where American job seekers can apply directly with maximum leverage.

---

## 2. Target User Persona & Scope Boundaries

### Primary Persona: Local Work-Authorized Professional
* **Who:** U.S. citizen or permanent resident with relevant specialty-occupation skills (e.g., Software Engineer, Data Scientist, Electrical/Mechanical Engineer, Financial Analyst, Clinical Specialist) who does not want to deal with third-party recruiters or staffing middlemen.
* **Goal:** Discover direct employers filing recent specialty-occupation LCAs near their ZIP code or target state, evaluate whether the employer is hiring at competitive vs. entry-level wage floors, jump straight to the company's official Careers/ATS postings, and track direct outreach.
* **Competitive Advantage Highlighted by the Product:** No H-1B lottery risk, immediate start date, and **\$0 in USCIS/immigration attorney fees** (saving the employer an estimated **\$5,000–\$15,000+** per hire).

### Explicit v1 Non-Goals
* **No User Accounts or Server-Side Auth Database:** All browsing is public and stateless; personal shortlists and application tracking live strictly in browser `localStorage` (with JSON export/import).
* **No Foreign-Visa Eligibility Filters:** Because the user is work-authorized in the U.S., we omit H-1B1/E-3/cap-exempt visa eligibility calculators.
* **No Individual PII or Cold-Email Blasting:** Never display personal HR/paralegal/attorney names, personal emails, or phone numbers from DOL rows.
* **No Unverified Legal Accusations:** Never call standard H-1B filings "illegal" or "fraudulent." Present verifiable public metrics and link to official DOJ/DOL reporting channels for users who encounter actual discriminatory job ads.
* **No Live PERM (`Form ETA-9089`) in v1:** Scoped cleanly as Phase 2 on the same ingestion pipeline.

---

## 3. Core Signal Taxonomy & Scoring Models

### 3.1 Sponsorship Intent Confidence Tier
Every certified LCA filing and aggregated employer-location cluster is labeled **"Certified Sponsorship Intent"** (never "Verified Open Role") and assigned a deterministic Confidence Tier:

| Tier | UI Label (`discourse.ts`) | Criteria |
|---|---|---|
| `HIGH` | `High Intent` | `CASE_STATUS = 'CERTIFIED'` AND (`NEW_EMPLOYMENT > 0` OR `CHANGE_EMPLOYER > 0`) AND `decision_date` within trailing `180` days of `dataset_max_decision_date` AND employer has `>= 2` external/transfer filings in trailing 12 months (or USCIS Hub initial approvals corroborated). |
| `MEDIUM` | `Moderate Intent` | `CASE_STATUS = 'CERTIFIED'` AND (`NEW_EMPLOYMENT > 0` OR `CHANGE_EMPLOYER > 0`) AND single filing or `181–365` days prior to `dataset_max_decision_date`. |
| `LOW` | `Renewal / Internal Only` | `CASE_STATUS = 'CERTIFIED'` AND `NEW_EMPLOYMENT = 0` AND `CHANGE_EMPLOYER = 0` (extensions and internal amendments; hidden by default in Triage Cockpit, inspectable in Filing Ledger). |
| `EXCLUDED` | `Withdrawn / Denied` | `CERTIFIED - WITHDRAWN`, `WITHDRAWN`, or `DENIED` (excluded from active views; aggregated separately in employer reliability telemetry). |

### 3.2 Scored Direct-Employer Classifier (`direct_employer_score`: `0–100`)
Rather than a brittle binary NAICS filter, every resolved employer entity receives a transparent **`0–100` score** computed across **all** of its filings in the trailing 2-FY window, plus an itemized breakdown of penalties shown in the Employer Dossier:

```text
score = clamp(0, 100, round(
    100
    - 45 * secondary_entity_rate                     // Employer-wide % of SECONDARY_ENTITY = 'Yes'
    - (35 if primary_naics LIKE '5613%' else 0)      // Staffing / Employment Placement NAICS
    - (25 if h1b_dep_rate >= 0.50 else 10 if >= 0.10 else 0)  // Soft deduction: preserves Meta/NVIDIA at 75
    - (25 if willful_violator_rate > 0 else 0)       // DOL Willful Violator flag
    - (20 if primary_naics LIKE '54151%' AND distinct_worksite_states >= 15 else 0)  // IT multi-state dispersion
    - (25 if matches_curated_outsourcer_or_staffing_tokens else 0)  // Curated vendor/token list
))
```

* **Score Bands:**
  - **`70–100` (`Direct Employer` — default filter ON):** Empirically validated in our profile to retain Amazon (`100`), Apple (`100`), Microsoft (`100`), Tesla (`100`), Oracle (`100`), Cisco (`100`), CVS (`100`), Google (`80`), Salesforce (`80`), NVIDIA (`75`), and Meta (`75`).
  - **`40–69` (`Mixed / Consulting` — opt-in toggle):** Hybrid consultancies or heavy IT integrators (`3,518` entities in our 2-quarter sample).
  - **`0–39` (`Likely Staffing / Body Shop` — hidden by default):** Empirically catches Cognizant (`12`), Infosys (`0`), TCS (`0`), Compunnel (`0`), HCL (`0`), Capgemini (`9`), LTIMindtree (`0`), Wipro (`0`), Mphasis (`7`), Randstad Digital (`10`), Tech Mahindra (`0`), Kforce (`32`), UST Global (`0`), Hexaware (`0`), and HTC Global (`19`).

### 3.3 Wage Normalization, Anomaly Quarantine & Wage Floor Delta
* **Annualization:** Multiply raw `WAGE_RATE_OF_PAY_FROM`, `WAGE_RATE_OF_PAY_TO`, and `PREVAILING_WAGE` by pay unit (`Year: 1`, `Month: 12`, `Bi-Weekly: 26`, `Week: 52`, `Hour: 2080`).
* **Anomaly Quarantine:** Any filing whose annualized offered wage falls outside `\$15,000`–`\$2,000,000` (empirically `218` rows / `0.10%` of certified filings) is flagged `wage_anomaly = true` and excluded from median calculations.
* **Transparency Metrics:**
  - **Attested Offered Wage** (always labeled *"Employer-Attested Wage"*, never *"Verified Pay"*).
  - **DOL Prevailing Wage Level:** `Level I` (17th pct · Entry), `Level II` (34th pct · Qualified), `Level III` (50th pct · Experienced), `Level IV` (67th pct · Senior/Lead).
  - **Wage Floor Delta:** `annual_offered_wage - annual_prevailing_wage` (`\$` and `%` above statutory minimum), plus **Level I/II Concentration %** per employer.

### 3.4 Entity Resolution, Zero-PII Sanitization & Careers Routing
* **Two-Tier Deterministic Entity Keys:**
  1. `legal_entity_id`: `SUBSTR(SHA256(salt || TRIM(EMPLOYER_FEIN)), 1, 16)` — 100% populated in FY2025/FY2026 DOL data (`36,204` unique legal entities from `39,148` raw name variants). Falls back to `(canonical_name_stem, hq_zip5)` only if `EMPLOYER_FEIN` is ever absent in another fiscal year.
  2. `parent_group_id`: `COALESCE(corporate_domain, legal_entity_id)` — cleanly unifies corporate subsidiaries that share a domain (e.g., `Amazon.com Services LLC`, `Amazon Web Services, Inc.`, `Amazon Development Center U.S., Inc.`, and `Amazon Data Services, Inc.` all resolve to `amazon.com`).
* **Corporate Domain Extraction & PII Drop:** Extract the domain from `EMPLOYER_POC_EMAIL`, reject known immigration law firms (`fragomen.com`, `bal.com`, `envoyglobal.com`, `ogletree.com`, `ey.com`, `deloitte.com`, etc.) and free webmail (`gmail.com`, `yahoo.com`, etc.), then **permanently drop** all `EMPLOYER_POC_*`, `AGENT_ATTORNEY_*`, `PREPARER_*`, and raw `EMPLOYER_FEIN` columns before writing serving Parquet.
* **Careers & ATS Deep-Search Launcher:** For every resolved employer with a `corporate_domain`, generate verified one-click search launchers targeting the company's own site (`site:<domain> careers <job_title> <city>`) and major direct-hire ATS boards (`site:boards.greenhouse.io OR site:jobs.lever.co OR site:myworkdayjobs.com "<employer_name>" <city>`), avoiding recruiter-heavy aggregators.

---

## 4. Workflow Cockpit UX (Aligned with Frontend Engineering DNA)
All UI views adhere strictly to [05-frontend-ui-standards.md](./05-frontend-ui-standards.md) (`Light-Only Civic Data Ledger`, `sloplint --strict` `FAIL=0 REFLEX=0`):

1. **Persistent Chrome:**
   - **Sticky Icon-Collapsible Left Rail (`FE-LAY-2`):** `240px` expanded / `56px` collapsed, `[` shortcut, `localStorage` persistence, routing through the applicant's 3-step workflow (`Triage Cockpit` -> `Outreach Board` -> `Filing Ledger`) plus secondary `Worker Rights` and `Data Freshness` triggers.
   - **Data Freshness Telemetry Bar:** Prominently displays exact DOL cutoff (`MAX(DECISION_DATE)`), trailing-12-month anchor window, and quarterly publication lag notice (`F09` Honest Telemetry).
   - **Global `⌘K` / `Ctrl+K` Command Palette (`FE-WEB-1`):** Native `<dialog>.showModal()` for instant jumps to any employer, 5-digit ZIP, state, or SOC occupation.
2. **View 1 — Triage Cockpit (`/` · `lg:h-dvh` Split-Pane, `FE-LAY-1`):**
   - **Top `<search>` Filter Horizon (`h-8`):** State multi-select (custom top-layer `popover="manual"` `<Select>`), ZIP5 + Mile Radius (`10 / 25 / 50 / 100 mi`), SOC / Job Title search, Wage Level (`I`–`IV`), Direct-Employer Score threshold (default `>= 70`), and Active External Intent toggle (default ON). URL-synced for shareable links.
   - **Left Queue Pane (independent scroll):** 2-zone employer cards (`FE-UX-4`) showing canonical employer name + domain, Direct-Employer Score badge, trailing-12m external intent count, median Wage Floor Delta, and quiet `24px` Save-to-Board micro-control.
   - **Right Employer Dossier (independent scroll, hairline `divide-y` sections):**
     - Score transparency breakdown (showing exact deductions, secondary-entity %, H-1B dependency %, and USCIS Hub approval summary when available).
     - Role & Wage Floor breakdown by SOC / Wage Level (`tabular-nums slashed-zero`).
     - **Local-Talent Value Brief (Copyable):** Pre-formatted summary the applicant can reference in cover letters or direct outreach (role title, local ZIP, employer-attested pay floor, and employer benefits of hiring local work-authorized talent: immediate start, \$0 visa/legal fees, zero lottery risk).
     - **Single Primary CTA (`FE-MOT-1`):** `Search Official Careers` + secondary `Save to Outreach Board`.
3. **View 2 — Outreach & Application Board (`/board` · Natural Scroll):**
   - Browser-local (`localStorage` versioned schema `v1`) Kanban columns: `Saved`, `Applied`, `Interviewing`, `Outcome` (`max-h-[calc(100dvh-...)] overflow-y-auto`).
   - 2-zone cards with quiet `24px` stage-move & note triggers; slide-over `Sheet` drawer for application timestamps and personal notes; JSON Export / Import backup.
   - Dedicated **Worker Rights & Reporting Sheet** detailing `8 U.S.C. § 1324b` protections and direct links to DOJ Civil Rights Division (IER) and DOL Wage & Hour Division (Form WH-4).
4. **View 3 — Filing Ledger (`/ledger` · Natural Scroll + Sticky Container-Query `<table>`, `FE-WEB-3`):**
   - Semantic `<table>` of underlying DOL filings (`case_number`, `decision_date`, `employer_name`, `job_title`, `worksite_city/state/zip5`, `pw_wage_level`, `annual_offered_wage`, `wage_floor_delta`, `intent_tier`, `direct_employer_score`).
   - Native `<details><summary>` disclosure per row for normalized DOL metadata + client-side CSV export of current filtered view.

---

## 5. Success Metrics (v1 Launch)
* **Data Accuracy & Freshness:** `100%` pass rate on schema-drift contract tests; `0` PII/FEIN columns in serving Parquet; automated daily check detects new DOL quarterly drops within `24` hours of publication.
* **Classifier Precision:** `>= 95%` of top-50 high-volume IT staffing/body-shop filers score `< 40`; `>= 95%` of top-50 direct product/enterprise employers score `>= 70`.
* **Performance:** DuckDB API `p95` query latency `< 60 ms` across full 8-quarter (trailing 2-FY) serving Parquet; `100%` of frontend PRs pass `node scripts/sloplint.mjs src --strict` (`FAIL=0 REFLEX=0`) and `tsc -b && vite build`.
* **Cost Efficiency:** Serverless Cloud Run + GCS operating cost `<= \$3/month` at personal/early-public traffic.
