"use server";

import { createHash } from "node:crypto";
import { refresh } from "next/cache";
import { SquareError } from "square";

import {
  findSquareCustomer,
  ownedCard,
  removeCard,
  saveCard,
  squareCustomerFor,
  type SavedCard,
} from "@/lib/square/cards";
import { signedInShopper } from "@/lib/square/shopper-cards";

export type PaymentMethodResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string; retryable?: boolean };

const SIGNED_OUT: PaymentMethodResult<never> = {
  ok: false,
  message: "Sign in to manage your cards.",
};

const CARD_REJECTED = new Set([
  "CARD_DECLINED",
  "CVV_FAILURE",
  "ADDRESS_VERIFICATION_FAILURE",
  "INVALID_EXPIRATION",
  "CARD_EXPIRED",
  "INVALID_CARD",
  "INVALID_CARD_DATA",
  "GENERIC_DECLINE",
  "CARD_NOT_SUPPORTED",
]);

function readText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maxLength ? text : null;
}

export async function saveCardAction(input: {
  sourceId: string;
  idempotencyKey: string;
  cardholderName: string;
}): Promise<PaymentMethodResult<SavedCard>> {
  const shopper = await signedInShopper();
  if (!shopper) return SIGNED_OUT;
  const sourceId = readText(input?.sourceId, 512);
  const idempotencyKey = readText(input?.idempotencyKey, 45);
  if (!sourceId || !sourceId.startsWith("cnon:") || !idempotencyKey) {
    return { ok: false, message: "Enter your card details again." };
  }
  try {
    const card = await saveCard({
      customerId: await squareCustomerFor(shopper),
      sourceId,
      idempotencyKey: createHash("sha256")
        .update(`${shopper.clerkUserId}:${idempotencyKey}`)
        .digest("hex")
        .slice(0, 45),
      cardholderName: readText(input.cardholderName, 100) ?? undefined,
    });
    refresh();
    return { ok: true, value: card };
  } catch (error) {
    const rejected =
      error instanceof SquareError &&
      error.errors?.some((entry) => CARD_REJECTED.has(entry.code ?? ""));
    if (!rejected) console.error("[payment-methods] save failed");
    return {
      ok: false,
      retryable: !rejected,
      message: rejected
        ? "Your bank did not accept this card. Check the details or try another card."
        : "We could not save your card right now. Try again in a moment.",
    };
  }
}

export async function removeCardAction(
  cardId: string,
): Promise<PaymentMethodResult<null>> {
  const shopper = await signedInShopper();
  if (!shopper) return SIGNED_OUT;
  const id = readText(cardId, 192);
  try {
    const customerId = await findSquareCustomer(shopper.clerkUserId);
    const card = customerId && id ? await ownedCard(customerId, id) : null;
    if (card) await removeCard(card.id);
    refresh();
    return { ok: true, value: null };
  } catch {
    console.error("[payment-methods] remove failed");
    return {
      ok: false,
      message:
        "We could not remove this card right now. Try again in a moment.",
    };
  }
}
