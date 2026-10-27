import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

test("backfill sets missing qbOnHand from MAIN on-hand and does not overwrite it", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const gloves = await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" });
  expect(gloves?.qbOnHand).toBe(420);

  await t.run(async (ctx) => {
    const main = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!main) throw new Error("MAIN location missing");

    const stocked = await ctx.db.insert("skus", {
      sku: "QB-STOCKED",
      title: "Stocked item",
      slug: "qb-stocked",
      distributionClass: "otc",
      status: "active",
    });
    await ctx.db.insert("inventoryLevels", {
      skuId: stocked,
      locationId: main._id,
      onHand: 7,
      reserved: 1,
    });

    await ctx.db.insert("skus", {
      sku: "QB-NONE",
      title: "No warehouse level",
      slug: "qb-none",
      distributionClass: "otc",
      status: "active",
    });
  });

  const first = await t.mutation(api.skus.backfillQbOnHand, {});
  expect(first.isDone).toBe(true);
  expect(first.updated).toBe(2);

  const stocked = await t.query(api.skus.getBySku, { sku: "QB-STOCKED" });
  const none = await t.query(api.skus.getBySku, { sku: "QB-NONE" });
  expect(stocked?.qbOnHand).toBe(7);
  expect(none?.qbOnHand).toBe(0);

  const second = await t.mutation(api.skus.backfillQbOnHand, {});
  expect(second.updated).toBe(0);
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(
    420,
  );
});
