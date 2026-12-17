"use server";

import { revalidatePath } from "next/cache";

import { getAuthUser, getAuthUserId } from "@/lib/auth";
import { getCart, removeCartItems } from "@/lib/cart/store";
import {
  firstCheckoutAddressError,
  parseCheckoutAddress,
  toStorefrontAddress,
  validateCheckoutAddress,
  validateCheckoutEmail,
} from "@/lib/checkout/address";
import {
  canPayByTerms,
  loadCheckout,
  type CheckoutView,
} from "@/lib/checkout/plan";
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
    const { view } = await loadCheckout(await getCart(), shipToState);
    return { ok: true, view };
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

/** Command failures that ran no order and carry no message for the buyer. Any other code is a refusal. */
const UNPLACED_CODES = new Set([
  "not_configured",
  "unauthorized",
  "invalid",
  "unknown_command",
  "failed",
]);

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

  let view;
  try {
    const cart = await getCart();
    if (cart.items.length === 0) return notPlaced("Your cart is empty.");
    ({ view } = await loadCheckout(cart, shipping.state));
  } catch {
    return notPlaced(
      "We could not price your order right now. Try again shortly.",
    );
  }
  if (view.payable.missingPriceKeys.length > 0) {
    return notPlaced(
      "Some cart items are missing prices. Remove them before placing your order.",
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
        UNPLACED_CODES.has(error.code)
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

export type PlaceTermsOrderResult =
  | {
      ok: true;
      orderId: string;
      orderNumber: string;
      invoiceNumber: string;
      dueDay: string;
      netDays: number;
    }
  | { ok: false; outcome: "not_placed" | "unknown"; error: string };

const termsNotPlaced = (error: string): PlaceTermsOrderResult => ({
  ok: false,
  outcome: "not_placed",
  error,
});

/** Places an order on Net 30 terms for an eligible client. Ships before payment arrives. */
export async function placeTermsOrderAction(
  input: PlaceInvoiceOrderInput,
): Promise<PlaceTermsOrderResult> {
  const [userId, user] = await Promise.all([getAuthUserId(), getAuthUser()]);
  if (!userId) return termsNotPlaced("Sign in to place your order.");
  const attemptKey =
    typeof input.attemptKey === "string" ? input.attemptKey.trim() : "";
  if (!attemptKey || attemptKey.length > 100)
    return termsNotPlaced("Reload checkout and try again.");
  const email =
    typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const emailError = validateCheckoutEmail(email);
  if (emailError) return termsNotPlaced(emailError);
  const shipping = parseCheckoutAddress(input.shipping);
  const billing = parseCheckoutAddress(input.billing) ?? shipping;
  if (!shipping || !billing)
    return termsNotPlaced("Shipping and billing addresses are required.");
  const addressError =
    firstCheckoutAddressError(validateCheckoutAddress(shipping)) ||
    firstCheckoutAddressError(validateCheckoutAddress(billing));
  if (addressError) return termsNotPlaced(addressError);

  let view;
  try {
    const cart = await getCart();
    if (cart.items.length === 0) return termsNotPlaced("Your cart is empty.");
    ({ view } = await loadCheckout(cart, shipping.state));
  } catch {
    return termsNotPlaced(
      "We could not price your order right now. Try again shortly.",
    );
  }
  if (view.payable.missingPriceKeys.length > 0) {
    return termsNotPlaced(
      "Some cart items are missing prices. Remove them before placing your order.",
    );
  }
  if (view.method === null || view.payable.items.length === 0) {
    return termsNotPlaced(
      "Nothing in your cart can be ordered for this address.",
    );
  }
  const availability = canPayByTerms(view);
  if (!availability.ok) {
    const terms = availability.terms;
    switch (availability.reason) {
      case "not_approved":
        return termsNotPlaced(
          "An approved membership is required to order on Net 30 terms.",
        );
      case "paused":
        return termsNotPlaced(
          "Net 30 terms are currently paused on your account.",
        );
      case "past_due":
        return termsNotPlaced(
          terms && terms.pastDueCount > 1
            ? `Net 30 terms are paused while ${terms.pastDueCount} invoices are past due.`
            : "Net 30 terms are paused while an invoice is past due.",
        );
      case "over_limit":
        return termsNotPlaced(
          terms
            ? `This order (${formatMoneyFromCents(view.payable.subtotalCents)}) exceeds your remaining Net ${terms.netDays} credit (${formatMoneyFromCents(terms.availableCents)} of ${formatMoneyFromCents(terms.limitCents)}).`
            : "This order exceeds your remaining Net 30 credit limit.",
        );
      default:
        return termsNotPlaced("Your practice does not have active Net 30 terms.");
    }
  }
  if (view.payable.subtotalCents !== input.amountCents) {
    return termsNotPlaced(
      `Your order total is now ${formatMoneyFromCents(view.payable.subtotalCents)}. Review your order and place it again.`,
    );
  }
  if (view.payable.hasSubscriptions && input.subscribeTermsAccepted !== true) {
    return termsNotPlaced(
      "Accept the Subscribe & Save terms before placing your order.",
    );
  }

  let placed;
  try {
    placed = await storefrontCommand("checkout.placeTerms", {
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
      return termsNotPlaced(
        UNPLACED_CODES.has(error.code)
          ? "We could not place your order. Try again shortly, or contact customer care."
          : error.message,
      );
    }
    console.error("[checkout] Net 30 order outcome unknown", {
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
    console.error("[checkout] Net 30 cart cleanup failed", {
      orderNumber: placed.orderNumber,
      error,
    });
  }
  return {
    ok: true,
    orderId: placed.storefrontOrderId,
    orderNumber: placed.orderNumber,
    invoiceNumber: placed.invoiceNumber,
    dueDay: placed.dueDay,
    netDays: placed.netDays,
  };
}
