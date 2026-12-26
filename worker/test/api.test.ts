import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

const ROOT = resolve(import.meta.dirname, "../..");
const ASSETS_DIR = resolve(ROOT, ".cloudflare-assets");
const MIGRATION_SQL = readFileSync(resolve(ROOT, "migrations/0001_init.sql"), "utf-8");

function createCountingDiskAssetsFetcher(rootDir: string): { fetcher: Fetcher; reset: () => void; count: () => number } {
  let fetches = 0;
  const fetcher = {
    async fetch(input: RequestInfo | URL): Promise<Response> {
      fetches += 1;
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
  return {
    fetcher,
    reset: () => {
      fetches = 0;
    },
    count: () => fetches,
  };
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

describe("Cloudflare Edge Worker API (Free-Tier CPU & Subrequest Budgets)", () => {
  const hasAssets = existsSync(resolve(ASSETS_DIR, "_data/meta.json"));

  it("handles all endpoints, keyword search, exact ZIP, radius, and geo-scoped dossiers within <= 25 subrequests", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(MIGRATION_SQL);
    const assets = createCountingDiskAssetsFetcher(ASSETS_DIR);

    if (!hasAssets) {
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
      const env = { DB: createSqliteD1Mock(db), ASSETS: assets.fetcher } as Env;
      const healthRes = await worker.fetch(
        new Request("https://localhire-ledger.tci7ucie.workers.dev/api/v1/health"),
        env,
        dummyCtx
      );
      expect(healthRes.status).toBe(200);
      expect(await healthRes.json()).toEqual({ status: "ok", snapshot_version: "v_test" });
      db.close();
      return;
    }

    const metaJson = readFileSync(resolve(ASSETS_DIR, "_data/meta.json"), "utf-8");
    const meta = JSON.parse(metaJson) as { snapshot_version: string };
    db.prepare("INSERT INTO meta_snapshot (id, snapshot_version, payload_json, updated_at) VALUES (1, ?, ?, ?)").run(
      meta.snapshot_version,
      metaJson,
      "2026-12-25T00:00:00Z"
    );

    const env = { DB: createSqliteD1Mock(db), ASSETS: assets.fetcher } as Env;
    const base = "https://localhire-ledger.tci7ucie.workers.dev";

    // Regression 1: Nationwide keyword search (previously 503 CPU exceeded; fallback path when D1 empty <= 25 subrequests)
    assets.reset();
    const amazonRes = await worker.fetch(
      new Request(`${base}/api/v1/employers?q=Amazon&min_score=70&intent_only=false&sort=intent_desc&limit=30&offset=0`),
      env,
      dummyCtx
    );
    expect(amazonRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(25);
    const amazonBody = (await amazonRes.json()) as { total: number; items: Array<{ display_name: string; legal_entity_id: string }> };
    expect(amazonBody.total).toBeGreaterThan(0);
    expect(amazonBody.items.some((e) => e.display_name.toLowerCase().includes("amazon"))).toBe(true);
    const firstId = amazonBody.items[0].legal_entity_id;

    // Regression 2: Geo-scoped employer dossier with exact zip5 (no radius_miles, previously 500 Too many subrequests)
    assets.reset();
    const scopedDossierRes = await worker.fetch(
      new Request(`${base}/api/v1/employers/${firstId}?zip5=91367`),
      env,
      dummyCtx
    );
    expect(scopedDossierRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(5);
    const scopedText = await scopedDossierRes.text();
    expect(scopedText).not.toMatch(/"[^"]*(?:fein|attorney|preparer)[^"]*"\s*:/i);
    const scopedDossier = JSON.parse(scopedText) as { legal_entity_id: string };
    expect(scopedDossier.legal_entity_id).toBe(firstId);

    // Regression 3: Exact ZIP employer search (no radius_miles)
    assets.reset();
    const zipExactRes = await worker.fetch(new Request(`${base}/api/v1/employers?zip5=91367&limit=10`), env, dummyCtx);
    expect(zipExactRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(25);
    const zipExact = (await zipExactRes.json()) as { zip_found: boolean; total: number };
    expect(zipExact.zip_found).toBe(true);

    // Regression 4: 25-mile radius search around 91367 & 94105
    assets.reset();
    const radiusRes = await worker.fetch(
      new Request(`${base}/api/v1/employers?zip5=94105&radius_miles=25&limit=5`),
      env,
      dummyCtx
    );
    expect(radiusRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(25);
    const radiusBody = (await radiusRes.json()) as { zip_found: boolean; total: number; items: unknown[] };
    expect(radiusBody.zip_found).toBe(true);
    expect(radiusBody.total).toBeGreaterThan(0);

    // Regression 5: Job-title keyword search
    assets.reset();
    const roleRes = await worker.fetch(
      new Request(`${base}/api/v1/employers?q=Software%20Engineer&min_score=70&limit=10`),
      env,
      dummyCtx
    );
    expect(roleRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(25);
    const roleBody = (await roleRes.json()) as { total: number };
    expect(roleBody.total).toBeGreaterThan(0);

    // 6. Meta + ETag 304
    const metaRes = await worker.fetch(new Request(`${base}/api/v1/meta`), env, dummyCtx);
    expect(metaRes.status).toBe(200);
    const etag = metaRes.headers.get("etag");
    expect(etag).toBeTruthy();
    const notMod = await worker.fetch(
      new Request(`${base}/api/v1/meta`, { headers: { "if-none-match": etag! } }),
      env,
      dummyCtx
    );
    expect(notMod.status).toBe(304);

    // 7. Filings JSON + CSV
    assets.reset();
    const filRes = await worker.fetch(new Request(`${base}/api/v1/filings?q=Amazon&limit=10`), env, dummyCtx);
    expect(filRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(20);

    assets.reset();
    const csvRes = await worker.fetch(new Request(`${base}/api/v1/filings?zip5=91367&format=csv`), env, dummyCtx);
    expect(csvRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(10);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");

    // 8. Geo suggest
    assets.reset();
    const geoRes = await worker.fetch(new Request(`${base}/api/v1/geo/suggest?q=913&limit=5`), env, dummyCtx);
    expect(geoRes.status).toBe(200);
    expect(assets.count()).toBeLessThanOrEqual(2);

    db.close();
  });
});
