import type { Customer, Order, Product, Subscription } from "@/payload-types";

import type { CheckoutSummary } from "@/lib/cart/checkout";
import {
  getNextDeliveryDate,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  SUBSCRIBE_AND_SAVE_TERMS_VERSION,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import { ensureCustomerForCheckout } from "@/lib/commerce/ensure-customer";
import { formatSquareReceiptNote } from "@/lib/commerce/order-note";
import { getPayloadClient } from "@/lib/payload/client";
import { centsToDollarString } from "@/lib/square/money";

export type SquareOrderBilling = {
  givenName?: string | null;
  familyName?: string | null;
  email?: string | null;
  postalCode?: string | null;
};

export type RecordSquareOrderInput = {
  clerkUserId: string;
  paymentId: string;
  paymentStatus: string | null;
  amountCents: number;
  summary: CheckoutSummary;
  billing: SquareOrderBilling;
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

function buildOrderNumber(paymentId: string): string {
  const suffix = paymentId.replace(/[^a-zA-Z0-9]/g, "").slice(-8).toUpperCase();
  return `SQ-${suffix || Date.now().toString(36).toUpperCase()}`;
}

async function findOrderBySquarePaymentId(
  paymentId: string,
): Promise<Order | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "orders",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { squarePaymentId: { equals: paymentId } },
  });

  return (result.docs[0] as Order | undefined) ?? null;
}

async function loadProductWooIds(
  productIds: string[],
): Promise<Map<string, number | null>> {
  const map = new Map<string, number | null>();
  if (productIds.length === 0) {
    return map;
  }

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    depth: 0,
    limit: productIds.length,
    overrideAccess: true,
    pagination: false,
    where: { id: { in: productIds } },
  });

  for (const doc of result.docs as Product[]) {
    map.set(doc.id, typeof doc.wooCommerceId === "number" ? doc.wooCommerceId : null);
  }

  return map;
}

async function bumpCustomerStats(
  customer: Customer,
  orderTotal: number,
): Promise<void> {
  const payload = await getPayloadClient();
  await payload.update({
    collection: "customers",
    id: customer.id,
    overrideAccess: true,
    data: {
      isPayingCustomer: true,
      ordersCount: (customer.ordersCount ?? 0) + 1,
      totalSpent: Number(((customer.totalSpent ?? 0) + orderTotal).toFixed(2)),
    },
  });
}

/**
 * Persist Subscribe & Save standing orders for checkout lines.
 * Safe to call on payment retries: keys are unique and existing rows are reused.
 */
async function ensureSubscribeAndSaveSubscriptions(input: {
  paymentId: string;
  orderId: string;
  customerId: string;
  customerEmail: string | null;
  summary: CheckoutSummary;
  startedAt: string;
}): Promise<void> {
  if (!input.summary.hasSubscriptions || !input.customerId) {
    return;
  }

  for (const [index, item] of input.summary.items.entries()) {
    if (item.purchaseType !== "subscribe" || !item.subscriptionFrequency) {
      continue;
    }

    await createOrRefreshSubscription({
      paymentId: input.paymentId,
      index,
      customerId: input.customerId,
      customerEmail: input.customerEmail,
      orderId: input.orderId,
      item,
      startedAt: input.startedAt,
    });
  }
}

/**
 * Persist a successful Square payment as a Payload order (+ purchase rows)
 * so it appears under /account for the Clerk-linked customer.
 */
export async function recordSquareOrder(
  input: RecordSquareOrderInput,
): Promise<RecordedSquareOrder> {
  const billingEmail = input.billing.email?.trim().toLowerCase() || null;
  const existing = await findOrderBySquarePaymentId(input.paymentId);

  if (existing) {
    const customerId =
      typeof existing.customer === "string"
        ? existing.customer
        : existing.customer?.id ?? "";
    const customerEmail =
      billingEmail ||
      existing.customerEmail?.trim().toLowerCase() ||
      null;
    const startedAt = existing.dateCreated ?? new Date().toISOString();

    // Idempotent retries must still create any missing Subscribe & Save rows
    // if the first attempt saved the order but failed during subscription inserts.
    await ensureSubscribeAndSaveSubscriptions({
      paymentId: input.paymentId,
      orderId: existing.id,
      customerId,
      customerEmail,
      summary: input.summary,
      startedAt,
    });

    return {
      orderId: existing.id,
      orderNumber: existing.orderNumber ?? buildOrderNumber(input.paymentId),
      customerId,
    };
  }

  const customer = await ensureCustomerForCheckout({
    clerkUserId: input.clerkUserId,
    email: billingEmail,
    firstName: input.billing.givenName,
    lastName: input.billing.familyName,
    postalCode: input.billing.postalCode,
  });

  if (!customer) {
    throw new Error(
      "Unable to create a customer record for this checkout. Sign in with an email address and try again.",
    );
  }

  const payload = await getPayloadClient();
  const now = new Date().toISOString();
  const orderNumber = buildOrderNumber(input.paymentId);
  const total = dollarsFromCents(input.amountCents);
  const productWooIds = await loadProductWooIds(
    input.summary.items.map((item) => item.productId),
  );

  const firstName =
    input.billing.givenName?.trim() || customer.firstName || undefined;
  const lastName =
    input.billing.familyName?.trim() || customer.lastName || undefined;
  const email = billingEmail || customer.email || undefined;
  const postalCode = input.billing.postalCode?.trim() || undefined;

  const status =
    input.paymentStatus?.toUpperCase() === "COMPLETED"
      ? "processing"
      : "pending";

  const lineItems = input.summary.items.map((item, index) => {
    const lineTotal = dollarsFromCents(item.lineTotalCents);
    const unitPrice = dollarsFromCents(item.unitPriceCents);
    const listLineTotal = dollarsFromCents(
      item.unitListPriceCents * item.quantity,
    );

    return {
      product: item.productId,
      productWooCommerceId: productWooIds.get(item.productId) ?? undefined,
      variationWooCommerceId: item.variationWooCommerceId ?? undefined,
      name: item.title,
      sku: item.sku ?? undefined,
      quantity: item.quantity,
      subtotal: listLineTotal,
      subtotalTax: 0,
      total: lineTotal,
      totalTax: 0,
      price: unitPrice,
      metaData: [
        { key: "square_line_index", value: index },
        { key: "cart_item_key", value: item.key },
        { key: "purchase_type", value: item.purchaseType },
        ...(item.subscriptionFrequency
          ? [{ key: "subscription_frequency", value: item.subscriptionFrequency }]
          : []),
        ...(item.discountPercent > 0
          ? [{ key: "subscribe_discount_percent", value: item.discountPercent }]
          : []),
      ],
    };
  });

  const discountTotal = dollarsFromCents(input.summary.savingsCents);

  const order = (await payload.create({
    collection: "orders",
    overrideAccess: true,
    data: {
      squarePaymentId: input.paymentId,
      orderNumber,
      orderKey: `square_${input.paymentId}`,
      createdVia: "square",
      status,
      currency: "USD",
      pricesIncludeTax: false,
      customer: customer.id,
      customerWooCommerceId: customer.wooCommerceId ?? undefined,
      customerEmail: email,
      dateCreated: now,
      dateModified: now,
      datePaid: status === "processing" ? now : undefined,
      discountTotal,
      discountTax: 0,
      shippingTotal: 0,
      shippingTax: 0,
      cartTax: 0,
      total,
      totalTax: 0,
      paymentMethod: "square",
      paymentMethodTitle:
        input.environment === "sandbox" ? "Square (Sandbox)" : "Square",
      transactionId: input.paymentId,
      customerNote: input.receiptUrl
        ? formatSquareReceiptNote(input.receiptUrl)
        : undefined,
      billing: {
        firstName,
        lastName,
        email,
        postcode: postalCode,
        country: "US",
      },
      shipping: {
        firstName,
        lastName,
        email,
        postcode: postalCode,
        country: "US",
      },
      lineItems,
      metaData: [
        { key: "square_payment_id", value: input.paymentId },
        { key: "square_environment", value: input.environment },
        { key: "square_payment_status", value: input.paymentStatus },
        ...(input.summary.hasSubscriptions
          ? [
              { key: "has_subscribe_and_save", value: true },
              {
                key: "subscribe_and_save_terms_version",
                value: SUBSCRIBE_AND_SAVE_TERMS_VERSION,
              },
              {
                key: "subscribe_and_save_terms_accepted_at",
                value: now,
              },
            ]
          : []),
      ],
    },
  })) as Order;

  for (const [index, item] of input.summary.items.entries()) {
    const lineTotal = dollarsFromCents(item.lineTotalCents);
    const unitPrice = dollarsFromCents(item.unitPriceCents);

    await payload.create({
      collection: "purchases",
      overrideAccess: true,
      data: {
        purchaseKey: `square:${input.paymentId}:${index}`,
        order: order.id,
        orderNumber,
        customer: customer.id,
        customerWooCommerceId: customer.wooCommerceId ?? undefined,
        customerEmail: email,
        product: item.productId,
        productWooCommerceId: productWooIds.get(item.productId) ?? undefined,
        variationWooCommerceId: item.variationWooCommerceId ?? undefined,
        name: item.title,
        sku: item.sku ?? undefined,
        quantity: item.quantity,
        subtotal: lineTotal,
        total: lineTotal,
        totalTax: 0,
        price: unitPrice,
        datePurchased: now,
        orderStatus: status,
      },
    });
  }

  await ensureSubscribeAndSaveSubscriptions({
    paymentId: input.paymentId,
    orderId: order.id,
    customerId: customer.id,
    customerEmail: email ?? null,
    summary: input.summary,
    startedAt: now,
  });

  await bumpCustomerStats(customer, total);

  return {
    orderId: order.id,
    orderNumber,
    customerId: customer.id,
  };
}

async function createOrRefreshSubscription(input: {
  paymentId: string;
  index: number;
  customerId: string;
  customerEmail: string | null;
  orderId: string;
  item: CheckoutSummary["items"][number];
  startedAt: string;
}): Promise<Subscription> {
  const payload = await getPayloadClient();
  const frequency = input.item.subscriptionFrequency as SubscriptionFrequency;
  const subscriptionKey = `square:${input.paymentId}:${input.index}:${frequency}`;
  const nextDeliveryAt = getNextDeliveryDate(frequency).toISOString();

  const existing = await payload.find({
    collection: "subscriptions",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { subscriptionKey: { equals: subscriptionKey } },
  });

  if (existing.docs[0]) {
    return existing.docs[0] as Subscription;
  }

  return (await payload.create({
    collection: "subscriptions",
    overrideAccess: true,
    data: {
      subscriptionKey,
      customer: input.customerId,
      customerEmail: input.customerEmail ?? undefined,
      product: input.item.productId,
      variationWooCommerceId: input.item.variationWooCommerceId ?? undefined,
      name: input.item.title,
      sku: input.item.sku ?? undefined,
      productSlug: input.item.slug,
      quantity: input.item.quantity,
      frequency,
      status: "active",
      unitPrice: dollarsFromCents(input.item.unitPriceCents),
      discountPercent:
        input.item.discountPercent || SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
      sourceOrder: input.orderId,
      squarePaymentId: input.paymentId,
      startedAt: input.startedAt,
      nextDeliveryAt,
      termsAcceptedAt: input.startedAt,
      termsVersion: SUBSCRIBE_AND_SAVE_TERMS_VERSION,
    },
  })) as Subscription;
}
