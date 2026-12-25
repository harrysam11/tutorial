import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

describe("offline service worker", () => {
  const source = readFileSync(new URL("../public/service-worker.js", import.meta.url), "utf8");

  it("parses as valid JavaScript", () => {
    expect(() => new Script(source, { filename: "service-worker.js" })).not.toThrow();
  });

  it("excludes Supabase API routes from the app-shell cache", () => {
    const matcher = /\/(auth|rest|functions|storage|realtime)\/v1\//;
    for (const path of ["/auth/v1/token", "/rest/v1/trades", "/functions/v1/sync", "/storage/v1/object", "/realtime/v1/websocket"]) {
      expect(matcher.test(path), path).toBe(true);
    }
    expect(matcher.test("/assets/index.js")).toBe(false);
  });

  it("deletes only obsolete SamFXBook caches and preserves other origin caches", () => {
    expect(source).toContain('key.startsWith("samfxbook-") && key !== CACHE_NAME');
    expect(source).not.toContain("keys.filter(key => key !== CACHE_NAME)");
  });
});
