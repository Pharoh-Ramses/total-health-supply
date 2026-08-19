import {
  type MigrateDownArgs,
  type MigrateUpArgs,
  sql,
} from "@payloadcms/db-postgres";

/**
 * ShipStation fulfillment fields on storefront orders.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_orders"
      ADD COLUMN IF NOT EXISTS "tracking_number" varchar,
      ADD COLUMN IF NOT EXISTS "carrier" varchar,
      ADD COLUMN IF NOT EXISTS "service_code" varchar,
      ADD COLUMN IF NOT EXISTS "tracking_url" varchar,
      ADD COLUMN IF NOT EXISTS "shipped_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "shipstation_order_id" numeric,
      ADD COLUMN IF NOT EXISTS "shipstation_synced_at" timestamp(3) with time zone,
      ADD COLUMN IF NOT EXISTS "shipstation_sync_error" varchar;
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "payload_orders_shipstation_order_id_idx"
      ON "payload_orders" ("shipstation_order_id");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_orders_tracking_number_idx"
      ON "payload_orders" ("tracking_number");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payload_orders_shipments" (
      "_order" integer NOT NULL,
      "_parent_id" uuid NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "tracking_number" varchar NOT NULL,
      "carrier" varchar,
      "service_code" varchar,
      "shipstation_shipment_id" numeric,
      "tracking_url" varchar,
      "shipped_at" timestamp(3) with time zone
    );
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_orders_shipments"
        ADD CONSTRAINT "payload_orders_shipments_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "payload_orders"("id") ON DELETE CASCADE;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$;
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_orders_shipments_order_idx"
      ON "payload_orders_shipments" ("_order");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_orders_shipments_parent_id_idx"
      ON "payload_orders_shipments" ("_parent_id");
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "payload_orders_shipments";
  `);

  await db.execute(sql`
    DROP INDEX IF EXISTS "payload_orders_shipstation_order_id_idx";
  `);

  await db.execute(sql`
    DROP INDEX IF EXISTS "payload_orders_tracking_number_idx";
  `);

  await db.execute(sql`
    ALTER TABLE "payload_orders"
      DROP COLUMN IF EXISTS "tracking_number",
      DROP COLUMN IF EXISTS "carrier",
      DROP COLUMN IF EXISTS "service_code",
      DROP COLUMN IF EXISTS "tracking_url",
      DROP COLUMN IF EXISTS "shipped_at",
      DROP COLUMN IF EXISTS "shipstation_order_id",
      DROP COLUMN IF EXISTS "shipstation_synced_at",
      DROP COLUMN IF EXISTS "shipstation_sync_error";
  `);
}
