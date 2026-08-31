import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const STAFF_IDENTITY = {
  subject: "user_staff",
  email: "staff@example.com",
};

process.env.STAFF_EMAILS = "staff@example.com";
process.env.STAFF_CLERK_USER_IDS = "";

test("demo seed, client catalog, and white-label fulfillment", async () => {
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(STAFF_IDENTITY);
  await staff.mutation(api.seed.demo, {});

  const now = Date.now();
  const catalog = await staff.query(api.storefronts.catalogPage, {
    storefrontSlug: "northside",
    now,
    page: 1,
    pageSize: 48,
    sort: "title-asc",
    includeWholesale: true,
  });
  const gloves = catalog.products.find((row) => row.sku === "GLV-NIT-300");
  expect(gloves).toMatchObject({
    wholesalePrice: 9.1,
    retailPrice: 14.99,
  });
  expect(gloves?.advertisedPrice).toBe(14.99);
  expect(gloves?.categories.some((category) => category.slug === "wound-care")).toBe(
    true,
  );

  const thsCatalog = await staff.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now,
    page: 1,
    pageSize: 48,
    sort: "title-asc",
    includeWholesale: true,
  });
  const thsGloves = thsCatalog.products.find((row) => row.sku === "GLV-NIT-300");
  expect(thsGloves?.advertisedPrice).toBeCloseTo(11.57, 1);

  const stats = await t.query(api.storefronts.stats, { storefrontSlug: "ths" });
  expect(stats.listingCount).toBe(3);
  expect(stats.brandCount).toBe(2);

  const woundCare = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now,
    categorySlug: "wound-care",
    page: 1,
    pageSize: 48,
    sort: "title-asc",
  });
  expect(woundCare.products.map((row) => row.sku)).toEqual([
    "GAU-4X4-100",
    "GLV-NIT-300",
  ]);

  const department = await t.query(api.categories.getBySlug, {
    slug: "wound-care",
  });
  expect(department).toMatchObject({
    title: "Wound Care",
    productCount: 2,
  });

  const channels = await staff.query(api.channels.eligibleSkus, {});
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

  const afterReserve = await staff.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterReserve?.reserved).toBe(2);
  expect(afterReserve?.available).toBe(418);

  await staff.mutation(api.fulfillment.ship, { orderId });
  const afterShip = await staff.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterShip?.onHand).toBe(418);
  expect(afterShip?.reserved).toBe(0);
});
