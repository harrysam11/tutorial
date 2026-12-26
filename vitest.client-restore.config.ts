import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "apps/client/src/backup.test.ts",
      "apps/client/src/backup-execution-merge.test.ts",
      "apps/client/src/backup-trade-merge-plan.test.ts",
      "apps/client/src/backup-trade-merge.test.ts",
      "apps/client/src/instrument-spec-validation.test.ts",
      "apps/client/src/storage.native.restore.test.mjs",
      "apps/client/src/storage.native.offline.test.mjs",
      "apps/client/src/storage.web.restore.test.mjs",
      "apps/client/src/storage.web.offline.test.mjs"
    ]
  }
});
