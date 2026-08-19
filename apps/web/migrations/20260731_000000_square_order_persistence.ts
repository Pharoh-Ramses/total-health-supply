import {
  type MigrateDownArgs,
  type MigrateUpArgs,
  sql,
} from "@payloadcms/db-postgres";

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_customers"
      ALTER COLUMN "woo_commerce_id" DROP NOT NULL;
  `);

  await db.execute(sql`
    ALTER TABLE "payload_orders"
      ALTER COLUMN "woo_commerce_id" DROP NOT NULL,
      ADD COLUMN IF NOT EXISTS "square_payment_id" varchar;
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "payload_orders_square_payment_id_idx"
      ON "payload_orders" ("square_payment_id");
  `);

  await db.execute(sql`
    ALTER TABLE "payload_orders_line_items"
      ALTER COLUMN "woo_commerce_line_item_id" DROP NOT NULL;
  `);

  await db.execute(sql`
    ALTER TABLE "payload_purchases"
      ALTER COLUMN "order_woo_commerce_id" DROP NOT NULL,
      ALTER COLUMN "line_item_woo_commerce_id" DROP NOT NULL;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX IF EXISTS "payload_orders_square_payment_id_idx";
  `);

  await db.execute(sql`
    ALTER TABLE "payload_orders"
      DROP COLUMN IF EXISTS "square_payment_id";
  `);
}
