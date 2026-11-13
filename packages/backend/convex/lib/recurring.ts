import { v, type Infer } from "convex/values";
import { refuse } from "./command";

export const CONSENT_VERSION = "auto-reorders-v1";
export const PRICING_RULE = "Lower of approved company price and retail minus 5%, without stacking. Shipping $0; tax $0. Charges at 12:00 UTC, not a delivery guarantee.";
export const cadenceV = v.union(v.literal("weekly"), v.literal("biweekly"), v.literal("monthly"));
export const environmentV = v.union(v.literal("sandbox"), v.literal("live"));
export const linesV = v.array(v.object({ skuId: v.id("skus"), quantity: v.number() }));
export const targetV = v.object({ environment: environmentV, locationId: v.string() });
export const cardV = v.object({ id: v.string(), customerId: v.string(), brand: v.string(), last4: v.string() });
export const planStateV = v.union(
  v.object({ kind: v.literal("active") }),
  v.object({ kind: v.literal("paused") }),
  v.object({ kind: v.literal("attention"), reason: v.string() }),
  v.object({ kind: v.literal("cancelled") }),
);
export const quoteV = v.object({
  fingerprint: v.string(),
  lines: v.array(v.object({ skuId: v.id("skus"), sku: v.string(), title: v.string(), slug: v.string(), quantity: v.number(), unitPriceCents: v.number(), lineTotalCents: v.number() })),
  subtotalCents: v.number(), shippingCents: v.literal(0), taxCents: v.literal(0), totalCents: v.number(), currency: v.literal("USD"),
});
export const paymentV = v.object({ id: v.string(), status: v.union(v.literal("COMPLETED"), v.literal("FAILED"), v.literal("CANCELED"), v.literal("APPROVED"), v.literal("PENDING")), receiptUrl: v.optional(v.string()) });
export const occurrenceStateV = v.union(
  v.object({ kind: v.literal("prepared") }),
  v.object({ kind: v.literal("sending"), at: v.number() }),
  v.object({ kind: v.literal("unknown"), reason: v.string() }),
  v.object({ kind: v.literal("payment_pending"), paymentId: v.string() }),
  v.object({ kind: v.literal("paid"), paymentId: v.string(), receiptUrl: v.optional(v.string()) }),
  v.object({ kind: v.literal("ordered"), paymentId: v.string() }),
  v.object({ kind: v.literal("declined"), reason: v.string() }),
  v.object({ kind: v.literal("cancelled_before_charge") }),
);
export type Cadence = Infer<typeof cadenceV>;
export type Target = Infer<typeof targetV>;
export type Card = Infer<typeof cardV>;
export type Quote = Infer<typeof quoteV>;
export type Payment = Infer<typeof paymentV>;

export function configuration(requireEnabled = true): { target: Target; token: string } | null {
  const environment = process.env.SQUARE_ENVIRONMENT;
  const locationId = process.env.SQUARE_LOCATION_ID?.trim();
  const token = process.env.SQUARE_ACCESS_TOKEN?.trim();
  if ((requireEnabled && process.env.RECURRING_PURCHASES_ENABLED !== "true") ||
    (environment !== "sandbox" && environment !== "live") || !locationId || !token ||
    (requireEnabled && (!process.env.SQUARE_RECURRING_WEBHOOK_SIGNATURE_KEY?.trim() || !process.env.SQUARE_RECURRING_WEBHOOK_URL?.trim()))) return null;
  return { target: { environment, locationId }, token };
}
export function requireConfiguration() {
  const config = configuration();
  if (!config) refuse("unavailable", "Automatic purchasing is not enabled and configured.");
  return config;
}
export function sameTarget(a: Target, b: Target) { return a.environment === b.environment && a.locationId === b.locationId; }

export function firstChargeAt(date: string, now: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) refuse("invalid_date", "Choose a valid date.");
  const at = Date.parse(`${date}T12:00:00.000Z`);
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== date || at <= now || at > now + 366 * 86400000) refuse("invalid_date", "First charge must be in the next year at 12:00 UTC.");
  return at;
}
export function nextChargeAt(firstAt: number, cadence: Cadence, after: number) {
  if (firstAt > after) return firstAt;
  if (cadence !== "monthly") {
    const step = (cadence === "weekly" ? 7 : 14) * 86400000;
    return firstAt + (Math.floor((after - firstAt) / step) + 1) * step;
  }
  const first = new Date(firstAt);
  const date = new Date(after);
  let month = Math.max(0, (date.getUTCFullYear() - first.getUTCFullYear()) * 12 + date.getUTCMonth() - first.getUTCMonth());
  for (;;) {
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + month + 1, 0)).getUTCDate();
    const at = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + month, Math.min(first.getUTCDate(), lastDay), 12);
    if (at > after) return at;
    month++;
  }
}
