import {
  type MigrateDownArgs,
  type MigrateUpArgs,
  sql,
} from "@payloadcms/db-postgres";

/**
 * Adds PracticeSolutions fields from PR2:
 * primary/secondary CTAs, whoItsFor, kits, FAQs (+ section headlines).
 *
 * Array tables use varchar row ids (Payload array convention).
 * Kit product relations reuse existing payload_practice_solutions_rels
 * with path `kits.N.products` — no new rels columns required.
 *
 * After migrate in production, re-run `payload:seed` for demo content.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_practice_solutions"
      ADD COLUMN IF NOT EXISTS "primary_cta_label" varchar,
      ADD COLUMN IF NOT EXISTS "primary_cta_href" varchar,
      ADD COLUMN IF NOT EXISTS "secondary_cta_label" varchar,
      ADD COLUMN IF NOT EXISTS "secondary_cta_href" varchar,
      ADD COLUMN IF NOT EXISTS "who_its_for_headline" varchar DEFAULT 'Who it''s for',
      ADD COLUMN IF NOT EXISTS "kits_headline" varchar DEFAULT 'Workflow kits',
      ADD COLUMN IF NOT EXISTS "faqs_headline" varchar DEFAULT 'Frequently asked questions';
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payload_practice_solutions_who_its_for" (
      "_order" integer NOT NULL,
      "_parent_id" uuid NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "text" varchar NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_practice_solutions_who_its_for_order_idx"
      ON "payload_practice_solutions_who_its_for" ("_order");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_practice_solutions_who_its_for_parent_id_idx"
      ON "payload_practice_solutions_who_its_for" ("_parent_id");
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_practice_solutions_who_its_for"
        ADD CONSTRAINT "payload_practice_solutions_who_its_for_parent_id_fk"
        FOREIGN KEY ("_parent_id")
        REFERENCES "payload_practice_solutions"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payload_practice_solutions_kits" (
      "_order" integer NOT NULL,
      "_parent_id" uuid NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "title" varchar NOT NULL,
      "description" varchar
    );
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_practice_solutions_kits_order_idx"
      ON "payload_practice_solutions_kits" ("_order");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_practice_solutions_kits_parent_id_idx"
      ON "payload_practice_solutions_kits" ("_parent_id");
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_practice_solutions_kits"
        ADD CONSTRAINT "payload_practice_solutions_kits_parent_id_fk"
        FOREIGN KEY ("_parent_id")
        REFERENCES "payload_practice_solutions"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payload_practice_solutions_faqs" (
      "_order" integer NOT NULL,
      "_parent_id" uuid NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "question" varchar NOT NULL,
      "answer" varchar NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_practice_solutions_faqs_order_idx"
      ON "payload_practice_solutions_faqs" ("_order");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_practice_solutions_faqs_parent_id_idx"
      ON "payload_practice_solutions_faqs" ("_parent_id");
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_practice_solutions_faqs"
        ADD CONSTRAINT "payload_practice_solutions_faqs_parent_id_fk"
        FOREIGN KEY ("_parent_id")
        REFERENCES "payload_practice_solutions"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "payload_practice_solutions_faqs" CASCADE;
  `);
  await db.execute(sql`
    DROP TABLE IF EXISTS "payload_practice_solutions_kits" CASCADE;
  `);
  await db.execute(sql`
    DROP TABLE IF EXISTS "payload_practice_solutions_who_its_for" CASCADE;
  `);

  await db.execute(sql`
    ALTER TABLE "payload_practice_solutions"
      DROP COLUMN IF EXISTS "primary_cta_label",
      DROP COLUMN IF EXISTS "primary_cta_href",
      DROP COLUMN IF EXISTS "secondary_cta_label",
      DROP COLUMN IF EXISTS "secondary_cta_href",
      DROP COLUMN IF EXISTS "who_its_for_headline",
      DROP COLUMN IF EXISTS "kits_headline",
      DROP COLUMN IF EXISTS "faqs_headline";
  `);
}
