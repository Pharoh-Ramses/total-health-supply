import {
  type MigrateDownArgs,
  type MigrateUpArgs,
  sql,
} from "@payloadcms/db-postgres";

/**
 * Subscribe & Save standing orders created from Square checkout.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "payload_subscriptions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "subscription_key" varchar NOT NULL,
      "customer_id" uuid NOT NULL,
      "customer_email" varchar,
      "product_id" uuid NOT NULL,
      "variation_woo_commerce_id" numeric,
      "name" varchar NOT NULL,
      "sku" varchar,
      "product_slug" varchar,
      "quantity" numeric NOT NULL,
      "frequency" varchar NOT NULL,
      "status" varchar DEFAULT 'active' NOT NULL,
      "unit_price" numeric,
      "discount_percent" numeric DEFAULT 5,
      "terms_accepted_at" timestamp(3) with time zone,
      "terms_version" varchar,
      "source_order_id" uuid,
      "square_payment_id" varchar,
      "started_at" timestamp(3) with time zone NOT NULL,
      "next_delivery_at" timestamp(3) with time zone,
      "paused_at" timestamp(3) with time zone,
      "cancelled_at" timestamp(3) with time zone,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "payload_subscriptions_subscription_key_idx"
      ON "payload_subscriptions" ("subscription_key");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_customer_idx"
      ON "payload_subscriptions" ("customer_id");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_customer_email_idx"
      ON "payload_subscriptions" ("customer_email");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_product_idx"
      ON "payload_subscriptions" ("product_id");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_frequency_idx"
      ON "payload_subscriptions" ("frequency");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_status_idx"
      ON "payload_subscriptions" ("status");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_source_order_idx"
      ON "payload_subscriptions" ("source_order_id");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_square_payment_id_idx"
      ON "payload_subscriptions" ("square_payment_id");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_started_at_idx"
      ON "payload_subscriptions" ("started_at");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_next_delivery_at_idx"
      ON "payload_subscriptions" ("next_delivery_at");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_updated_at_idx"
      ON "payload_subscriptions" ("updated_at");
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS "payload_subscriptions_created_at_idx"
      ON "payload_subscriptions" ("created_at");
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_subscriptions"
        ADD CONSTRAINT "payload_subscriptions_customer_id_customers_id_fk"
        FOREIGN KEY ("customer_id")
        REFERENCES "payload_customers"("id")
        ON DELETE restrict ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_subscriptions"
        ADD CONSTRAINT "payload_subscriptions_product_id_products_id_fk"
        FOREIGN KEY ("product_id")
        REFERENCES "payload_products"("id")
        ON DELETE restrict ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "payload_subscriptions"
        ADD CONSTRAINT "payload_subscriptions_source_order_id_orders_id_fk"
        FOREIGN KEY ("source_order_id")
        REFERENCES "payload_orders"("id")
        ON DELETE set null ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN null;
    END $$;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "payload_subscriptions" CASCADE;
  `);
}
