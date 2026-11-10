import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["verification/**/*.exhaustive.test.ts"],
    environment: "edge-runtime",
    env: { WMS_ADMIN_ORG_SLUG: "admin" },
    fileParallelism: false,
    testTimeout: 120_000,
  },
});
