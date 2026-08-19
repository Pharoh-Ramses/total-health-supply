import {
  type MigrateDownArgs,
  type MigrateUpArgs,
  sql,
} from "@payloadcms/db-postgres";

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_users"
      ADD COLUMN IF NOT EXISTS "joined_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "_invitationflow" varchar,
      ADD COLUMN IF NOT EXISTS "_verified" boolean,
      ADD COLUMN IF NOT EXISTS "_verificationtoken" varchar;
  `);

  await db.execute(sql`
    UPDATE "payload_users"
    SET
      "joined_at" = COALESCE("joined_at", "created_at"),
      "_verified" = COALESCE("_verified", true);
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_users"
      DROP COLUMN IF EXISTS "_verificationtoken",
      DROP COLUMN IF EXISTS "_verified",
      DROP COLUMN IF EXISTS "_invitationflow",
      DROP COLUMN IF EXISTS "joined_at";
  `);
}
