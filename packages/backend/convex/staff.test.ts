import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import {
  isStaffIdentity,
  staffAccessError,
  type StaffIdentityLike,
} from "./lib/staff";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const STAFF_IDENTITY = {
  subject: "user_staff",
  email: "staff@example.com",
};

const CUSTOMER_IDENTITY = {
  subject: "user_customer",
  email: "shopper@example.com",
};

process.env.STAFF_EMAILS = "staff@example.com";
process.env.STAFF_CLERK_USER_IDS = "";

const sampleIdentity: StaffIdentityLike = {
  subject: "user_1",
  email: "owner@example.com",
};

test("allowlist and Clerk role decide staff access", () => {
  const empty = { emails: [], userIds: [] };
  const byEmail = { emails: ["owner@example.com"], userIds: [] };
  const byId = { emails: [], userIds: ["user_1"] };

  expect(isStaffIdentity(sampleIdentity, empty)).toBe(false);
  expect(isStaffIdentity(sampleIdentity, byEmail)).toBe(true);
  expect(isStaffIdentity({ ...sampleIdentity, email: "OWNER@example.com" }, byEmail)).toBe(
    true,
  );
  expect(isStaffIdentity(sampleIdentity, byId)).toBe(true);
  expect(
    isStaffIdentity({ ...sampleIdentity, role: "staff" }, empty),
  ).toBe(true);
  expect(
    isStaffIdentity(
      { ...sampleIdentity, publicMetadata: { role: "admin" } },
      empty,
    ),
  ).toBe(true);
  expect(
    isStaffIdentity(
      { ...sampleIdentity, public_metadata: { role: "staff" } },
      empty,
    ),
  ).toBe(true);
  expect(isStaffIdentity(CUSTOMER_IDENTITY, byEmail)).toBe(false);

  expect(staffAccessError(null, byEmail).message).toBe("Not authenticated");
  expect(staffAccessError(sampleIdentity, empty).message).toBe(
    "Staff access is not configured",
  );
  expect(staffAccessError(CUSTOMER_IDENTITY, byEmail).message).toBe(
    "Staff access required",
  );
});

test("staff mutations reject anonymous and non-staff callers", async () => {
  const t = convexTest(schema, modules);

  await expect(t.mutation(api.seed.demo, {})).rejects.toThrow("Not authenticated");
  await expect(
    t.withIdentity(CUSTOMER_IDENTITY).mutation(api.seed.demo, {}),
  ).rejects.toThrow("Staff access required");

  await t.withIdentity(STAFF_IDENTITY).mutation(api.seed.demo, {});

  await expect(
    t.query(api.storefronts.catalogPage, {
      storefrontSlug: "ths",
      now: Date.now(),
      includeWholesale: true,
    }),
  ).rejects.toThrow("Not authenticated");

  const publicCatalog = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now: Date.now(),
    page: 1,
    pageSize: 48,
    sort: "title-asc",
  });
  expect(publicCatalog.products.some((row) => row.sku === "GLV-NIT-300")).toBe(
    true,
  );
  expect(publicCatalog.products.every((row) => row.wholesalePrice == null)).toBe(
    true,
  );

  const publicListing = await t.query(api.storefronts.getListingBySlug, {
    storefrontSlug: "ths",
    slug: "nitrile-exam-gloves-300",
    now: Date.now(),
  });
  expect(publicListing?.sku).toBe("GLV-NIT-300");
  expect(publicListing?.wholesalePrice).toBeNull();

  const publicByIds = await t.query(api.storefronts.getListingsByIds, {
    storefrontSlug: "ths",
    skuIds: ["GLV-NIT-300"],
    now: Date.now(),
  });
  expect(publicByIds.some((row) => row.sku === "GLV-NIT-300")).toBe(true);
  expect(publicByIds.every((row) => row.wholesalePrice == null)).toBe(true);

  const wholesale = await t.withIdentity(STAFF_IDENTITY).query(
    api.storefronts.catalogPage,
    {
      storefrontSlug: "ths",
      now: Date.now(),
      page: 1,
      pageSize: 48,
      sort: "title-asc",
      includeWholesale: true,
    },
  );
  expect(
    wholesale.products.find((row) => row.sku === "GLV-NIT-300")?.wholesalePrice,
  ).toBe(8.4);

  await expect(
    t.query(api.promotions.listForStorefront, { storefrontSlug: "ths" }),
  ).rejects.toThrow("Not authenticated");

  const active = await t.query(api.promotions.listActive, {
    storefrontSlug: "ths",
    now: Date.now(),
  });
  expect(active.some((promo) => promo.headline === "Nitrile exam glove sale")).toBe(
    true,
  );

  await expect(t.query(api.inventory.listLevels, {})).rejects.toThrow(
    "Not authenticated",
  );
  await expect(
    t.mutation(api.inventory.receive, { sku: "GLV-NIT-300", quantity: 1 }),
  ).rejects.toThrow("Not authenticated");
});
