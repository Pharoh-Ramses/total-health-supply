import { internalMutation } from "./_generated/server";
import {
  assignDenseCategoryIndexes,
  assignDenseListIndexes,
  attachSkuToCategory,
  ensureBrand,
  ensureCategory,
  writeListing,
} from "./lib/listings";
import { ensureProductForSku, syncProduct } from "./lib/products";
import { mainLevel, moveStock } from "./lib/stock";

export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const main = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!main) {
      await ctx.db.insert("locations", {
        code: "MAIN",
        name: "Irvine warehouse",
        kind: "warehouse",
        isDefault: true,
      });
    }

    const qbo = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "QBO"))
      .unique();
    if (!qbo) {
      await ctx.db.insert("locations", {
        code: "QBO",
        name: "QuickBooks Online (accounting, not live stock)",
        kind: "qbo",
        isDefault: false,
      });
    }

    async function ensureSku(input: {
      sku: string;
      title: string;
      slug: string;
      distributionClass: "otc" | "provider_only";
      brand: string;
      description: string;
    }) {
      const existing = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", input.sku))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, { ...input, status: "active" });
        return existing._id;
      }
      return await ctx.db.insert("skus", { ...input, status: "active" });
    }

    const gloves = await ensureSku({
      sku: "GLV-NIT-300",
      title: "Nitrile exam gloves, 300/box",
      slug: "nitrile-exam-gloves-300",
      distributionClass: "otc",
      brand: "THS",
      description: "Powder-free nitrile exam gloves. Marketplace-eligible OTC.",
    });
    const gauze = await ensureSku({
      sku: "GAU-4X4-100",
      title: "Gauze sponges 4x4, 100/pack",
      slug: "gauze-sponges-4x4",
      distributionClass: "otc",
      brand: "THS",
      description: "Sterile gauze sponges for clinic and consumer first-aid use.",
    });
    const lido = await ensureSku({
      sku: "LIDO-2-50",
      title: "Lidocaine 2% with epinephrine, 50mL",
      slug: "lidocaine-2-epinephrine-50ml",
      distributionClass: "provider_only",
      brand: "Hospira",
      description: "Provider-only. Not for Amazon, eBay, or Walmart.",
    });

    async function setLevel(skuId: typeof gloves, onHand: number) {
      const current = await mainLevel(ctx, skuId);
      if (current.onHand === onHand) return;
      await moveStock(ctx, { skuId, effect: { kind: "count", onHand: Math.max(onHand, current.reserved) }, cause: { note: "Demo seed" } });
    }

    await setLevel(gloves, 420);
    await setLevel(gauze, 180);
    await setLevel(lido, 24);

    async function ensureClient(input: {
      slug: string;
      name: string;
      listsOtc: boolean;
      listsProviderOnly: boolean;
      packingSlipName: string;
      hideSupplierIdentity: boolean;
      contactEmail: string;
    }) {
      const existing = await ctx.db
        .query("clients")
        .withIndex("by_slug", (q) => q.eq("slug", input.slug))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, { ...input, status: "active" });
        return existing._id;
      }
      return await ctx.db.insert("clients", { ...input, status: "active" });
    }

    const thsClient = await ensureClient({
      slug: "ths",
      name: "Total Health Supply",
      listsOtc: true,
      listsProviderOnly: true,
      packingSlipName: "Total Health Supply",
      hideSupplierIdentity: false,
      contactEmail: "customercare@totalhealth.supply",
    });
    const northside = await ensureClient({
      slug: "northside",
      name: "Northside Clinic",
      listsOtc: true,
      listsProviderOnly: true,
      packingSlipName: "Northside Supply",
      hideSupplierIdentity: true,
      contactEmail: "ops@northside.example",
    });

    async function ensureStorefront(input: {
      slug: string;
      name: string;
      clientId: typeof thsClient;
      paymentNote: string;
    }) {
      const existing = await ctx.db
        .query("storefronts")
        .withIndex("by_slug", (q) => q.eq("slug", input.slug))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, { ...input, status: "active" });
        return existing._id;
      }
      return await ctx.db.insert("storefronts", {
        ...input,
        status: "active",
        activeListingCount: 0,
        inStockListingCount: 0,
        nextListIndex: 0,
      });
    }

    const thsStore = await ensureStorefront({
      slug: "ths",
      name: "THS website",
      clientId: thsClient,
      paymentNote: "Square on the THS Next.js checkout. WMS never sees cards.",
    });
    const northStore = await ensureStorefront({
      slug: "northside",
      name: "Northside Clinic shop",
      clientId: northside,
      paymentNote: "Northside owns their own checkout. They post fulfillment orders.",
    });

    async function wholesale(
      clientId: typeof thsClient,
      skuId: typeof gloves,
      unitPrice: number,
    ) {
      const existing = await ctx.db
        .query("wholesalePrices")
        .withIndex("by_client_sku", (q) =>
          q.eq("clientId", clientId).eq("skuId", skuId),
        )
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, { unitPrice });
        return;
      }
      await ctx.db.insert("wholesalePrices", { clientId, skuId, unitPrice });
    }

    await wholesale(thsClient, gloves, 8.4);
    await wholesale(thsClient, gauze, 3.1);
    await wholesale(thsClient, lido, 18);
    await wholesale(northside, gloves, 9.1);
    await wholesale(northside, gauze, 3.4);
    await wholesale(northside, lido, 19.5);

    const woundCare = await ensureCategory(ctx, {
      slug: "wound-care",
      title: "Wound Care",
      isRoot: true,
    });
    const pharmacy = await ensureCategory(ctx, {
      slug: "pharmacy",
      title: "Pharmacy",
      isRoot: true,
    });
    await attachSkuToCategory(ctx, gloves, woundCare);
    await attachSkuToCategory(ctx, gauze, woundCare);
    await attachSkuToCategory(ctx, lido, pharmacy);
    await assignDenseCategoryIndexes(ctx, woundCare);
    await assignDenseCategoryIndexes(ctx, pharmacy);

    await ensureBrand(ctx, { title: "THS" });
    await ensureBrand(ctx, { title: "Hospira" });

    for (const skuId of [gloves, gauze, lido]) {
      const sku = await ctx.db.get(skuId);
      if (!sku) continue;
      const product = await ensureProductForSku(ctx, sku);
      await syncProduct(ctx, product._id);
    }

    async function listing(
      storefrontId: typeof thsStore,
      skuId: typeof gloves,
      retailPrice: number,
    ) {
      const storefront = await ctx.db.get(storefrontId);
      const sku = await ctx.db.get(skuId);
      if (!storefront || !sku) {
        throw new Error("Missing storefront or SKU while seeding listings.");
      }
      await writeListing(ctx, { storefront, sku, retailPrice });
    }

    await listing(thsStore, gloves, 12.85);
    await listing(thsStore, gauze, 6.5);
    await listing(thsStore, lido, 29);
    await listing(northStore, gloves, 14.99);
    await listing(northStore, gauze, 7.25);
    await listing(northStore, lido, 32);
    await assignDenseListIndexes(ctx, thsStore);
    await assignDenseListIndexes(ctx, northStore);

    const existingPromo = (
      await ctx.db
        .query("promotions")
        .withIndex("by_storefront", (q) => q.eq("storefrontId", thsStore))
        .take(32)
    ).find((promo) => promo.name === "Glove sale");

    if (!existingPromo) {
      await ctx.db.insert("promotions", {
        storefrontId: thsStore,
        name: "Glove sale",
        headline: "Nitrile exam glove sale",
        description: "10% off gloves this week. Retail is set by THS merchandising, not the WMS.",
        type: "percent_off",
        percentOff: 10,
        skuId: gloves,
        startsAt: Date.now() - 60_000,
        enabled: true,
      });
    }

    async function policy(input: {
      slug: string;
      name: string;
      kind: "owned_storefront" | "client_storefront" | "consumer_marketplace";
      listsOtc: boolean;
      listsProviderOnly: boolean;
      adapterOwner: "unassigned" | "wms" | "storefront";
      notes: string;
    }) {
      const existing = await ctx.db
        .query("channelPolicies")
        .withIndex("by_slug", (q) => q.eq("slug", input.slug))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, input);
        return;
      }
      await ctx.db.insert("channelPolicies", input);
    }

    await policy({
      slug: "ths",
      name: "THS website",
      kind: "owned_storefront",
      listsOtc: true,
      listsProviderOnly: true,
      adapterOwner: "storefront",
      notes: "Owned checkout (Square). Adapter is the Next.js app, not the WMS.",
    });
    await policy({
      slug: "amazon",
      name: "Amazon",
      kind: "consumer_marketplace",
      listsOtc: true,
      listsProviderOnly: false,
      adapterOwner: "unassigned",
      notes: "Eligibility only. Who owns the SP-API adapter is still undecided.",
    });
    await policy({
      slug: "ebay",
      name: "eBay",
      kind: "consumer_marketplace",
      listsOtc: true,
      listsProviderOnly: false,
      adapterOwner: "unassigned",
      notes: "Eligibility only. Adapter owner unassigned.",
    });
    await policy({
      slug: "walmart",
      name: "Walmart",
      kind: "consumer_marketplace",
      listsOtc: true,
      listsProviderOnly: false,
      adapterOwner: "unassigned",
      notes: "Eligibility only. Adapter owner unassigned.",
    });

    return { ok: true as const, storefront: "ths" };
  },
});
