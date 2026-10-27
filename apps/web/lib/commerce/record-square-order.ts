import type { CheckoutSummary } from "@/lib/cart/checkout";
import type { CheckoutAddress } from "@/lib/checkout/address";
import { toStorefrontAddress } from "@/lib/checkout/address";
import { api } from "@ths/backend/api";
import { requireConvexHttpClient } from "@/lib/convex/client";
import { THS_STOREFRONT_SLUG } from "@/lib/catalog/storefront";
import { centsToDollarString } from "@/lib/square/money";

export type RecordSquareOrderInput = {
  clerkUserId: string;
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

export async function recordSquareOrder(
  input: RecordSquareOrderInput,
): Promise<RecordedSquareOrder> {
  const client = requireConvexHttpClient();
  const email = input.email.trim().toLowerCase();
  const recorded = await client.mutation(api.commerce.recordOrder, {
    clerkUserId: input.clerkUserId,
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
    lineItems: input.summary.items.map((item) => ({
      sku: item.sku ?? item.productId,
      title: item.title,
      slug: item.slug,
      quantity: item.quantity,
      unitPrice: dollarsFromCents(item.unitPriceCents),
      lineTotal: dollarsFromCents(item.lineTotalCents),
      purchaseType: item.purchaseType,
      subscriptionFrequency: item.subscriptionFrequency ?? undefined,
    })),
  });

  const fulfillmentItems = input.summary.items
    .filter((item) => item.sku)
    .map((item) => ({
      sku: item.sku as string,
      quantity: item.quantity,
      sellUnitPrice: dollarsFromCents(item.unitPriceCents),
    }));

  if (fulfillmentItems.length > 0) {
    try {
      const fulfillmentOrderId = await client.mutation(api.fulfillment.submit, {
        storefrontSlug: THS_STOREFRONT_SLUG,
        externalOrderId: input.paymentId,
        channel: "ths",
        paymentStatus: input.paymentStatus === "COMPLETED" ? "paid" : "unpaid",
        shipToName: `${input.shipping.firstName} ${input.shipping.lastName}`.trim(),
        shipToAddress1: input.shipping.address1,
        shipToAddress2: input.shipping.address2 || undefined,
        shipToCity: input.shipping.city,
        shipToState: input.shipping.state,
        shipToPostcode: input.shipping.postcode,
        shipToCountry: input.shipping.country || "US",
        items: fulfillmentItems,
      });
      await client.mutation(api.commerce.attachFulfillment, {
        orderId: recorded.orderId,
        fulfillmentOrderId,
      });
    } catch (error) {
      console.warn("[commerce] WMS fulfillment submit failed", error);
    }
  }

  return {
    orderId: recorded.orderId,
    orderNumber: recorded.orderNumber,
    customerId: recorded.customerId,
  };
}
