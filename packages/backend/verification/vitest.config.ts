import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["verification/**/*.exhaustive.test.ts"],
    environment: "edge-runtime",
    fileParallelism: false,
    testTimeout: 120_000,
  },
});
