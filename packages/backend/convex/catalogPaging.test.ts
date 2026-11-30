import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { decodePriceCursor, encodePriceCursor, nthActiveListIndex } from "./lib/catalog";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
type Tester = TestConvex<typeof schema>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

type Fixture = {
  title: string;
  brandSlug: string;
  price: number;
  maxPrice?: number;
  active?: boolean;
  categories?: string[];
  ownSku?: number;
  membershipIndex?: number;
};

type PromoFixture = {
  ownSku?: number;
  type: "percent_off" | "amount_off" | "sale_price";
  amountOff?: number;
  percentOff?: number;
};

const CATEGORY_TITLES: Record<string, string> = {
  gloves: "Gloves",
  wound: "Wound Care",
};

async function catalogWith(fixtures: Fixture[], promos: PromoFixture[] = []) {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    const storefront = (await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique())!;
    const template = (await ctx.db.query("products").first())!;
    const skus = await ctx.db.query("skus").take(8);
    const sku = skus[0]!;
    for (const sp of await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_active_list_index", (q) =>
        q.eq("storefrontId", storefront._id),
      )
      .collect()) {
      await ctx.db.delete(sp._id);
    }
    for (const row of await ctx.db.query("productCategories").collect()) {
      await ctx.db.delete(row._id);
    }
    for (const row of await ctx.db.query("promotions").collect()) {
      await ctx.db.delete(row._id);
    }
    for (const row of await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront", (q) => q.eq("storefrontId", storefront._id))
      .collect()) {
      await ctx.db.delete(row._id);
    }
    for (const row of await ctx.db
      .query("storefrontFacets")
      .withIndex("by_storefront_kind", (q) => q.eq("storefrontId", storefront._id))
      .collect()) {
      await ctx.db.delete(row._id);
    }

    const categoryIds = new Map<string, Id<"categories">>();
    for (const [slug, title] of Object.entries(CATEGORY_TITLES)) {
      const existing = await ctx.db
        .query("categories")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique();
      categoryIds.set(
        slug,
        existing?._id ??
          (await ctx.db.insert("categories", {
            slug,
            title,
            isRoot: true,
            productCount: 0,
          })),
      );
    }

    const membershipIndex = new Map<string, number>();
    const brandCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();
    for (const [listIndex, fixture] of fixtures.entries()) {
      const slug = `item-${listIndex}`;
      const productId = await ctx.db.insert("products", {
        groupKey: slug,
        slug,
        title: fixture.title,
        brand: fixture.brandSlug.toUpperCase(),
        brandSlug: fixture.brandSlug,
        distributionClass: template.distributionClass,
        status: template.status,
        variantCount: 1,
      });
      const categories = (fixture.categories ?? []).map((category) => ({
        slug: category,
        title: CATEGORY_TITLES[category]!,
      }));
      const active = fixture.active ?? true;
      const ownSku = fixture.ownSku !== undefined ? skus[fixture.ownSku]! : null;
      if (ownSku) {
        await ctx.db.insert("storefrontListings", {
          storefrontId: storefront._id,
          skuId: ownSku._id,
          productId,
          sku: slug.toUpperCase(),
          slug,
          title: fixture.title,
          brandSlug: fixture.brandSlug,
          distributionClass: template.distributionClass,
          searchText: fixture.title.toLowerCase(),
          retailPrice: fixture.price,
          onHand: 1,
          reserved: 0,
          available: 1,
          inStock: true,
          listIndex: 100000 + listIndex,
          categories: [],
          active,
        });
      }
      await ctx.db.insert("storefrontProducts", {
        storefrontId: storefront._id,
        productId,
        slug,
        title: fixture.title,
        brand: fixture.brandSlug.toUpperCase(),
        brandSlug: fixture.brandSlug,
        distributionClass: template.distributionClass,
        searchText: fixture.title.toLowerCase(),
        categories,
        active,
        inStock: true,
        variantCount: 1,
        minRetailPrice: fixture.price,
        maxRetailPrice: fixture.maxPrice ?? fixture.price,
        defaultSkuId: ownSku?._id ?? sku._id,
        defaultSku: slug.toUpperCase(),
        listIndex,
      });
      for (const category of fixture.categories ?? []) {
        const index = membershipIndex.get(category) ?? 0;
        membershipIndex.set(category, index + 1);
        await ctx.db.insert("productCategories", {
          productId,
          categoryId: categoryIds.get(category)!,
          listIndex: fixture.membershipIndex ?? index,
        });
        if (active) categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
      }
      if (active) brandCounts.set(fixture.brandSlug, (brandCounts.get(fixture.brandSlug) ?? 0) + 1);
    }

    for (const [slug, productCount] of brandCounts) {
      await ctx.db.insert("storefrontFacets", {
        storefrontId: storefront._id,
        kind: "brand",
        slug,
        title: slug.toUpperCase(),
        productCount,
      });
    }
    for (const [slug, productCount] of categoryCounts) {
      await ctx.db.insert("storefrontFacets", {
        storefrontId: storefront._id,
        kind: "category",
        slug,
        title: CATEGORY_TITLES[slug]!,
        productCount,
      });
    }

    for (const promo of promos) {
      await ctx.db.insert("promotions", {
        storefrontId: storefront._id,
        name: "Promo",
        headline: "Promo",
        type: promo.type,
        amountOff: promo.amountOff,
        percentOff: promo.percentOff,
        skuId: promo.ownSku === undefined ? undefined : skus[promo.ownSku]!._id,
        startsAt: 0,
        enabled: true,
      });
    }

    await ctx.db.patch(storefront._id, {
      nextProductListIndex: fixtures.length,
      activeProductCount: fixtures.filter((fixture) => fixture.active ?? true).length,
    });
  });
  return t;
}

async function page(
  t: Tester,
  args: {
    page?: number;
    pageSize: number;
    sort?: "title-asc" | "title-desc" | "price-asc" | "price-desc";
    categorySlug?: string;
    brandSlug?: string;
    cursor?: string | null;
  },
) {
  return await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now: Date.now(),
    ...args,
  });
}

const titles = (result: { products: Array<{ title: string }> }) =>
  result.products.map((product) => product.title);

function fixtures(count: number, inactive: Set<number>): Fixture[] {
  return Array.from({ length: count }, (_, index) => ({
    title: `Item ${String(index).padStart(4, "0")}`,
    brandSlug: index % 3 === 0 ? "acme" : "zenith",
    price: [5, 12.5, 12.5, 3, 40, 12.5, 7][index % 7]!,
    active: !inactive.has(index),
    categories: index % 4 === 0 ? ["gloves"] : index % 5 === 0 ? ["wound"] : [],
  }));
}

test("nthActiveListIndex skips inactive positions in both directions", () => {
  const gaps = [0, 3, 4, 9];
  const active = Array.from({ length: 12 }, (_, index) => index).filter(
    (index) => !gaps.includes(index),
  );
  for (const [rank, expected] of active.entries()) {
    expect(nthActiveListIndex(rank, gaps, "asc", 12)).toBe(expected);
  }
  const reversed = [...active].reverse();
  for (const [rank, expected] of reversed.entries()) {
    expect(nthActiveListIndex(rank, gaps, "desc", 12)).toBe(expected);
  }
});

test("price cursors round-trip and reject foreign cursors", () => {
  const cursor = {
    direction: "before" as const,
    key: { price: 0.95, retail: 1.06, createdAt: 1787453711255.66 },
  };
  expect(decodePriceCursor(encodePriceCursor(cursor))).toEqual(cursor);
  expect(decodePriceCursor("p~a~12.5~1787453711255.66")).toEqual({
    direction: "after",
    key: { price: 12.5, retail: 12.5, createdAt: 1787453711255.66 },
  });
  expect(decodePriceCursor("eyJjdXJzb3IiOiJhYmMifQ==")).toBeNull();
  expect(decodePriceCursor(null)).toBeNull();
});

test("unfiltered name sort reaches every page exactly once past the old scan limit", async () => {
  const inactive = new Set([2, 17, 4030, 4031, 4099]);
  const t = await catalogWith(fixtures(4120, inactive));
  const expected = Array.from({ length: 4120 }, (_, index) => index)
    .filter((index) => !inactive.has(index))
    .map((index) => `Item ${String(index).padStart(4, "0")}`);

  const first = await page(t, { page: 1, pageSize: 48 });
  expect(first.total).toBe(expected.length);
  expect(first.totalPages).toBe(Math.ceil(expected.length / 48));
  expect(titles(first)).toEqual(expected.slice(0, 48));

  const deep = await page(t, { page: 85, pageSize: 48 });
  expect(titles(deep)).toEqual(expected.slice(84 * 48, 85 * 48));

  const last = await page(t, { page: first.totalPages, pageSize: 48 });
  expect(titles(last)).toEqual(expected.slice((first.totalPages - 1) * 48));
  expect(last.isDone).toBe(true);

  const beyond = await page(t, { page: first.totalPages + 1, pageSize: 48 });
  expect(beyond.products).toEqual([]);

  const reversed = [...expected].reverse();
  const deepDesc = await page(t, { page: 86, pageSize: 48, sort: "title-desc" });
  expect(titles(deepDesc)).toEqual(reversed.slice(85 * 48, 86 * 48));
});

test("filtered sorts return exact totals and every match in order", async () => {
  const inactive = new Set([3, 12]);
  const all = fixtures(60, inactive);
  const t = await catalogWith(all);
  const activeRows = all.filter((fixture) => fixture.active);

  const acme = activeRows.filter((fixture) => fixture.brandSlug === "acme");
  const byPriceThenTitle = [...acme].sort(
    (a, b) => a.price - b.price || a.title.localeCompare(b.title),
  );
  const seen: string[] = [];
  for (let current = 1; ; current += 1) {
    const result = await page(t, {
      page: current,
      pageSize: 5,
      sort: "price-asc",
      brandSlug: "acme",
    });
    expect(result.total).toBe(acme.length);
    expect(result.paging).toBe("offset");
    seen.push(...titles(result));
    if (result.isDone) break;
  }
  expect(seen).toEqual(byPriceThenTitle.map((fixture) => fixture.title));

  const gloves = activeRows.filter((fixture) => fixture.categories?.includes("gloves"));
  const desc = await page(t, {
    page: 1,
    pageSize: 48,
    sort: "title-desc",
    categorySlug: "gloves",
  });
  expect(desc.total).toBe(gloves.length);
  expect(titles(desc)).toEqual(gloves.map((fixture) => fixture.title).reverse());

  const both = activeRows.filter(
    (fixture) => fixture.brandSlug === "zenith" && fixture.categories?.includes("wound"),
  );
  const intersection = await page(t, {
    page: 1,
    pageSize: 48,
    sort: "price-desc",
    categorySlug: "wound",
    brandSlug: "zenith",
  });
  expect(intersection.total).toBe(both.length);
  expect(titles(intersection)).toEqual(
    [...both]
      .sort((a, b) => b.price - a.price || a.title.localeCompare(b.title))
      .map((fixture) => fixture.title),
  );

  const none = await page(t, {
    page: 1,
    pageSize: 48,
    categorySlug: "gloves",
    brandSlug: "nobody",
  });
  expect(none.total).toBe(0);
  expect(none.products).toEqual([]);
});

test("unfiltered price sort pages forward and back by cursor with ties intact", async () => {
  const inactive = new Set([5, 6, 30]);
  const all = fixtures(53, inactive);
  const t = await catalogWith(all);
  const activeRows = all.filter((fixture) => fixture.active);
  const expectedPrices = activeRows.map((fixture) => fixture.price).sort((a, b) => a - b);

  const pages: Array<Awaited<ReturnType<typeof page>>> = [];
  let cursor: string | null = null;
  do {
    const result = await page(t, { pageSize: 8, sort: "price-asc", cursor });
    expect(result.paging).toBe("cursor");
    expect(result.total).toBe(activeRows.length);
    pages.push(result);
    cursor = result.continueCursor;
  } while (cursor);

  const forwardTitles = pages.flatMap(titles);
  expect(new Set(forwardTitles).size).toBe(activeRows.length);
  expect(pages.flatMap((result) => result.products.map((product) => product.retailPrice))).toEqual(
    expectedPrices,
  );
  expect(pages[0]!.prevCursor).toBeNull();
  expect(pages.at(-1)!.continueCursor).toBeNull();

  let back = pages.at(-1)!.prevCursor;
  for (let index = pages.length - 2; index >= 0; index -= 1) {
    expect(back).toBeTruthy();
    const result = await page(t, { pageSize: 8, sort: "price-asc", cursor: back });
    expect(titles(result)).toEqual(titles(pages[index]!));
    back = result.prevCursor;
  }
  expect(back).toBeNull();

  const descending = await page(t, { pageSize: 8, sort: "price-desc" });
  expect(descending.products.map((product) => product.retailPrice)).toEqual(
    [...expectedPrices].reverse().slice(0, 8),
  );
});

test("facets scope each group's counts to the other active filter", async () => {
  const t = await catalogWith(fixtures(40, new Set([0])));
  const global = await t.query(api.storefronts.facets, { storefrontSlug: "ths", now: Date.now() });
  const scoped = await t.query(api.storefronts.facets, {
    storefrontSlug: "ths",
    now: Date.now(),
    brandSlug: "acme",
    categorySlug: "wound",
  });

  const activeRows = fixtures(40, new Set([0])).filter((fixture) => fixture.active);
  const count = (predicate: (fixture: Fixture) => boolean) =>
    activeRows.filter(predicate).length;

  expect(scoped.categories).toEqual([
    {
      slug: "gloves",
      title: "Gloves",
      productCount: count((f) => f.brandSlug === "acme" && !!f.categories?.includes("gloves")),
    },
    {
      slug: "wound",
      title: "Wound Care",
      productCount: count((f) => f.brandSlug === "acme" && !!f.categories?.includes("wound")),
    },
  ]);
  expect(
    Object.fromEntries(scoped.brands.map((item) => [item.slug, item.productCount])),
  ).toEqual({
    acme: count((f) => f.brandSlug === "acme" && !!f.categories?.includes("wound")),
    zenith: count((f) => f.brandSlug === "zenith" && !!f.categories?.includes("wound")),
  });
  expect(global.categories.find((item) => item.slug === "gloves")?.productCount).toBe(
    count((f) => !!f.categories?.includes("gloves")),
  );
  expect(scoped.scoped).toEqual({ categories: true, brands: true });
});

test("price sorts follow the advertised price, including SKU sales, across page boundaries", async () => {
  const rows: Fixture[] = Array.from({ length: 12 }, (_, index) => ({
    title: `Item ${String(index).padStart(2, "0")}`,
    brandSlug: index % 2 === 0 ? "acme" : "zenith",
    price: 10 + index,
  }));
  rows[11] = { ...rows[11]!, ownSku: 1 };
  rows[3] = { ...rows[3]!, ownSku: 2 };
  const t = await catalogWith(rows, [
    { ownSku: 1, type: "sale_price", amountOff: 10.5 },
    { ownSku: 2, type: "amount_off", amountOff: 20 },
  ]);

  const advertised = (index: number) =>
    index === 11 ? 10.5 : index === 3 ? -7 : 10 + index;
  const expectedAsc = rows
    .map((row, index) => ({ title: row.title, price: advertised(index) }))
    .sort((a, b) => a.price - b.price)
    .map((row) => row.title);

  const forward: string[] = [];
  const pages: string[][] = [];
  let cursor: string | null = null;
  do {
    const result = await page(t, { pageSize: 5, sort: "price-asc", cursor });
    pages.push(titles(result));
    forward.push(...titles(result));
    cursor = result.continueCursor;
    if (!cursor) {
      let back = result.prevCursor;
      for (let index = pages.length - 2; index >= 0; index -= 1) {
        const previous = await page(t, { pageSize: 5, sort: "price-asc", cursor: back });
        expect(titles(previous)).toEqual(pages[index]);
        back = previous.prevCursor;
      }
    }
  } while (cursor);
  expect(forward).toEqual(expectedAsc);

  const desc: string[] = [];
  cursor = null;
  do {
    const result = await page(t, { pageSize: 4, sort: "price-desc", cursor });
    desc.push(...titles(result));
    cursor = result.continueCursor;
  } while (cursor);
  expect(desc).toEqual([...expectedAsc].reverse());

  const filtered = await page(t, { page: 1, pageSize: 48, sort: "price-asc", brandSlug: "zenith" });
  expect(titles(filtered)).toEqual(
    expectedAsc.filter((title) => rows.find((row) => row.title === title)!.brandSlug === "zenith"),
  );
});

test("a department larger than the in-memory limit pages by cursor in both name directions", async () => {
  const count = 1530;
  const rows: Fixture[] = Array.from({ length: count }, (_, index) => ({
    title: `Glove ${String(index).padStart(4, "0")}`,
    brandSlug: "acme",
    price: 5,
    categories: ["gloves"],
    active: index % 97 !== 0,
    membershipIndex: index === 49 ? 48 : index === 50 ? 48 : undefined,
  }));
  const t = await catalogWith(rows);
  const expected = rows.filter((row) => row.active).map((row) => row.title);

  for (const sort of ["title-asc", "title-desc"] as const) {
    const ordered = sort === "title-asc" ? expected : [...expected].reverse();
    const seen: string[] = [];
    const pages: string[][] = [];
    let cursor: string | null = null;
    let last: Awaited<ReturnType<typeof page>> | null = null;
    do {
      last = await page(t, { pageSize: 48, sort, categorySlug: "gloves", cursor });
      expect(last.paging).toBe("cursor");
      pages.push(titles(last));
      seen.push(...titles(last));
      cursor = last.continueCursor;
    } while (cursor);
    expect(seen).toEqual(ordered);

    const back = await page(t, {
      pageSize: 48,
      sort,
      categorySlug: "gloves",
      cursor: last!.prevCursor,
    });
    expect(titles(back)).toEqual(pages.at(-2));
  }

  const facets = await t.query(api.storefronts.facets, {
    storefrontSlug: "ths",
    now: Date.now(),
    categorySlug: "gloves",
  });
  expect(facets.scoped).toEqual({ categories: true, brands: false });
}, 120_000);

async function traverse(
  t: Tester,
  sort: "price-asc" | "price-desc",
  pageSize: number,
) {
  const pages: string[][] = [];
  let cursor: string | null = null;
  let last: Awaited<ReturnType<typeof page>> | null = null;
  do {
    last = await page(t, { pageSize, sort, cursor });
    pages.push(titles(last));
    cursor = last.continueCursor;
  } while (cursor);
  let back = last!.prevCursor;
  for (let index = pages.length - 2; index >= 0; index -= 1) {
    const previous = await page(t, { pageSize, sort, cursor: back });
    expect(titles(previous)).toEqual(pages[index]);
    back = previous.prevCursor;
  }
  expect(back).toBeNull();
  return pages.flat();
}

test("store-wide discounts that tie advertised prices never repeat or skip products", async () => {
  const retail = [3, 2, 1, 5, 4, 10, 1.05, 1.06, 7];
  const rows: Fixture[] = retail.map((price, index) => ({
    title: `Item ${index}`,
    brandSlug: "acme",
    price,
  }));

  const order = (advertised: (price: number) => number) =>
    rows
      .map((row, index) => ({ title: row.title, display: advertised(row.price), retail: row.price, index }))
      .sort((a, b) => a.display - b.display || a.retail - b.retail || a.index - b.index)
      .map((row) => row.title);

  const amountOff = await catalogWith(rows, [{ type: "amount_off", amountOff: 5 }]);
  const clamp = (price: number) => Math.max(0, Math.round((price - 5) * 100) / 100);
  for (const size of [2, 3]) {
    expect(await traverse(amountOff, "price-asc", size)).toEqual(order(clamp));
    expect(await traverse(amountOff, "price-desc", size)).toEqual(order(clamp).reverse());
  }

  const percentOff = await catalogWith(rows, [{ type: "percent_off", percentOff: 10 }]);
  const tenOff = (price: number) => Math.round(price * 0.9 * 100) / 100;
  for (const size of [1, 2, 4]) {
    expect(await traverse(percentOff, "price-asc", size)).toEqual(order(tenOff));
    expect(await traverse(percentOff, "price-desc", size)).toEqual(order(tenOff).reverse());
  }
}, 60_000);

test("catalog rows carry a verified selling unit from the SKU suffix or its description code", async () => {
  const rows: Fixture[] = [
    { title: "Saline bag", brandSlug: "acme", price: 7.07, ownSku: 1 },
    { title: "Irrigation case", brandSlug: "acme", price: 113.55 },
    { title: "Loose packaging", brandSlug: "acme", price: 5 },
    { title: "Film dressing box", brandSlug: "acme", price: 64.95, ownSku: 2 },
    { title: "Insulin syringe case", brandSlug: "acme", price: 102.5 },
    { title: "Mobile stand", brandSlug: "acme", price: 1561.76 },
  ];
  const t = await catalogWith(rows);
  await t.run(async (ctx) => {
    const skus = await ctx.db.query("skus").take(8);
    await ctx.db.patch(skus[1]!._id, { description: "<p>BEC 1727170106</p><p>EA/1</p>" });
    await ctx.db.patch(skus[0]!._id, { description: "<p>25 Vials per Tray/Box</p>" });
    await ctx.db.patch(skus[2]!._id, {
      description:
        "<table><tr><td>Packaging Configuration</td><td>100 Dressings per Box / 4 Boxes per Case</td></tr></table>",
    });
    const filmRow = await ctx.db
      .query("storefrontProducts")
      .filter((q) => q.eq(q.field("title"), "Film dressing box"))
      .unique();
    await ctx.db.patch(filmRow!._id, { defaultSku: "MMM 1624W-BX" });
    await ctx.db.patch(skus[0]!._id, { sku: "MHC 830565-BX", status: "active" });
    for (const [title, defaultSku] of [
      ["Insulin syringe case", "MHC 830565-CS"],
      ["Mobile stand", "BV-IDS-CS"],
    ] as const) {
      const row = await ctx.db
        .query("storefrontProducts")
        .filter((q) => q.eq(q.field("title"), title))
        .unique();
      await ctx.db.patch(row!._id, { defaultSku });
    }
    const caseRow = await ctx.db
      .query("storefrontProducts")
      .filter((q) => q.eq(q.field("title"), "Irrigation case"))
      .unique();
    await ctx.db.patch(caseRow!._id, {
      defaultSku: "BBR R5200-01-CS",
      defaultPackaging: "Single Bottle / 16 Bottles per Case",
    });
  });
  const result = await page(t, { page: 1, pageSize: 48 });
  const unit = (title: string) =>
    result.products.find((product) => product.title === title)?.sellingUnit;
  expect(unit("Saline bag")).toBe("Each");
  expect(unit("Irrigation case")).toBe("Case of 16 bottles");
  expect(unit("Loose packaging")).toBeUndefined();
  expect(unit("Film dressing box")).toBe("Box of 100 dressings");
  expect(unit("Insulin syringe case")).toBe("Case");
  expect(unit("Mobile stand")).toBeUndefined();
});
