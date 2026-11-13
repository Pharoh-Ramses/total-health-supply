import { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";

import { getShopperConvexClient } from "@/lib/convex/client";
import { dollarsToCents } from "@/lib/square/money";

type NegotiatedPrices = FunctionReturnType<typeof api.commerce.negotiatedPrices>;

/** The shopper token was present, but the company price read could not be used. */
export class CompanyPricesUnavailable extends Error {
  constructor() {
    super("Company prices could not be loaded.");
    this.name = "CompanyPricesUnavailable";
  }
}

function centsOf(unitPrice: number): number {
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new CompanyPricesUnavailable();
  }
  const cents = dollarsToCents(unitPrice);
  if (!Number.isInteger(cents) || cents <= 0) {
    throw new CompanyPricesUnavailable();
  }
  return cents;
}

function pricesBySkuId(result: NegotiatedPrices): ReadonlyMap<string, number> | null {
  if (result === null) return null;
  if (!result || !Array.isArray(result.prices)) {
    throw new CompanyPricesUnavailable();
  }

  const prices = new Map<string, number>();
  for (const row of result.prices) {
    if (typeof row?.skuId !== "string" || row.skuId.length === 0) {
      throw new CompanyPricesUnavailable();
    }
    const cents = centsOf(row.unitPrice);
    const prior = prices.get(row.skuId);
    if (prior !== undefined && prior !== cents) {
      throw new CompanyPricesUnavailable();
    }
    prices.set(row.skuId, cents);
  }
  return prices;
}

/**
 * Approved company unit prices, in cents, keyed by SKU id.
 * Null means there is no shopper token, or the caller has no approved company price list.
 * A failed read throws so checkout does not fall back to a higher retail charge.
 */
export async function loadCompanyPrices(): Promise<ReadonlyMap<string, number> | null> {
  const client = await getShopperConvexClient();
  if (!client) return null;

  try {
    const result = await client.query(api.commerce.negotiatedPrices, {});
    return pricesBySkuId(result);
  } catch (error) {
    if (error instanceof CompanyPricesUnavailable) throw error;
    throw new CompanyPricesUnavailable();
  }
}
