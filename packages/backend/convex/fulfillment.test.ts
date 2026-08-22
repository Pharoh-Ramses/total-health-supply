import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

test("demo seed, client catalog, and white-label fulfillment", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const now = Date.now();
  const catalog = await t.query(api.storefronts.catalog, {
    storefrontSlug: "northside",
    now,
  });
  const gloves = catalog.find((row) => row.sku === "GLV-NIT-300");
  expect(gloves).toMatchObject({
    wholesalePrice: 9.1,
    retailPrice: 14.99,
  });
  expect(gloves?.advertisedPrice).toBe(14.99);

  const thsCatalog = await t.query(api.storefronts.catalog, {
    storefrontSlug: "ths",
    now,
  });
  const thsGloves = thsCatalog.find((row) => row.sku === "GLV-NIT-300");
  expect(thsGloves?.advertisedPrice).toBeCloseTo(11.57, 1);

  const channels = await t.query(api.channels.eligibleSkus, {});
  const amazon = channels.find((row) => row.slug === "amazon");
  expect(amazon?.eligibleSkus).toContain("GLV-NIT-300");
  expect(amazon?.eligibleSkus).not.toContain("LIDO-2-50");
  expect(amazon?.adapterOwner).toBe("unassigned");

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-1001",
    shipToName: "Ada Lovelace",
    shipToAddress1: "1 Market St",
    shipToCity: "San Francisco",
    shipToState: "CA",
    shipToPostcode: "94105",
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });

  const replay = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-1001",
    shipToName: "Ada Lovelace",
    shipToAddress1: "1 Market St",
    shipToCity: "San Francisco",
    shipToState: "CA",
    shipToPostcode: "94105",
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });
  expect(replay).toBe(orderId);

  const afterReserve = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterReserve?.reserved).toBe(2);
  expect(afterReserve?.available).toBe(418);

  await t.mutation(api.fulfillment.ship, { orderId });
  const afterShip = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterShip?.onHand).toBe(418);
  expect(afterShip?.reserved).toBe(0);
});
