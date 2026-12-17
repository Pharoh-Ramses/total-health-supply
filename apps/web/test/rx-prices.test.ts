import { beforeEach, expect, test, vi } from "vitest";

import type { CatalogRow } from "@/lib/catalog/mappers";

type Access = { kind: "approved" } | { kind: "denied"; reason: string };

const deps = vi.hoisted(() => ({
  /** The signed-in shopper's Rx access. Null means no one is signed in. */
  access: null as Access | null,
  saveCart: vi.fn(),
  order: vi.fn(),
}));

const gloves: CatalogRow = {
  skuId: "sku_gloves",
  sku: "GLV-NIT-300",
  title: "Nitrile exam gloves, 300/box",
  slug: "nitrile-exam-gloves-300",
  description: null,
  brand: null,
  distributionClass: "otc",
  imageUrl: null,
  retailPrice: 12.85,
  advertisedPrice: 12.85,
  available: 5,
};
const lido: CatalogRow = {
  ...gloves,
  skuId: "sku_lido",
  sku: "LIDO-2-50",
  title: "Lidocaine 2% with epinephrine, 50mL",
  slug: "lidocaine-2-epinephrine-50ml",
  distributionClass: "provider_only",
  retailPrice: 31.5,
  advertisedPrice: 29.4,
};
const tirz: CatalogRow = {
  ...lido,
  skuId: "sku_tirz_5",
  sku: "TIRZ-5",
  title: "Tirzepatide vial",
  slug: "tirzepatide-vial",
  productId: "prod_tirz",
  variantCount: 2,
  minRetailPrice: 210.25,
  maxRetailPrice: 380.75,
  minAdvertisedPrice: 210.25,
  maxAdvertisedPrice: 380.75,
  variants: [
    { skuId: "sku_tirz_5", sku: "TIRZ-5", slug: "tirzepatide-5mg", label: "5 mg", description: null, packaging: null, imageUrl: null, retailPrice: 210.25, advertisedPrice: 210.25, onHand: 1, reserved: 0, available: 1, inStock: true },
    { skuId: "sku_tirz_10", sku: "TIRZ-10", slug: "tirzepatide-10mg", label: "10 mg", description: null, packaging: null, imageUrl: null, retailPrice: 380.75, advertisedPrice: 380.75, onHand: 1, reserved: 0, available: 1, inStock: true },
  ],
};
const rows = [gloves, lido, tirz];
const RX_PRICES = ["29.4", "31.5", "210.25", "380.75"];

vi.mock("@/lib/convex/client", async () => {
  const { getFunctionName } = await import("convex/server");
  const query = async (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => {
    switch (getFunctionName(ref)) {
      case "storefronts:getListingBySlug":
        return rows.find((row) => row.slug === args.slug) ?? null;
      case "storefronts:getListingsByIds":
        return rows.filter((row) => (args.skuIds as string[]).includes(row.skuId));
      case "storefronts:search":
        return rows;
      case "storefronts:searchPage":
        return { products: rows, isDone: true, continueCursor: "" };
      case "storefronts:catalogPage":
        return { products: rows, total: rows.length, totalPages: 1, continueCursor: null, isDone: true };
      case "commerce:rxAccess":
        return deps.access;
      default:
        throw new Error(`unexpected query ${getFunctionName(ref)}`);
    }
  };
  return {
    getConvexHttpClient: () => ({ query }),
    getShopperConvexClient: async () => (deps.access ? { query } : null),
  };
});
vi.mock("@/lib/cart/store", async () => {
  const { emptyCart } = await import("@/lib/cart/types");
  return { getCart: async () => emptyCart(), saveCart: deps.saveCart };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/commerce/customer-session", () => ({ getCustomerSession: async () => ({ matched: true }) }));
vi.mock("@/lib/commerce/queries", () => ({
  getOrderDetailForReorder: deps.order,
  getPurchaseForCustomer: async () => null,
}));

import { addToCartAction, reorderOrderAction } from "../app/actions/cart";
import { GET as rxProductsRoute } from "../app/member/rx-products/route";
import {
  getFilteredCatalogPage,
  getPricedProductBySlug,
  getProductBySlug,
  searchProducts,
  searchProductsPage,
} from "@/lib/catalog/queries";
import { productJsonLd, serializeJsonLd } from "@/lib/seo/json-ld";

beforeEach(() => {
  deps.access = null;
  deps.saveCart.mockReset().mockImplementation(async (cart: import("@/lib/cart/types").Cart) =>
    cart.items.reduce((sum, item) => sum + item.quantity, 0),
  );
  deps.order.mockReset();
});

const approved: Access = { kind: "approved" };
const denied: Access = { kind: "denied", reason: "no_license" };

function containsRxPrice(value: unknown): boolean {
  const text = JSON.stringify(value);
  return RX_PRICES.some((price) => text.includes(price));
}

test("public catalog reads carry no Rx price, and keep general prices", async () => {
  const page = await getFilteredCatalogPage({ categories: [], brands: [], stock: null, sort: "title-asc", page: 1 }, 48);
  const reads = {
    product: await getProductBySlug(lido.slug),
    grouped: await getProductBySlug(tirz.slug),
    search: await searchProducts("lido"),
    searchPage: (await searchProductsPage("lido", null)).products,
    catalog: page.products,
  };
  for (const [name, read] of Object.entries(reads)) {
    expect(containsRxPrice(read), name).toBe(false);
  }
  expect(reads.product).toMatchObject({ distributionClass: "provider_only", price: null, regularPrice: null });
  expect(reads.grouped?.variations.map((variation) => variation.price)).toEqual([null, null]);
  expect(page.products.find((product) => product.slug === gloves.slug)?.price).toBe(12.85);
  expect((await getProductBySlug(gloves.slug))?.price).toBe(12.85);
});

test("product JSON-LD omits offers for an Rx product and keeps them for a general one", () => {
  const base = { name: "Lidocaine", path: "/products/lidocaine", price: 29.4, stockStatus: "instock" as const };
  const rx = productJsonLd({ ...base, distributionClass: "provider_only" });
  const otc = productJsonLd({ ...base, distributionClass: "otc" });
  expect(rx.offers).toBeUndefined();
  expect(serializeJsonLd(rx)).not.toContain("offers");
  expect(serializeJsonLd(rx)).not.toContain("29.4");
  expect(otc.offers).toMatchObject({ "@type": "Offer", price: "29.40", priceCurrency: "USD" });
});

async function rxRoute(...slugs: string[]) {
  const query = new URLSearchParams(slugs.map((slug) => ["slug", slug]));
  const response = await rxProductsRoute(new Request(`http://localhost/member/rx-products?${query}`));
  expect(response.headers.get("cache-control")).toContain("no-store");
  return (await response.json()) as { bySlug: Record<string, { price: number | null }> };
}

test("the member route gives Rx prices only to a shopper whose client has Rx approval", async () => {
  expect(await rxRoute(lido.slug)).toEqual({ bySlug: {} });
  deps.access = denied;
  expect(await rxRoute(lido.slug)).toEqual({ bySlug: {} });
  deps.access = approved;
  const { bySlug } = await rxRoute(lido.slug, gloves.slug, tirz.slug);
  expect(Object.keys(bySlug).sort()).toEqual([lido.slug, tirz.slug]);
  expect(bySlug[lido.slug].price).toBe(29.4);
  expect(await getPricedProductBySlug(lido.slug)).toMatchObject({ price: 29.4, regularPrice: 31.5 });
});

const addRx = () => addToCartAction({ productId: lido.skuId, slug: lido.slug, title: lido.title, sku: lido.sku, quantity: 2 });

test("the cart action refuses an Rx add without Rx approval", async () => {
  for (const access of [null, denied]) {
    deps.access = access;
    const result = await addRx();
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Rx: licensed practitioners only") });
  }
  expect(deps.saveCart).not.toHaveBeenCalled();
});

test("the cart action adds an Rx line for a shopper with Rx approval, and a general line for anyone", async () => {
  deps.access = approved;
  expect(await addRx()).toEqual({ ok: true, itemCount: 2, added: 2 });
  expect(deps.saveCart.mock.calls[0][0].items).toMatchObject([{ productId: lido.skuId, quantity: 2 }]);

  deps.access = null;
  const general = await addToCartAction({ productId: gloves.skuId, slug: gloves.slug, title: gloves.title, quantity: 1 });
  expect(general).toEqual({ ok: true, itemCount: 1, added: 1 });
  expect(deps.saveCart).toHaveBeenCalledTimes(2);
});

test("a reorder holding an Rx line is refused without Rx approval", async () => {
  const line = (row: CatalogRow) => ({
    canReorder: true,
    productId: row.skuId,
    productSlug: row.slug,
    name: row.title,
    sku: row.sku,
    variationWooCommerceId: null,
    quantity: 1,
  });
  deps.order.mockResolvedValue({ lineItems: [line(gloves), line(lido)] });
  deps.access = denied;
  expect(await reorderOrderAction("order-1")).toMatchObject({ ok: false });
  expect(deps.saveCart).not.toHaveBeenCalled();

  deps.access = approved;
  expect(await reorderOrderAction("order-1")).toEqual({ ok: true, itemCount: 2, added: 2 });
});
