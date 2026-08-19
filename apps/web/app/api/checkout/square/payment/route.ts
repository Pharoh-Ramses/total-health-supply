import { NextResponse, after } from "next/server";
import { SquareError } from "square";

import { getAuthUser, getAuthUserId } from "@/lib/auth";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { clearCart, getCart } from "@/lib/cart/store";
import {
  firstCheckoutAddressError,
  normalizePhoneForSquare,
  parseCheckoutAddress,
  toSquareAddress,
  validateCheckoutAddress,
  validateCheckoutEmail,
} from "@/lib/checkout/address";
import { recordSquareOrder } from "@/lib/commerce/record-square-order";
import { getPayloadClient } from "@/lib/payload/client";
import { isShipStationConfigured } from "@/lib/shipstation/config";
import { syncOrderToShipStation } from "@/lib/shipstation/sync-order";
import { getSquareClient } from "@/lib/square/client";
import { getSquareServerConfig } from "@/lib/square/config";
import { formatMoneyFromCents } from "@/lib/square/money";

export const runtime = "nodejs";
export const maxDuration = 30;

type PaymentBody = {
  sourceId?: unknown;
  idempotencyKey?: unknown;
  subscribeTermsAccepted?: unknown;
  email?: unknown;
  shipping?: unknown;
  billing?: unknown;
};

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function POST(request: Request) {
  const [userId, user] = await Promise.all([getAuthUserId(), getAuthUser()]);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const config = getSquareServerConfig();
  if (!config) {
    return NextResponse.json(
      {
        error:
          "Square is not configured. Add sandbox credentials to the environment.",
      },
      { status: 503 },
    );
  }

  let body: PaymentBody;
  try {
    body = (await request.json()) as PaymentBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const sourceId = readString(body.sourceId);
  const idempotencyKey = readString(body.idempotencyKey);
  const email =
    readString(body.email) ||
    user?.primaryEmailAddress?.emailAddress ||
    null;
  const shipping = parseCheckoutAddress(body.shipping);
  const billing = parseCheckoutAddress(body.billing) ?? shipping;

  if (!sourceId || !idempotencyKey) {
    return NextResponse.json(
      { error: "sourceId and idempotencyKey are required." },
      { status: 400 },
    );
  }

  const emailError = validateCheckoutEmail(email ?? "");
  if (emailError) {
    return NextResponse.json({ error: emailError }, { status: 400 });
  }

  if (!shipping || !billing) {
    return NextResponse.json(
      { error: "Shipping and billing addresses are required." },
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
      { error: shippingError || billingError },
      { status: 400 },
    );
  }

  const cart = await getCart();
  if (cart.items.length === 0) {
    return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
  }

  let summary;
  try {
    summary = await getCheckoutSummary(cart);
  } catch {
    return NextResponse.json(
      { error: "Unable to price the cart right now." },
      { status: 503 },
    );
  }

  if (summary.items.length === 0 || summary.subtotalCents <= 0) {
    return NextResponse.json(
      {
        error:
          summary.missingPriceKeys.length > 0
            ? "Some cart items are missing prices and cannot be charged."
            : "Cart total must be greater than zero.",
      },
      { status: 400 },
    );
  }

  if (summary.hasSubscriptions && body.subscribeTermsAccepted !== true) {
    return NextResponse.json(
      {
        error:
          "Accept the Subscribe & Save terms before completing checkout. The discount is offered because recurring orders ship on a scheduled delivery day so we can group shipments.",
      },
      { status: 400 },
    );
  }

  try {
    const client = getSquareClient();
    const response = await client.payments.create({
      sourceId,
      idempotencyKey,
      locationId: config.locationId,
      autocomplete: true,
      amountMoney: {
        amount: BigInt(summary.subtotalCents),
        currency: "USD",
      },
      note: summary.hasSubscriptions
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

    let recorded;
    try {
      recorded = await recordSquareOrder({
        clerkUserId: userId,
        paymentId: payment.id,
        paymentStatus: payment.status ?? null,
        amountCents: summary.subtotalCents,
        summary,
        email: email!,
        billing,
        shipping,
        receiptUrl: payment.receiptUrl ?? null,
        environment: config.environment,
      });
    } catch (recordError) {
      const message =
        recordError instanceof Error
          ? recordError.message
          : "Payment succeeded but the order could not be saved.";

      return NextResponse.json(
        {
          error: message,
          paymentId: payment.id,
          amount: formatMoneyFromCents(summary.subtotalCents),
        },
        { status: 500 },
      );
    }

    await clearCart();

    if (isShipStationConfigured()) {
      const orderId = recorded.orderId;
      after(async () => {
        const payload = await getPayloadClient();
        await syncOrderToShipStation(payload, orderId);
      });
    }

    return NextResponse.json({
      ok: true,
      paymentId: payment.id,
      orderId: recorded.orderId,
      orderNumber: recorded.orderNumber,
      status: payment.status ?? null,
      receiptUrl: payment.receiptUrl ?? null,
      amount: formatMoneyFromCents(summary.subtotalCents),
      amountCents: summary.subtotalCents,
      environment: config.environment,
    });
  } catch (error) {
    if (error instanceof SquareError) {
      const message =
        error.errors?.[0]?.detail ||
        error.errors?.[0]?.code ||
        error.message ||
        "Square payment failed.";

      return NextResponse.json({ error: message }, { status: 402 });
    }

    return NextResponse.json(
      { error: "Unexpected payment error." },
      { status: 500 },
    );
  }
}
