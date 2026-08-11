export const SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT = 5;

export const SUBSCRIBE_AND_SAVE_TERMS_VERSION = "2026-08-11";

export const SUBSCRIBE_AND_SAVE_TERMS_SUMMARY =
  `The ${SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}% Subscribe & Save discount is offered because recurring orders ship on a scheduled delivery day so we can group shipments and reduce shipping costs. By subscribing, you agree to that consolidated shipping schedule for each delivery.`;

export const SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL =
  `I agree to the Subscribe & Save terms, including the ${SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}% discount in exchange for shipping on the scheduled delivery day so orders can be grouped.`;

export const SUBSCRIPTION_FREQUENCIES = [
  "weekly",
  "biweekly",
  "monthly",
] as const;

export type SubscriptionFrequency = (typeof SUBSCRIPTION_FREQUENCIES)[number];

export type PurchaseType = "one_time" | "subscribe";

export const SUBSCRIPTION_FREQUENCY_OPTIONS: Array<{
  value: SubscriptionFrequency;
  label: string;
  shortLabel: string;
  days: number;
}> = [
  { value: "weekly", label: "Every week", shortLabel: "Weekly", days: 7 },
  {
    value: "biweekly",
    label: "Every 2 weeks",
    shortLabel: "Biweekly",
    days: 14,
  },
  { value: "monthly", label: "Every month", shortLabel: "Monthly", days: 30 },
];

export function isSubscriptionFrequency(
  value: unknown,
): value is SubscriptionFrequency {
  return (
    typeof value === "string" &&
    (SUBSCRIPTION_FREQUENCIES as readonly string[]).includes(value)
  );
}

export function isPurchaseType(value: unknown): value is PurchaseType {
  return value === "one_time" || value === "subscribe";
}

export function getSubscriptionFrequencyOption(
  frequency: SubscriptionFrequency,
) {
  return (
    SUBSCRIPTION_FREQUENCY_OPTIONS.find((option) => option.value === frequency) ??
    SUBSCRIPTION_FREQUENCY_OPTIONS[2]
  );
}

export function formatSubscriptionFrequency(
  frequency: SubscriptionFrequency | null | undefined,
): string {
  if (!frequency) {
    return "";
  }

  return getSubscriptionFrequencyOption(frequency).label;
}

export function applySubscribeAndSaveDiscount(unitPrice: number): number {
  const discounted =
    unitPrice * (1 - SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT / 100);
  return Math.round(discounted * 100) / 100;
}

export function getNextDeliveryDate(
  frequency: SubscriptionFrequency,
  from: Date = new Date(),
): Date {
  const days = getSubscriptionFrequencyOption(frequency).days;
  const next = new Date(from);
  next.setUTCHours(12, 0, 0, 0);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function formatNextDeliveryDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}
