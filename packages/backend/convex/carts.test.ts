import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";

import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const id = "a".repeat(64);
const items = Array.from({ length: 50 }, (_, i) => ({
  productId: String(i),
  key: i + ":one_time",
  slug: "sample-" + i,
  title: "Gauze sponges, box of 50",
  quantity: 2,
  sku: "SKU" + i,
  purchaseType: "one_time" as const,
  subscriptionFrequency: null,
  variationWooCommerceId: null,
}));

afterEach(() => vi.useRealTimers());

test("large carts persist, stay separate and reject a stale write", async () => {
  const t = convexTest(schema, modules);
  const first = await t.mutation(internal.carts.write, {
    id,
    items,
    revision: 0,
  });
  expect(first?.count).toBe(100);
  expect(
    await t.mutation(internal.carts.read, { id: "b".repeat(64) }),
  ).toBeNull();
  expect(
    await t.mutation(internal.carts.write, { id, items: [], revision: 0 }),
  ).toBeNull();
  const cart = await t.mutation(internal.carts.read, { id });
  expect(cart?.items).toEqual(items);
  expect(
    await t.mutation(internal.carts.write, {
      id,
      items: [],
      revision: cart!.revision,
    }),
  ).toMatchObject({ count: 0 });
  expect((await t.mutation(internal.carts.read, { id }))?.items).toEqual([]);
});

test("carts expire after 30 days and are removed", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(internal.carts.write, { id, items, revision: 0 });
  vi.advanceTimersByTime(31 * 86400000);
  expect(await t.mutation(internal.carts.read, { id })).toBeNull();
  await t.mutation(internal.carts.expire, {});
  expect(await t.run((ctx) => ctx.db.query("carts").first())).toBeNull();
});
