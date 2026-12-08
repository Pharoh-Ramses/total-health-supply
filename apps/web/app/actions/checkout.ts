"use server";

import { revalidatePath } from "next/cache";

import { getAuthUser, getAuthUserId } from "@/lib/auth";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { getCart, removeCartItems } from "@/lib/cart/store";
import {
  firstCheckoutAddressError,
  parseCheckoutAddress,
  toStorefrontAddress,
  validateCheckoutAddress,
  validateCheckoutEmail,
} from "@/lib/checkout/address";
import { loadCheckoutView, type CheckoutView } from "@/lib/checkout/plan";
import { orderLines } from "@/lib/commerce/record-square-order";
import {
  StorefrontCommandError,
  storefrontCommand,
} from "@/lib/convex/command";
import { formatMoneyFromCents } from "@/lib/square/money";

export type CheckoutViewResult =
  | { ok: true; view: CheckoutView }
  | { ok: false; error: string };

/** How the cart pays when shipped to `shipToState`, for checkout to show as the shopper picks a state. */
export async function checkoutViewAction(
  shipToState: string | null,
): Promise<CheckoutViewResult> {
  if (!(await getAuthUserId()))
    return { ok: false, error: "Sign in to check out." };
  try {
    const summary = await getCheckoutSummary(await getCart());
    return { ok: true, view: await loadCheckoutView(summary, shipToState) };
  } catch {
    return {
      ok: false,
      error:
        "We could not update your order for that state. Try again in a moment.",
    };
  }
}

export type PlaceInvoiceOrderInput = {
  attemptKey: string;
  email: string;
  shipping: unknown;
  billing: unknown;
  amountCents: number;
  subscribeTermsAccepted: boolean;
};

/** `unknown` means the order may exist: retrying with the same attempt key returns it rather than placing another. */
export type PlaceInvoiceOrderResult =
  | { ok: true; orderId: string; orderNumber: string; invoiceNumber: string }
  | { ok: false; outcome: "not_placed" | "unknown"; error: string };

const notPlaced = (error: string): PlaceInvoiceOrderResult => ({
  ok: false,
  outcome: "not_placed",
  error,
});

/** Places an order that the payment plan says is paid by invoice. Nothing is charged. */
export async function placeInvoiceOrderAction(
  input: PlaceInvoiceOrderInput,
): Promise<PlaceInvoiceOrderResult> {
  const [userId, user] = await Promise.all([getAuthUserId(), getAuthUser()]);
  if (!userId) return notPlaced("Sign in to place your order.");
  const attemptKey =
    typeof input.attemptKey === "string" ? input.attemptKey.trim() : "";
  if (!attemptKey || attemptKey.length > 100)
    return notPlaced("Reload checkout and try again.");
  const email =
    typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const emailError = validateCheckoutEmail(email);
  if (emailError) return notPlaced(emailError);
  const shipping = parseCheckoutAddress(input.shipping);
  const billing = parseCheckoutAddress(input.billing) ?? shipping;
  if (!shipping || !billing)
    return notPlaced("Shipping and billing addresses are required.");
  const addressError =
    firstCheckoutAddressError(validateCheckoutAddress(shipping)) ||
    firstCheckoutAddressError(validateCheckoutAddress(billing));
  if (addressError) return notPlaced(addressError);

  const cart = await getCart();
  if (cart.items.length === 0) return notPlaced("Your cart is empty.");
  let view;
  try {
    const summary = await getCheckoutSummary(cart);
    if (summary.missingPriceKeys.length > 0) {
      return notPlaced(
        "Some cart items are missing prices. Remove them before placing your order.",
      );
    }
    view = await loadCheckoutView(summary, shipping.state);
  } catch {
    return notPlaced(
      "We could not price your order right now. Try again shortly.",
    );
  }
  if (view.method !== "invoice") {
    return notPlaced(
      "This order is no longer paid by invoice. Review the payment section and try again.",
    );
  }
  if (view.lines.some((line) => line.removed !== null)) {
    return notPlaced(
      "Some products can't be ordered for this address. Review your order and try again.",
    );
  }
  if (view.payable.subtotalCents !== input.amountCents) {
    return notPlaced(
      `Your order total is now ${formatMoneyFromCents(view.payable.subtotalCents)}. Review your order and place it again.`,
    );
  }
  if (view.payable.hasSubscriptions && input.subscribeTermsAccepted !== true) {
    return notPlaced(
      "Accept the Subscribe & Save terms before placing your order.",
    );
  }

  let placed;
  try {
    placed = await storefrontCommand("checkout.placeInvoice", {
      clerkUserId: userId,
      verifiedEmail:
        user?.primaryEmailAddress?.verification?.status === "verified"
          ? user.primaryEmailAddress.emailAddress
          : undefined,
      email,
      firstName: billing.firstName || shipping.firstName,
      lastName: billing.lastName || shipping.lastName,
      attemptKey,
      billing: toStorefrontAddress(billing, email),
      shipping: toStorefrontAddress(shipping, email),
      lineItems: orderLines(view.payable),
    });
  } catch (error) {
    if (
      error instanceof StorefrontCommandError &&
      !error.code.startsWith("http_")
    ) {
      return notPlaced(
        error.code === "failed" || error.code === "not_configured"
          ? "We could not place your order. Try again shortly, or contact customer care."
          : error.message,
      );
    }
    console.error("[checkout] invoice order outcome unknown", {
      attemptId: attemptKey,
    });
    return {
      ok: false,
      outcome: "unknown",
      error:
        "We could not confirm your order. Place it again to check. It will not create a second order.",
    };
  }

  try {
    await removeCartItems(view.payable.items.map((item) => item.key));
    revalidatePath("/cart");
  } catch (error) {
    console.error("[checkout] invoice cart cleanup failed", {
      orderNumber: placed.orderNumber,
      error,
    });
  }
  return {
    ok: true,
    orderId: placed.storefrontOrderId,
    orderNumber: placed.orderNumber,
    invoiceNumber: placed.invoiceNumber,
  };
}
