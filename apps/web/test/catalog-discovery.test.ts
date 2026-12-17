import { getFunctionName } from "convex/server";
import { expect, test, vi } from "vitest";
import { getProductsByIds, searchProducts, searchProductsPage } from "@/lib/catalog/queries";
import type { CatalogRow } from "@/lib/catalog/mappers";

const rows: CatalogRow[] = Array.from({ length: 52 }, (_, i) => ({
  skuId: `id-${i}`,
  sku: i === 0 ? "DUK 6412" : i === 1 ? "ABC" : i === 2 ? "abc" : `SKU-${i}`,
  title: "Gauze",
  slug: `gauze-${i}`,
  description: null,
  brand: null,
  distributionClass: i === 3 ? "provider_only" : "otc",
  imageUrl: null,
  retailPrice: 4.05,
  advertisedPrice: 4.05,
  available: 0,
}));

vi.mock("@/lib/convex/client", () => ({
  getConvexHttpClient: () => ({
    query: async (ref: Parameters<typeof getFunctionName>[0], args: { skuIds: string[] }) => {
      switch (getFunctionName(ref)) {
        case "storefronts:getListingsByIds": {
          const ids = args.skuIds.slice(0, 50);
          return rows.filter(row => ids.includes(row.skuId) || ids.includes(row.sku));
        }
        case "storefronts:searchPage": return { products: [], isDone: true, continueCursor: "" };
        case "storefronts:search": return [];
        default: throw new Error("Unexpected catalog query");
      }
    },
  }),
}));

test("a unique active SKU opens the matching pack even before grouped search is ready", async () => {
  const page = await searchProductsPage(" duk 6412 ", null);
  expect(page.exactHref).toBe("/products/gauze-0?sku=DUK+6412");
  expect(await searchProducts("duk 6412")).toMatchObject([{ sku: "DUK 6412", price: 4.05 }]);
});

test("ambiguous codes, names, internal IDs, gated prices and later pages never redirect", async () => {
  for (const query of ["AbC", "Gauze", "id-0", "SKU-3"]) {
    expect((await searchProductsPage(query, null)).exactHref).toBeNull();
  }
  expect((await searchProductsPage("DUK 6412", "next")).exactHref).toBeNull();
});

test("the lookup used to price a cart retains the items after the first 50", async () => {
  const ids = rows.map(row => row.skuId);
  expect((await getProductsByIds(ids)).map(item => item._id)).toEqual(ids);
});
