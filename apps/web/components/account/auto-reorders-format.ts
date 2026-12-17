export function autoReorderMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function autoReorderDate(at: number) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(at);
}

export const autoReorderCadences = {
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every calendar month",
};

/** Why a shopper cannot create a schedule, and what they can still do. */
export function unavailableIntro({ enabled, approved, hasPlans }: { enabled: boolean; approved: boolean; hasPlans: boolean }) {
  const existing = hasPlans ? " Review your existing schedules below to pause or cancel future orders." : "";
  if (!enabled) {
    return { title: "New auto-reorders are unavailable right now", body: `You can still place a one-time order from your saved products. Contact customer care if you need help with a schedule.${existing}` };
  }
  if (!approved) {
    return { title: "Auto-reorders require an approved practice", body: `You can still place a one-time order from your saved products.${existing}` };
  }
  return null;
}
