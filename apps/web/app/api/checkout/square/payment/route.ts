import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { SquareError } from "square";

import { getAuthUser, getAuthUserId } from "@/lib/auth";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { getCart, removeCartItems } from "@/lib/cart/store";
import {
  firstCheckoutAddressError,
  normalizePhoneForSquare,
  parseCheckoutAddress,
  toSquareAddress,
  validateCheckoutAddress,
  validateCheckoutEmail,
} from "@/lib/checkout/address";
import { loadCheckoutView } from "@/lib/checkout/plan";
import { recordSquareOrder } from "@/lib/commerce/record-square-order";
import { findSquareCustomer, ownedCard } from "@/lib/square/cards";
import { getSquareClient } from "@/lib/square/client";
import { getSquareServerConfig } from "@/lib/square/config";
import { formatMoneyFromCents } from "@/lib/square/money";

export const runtime = "nodejs";
export const maxDuration = 30;

type PaymentBody = {
  sourceId?: unknown;
  cardId?: unknown;
  idempotencyKey?: unknown;
  amountCents?: unknown;
  subscribeTermsAccepted?: unknown;
  email?: unknown;
  shipping?: unknown;
  billing?: unknown;
};

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

type PaymentSource =
  | { kind: "card_token"; sourceId: string }
  | { kind: "saved_card"; cardId: string };

function readPaymentSource(body: PaymentBody): PaymentSource | null {
  const sourceId = readString(body.sourceId);
  const cardId = readString(body.cardId);
  if (sourceId && sourceId.startsWith("cnon:") && !cardId) return { kind: "card_token", sourceId };
  if (cardId && !sourceId) return { kind: "saved_card", cardId };
  return null;
}

export async function POST(request: Request) {
  const [userId, user] = await Promise.all([getAuthUserId(), getAuthUser()]);
  if (!userId) {
    return NextResponse.json(
      { outcome: "not_charged", error: "Sign in required." },
      { status: 401 },
    );
  }

  const config = getSquareServerConfig();
  if (!config) {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error:
          "Card payments are temporarily unavailable. Please contact customer care.",
      },
      { status: 503 },
    );
  }

  let body: PaymentBody;
  try {
    const value: unknown = await request.json();
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Invalid payment body");
    }
    body = {
      sourceId: "sourceId" in value ? value.sourceId : undefined,
      cardId: "cardId" in value ? value.cardId : undefined,
      idempotencyKey:
        "idempotencyKey" in value ? value.idempotencyKey : undefined,
      amountCents: "amountCents" in value ? value.amountCents : undefined,
      subscribeTermsAccepted:
        "subscribeTermsAccepted" in value
          ? value.subscribeTermsAccepted
          : undefined,
      email: "email" in value ? value.email : undefined,
      shipping: "shipping" in value ? value.shipping : undefined,
      billing: "billing" in value ? value.billing : undefined,
    };
  } catch {
    return NextResponse.json(
      { outcome: "not_charged", error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  const source = readPaymentSource(body);
  const idempotencyKey = readString(body.idempotencyKey);
  const email =
    readString(body.email) || user?.primaryEmailAddress?.emailAddress || null;
  const shipping = parseCheckoutAddress(body.shipping);
  const billing = parseCheckoutAddress(body.billing) ?? shipping;

  if (!source || !idempotencyKey || !Number.isSafeInteger(body.amountCents)) {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error: "Exactly one of sourceId or cardId, an idempotencyKey, and the amountCents shown are required.",
      },
      { status: 400 },
    );
  }

  const emailError = validateCheckoutEmail(email ?? "");
  if (emailError) {
    return NextResponse.json(
      { outcome: "not_charged", error: emailError },
      { status: 400 },
    );
  }

  if (!shipping || !billing) {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error: "Shipping and billing addresses are required.",
      },
      { status: 400 },
    );
  }

  const shippingError = firstCheckoutAddressError(
    validateCheckoutAddress(shipping),
  );
  const billingError = firstCheckoutAddressError(
    validateCheckoutAddress(billing),
  );
  if (shippingError || billingError) {
    return NextResponse.json(
      { outcome: "not_charged", error: shippingError || billingError },
      { status: 400 },
    );
  }

  const cart = await getCart();
  if (cart.items.length === 0) {
    return NextResponse.json(
      { outcome: "not_charged", error: "Your cart is empty." },
      { status: 400 },
    );
  }

  let summary;
  try {
    summary = await getCheckoutSummary(cart);
  } catch {
    return NextResponse.json(
      { outcome: "not_charged", error: "Unable to price the cart right now." },
      { status: 503 },
    );
  }

  if (
    summary.items.length === 0 ||
    summary.subtotalCents <= 0 ||
    summary.missingPriceKeys.length > 0
  ) {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error:
          summary.missingPriceKeys.length > 0
            ? "Some cart items are missing prices and cannot be charged."
            : "Cart total must be greater than zero.",
      },
      { status: 400 },
    );
  }

  let view;
  try {
    view = await loadCheckoutView(summary, shipping.state);
  } catch {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error: "We could not confirm how this order is paid. Nothing was charged. Try again shortly.",
      },
      { status: 503 },
    );
  }
  if (view.method !== "card") {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error:
          view.method === "invoice"
            ? "This order includes prescription products, which are paid by invoice, not card. Nothing was charged. Reload checkout to place it by invoice."
            : "Nothing in your cart can be ordered for delivery to this address. Nothing was charged.",
      },
      { status: 400 },
    );
  }
  const payable = view.payable;
  if (payable.subtotalCents !== body.amountCents) {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error: `Your order total is now ${formatMoneyFromCents(payable.subtotalCents)}. Nothing was charged. Review your order and pay again.`,
      },
      { status: 409 },
    );
  }

  if (payable.hasSubscriptions && body.subscribeTermsAccepted !== true) {
    return NextResponse.json(
      {
        outcome: "not_charged",
        error:
          "Accept the Subscribe & Save terms before completing checkout. The discount is offered because recurring orders ship on a scheduled delivery day so we can group shipments.",
      },
      { status: 400 },
    );
  }

  let charge: { sourceId: string; customerId?: string };
  if (source.kind === "card_token") {
    charge = { sourceId: source.sourceId };
  } else {
    let card;
    let customerId;
    try {
      customerId = await findSquareCustomer(userId);
      card = customerId ? await ownedCard(customerId, source.cardId) : null;
    } catch {
      console.error("[checkout] saved card lookup failed");
      return NextResponse.json(
        {
          outcome: "not_charged",
          error: "We could not load your saved card. Try again or use a new card.",
        },
        { status: 503 },
      );
    }
    if (!customerId || !card) {
      return NextResponse.json(
        {
          outcome: "not_charged",
          error: "That saved card is no longer available. Choose another card.",
        },
        { status: 400 },
      );
    }
    charge = { sourceId: card.id, customerId };
  }

  try {
    const client = getSquareClient();
    const response = await client.payments.create({
      ...charge,
      idempotencyKey: createHash("sha256")
        .update(`${userId}:${idempotencyKey}`)
        .digest("hex")
        .slice(0, 45),
      locationId: config.locationId,
      autocomplete: true,
      amountMoney: {
        amount: BigInt(payable.subtotalCents),
        currency: "USD",
      },
      note: payable.hasSubscriptions
        ? "Total Health Supply checkout (includes Subscribe & Save)"
        : "Total Health Supply checkout",
      referenceId: userId.slice(0, 40),
      buyerEmailAddress: email ?? undefined,
      buyerPhoneNumber: normalizePhoneForSquare(shipping.phone) ?? undefined,
      billingAddress: toSquareAddress(billing),
      shippingAddress: toSquareAddress(shipping),
    });

    const payment = response.payment;
    if (!payment?.id) {
      return NextResponse.json(
        { error: "Square did not return a payment id." },
        { status: 502 },
      );
    }

    if (payment.status === "FAILED" || payment.status === "CANCELED") {
      return NextResponse.json(
        {
          outcome: "not_charged",
          error: "Your payment was not completed. Please try another card.",
        },
        { status: 402 },
      );
    }
    if (payment.status !== "COMPLETED") {
      console.warn("[checkout] payment confirmation pending", {
        paymentId: payment.id,
        attemptId: idempotencyKey,
      });
      return NextResponse.json(
        {
          outcome: "unknown",
          error:
            "Payment is being confirmed. Please contact customer care before paying again.",
        },
        { status: 202 },
      );
    }

    let recorded;
    try {
      recorded = await recordSquareOrder({
        clerkUserId: userId,
        verifiedEmail:
          user?.primaryEmailAddress?.verification?.status === "verified"
            ? user.primaryEmailAddress.emailAddress
            : undefined,
        paymentId: payment.id,
        paymentStatus: payment.status ?? null,
        amountCents: payable.subtotalCents,
        summary: payable,
        email: email!,
        billing,
        shipping,
        receiptUrl: payment.receiptUrl ?? null,
        environment: config.environment,
      });
    } catch (recordError) {
      console.error("[checkout] paid order recording failed", {
        paymentId: payment.id,
        error: recordError,
      });
      return NextResponse.json(
        {
          error:
            "Payment received — we’re finalizing your order. Contact customer care with your payment reference.",
          paymentId: payment.id,
          amount: formatMoneyFromCents(payable.subtotalCents),
        },
        { status: 500 },
      );
    }

    try {
      await removeCartItems(payable.items.map((item) => item.key));
    } catch (error) {
      console.error("[checkout] paid cart cleanup failed", {
        paymentId: payment.id,
        error,
      });
    }

    return NextResponse.json({
      ok: true,
      paymentId: payment.id,
      orderId: recorded.orderId,
      orderNumber: recorded.orderNumber,
      status: payment.status ?? null,
      receiptUrl: payment.receiptUrl ?? null,
      amount: formatMoneyFromCents(payable.subtotalCents),
      amountCents: payable.subtotalCents,
      environment: config.environment,
    });
  } catch (error) {
    if (error instanceof SquareError) {
      const declined = error.errors?.some((entry) =>
        [
          "CARD_DECLINED",
          "CVV_FAILURE",
          "ADDRESS_VERIFICATION_FAILURE",
          "CARD_EXPIRED",
          "INSUFFICIENT_FUNDS",
          "INVALID_CARD",
        ].includes(entry.code ?? ""),
      );
      console.error("[checkout] processor error", {
        attemptId: idempotencyKey,
        errors: error.errors,
      });
      return NextResponse.json(
        declined
          ? {
              outcome: "not_charged",
              error:
                "Your card was not charged. Check your card details or try another card.",
            }
          : {
              outcome: "unknown",
              error:
                "We could not confirm the payment result. Contact customer care before paying again.",
            },
        { status: declined ? 402 : 502 },
      );
    }

    return NextResponse.json(
      { error: "Unexpected payment error." },
      { status: 500 },
    );
  }
}
