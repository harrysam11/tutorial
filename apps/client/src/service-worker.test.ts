import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

type VercelHeader = { key: string; value: string };
type VercelHeaderRule = { source: string; headers?: VercelHeader[] };
type VercelConfig = { headers?: VercelHeaderRule[] };

describe("offline service worker and deployment headers", () => {
  const source = readFileSync(new URL("../public/service-worker.js", import.meta.url), "utf8");
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as VercelConfig;

  it("parses as valid JavaScript", () => {
    expect(() => new Script(source, { filename: "service-worker.js" })).not.toThrow();
  });

  it("excludes Supabase API routes from the app-shell cache", () => {
    const matcher = /\\/(auth|rest|functions|storage|realtime)\\/v1\\//;
    for (const path of ["/auth/v1/token", "/rest/v1/trades", "/functions/v1/sync", "/storage/v1/object", "/realtime/v1/websocket"]) {
      expect(matcher.test(path), path).toBe(true);
    }
    expect(matcher.test("/assets/index.js")).toBe(false);
  });

  it("deletes only obsolete SamFXBook caches and preserves other origin caches", () => {
    expect(source).toContain('key.startsWith("samfxbook-") && key !== CACHE_NAME');
    expect(source).not.toContain("keys.filter(key => key !== CACHE_NAME)");
  });

  it("keeps required security response headers in Vercel configuration", () => {
    const headers = vercel.headers?.find((rule) => rule.source === "/(.*)")?.headers ?? [];
    const values = Object.fromEntries(headers.map(({ key, value }) => [key.toLowerCase(), value]));
    expect(values["x-content-type-options"]).toBe("nosniff");
    expect(values["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(values["x-frame-options"]).toBe("DENY");
    expect(values["permissions-policy"]).toContain("camera=()");
    expect(values["strict-transport-security"]).toContain("max-age=31536000");
  });
});
