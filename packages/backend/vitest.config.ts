import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["convex/**/*.test.ts"],
    environment: "edge-runtime",
    env: { WMS_ADMIN_ORG_SLUG: "admin" },
  },
});
