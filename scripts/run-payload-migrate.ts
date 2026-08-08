/**
 * Non-interactive Payload migrate for CI / Vercel.
 *
 * Production `prodMigrations` on connect uses an interactive `prompts` confirm
 * when the DB has a dev-push marker (batch = -1). That hangs serverless boots.
 *
 * This script:
 * 1. Clears batch=-1 "dev push" rows from payload-migrations
 * 2. Runs pending migrations from migrations/index.ts without prompts
 *
 * Usage:
 *   bun run payload:migrate
 *   (or via `npm run build` before next build)
 */
import { config as loadEnv } from "dotenv";
import { getPayload } from "payload";

import payloadConfig from "../payload.config";
import { migrations } from "../migrations";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

async function clearDevPushMarkers(payload: Awaited<ReturnType<typeof getPayload>>) {
  const existing = await payload.find({
    collection: "payload-migrations",
    depth: 0,
    limit: 1000,
    overrideAccess: true,
    pagination: false,
    where: {
      batch: { equals: -1 },
    },
  });

  if (existing.docs.length === 0) {
    console.log("[migrate] No dev-push markers (batch=-1) found.");
    return;
  }

  console.log(
    `[migrate] Removing ${existing.docs.length} dev-push marker(s) (batch=-1)...`,
  );

  for (const doc of existing.docs) {
    const id = (doc as { id?: string | number }).id;
    if (id == null) continue;
    await payload.delete({
      collection: "payload-migrations",
      id,
      overrideAccess: true,
    });
    const name = (doc as { name?: string }).name ?? String(id);
    console.log(`[migrate]   deleted marker: ${name}`);
  }
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) {
    console.warn(
      "[migrate] DATABASE_URL is not set — skipping migrations (ok for builds without a DB).",
    );
    return;
  }

  // Skip Drizzle push while migrating; matches Payload CLI behavior.
  process.env.PAYLOAD_MIGRATING = "true";

  console.log("[migrate] Initializing Payload...");
  const payload = await getPayload({ config: payloadConfig });

  try {
    await clearDevPushMarkers(payload);

    if (!payload.db?.migrate) {
      throw new Error("Database adapter does not expose migrate().");
    }

    console.log(
      `[migrate] Running ${migrations.length} registered migration file(s)...`,
    );
    await payload.db.migrate({ migrations });
    console.log("[migrate] Done.");
  } finally {
    // Close pool + any adapters so CI/Vercel can leave this process.
    // Payload/pg may still leave handles open — callers force-exit below.
    try {
      if (typeof payload.db?.destroy === "function") {
        await payload.db.destroy();
      }
    } catch (error) {
      console.warn("[migrate] destroy() warning:", error);
    }
  }
}

main()
  .then(() => {
    // Force exit: open Postgres pool handles / Payload init keep the event
    // loop alive and hang `npm run build` after "[migrate] Done."
    process.exit(0);
  })
  .catch((error) => {
    console.error("[migrate] Failed:", error);
    process.exit(1);
  });
