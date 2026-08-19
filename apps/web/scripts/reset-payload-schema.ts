import { fileURLToPath } from "node:url";

import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

function getPool() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not set.");
  }

  return new pg.Pool({ connectionString });
}

export async function resetPayloadSchema(): Promise<number> {
  const pool = getPool();

  try {
    const { rows: tables } = await pool.query<{ tablename: string }>(
      `
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename LIKE 'payload_%'
        ORDER BY tablename
      `,
    );

    if (tables.length === 0) {
      console.log("No Payload tables found. Nothing to reset.");
      return 0;
    }

    console.log(`Dropping ${tables.length} Payload table(s)...`);

    for (const { tablename } of tables) {
      await pool.query(`DROP TABLE IF EXISTS public."${tablename}" CASCADE`);
      console.log(`  dropped ${tablename}`);
    }

    const { rows: enums } = await pool.query<{ typname: string }>(
      `
        SELECT t.typname
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname LIKE 'enum_payload_%'
        ORDER BY t.typname
      `,
    );

    for (const { typname } of enums) {
      await pool.query(`DROP TYPE IF EXISTS public."${typname}" CASCADE`);
      console.log(`  dropped enum ${typname}`);
    }

    console.log("Payload schema reset complete.");
    return tables.length;
  } finally {
    await pool.end();
  }
}

async function main() {
  await resetPayloadSchema();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
