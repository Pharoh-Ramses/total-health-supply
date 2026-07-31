import { NextResponse } from "next/server";
import { SquareError } from "square";

import { getAuthUserId } from "@/lib/auth";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { clearCart, getCart } from "@/lib/cart/store";
import { getSquareClient } from "@/lib/square/client";
import { getSquareServerConfig } from "@/lib/square/config";
import { formatMoneyFromCents } from "@/lib/square/money";

export const runtime = "nodejs";

type PaymentBody = {
  sourceId?: unknown;
  idempotencyKey?: unknown;
};

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function POST(request: Request) {
  const userId = await getAuthUserId();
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

  if (!sourceId || !idempotencyKey) {
    return NextResponse.json(
      { error: "sourceId and idempotencyKey are required." },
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
      note: "Total Health Supply checkout POC",
      referenceId: userId.slice(0, 40),
    });

    const payment = response.payment;
    if (!payment?.id) {
      return NextResponse.json(
        { error: "Square did not return a payment id." },
        { status: 502 },
      );
    }

    await clearCart();

    return NextResponse.json({
      ok: true,
      paymentId: payment.id,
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
