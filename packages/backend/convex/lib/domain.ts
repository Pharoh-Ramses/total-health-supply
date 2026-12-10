import { v, type Infer } from "convex/values";

export const distributionClass = v.union(
  v.literal("otc"),
  v.literal("provider_only"),
  v.literal("restricted"),
  v.literal("unclassified"),
);
export type DistributionClass = Infer<typeof distributionClass>;

export type ChannelPolicy = {
  listsOtc: boolean;
  listsProviderOnly: boolean;
  kind?: "owned_storefront" | "client_storefront" | "consumer_marketplace" | "undecided";
};

export type InventoryLevel = {
  onHand: number;
  reserved: number;
};

export type Promotion =
  | { type: "percent_off"; percentOff: number; skuId?: string | null }
  | { type: "amount_off"; amountOff: number; skuId?: string | null }
  | { type: "sale_price"; amountOff?: number; skuId?: string | null; salePrice: number };

export function availableQuantity(level: InventoryLevel): number {
  return Math.max(0, level.onHand - level.reserved);
}

export function canListDistributionClass(
  distributionClass: DistributionClass,
  policy: ChannelPolicy,
): { ok: true } | { ok: false; code: string; reason: string } {
  if (distributionClass === "restricted") {
    return {
      ok: false,
      code: "restricted",
      reason: "Controlled, compounded, and peptide products are not sold yet.",
    };
  }

  if (distributionClass === "unclassified") {
    return {
      ok: false,
      code: "unclassified",
      reason: "SKU must be classified OTC or provider-only before it leaves the warehouse catalog.",
    };
  }

  if (distributionClass === "otc") {
    if (!policy.listsOtc) {
      return {
        ok: false,
        code: "otc_blocked",
        reason: "This surface does not list OTC products.",
      };
    }
    return { ok: true };
  }

  if (policy.kind === "consumer_marketplace") {
    return {
      ok: false,
      code: "provider_only_on_consumer_marketplace",
      reason: "Provider-only products cannot list on consumer marketplaces.",
    };
  }

  if (!policy.listsProviderOnly) {
    return {
      ok: false,
      code: "provider_only_blocked",
      reason: "This client is not approved for provider-only products.",
    };
  }

  return { ok: true };
}

export function advertisedRetailPrice(
  retailPrice: number,
  promotions: Array<{
    enabled: boolean;
    type: "percent_off" | "amount_off" | "sale_price";
    percentOff?: number | null;
    amountOff?: number | null;
    skuId?: string | null;
    startsAt: number;
    endsAt?: number | null;
  }>,
  skuId: string,
  now = Date.now(),
): number {
  let price = retailPrice;

  for (const promo of promotions) {
    if (!promo.enabled) continue;
    if (promo.startsAt > now) continue;
    if (promo.endsAt != null && promo.endsAt < now) continue;
    if (promo.skuId && promo.skuId !== skuId) continue;

    if (promo.type === "percent_off" && promo.percentOff != null) {
      price = price * (1 - promo.percentOff / 100);
    } else if (promo.type === "amount_off" && promo.amountOff != null) {
      price = price - promo.amountOff;
    } else if (promo.type === "sale_price" && promo.amountOff != null) {
      // sale_price stores the advertised unit price in amountOff when sku-scoped
      price = promo.amountOff;
    }
  }

  return Math.max(0, Math.round(price * 100) / 100);
}

export function packingSlipName(input: {
  clientName: string;
  packingSlipName?: string | null;
  hideSupplierIdentity: boolean;
}): { soldBy: string; fulfilledBy: string } {
  const soldBy = input.packingSlipName?.trim() || input.clientName;
  return {
    soldBy,
    fulfilledBy: input.hideSupplierIdentity ? soldBy : "Total Health Supply",
  };
}
