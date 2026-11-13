import type { Doc } from "../_generated/dataModel";
import { refuse } from "./command";
import { configuration, sameTarget, type Card, type Payment, type Target } from "./recurring";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_provider_response");
  return value as Record<string, unknown>;
}
function text(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw new Error("invalid_provider_response");
  return value;
}
export async function squareRead(target: Target, path: string): Promise<unknown> {
  const response = await squareRequest(target, path);
  if (!response.ok) throw new Error("provider_read_failed");
  return await response.json();
}
export async function squareRequest(target: Target, path: string, body?: string) {
  const config = configuration(false);
  if (!config || !sameTarget(config.target, target)) throw new Error("configuration_changed");
  return await fetch(`${target.environment === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com"}/v2${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json", "Square-Version": "2026-09-16" },
    ...(body === undefined ? {} : { body }), signal: AbortSignal.timeout(20000),
  });
}
export async function ownedCard(target: Target, cardId: string, owner: string): Promise<Card> {
  if (!cardId.trim() || cardId.length > 192) refuse("card", "Choose an enabled saved card.");
  const card = record(record(await squareRead(target, `/cards/${encodeURIComponent(cardId)}`)).card);
  const customerId = text(card.customer_id);
  const customer = record(record(await squareRead(target, `/customers/${encodeURIComponent(customerId)}`)).customer);
  const now = new Date();
  if (card.id !== cardId || card.enabled !== true || customer.id !== customerId || customer.reference_id !== owner ||
    typeof card.exp_year !== "number" || !Number.isSafeInteger(card.exp_year) ||
    typeof card.exp_month !== "number" || !Number.isInteger(card.exp_month) || card.exp_month < 1 || card.exp_month > 12 ||
    card.exp_year * 12 + card.exp_month < now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 ||
    typeof card.last_4 !== "string" || !/^\d{4}$/.test(card.last_4)) refuse("card", "Saved card is unavailable, expired, or belongs to another shopper.");
  return { id: cardId, customerId, brand: text(card.card_brand), last4: card.last_4 };
}
export function parsePayment(value: unknown, occurrence: Doc<"routineOccurrences">): Payment {
  const payment = record(record(value).payment);
  const money = record(payment.amount_money);
  if (payment.reference_id !== occurrence.reference || payment.location_id !== occurrence.target.locationId ||
    payment.customer_id !== occurrence.card.customerId || money.currency !== "USD" || money.amount !== occurrence.quote.totalCents) throw new Error("payment_binding_mismatch");
  const status = payment.status;
  if (status !== "COMPLETED" && status !== "FAILED" && status !== "CANCELED" && status !== "APPROVED" && status !== "PENDING") throw new Error("unknown_payment_status");
  const id = text(payment.id);
  if ((occurrence.state.kind === "payment_pending" || occurrence.state.kind === "paid" || occurrence.state.kind === "ordered") && occurrence.state.paymentId !== id) throw new Error("payment_id_mismatch");
  return { id, status, ...(typeof payment.receipt_url === "string" && payment.receipt_url.startsWith("https://") ? { receiptUrl: payment.receipt_url } : {}) };
}
export function paymentRequest(input: { reference: string; plan: Doc<"routinePurchases">; totalCents: number }) {
  const { reference, plan, totalCents } = input;
  const address = (a: typeof plan.shipping) => ({ first_name: a.firstName, last_name: a.lastName, address_line_1: a.address1, address_line_2: a.address2, locality: a.city, administrative_district_level_1: a.state, postal_code: a.postcode, country: a.country });
  return JSON.stringify({ source_id: plan.card.id, customer_id: plan.card.customerId, location_id: plan.target.locationId,
    idempotency_key: reference, reference_id: reference, amount_money: { amount: totalCents, currency: "USD" },
    autocomplete: true, buyer_email_address: plan.ownerVerifiedEmail,
    billing_address: address(plan.billing), shipping_address: address(plan.shipping),
  });
}

export async function validWebhookSignature(raw: string, signature: string) {
  const secret = process.env.SQUARE_RECURRING_WEBHOOK_SIGNATURE_KEY?.trim();
  const url = process.env.SQUARE_RECURRING_WEBHOOK_URL?.trim();
  if (!secret || !url) return false;
  try {
    const bytes = Uint8Array.from(atob(signature), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(url + raw));
  } catch { return false; }
}
export function webhookPayment(value: unknown): { reference: string; paymentId: string } | null {
  const root = record(value);
  if (root.type !== "payment.created" && root.type !== "payment.updated") return null;
  const payment = record(record(record(root.data).object).payment);
  return { reference: text(payment.reference_id), paymentId: text(payment.id) };
}
