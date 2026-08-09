import {
  type MigrateDownArgs,
  type MigrateUpArgs,
  sql,
} from "@payloadcms/db-postgres";

/**
 * Homepage revamp fields:
 * - SEO group
 * - Announcement bar
 * - Practice nav headline
 * - Promotions array (+ emphasis on hero promo)
 * - Optional href on industry / quick-link segments
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_homepage"
      ADD COLUMN IF NOT EXISTS "seo_meta_title" varchar,
      ADD COLUMN IF NOT EXISTS "seo_meta_description" varchar,
      ADD COLUMN IF NOT EXISTS "seo_focus_keyword" varchar,
      ADD COLUMN IF NOT EXISTS "announcement_enabled" boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS "announcement_text" varchar,
      ADD COLUMN IF NOT EXISTS "announcement_cta_label" varchar DEFAULT 'Shop now',
      ADD COLUMN IF NOT EXISTS "announcement_cta_href" varchar,
      ADD COLUMN IF NOT EXISTS "announcement_dismissible" boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS "practice_nav_headline" varchar DEFAULT 'Shop by practice',
      ADD COLUMN IF NOT EXISTS "promotions_headline" varchar DEFAULT 'Current promotions',
      ADD COLUMN IF NOT EXISTS "hero_promo_emphasis" varchar DEFAULT 'standard';
  `);

  await db.execute(sql`
    ALTER TABLE "payload_homepage_industry_segments"
      ADD COLUMN IF NOT EXISTS "href" varchar;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payload_homepage_promotions" (
      "_order" integer NOT NULL,
      "_parent_id" uuid NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "enabled" boolean DEFAULT true,
      "eyebrow" varchar,
      "headline" varchar NOT NULL,
      "description" varchar,
      "cta_label" varchar DEFAULT 'Shop now',
      "cta_href" varchar,
      "emphasis" varchar DEFAULT 'standard',
      "product_id" uuid,
      "image_id" uuid
    );
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_homepage_promotions_order_idx"
      ON "payload_homepage_promotions" ("_order");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_homepage_promotions_parent_id_idx"
      ON "payload_homepage_promotions" ("_parent_id");
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_homepage_promotions"
        ADD CONSTRAINT "payload_homepage_promotions_parent_id_fk"
        FOREIGN KEY ("_parent_id")
        REFERENCES "payload_homepage"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_homepage_promotions"
        ADD CONSTRAINT "payload_homepage_promotions_product_id_fk"
        FOREIGN KEY ("product_id")
        REFERENCES "payload_products"("id")
        ON DELETE set null ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_homepage_promotions"
        ADD CONSTRAINT "payload_homepage_promotions_image_id_fk"
        FOREIGN KEY ("image_id")
        REFERENCES "payload_media"("id")
        ON DELETE set null ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "payload_homepage_promotions" CASCADE;
  `);

  await db.execute(sql`
    ALTER TABLE "payload_homepage_industry_segments"
      DROP COLUMN IF EXISTS "href";
  `);

  await db.execute(sql`
    ALTER TABLE "payload_homepage"
      DROP COLUMN IF EXISTS "seo_meta_title",
      DROP COLUMN IF EXISTS "seo_meta_description",
      DROP COLUMN IF EXISTS "seo_focus_keyword",
      DROP COLUMN IF EXISTS "announcement_enabled",
      DROP COLUMN IF EXISTS "announcement_text",
      DROP COLUMN IF EXISTS "announcement_cta_label",
      DROP COLUMN IF EXISTS "announcement_cta_href",
      DROP COLUMN IF EXISTS "announcement_dismissible",
      DROP COLUMN IF EXISTS "practice_nav_headline",
      DROP COLUMN IF EXISTS "promotions_headline",
      DROP COLUMN IF EXISTS "hero_promo_emphasis";
  `);
}
