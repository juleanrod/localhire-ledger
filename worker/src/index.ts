/**
 * LocalHire Ledger Cloudflare Worker entrypoint.
 * Routes /api/v1/* through Hono + Cloudflare D1 + Edge Cache; defers all other routes to Static Assets.
 */

import { createApiApp } from "./api";

const apiApp = createApiApp();

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const startMs = Date.now();
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    try {
      const canCache = request.method === "GET" && typeof caches !== "undefined" && "default" in caches;
      if (canCache) {
        const cache = caches.default;
        const cached = await cache.match(request);
        if (cached) {
          console.log(
            JSON.stringify({
              event: "api_request",
              method: request.method,
              path: url.pathname,
              status: cached.status,
              cache: "HIT",
              duration_ms: Date.now() - startMs,
            })
          );
          return cached;
        }

        const response = await apiApp.fetch(request, env, ctx);
        if (response.status === 200 && response.headers.has("Cache-Control")) {
          ctx.waitUntil(cache.put(request, response.clone()));
        }
        console.log(
          JSON.stringify({
            event: "api_request",
            method: request.method,
            path: url.pathname,
            status: response.status,
            cache: "MISS",
            duration_ms: Date.now() - startMs,
          })
        );
        return response;
      }

      const response = await apiApp.fetch(request, env, ctx);
      console.log(
        JSON.stringify({
          event: "api_request",
          method: request.method,
          path: url.pathname,
          status: response.status,
          cache: "BYPASS",
          duration_ms: Date.now() - startMs,
        })
      );
      return response;
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "api_error",
          method: request.method,
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err),
          duration_ms: Date.now() - startMs,
        })
      );
      return new Response(JSON.stringify({ detail: "Internal server error" }), {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }
  },
} satisfies ExportedHandler<Env>;
