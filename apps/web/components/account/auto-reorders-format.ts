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
  const existing = hasPlans ? " Your existing schedules are listed below; you can pause or cancel them." : "";
  if (!enabled) {
    return { title: "Auto-reorders are unavailable right now", body: `New schedules can’t be set up at the moment. You can still order supplies anytime from your saved products.${existing}` };
  }
  if (!approved) {
    return { title: "Auto-reorders open once your practice is approved", body: `Until then, order routine supplies anytime from your saved products.${existing}` };
  }
  return null;
}
