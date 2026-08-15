import type { SubscriptionFrequency } from "@/lib/cart/subscribe";
import type { PortalPurchase } from "@/lib/payload/commerce-types";

export type PurchasePattern = {
  key: string;
  productId: string | null;
  productSlug: string | null;
  name: string;
  sku: string | null;
  variationWooCommerceId: number | null;
  timesOrdered: number;
  totalQuantity: number;
  averageQuantity: number;
  lastOrderedAt: string | null;
  firstOrderedAt: string | null;
  lastPurchaseId: string | null;
  /** Median days between purchases when we have enough history. */
  medianDaysBetween: number | null;
  suggestedFrequency: SubscriptionFrequency | null;
  canReorder: boolean;
  totalSpent: number;
};

export type AccountInsights = {
  orderCount: number;
  purchaseCount: number;
  uniqueProducts: number;
  spentLast90Days: number;
  ordersLast90Days: number;
  topPatterns: PurchasePattern[];
  suggestedRestocks: PurchasePattern[];
};

function patternKey(purchase: PortalPurchase): string {
  if (purchase.productId) {
    return purchase.variationWooCommerceId != null
      ? `${purchase.productId}:${purchase.variationWooCommerceId}`
      : purchase.productId;
  }

  if (purchase.sku) {
    return `sku:${purchase.sku.toLowerCase()}`;
  }

  return `name:${purchase.name.toLowerCase()}`;
}

function parseTime(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function median(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid]!;
}

/**
 * Map observed reorder cadence to the nearest Subscribe & Save frequency.
 * Returns null when history is too thin to recommend a schedule.
 */
export function suggestFrequencyFromMedianDays(
  medianDays: number | null,
): SubscriptionFrequency | null {
  if (medianDays == null || medianDays <= 0) {
    return null;
  }

  if (medianDays <= 10) {
    return "weekly";
  }
  if (medianDays <= 21) {
    return "biweekly";
  }
  if (medianDays <= 45) {
    return "monthly";
  }

  return "monthly";
}

export function aggregatePurchasePatterns(
  purchases: PortalPurchase[],
): PurchasePattern[] {
  const groups = new Map<
    string,
    {
      sample: PortalPurchase;
      dates: number[];
      totalQuantity: number;
      totalSpent: number;
      lastPurchase: PortalPurchase;
    }
  >();

  for (const purchase of purchases) {
    const key = patternKey(purchase);
    const time = parseTime(purchase.datePurchased);
    const existing = groups.get(key);

    if (!existing) {
      groups.set(key, {
        sample: purchase,
        dates: time != null ? [time] : [],
        totalQuantity: purchase.quantity,
        totalSpent: purchase.total ?? 0,
        lastPurchase: purchase,
      });
      continue;
    }

    existing.totalQuantity += purchase.quantity;
    existing.totalSpent += purchase.total ?? 0;
    if (time != null) {
      existing.dates.push(time);
    }

    const existingLast = parseTime(existing.lastPurchase.datePurchased) ?? 0;
    if ((time ?? 0) >= existingLast) {
      existing.lastPurchase = purchase;
    }
  }

  const patterns: PurchasePattern[] = [];

  for (const [key, group] of groups) {
    const sortedDates = [...group.dates].sort((a, b) => a - b);
    const gaps: number[] = [];
    for (let i = 1; i < sortedDates.length; i += 1) {
      const days =
        (sortedDates[i]! - sortedDates[i - 1]!) / (1000 * 60 * 60 * 24);
      if (days > 0) {
        gaps.push(days);
      }
    }

    const medianDaysBetween = median(gaps);
    const timesOrdered = Math.max(group.dates.length, 1);
    const firstOrderedAt =
      sortedDates.length > 0
        ? new Date(sortedDates[0]!).toISOString()
        : group.sample.datePurchased;
    const lastOrderedAt =
      sortedDates.length > 0
        ? new Date(sortedDates[sortedDates.length - 1]!).toISOString()
        : group.sample.datePurchased;

    patterns.push({
      key,
      productId: group.sample.productId,
      productSlug: group.sample.productSlug,
      name: group.lastPurchase.name || group.sample.name,
      sku: group.lastPurchase.sku ?? group.sample.sku,
      variationWooCommerceId: group.sample.variationWooCommerceId,
      timesOrdered,
      totalQuantity: group.totalQuantity,
      averageQuantity:
        Math.round((group.totalQuantity / timesOrdered) * 10) / 10,
      lastOrderedAt,
      firstOrderedAt,
      lastPurchaseId: group.lastPurchase.id,
      medianDaysBetween:
        medianDaysBetween != null
          ? Math.round(medianDaysBetween * 10) / 10
          : null,
      suggestedFrequency: suggestFrequencyFromMedianDays(medianDaysBetween),
      canReorder: group.lastPurchase.canReorder,
      totalSpent: Math.round(group.totalSpent * 100) / 100,
    });
  }

  return patterns.sort((a, b) => {
    if (b.timesOrdered !== a.timesOrdered) {
      return b.timesOrdered - a.timesOrdered;
    }
    const aTime = parseTime(a.lastOrderedAt) ?? 0;
    const bTime = parseTime(b.lastOrderedAt) ?? 0;
    return bTime - aTime;
  });
}

export function buildAccountInsights(input: {
  purchases: PortalPurchase[];
  orderCount: number;
  now?: Date;
}): AccountInsights {
  const now = input.now ?? new Date();
  const cutoff = now.getTime() - 90 * 24 * 60 * 60 * 1000;
  const patterns = aggregatePurchasePatterns(input.purchases);

  let spentLast90Days = 0;
  const orderIds = new Set<string>();

  for (const purchase of input.purchases) {
    const time = parseTime(purchase.datePurchased);
    if (time == null || time < cutoff) {
      continue;
    }
    spentLast90Days += purchase.total ?? 0;
    if (purchase.orderId) {
      orderIds.add(purchase.orderId);
    }
  }

  const suggestedRestocks = patterns
    .filter(
      (pattern) =>
        pattern.timesOrdered >= 2 &&
        pattern.canReorder &&
        pattern.suggestedFrequency != null,
    )
    .slice(0, 6);

  return {
    orderCount: input.orderCount,
    purchaseCount: input.purchases.length,
    uniqueProducts: patterns.length,
    spentLast90Days: Math.round(spentLast90Days * 100) / 100,
    ordersLast90Days: orderIds.size,
    topPatterns: patterns.slice(0, 8),
    suggestedRestocks,
  };
}

export function formatMedianDays(days: number | null): string {
  if (days == null) {
    return "Not enough history";
  }
  if (days < 1.5) {
    return "About daily";
  }
  const rounded = Math.round(days);
  return `About every ${rounded} day${rounded === 1 ? "" : "s"}`;
}
