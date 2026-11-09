import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

test("search continues beyond 48 active matches without dropping or repeating products", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    if (!storefront) throw new Error("Missing storefront");
    for (let i = 0; i < 55; i++) {
      const skuId = await ctx.db.insert("skus", {
        sku: `SEARCH-${i}`,
        slug: `search-${i}`,
        title: `Searchprobe syringe ${i}`,
        description:
          "<table><tr><td>Packaging</td><td>Box of 100</td></tr></table>",
        distributionClass: "otc",
        status: "active",
      });
      await ctx.db.insert("storefrontListings", {
        storefrontId: storefront._id,
        skuId,
        sku: `SEARCH-${i}`,
        slug: `search-${i}`,
        title: `Searchprobe syringe ${i}`,
        searchText: `Searchprobe syringe SEARCH-${i}`,
        distributionClass: "otc",
        active: true,
        brandSlug: "unbranded",
        retailPrice: 10,
        onHand: 0,
        reserved: 0,
        available: 0,
        inStock: false,
        categories: [],
        listIndex: i + 100,
      });
    }
  });
  const first = await t.query(api.storefronts.searchPage, {
    storefrontSlug: "ths",
    query: "Searchprobe",
    cursor: null,
    now: Date.now(),
  });
  expect(first.products).toHaveLength(48);
  expect(first.isDone).toBe(false);
  expect(first.products[0].packaging).toBe("Box of 100");
  expect(first.products[0].description).toBeNull();
  const second = await t.query(api.storefronts.searchPage, {
    storefrontSlug: "ths",
    query: "Searchprobe",
    cursor: first.continueCursor,
    now: Date.now(),
  });
  expect(second.products).toHaveLength(7);
  expect(second.isDone).toBe(true);
  expect(
    new Set([...first.products, ...second.products].map((p) => p.sku)).size,
  ).toBe(55);
});
