# LocalHire Ledger

Public, zero-login civic labor transparency platform built from U.S. Department of Labor (DOL) `Form ETA-9035` Labor Condition Application (LCA) disclosures and U.S. Census ZCTA gazetteer coordinates. Helps work-authorized American job seekers discover direct employers filing specialty-occupation visa sponsorships by State, 5-digit ZIP, and mile radius—filtering out third-party staffing body shops, highlighting Level I–II bare-minimum pay floors and `$60,000` recruitment exemptions, and surfacing official DOL employer contacts for direct outreach.

## Repository Layout

- `backend/` — Python 3.12 ingestion (`python-calamine` streaming Parquet), FEIN-hashed entity resolution, transparent `0–100` Direct-Employer scoring, PII/FEIN publication guard, Cloudflare shard/D1 exporter (`backend/export/`), and FastAPI + in-memory DuckDB read-only API (`backend/tests/`).
- `worker/` — Cloudflare Workers TypeScript (`Hono`) edge API serving `/api/v1/*` on the same origin as the React SPA via Cloudflare D1 + Workers Static Assets (`wrangler.jsonc`, `migrations/0001_init.sql`).
- `frontend/` — Vite + React 19 + TypeScript (strict) + Tailwind CSS v4 Light-Only Civic Data Ledger UI with native `<dialog>`, top-layer `popover="manual"` `<Select>`, sticky container-query tables, browser-local Outreach Tracker, and interactive Public Field Manual.
- `scripts/` — Federal dataset discovery/downloader (`download_federal_data.py`), empirical profiler (`profile_dol_data.py`), and anti-slop static quality gate (`sloplint.mjs`).
- `.github/workflows/` — Automated CI/CD (`ci-cd.yml`) and scheduled monthly DOL DataOps + quota-safe D1 sync (`dol-data-sync.yml`).
- `docs/` — Executive summary, PRD, functional requirements, bottom-up architecture plan, and frontend UI engineering standards.

> **Note:** Raw DOL disclosure spreadsheets, Census archives, staging Parquets, and compiled snapshots live in `data/` and are intentionally excluded from version control (`.gitignore`) so raw unredacted FEINs and outside attorney/preparer columns are never committed.

## Quick Start (Local Development)

### 1. Python Backend Environment & Data Snapshot

```bash
python3.12 -m venv .venv
.venv/bin/pip install -e ".[dev]"

# Download latest DOL LCA quarters + Census ZCTA (use --dry-run to preview sizes)
.venv/bin/python scripts/download_federal_data.py

# Compile privacy-guarded Parquet snapshot
.venv/bin/python -m backend.cli build-snapshot

# Run backend test suite & latency checks
.venv/bin/pytest -v
```

### 2. Frontend Build & Quality Gates

```bash
pnpm --dir frontend install
node scripts/sloplint.mjs frontend/src --strict
pnpm --dir frontend build
```

### 3. Run Unified Local Server (API + Frontend)

```bash
.venv/bin/python -m backend.cli serve --host 127.0.0.1 --port 8000
```

Then open **http://127.0.0.1:8000**.

## Cloudflare Free-Tier Deployment & CI/CD

LocalHire Ledger deploys for `$0.00/month` (Tier A, zero credit card required) on **Cloudflare Workers + Workers Static Assets + Cloudflare D1** with automated GitHub Actions CI/CD:

1. **Local Worker build & tests:**
   ```bash
   .venv/bin/python -m backend.cli export-cloudflare --archive cloudflare-data-shards.tar.gz
   pnpm install
   pnpm run types
   pnpm run typecheck:worker
   pnpm run test:worker
   pnpm run deploy:dry-run
   ```
2. **Activate push-to-deploy in GitHub Actions:**
   Create a scoped Cloudflare API token (`Account > Workers Scripts > Edit` and `Account > D1 > Edit`) and set it as a GitHub Actions secret:
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN -R juleanrod/localhire-ledger
   ```
   Pushing to `main` (or triggering `ci-cd.yml` via `workflow_dispatch`) automatically runs `sloplint --strict`, `pytest`, Worker tests, deploys to `*.workers.dev`, auto-provisions and migrates `localhire-db`, and runs live zero-PII smoke checks with automatic rollback on failure.
