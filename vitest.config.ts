import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "packages/**/*.test.ts",
      "apps/client/src/sync.engine.test.ts",
      "apps/client/src/sync.supabase.test.ts",
      "apps/client/src/auth-storage.test.ts",
      "apps/client/src/service-worker.test.ts"
    ]
  }
});
