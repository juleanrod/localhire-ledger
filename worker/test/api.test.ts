import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

const ROOT = resolve(import.meta.dirname, "../..");
const ASSETS_DIR = resolve(ROOT, ".cloudflare-assets");
const MIGRATION_SQL = readFileSync(resolve(ROOT, "migrations/0001_init.sql"), "utf-8");

function createDiskAssetsFetcher(rootDir: string): Fetcher {
  return {
    async fetch(input: RequestInfo | URL): Promise<Response> {
      const url = typeof input === "string" ? new URL(input) : input instanceof URL ? input : new URL(input.url);
      const rel = url.pathname.replace(/^\/+/, "");
      const filePath = resolve(rootDir, rel);
      if (!existsSync(filePath)) {
        return new Response("Not Found", { status: 404 });
      }
      const bytes = readFileSync(filePath);
      return new Response(bytes, { status: 200 });
    },
  } as Fetcher;
}

function createSqliteD1Mock(db: DatabaseSync): D1Database {
  const makeStmt = (sql: string, params: unknown[] = []): D1PreparedStatement => ({
    bind(...values: unknown[]) {
      return makeStmt(sql, values);
    },
    async first<T = unknown>() {
      const stmt = db.prepare(sql);
      const row = stmt.get(...(params as Array<string | number | null>));
      return (row ?? null) as T | null;
    },
    async all<T = unknown>() {
      const stmt = db.prepare(sql);
      const rows = stmt.all(...(params as Array<string | number | null>));
      return {
        results: rows as T[],
        success: true,
        meta: {
          changed_db: false,
          changes: 0,
          duration: 0,
          last_row_id: 0,
          rows_read: rows.length,
          rows_written: 0,
          size_after: 0,
        },
      };
    },
    async run() {
      const stmt = db.prepare(sql);
      const info = stmt.run(...(params as Array<string | number | null>));
      return {
        results: [],
        success: true,
        meta: {
          changed_db: true,
          changes: Number(info.changes),
          duration: 0,
          last_row_id: Number(info.lastInsertRowid),
          rows_read: 0,
          rows_written: Number(info.changes),
          size_after: 0,
        },
      };
    },
    async raw() {
      return [];
    },
  });

  return {
    prepare(sql: string) {
      return makeStmt(sql);
    },
    async batch() {
      return [];
    },
    async exec(sql: string) {
      db.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  } as unknown as D1Database;
}

const dummyCtx = {
  waitUntil(_p: Promise<unknown>) {},
  passThroughOnException() {},
  props: {},
} as ExecutionContext;

describe("Cloudflare Edge Worker API", () => {
  const hasAssets = existsSync(resolve(ASSETS_DIR, "_data/meta.json"));

  it("handles health, meta, ETag 304, employers (D1 + geo), dossier, filings JSON/CSV, and geo suggest", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(MIGRATION_SQL);

    if (!hasAssets) {
      // Minimal synthetic check when running in CI before _data shards are extracted
      const fakeMeta = {
        snapshot_version: "v_test",
        generated_at: "2026-12-25T00:00:00Z",
        dataset_min_decision_date: "2025-07-01",
        dataset_max_decision_date: "2026-09-30",
        fiscal_quarters_loaded: ["FY2026_Q4"],
        total_unique_filings: 1,
        total_certified_filings: 1,
        certified_external_direct_filings: 1,
        resolved_employer_count: 1,
        direct_employer_count: 1,
        zcta5_count: 1,
        uscis_crosscheck_available: false,
        serving_parquet_mb: 0.1,
        dim_employer_parquet_mb: 0.1,
      };
      db.prepare("INSERT INTO meta_snapshot (id, snapshot_version, payload_json, updated_at) VALUES (1, ?, ?, ?)").run(
        "v_test",
        JSON.stringify(fakeMeta),
        "2026-12-25T00:00:00Z"
      );
      const env = {
        DB: createSqliteD1Mock(db),
        ASSETS: createDiskAssetsFetcher(ASSETS_DIR),
      } as Env;

      const healthRes = await worker.fetch(new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/health"), env, dummyCtx);
      expect(healthRes.status).toBe(200);
      expect(await healthRes.json()).toEqual({ status: "ok", snapshot_version: "v_test" });
      db.close();
      return;
    }

    // Seed meta_snapshot + 1 real employer row into SQLite D1 mock to verify D1 SQL path
    const metaJson = readFileSync(resolve(ASSETS_DIR, "_data/meta.json"), "utf-8");
    const meta = JSON.parse(metaJson) as { snapshot_version: string };
    db.prepare("INSERT INTO meta_snapshot (id, snapshot_version, payload_json, updated_at) VALUES (1, ?, ?, ?)").run(
      meta.snapshot_version,
      metaJson,
      "2026-12-25T00:00:00Z"
    );

    const env = {
      DB: createSqliteD1Mock(db),
      ASSETS: createDiskAssetsFetcher(ASSETS_DIR),
    } as Env;

    // 1. /api/v1/health
    const healthRes = await worker.fetch(new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/health"), env, dummyCtx);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { status: string; snapshot_version: string };
    expect(health.status).toBe("ok");
    expect(health.snapshot_version).toBe(meta.snapshot_version);

    // 2. /api/v1/meta + ETag 304
    const metaReq = new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/meta");
    const metaRes = await worker.fetch(metaReq, env, dummyCtx);
    expect(metaRes.status).toBe(200);
    const etag = metaRes.headers.get("etag");
    expect(etag).toBeTruthy();
    const notMod = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/meta", {
        headers: { "if-none-match": etag! },
      }),
      env,
      dummyCtx
    );
    expect(notMod.status).toBe(304);

    // 3. /api/v1/employers (unfiltered + radius 94105)
    const empRes = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/employers?limit=5"),
      env,
      dummyCtx
    );
    expect(empRes.status).toBe(200);
    const empBody = (await empRes.json()) as { total: number; items: Array<{ legal_entity_id: string }> };
    expect(empBody.total).toBeGreaterThan(100);
    expect(empBody.items.length).toBe(5);
    const firstId = empBody.items[0].legal_entity_id;

    const radiusRes = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/employers?zip5=94105&radius_miles=25&limit=5"),
      env,
      dummyCtx
    );
    expect(radiusRes.status).toBe(200);
    const radiusBody = (await radiusRes.json()) as { zip_found: boolean; total: number; items: unknown[] };
    expect(radiusBody.zip_found).toBe(true);
    expect(radiusBody.total).toBeGreaterThan(0);

    // 4. /api/v1/employers/:id (unfiltered + 404)
    const dossierRes = await worker.fetch(
      new Request(`https://localhire-ledger.tci7ucie.workers.dev/api/v1/employers/${firstId}`),
      env,
      dummyCtx
    );
    expect(dossierRes.status).toBe(200);
    const dossierText = await dossierRes.text();
    expect(dossierText).not.toMatch(/"[^"]*(?:fein|attorney|preparer)[^"]*"\s*:/i);
    const dossier = JSON.parse(dossierText) as { legal_entity_id: string; local_talent_brief: { email_subject: string } };
    expect(dossier.legal_entity_id).toBe(firstId);
    expect(dossier.local_talent_brief.email_subject).toContain("Local U.S. Applicant");

    const missingRes = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/employers/does_not_exist"),
      env,
      dummyCtx
    );
    expect(missingRes.status).toBe(404);

    // 5. /api/v1/filings JSON & CSV
    const filRes = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/filings?state=CA&limit=5"),
      env,
      dummyCtx
    );
    expect(filRes.status).toBe(200);
    const filBody = (await filRes.json()) as { total: number; items: unknown[] };
    expect(filBody.total).toBeGreaterThan(0);
    expect(filBody.items.length).toBe(5);

    const csvRes = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/filings?state=CA&format=csv"),
      env,
      dummyCtx
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText.startsWith("case_number,case_status,")).toBe(true);

    // 6. /api/v1/geo/suggest
    const geoRes = await worker.fetch(
      new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/geo/suggest?q=941&limit=5"),
      env,
      dummyCtx
    );
    expect(geoRes.status).toBe(200);
    const geoBody = (await geoRes.json()) as { items: Array<{ kind: string; value: string }> };
    expect(geoBody.items.length).toBeGreaterThan(0);

    db.close();
  });
});
