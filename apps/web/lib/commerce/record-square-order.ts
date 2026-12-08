import type { CheckoutSummary } from "@/lib/cart/checkout";
import type { CheckoutAddress } from "@/lib/checkout/address";
import { toStorefrontAddress } from "@/lib/checkout/address";
import { storefrontCommand } from "@/lib/convex/command";
import { centsToDollarString } from "@/lib/square/money";

export type RecordSquareOrderInput = {
  clerkUserId: string;
  verifiedEmail?: string;
  paymentId: string;
  paymentStatus: string | null;
  amountCents: number;
  summary: CheckoutSummary;
  email: string;
  billing: CheckoutAddress;
  shipping: CheckoutAddress;
  receiptUrl?: string | null;
  environment: "sandbox" | "live";
};

export type RecordedSquareOrder = {
  orderId: string;
  orderNumber: string;
  customerId: string;
};

function dollarsFromCents(cents: number): number {
  return Number(centsToDollarString(cents));
}

/** The storefront order lines for the lines a shopper pays for. */
export function orderLines(summary: CheckoutSummary) {
  return summary.items.map((item) => ({
    sku: item.sku ?? item.productId,
    title: item.title,
    slug: item.slug,
    quantity: item.quantity,
    unitPrice: dollarsFromCents(item.unitPriceCents),
    lineTotal: dollarsFromCents(item.lineTotalCents),
    purchaseType: item.purchaseType,
    subscriptionFrequency: item.subscriptionFrequency ?? undefined,
  }));
}

/**
 * Records the shopper order and its fulfillment in one Convex transaction.
 * A line the warehouse cannot fulfill holds for staff; the paid record stays.
 */
export async function recordSquareOrder(
  input: RecordSquareOrderInput,
): Promise<RecordedSquareOrder> {
  const email = input.email.trim().toLowerCase();
  const recorded = await storefrontCommand("checkout.accept", {
    clerkUserId: input.clerkUserId,
    verifiedEmail: input.verifiedEmail,
    email,
    firstName: input.billing.firstName || input.shipping.firstName,
    lastName: input.billing.lastName || input.shipping.lastName,
    squarePaymentId: input.paymentId,
    paymentStatus: input.paymentStatus ?? undefined,
    total: dollarsFromCents(input.amountCents),
    environment: input.environment,
    receiptUrl: input.receiptUrl ?? undefined,
    billing: toStorefrontAddress(input.billing, email),
    shipping: toStorefrontAddress(input.shipping, email),
    lineItems: orderLines(input.summary),
  });

  if (recorded.fulfillment.kind === "held") {
    console.warn("[commerce] paid order held for warehouse staff", {
      paymentId: input.paymentId,
      reason: recorded.fulfillment.reason,
    });
  }

  return {
    orderId: recorded.storefrontOrderId,
    orderNumber: recorded.orderNumber,
    customerId: recorded.customerId,
  };
}
