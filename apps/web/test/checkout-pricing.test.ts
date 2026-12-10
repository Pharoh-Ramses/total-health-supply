import { beforeEach, expect, test, vi } from "vitest";

import { CompanyPricesUnavailable } from "@/lib/cart/account-prices";
import type { Cart, CartItem } from "@/lib/cart/types";
import type { ProductDetail, ProductVariation } from "@/lib/catalog/types";
import { api } from "@ths/backend/api";

const deps = vi.hoisted(() => ({
  products: vi.fn(),
  shopper: vi.fn(),
}));

vi.mock("@/lib/catalog/queries", () => ({
  getProductsByIds: deps.products,
}));
vi.mock("@/lib/convex/client", () => ({
  getShopperConvexClient: deps.shopper,
}));

import { getCheckoutSummary } from "@/lib/cart/checkout";

function cartItem(overrides: Partial<CartItem> & { productId: string }): CartItem {
  const purchaseType = overrides.purchaseType ?? "one_time";
  return {
    key: overrides.key ?? `${overrides.productId}:one_time`,
    slug: "gloves",
    title: "Gloves",
    sku: "GLV",
    variationWooCommerceId: null,
    quantity: 1,
    purchaseType,
    subscriptionFrequency: purchaseType === "subscribe" ? "monthly" : null,
    ...overrides,
  };
}

function listing(fields: {
  _id: string;
  sku: string;
  price: number | null;
  variations?: ProductVariation[];
  distributionClass?: ProductDetail["distributionClass"];
}): ProductDetail {
  return {
    _id: fields._id,
    distributionClass: fields.distributionClass,
    title: "Gloves",
    slug: "gloves",
    sku: fields.sku,
    price: fields.price,
    regularPrice: fields.price,
    packaging: "Box of 100",
    onSale: false,
    stockStatus: "instock",
    imageUrl: null,
    imageAlt: "Gloves",
    shortDescriptionHtml: null,
    descriptionHtml: null,
    productType: "simple",
    manageStock: false,
    stockQuantity: null,
    weight: null,
    tags: [],
    attributes: [],
    variations: fields.variations ?? [],
    categories: [],
    brand: null,
  };
}

function variation(wooCommerceId: number, price: number | null): ProductVariation {
  return {
    wooCommerceId,
    sku: "GLV-VAR",
    name: "Large",
    attributes: [],
    price,
    regularPrice: price,
    salePrice: null,
    onSale: false,
    stockStatus: "instock",
    manageStock: false,
    stockQuantity: null,
    imageUrl: null,
    imageAlt: null,
  };
}

function cartOf(...items: CartItem[]): Cart {
  return { items, updatedAt: "2026-11-12" };
}

function approved(prices: Array<{ skuId: string; unitPrice: number; retailPrice?: number }>) {
  const query = vi.fn().mockResolvedValue({
    client: { name: "Acme" },
    prices: prices.map((price) => ({
      retailPrice: price.retailPrice ?? price.unitPrice + 1,
      ...price,
    })),
  });
  deps.shopper.mockResolvedValue({ query });
  return query;
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.products.mockResolvedValue([]);
  deps.shopper.mockResolvedValue(null);
});

test("an approved company price replaces the catalog price for that SKU id", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 12.5 }),
  ]);
  const query = approved([{ skuId: "sku-id-1", unitPrice: 10, retailPrice: 1 }]);

  const summary = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1", quantity: 2 })),
  );

  expect(query).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledWith(api.commerce.negotiatedPrices, {});
  expect(summary.items[0]).toMatchObject({
    unitListPrice: 12.5,
    unitListPriceCents: 1250,
    unitPriceCents: 1000,
    lineTotalCents: 2000,
    priceKind: "company",
    discountPercent: 0,
  });
  expect(summary.subtotalCents).toBe(2000);
  expect(summary.listSubtotalCents).toBe(2500);
  expect(summary.savingsCents).toBe(500);
  expect(summary.companySavingsCents).toBe(500);
  expect(summary.subscribeSavingsCents).toBe(0);
  expect(summary.amount).toBe("20.00");
});

test("no shopper token and a null company price list both stay on the catalog price", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 12.5 }),
  ]);
  const retailCart = cartOf(cartItem({ productId: "sku-id-1", quantity: 2 }));

  const anonymous = await getCheckoutSummary(retailCart);
  expect(deps.shopper).toHaveBeenCalledTimes(1);
  expect(anonymous.items[0]).toMatchObject({
    unitPriceCents: 1250,
    lineTotalCents: 2500,
    priceKind: "retail",
    discountPercent: 0,
  });
  expect(anonymous.savingsCents).toBe(0);

  const query = vi.fn().mockResolvedValue(null);
  deps.shopper.mockResolvedValue({ query });
  const pending = await getCheckoutSummary(retailCart);
  expect(query).toHaveBeenCalledTimes(1);
  expect(pending.items[0]?.unitPriceCents).toBe(1250);
  expect(pending.savingsCents).toBe(0);
  expect(pending.amount).toBe("25.00");
});

test("a company price that is not below the catalog price leaves the catalog charge", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 10 }),
  ]);
  approved([{ skuId: "sku-id-1", unitPrice: 10 }]);

  const summary = await getCheckoutSummary(cartOf(cartItem({ productId: "sku-id-1" })));
  expect(summary.items[0]).toMatchObject({
    unitPriceCents: 1000,
    priceKind: "retail",
  });
  expect(summary.savingsCents).toBe(0);
  expect(summary.subtotalCents).toBe(1000);
});

test("a cart line with no catalog price is omitted and not given a company price", async () => {
  deps.products.mockResolvedValue([]);
  approved([{ skuId: "missing", unitPrice: 4 }]);

  const summary = await getCheckoutSummary(
    cartOf(cartItem({ key: "missing:one_time", productId: "missing" })),
  );

  expect(summary.items).toEqual([]);
  expect(summary.missingPriceKeys).toEqual(["missing:one_time"]);
  expect(summary.subtotalCents).toBe(0);
  expect(summary.amount).toBe("0.00");
});

test("a SKU-string cart id uses the listing's SKU id for the company price", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "jd7sku", sku: "GLV-NIT-300", price: 12 }),
  ]);
  const query = approved([{ skuId: "jd7sku", unitPrice: 9 }]);

  const summary = await getCheckoutSummary(
    cartOf(
      cartItem({ productId: "GLV-NIT-300", key: "GLV-NIT-300:one_time" }),
      cartItem({ productId: "jd7sku", key: "jd7sku:one_time", quantity: 1 }),
    ),
  );

  expect(query).toHaveBeenCalledTimes(1);
  expect(summary.items.map((item) => item.unitPriceCents)).toEqual([900, 900]);
  expect(summary.subtotalCents).toBe(1800);
  expect(summary.companySavingsCents).toBe(600);
});

test("a variation keeps its own price when the parent SKU has a company price", async () => {
  deps.products.mockResolvedValue([
    listing({
      _id: "sku-id-1",
      sku: "GLV",
      price: 12,
      variations: [variation(71, 15)],
    }),
  ]);
  approved([{ skuId: "sku-id-1", unitPrice: 9 }]);

  const priced = await getCheckoutSummary(
    cartOf(
      cartItem({
        productId: "sku-id-1",
        variationWooCommerceId: 71,
        key: "sku-id-1:71:one_time",
      }),
    ),
  );
  expect(priced.items[0]).toMatchObject({
    unitPriceCents: 1500,
    unitListPriceCents: 1500,
    priceKind: "retail",
  });
  expect(priced.companySavingsCents).toBe(0);

  const subscribed = await getCheckoutSummary(
    cartOf(
      cartItem({
        productId: "sku-id-1",
        variationWooCommerceId: 71,
        purchaseType: "subscribe",
        key: "sku-id-1:71:subscribe:monthly",
      }),
    ),
  );
  expect(subscribed.items[0]).toMatchObject({
    unitListPriceCents: 1500,
    unitPriceCents: 1425,
    priceKind: "subscribe",
    discountPercent: 5,
  });
  expect(subscribed.companySavingsCents).toBe(0);
  expect(subscribed.subscribeSavingsCents).toBe(75);

  const missing = await getCheckoutSummary(
    cartOf(
      cartItem({
        productId: "sku-id-1",
        variationWooCommerceId: 99,
        key: "sku-id-1:99:one_time",
      }),
    ),
  );
  expect(missing.items).toEqual([]);
  expect(missing.missingPriceKeys).toEqual(["sku-id-1:99:one_time"]);
  expect(missing.subtotalCents).toBe(0);
});

test("a leaf-SKU variant item receives company negotiated pricing when variationWooCommerceId is null", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-variant-cs", sku: "SYR-CS", price: 110 }),
  ]);
  approved([{ skuId: "sku-variant-cs", unitPrice: 88.5 }]);

  const summary = await getCheckoutSummary(
    cartOf(
      cartItem({
        productId: "sku-variant-cs",
        slug: "tuberculin-syringe-cs",
        title: "Tuberculin Syringe 1mL",
        sku: "SYR-CS",
        variationWooCommerceId: null,
        quantity: 2,
      }),
    ),
  );

  expect(summary.items).toHaveLength(1);
  expect(summary.items[0]).toMatchObject({
    productId: "sku-variant-cs",
    sku: "SYR-CS",
    variationWooCommerceId: null,
    unitListPriceCents: 11000,
    unitPriceCents: 8850,
    lineTotalCents: 17700,
    priceKind: "company",
    discountPercent: 0,
  });
  expect(summary.subtotalCents).toBe(17700);
  expect(summary.companySavingsCents).toBe(4300);
  expect(summary.amount).toBe("177.00");
});

test("subscribe uses the lower of the company price and 5% off catalog price", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 10 }),
  ]);
  approved([{ skuId: "sku-id-1", unitPrice: 9.8 }]);

  const subscribeWins = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1", purchaseType: "subscribe", quantity: 2 })),
  );
  expect(subscribeWins.items[0]).toMatchObject({
    unitPriceCents: 950,
    lineTotalCents: 1900,
    priceKind: "subscribe",
    discountPercent: 5,
    purchaseType: "subscribe",
  });
  expect(subscribeWins.subtotalCents).toBe(1900);
  expect(subscribeWins.savingsCents).toBe(100);
  expect(subscribeWins.subscribeSavingsCents).toBe(100);
  expect(subscribeWins.companySavingsCents).toBe(0);

  approved([{ skuId: "sku-id-1", unitPrice: 9.5 }]);
  const tie = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1", purchaseType: "subscribe" })),
  );
  expect(tie.items[0]).toMatchObject({
    unitPriceCents: 950,
    priceKind: "company",
    discountPercent: 0,
  });
  expect(tie.companySavingsCents).toBe(50);
  expect(tie.subscribeSavingsCents).toBe(0);
});

test("a company price is not discounted another 5%", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 10 }),
  ]);
  approved([{ skuId: "sku-id-1", unitPrice: 8 }]);

  const summary = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1", purchaseType: "subscribe", quantity: 2 })),
  );

  expect(summary.items[0]).toMatchObject({
    unitPriceCents: 800,
    lineTotalCents: 1600,
    priceKind: "company",
    discountPercent: 0,
  });
  expect(summary.subtotalCents).toBe(1600);
  expect(summary.savingsCents).toBe(400);
  expect(summary.companySavingsCents).toBe(400);
  expect(summary.amount).toBe("16.00");
});

test("a failed or unusable company price read does not return a retail charge", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 10 }),
  ]);
  const cart = cartOf(cartItem({ productId: "sku-id-1", quantity: 4 }));
  const query = vi.fn().mockRejectedValue(new Error("convex down"));
  deps.shopper.mockResolvedValue({ query });

  await expect(getCheckoutSummary(cart)).rejects.toBeInstanceOf(CompanyPricesUnavailable);

  for (const unitPrice of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    approved([{ skuId: "sku-id-1", unitPrice }]);
    await expect(getCheckoutSummary(cart)).rejects.toBeInstanceOf(CompanyPricesUnavailable);
  }

  approved([
    { skuId: "sku-id-1", unitPrice: 4 },
    { skuId: "sku-id-1", unitPrice: 5 },
  ]);
  await expect(getCheckoutSummary(cart)).rejects.toBeInstanceOf(CompanyPricesUnavailable);
});

test("penny rounding keeps the lower cent and does not stack", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 10.01 }),
  ]);
  approved([{ skuId: "sku-id-1", unitPrice: 9.52 }]);

  const subscribePenny = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1", purchaseType: "subscribe", quantity: 3 })),
  );
  expect(subscribePenny.items[0]).toMatchObject({
    unitListPriceCents: 1001,
    unitPriceCents: 951,
    lineTotalCents: 2853,
    priceKind: "subscribe",
    discountPercent: 5,
  });
  expect(subscribePenny.subtotalCents).toBe(2853);
  expect(subscribePenny.savingsCents).toBe(150);

  approved([{ skuId: "sku-id-1", unitPrice: 9.5 }]);
  const companyPenny = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1", purchaseType: "subscribe", quantity: 3 })),
  );
  expect(companyPenny.items[0]).toMatchObject({
    unitPriceCents: 950,
    lineTotalCents: 2850,
    priceKind: "company",
    discountPercent: 0,
  });
  expect(companyPenny.amount).toBe("28.50");

  deps.products.mockResolvedValue([
    listing({ _id: "sku-id-1", sku: "GLV", price: 10 }),
  ]);
  approved([{ skuId: "sku-id-1", unitPrice: 8.015 }]);
  const rounded = await getCheckoutSummary(
    cartOf(cartItem({ productId: "sku-id-1" })),
  );
  expect(rounded.items[0]?.unitPriceCents).toBe(802);
  expect(rounded.subtotalCents).toBe(802);
  expect(rounded.savingsCents).toBe(198);
});

test("a prescription line is priced one time even when the cart asked for Subscribe & Save", async () => {
  deps.products.mockResolvedValue([
    listing({ _id: "rx-1", sku: "RX-1", price: 20, distributionClass: "provider_only" }),
  ]);

  const summary = await getCheckoutSummary(
    cartOf(cartItem({ productId: "rx-1", key: "rx-1:subscribe", purchaseType: "subscribe" })),
  );

  expect(summary.items[0]).toMatchObject({
    skuId: "rx-1",
    sku: "RX-1",
    prescription: true,
    purchaseType: "one_time",
    subscriptionFrequency: null,
    unitPriceCents: 2000,
    priceKind: "retail",
  });
  expect(summary.hasSubscriptions).toBe(false);
});
