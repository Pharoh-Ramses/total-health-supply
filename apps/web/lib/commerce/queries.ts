import { api } from "@ths/backend/api";

import {
  aggregatePurchasePatterns,
  buildAccountInsights,
  type AccountInsights,
  type PurchasePattern,
} from "@/lib/commerce/purchase-patterns";
import type {
  PortalAddress,
  PortalCustomer,
  PortalMembership,
  PortalOrderDetail,
  PortalOrderLineItem,
  PortalOrderSummary,
  PortalPurchase,
  PortalSubscription,
} from "@/lib/commerce/types";
import { getConvexHttpClient, requireConvexHttpClient } from "@/lib/convex/client";

function displayName(customer: {
  firstName?: string;
  lastName?: string;
  email: string;
}): string {
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ");
  return name || customer.email;
}

function mapAddress(
  value:
    | {
        firstName: string;
        lastName: string;
        company?: string;
        address1: string;
        address2?: string;
        city: string;
        state: string;
        postcode: string;
        country: string;
        email?: string;
        phone?: string;
      }
    | undefined,
): PortalAddress | null {
  if (!value) return null;
  return {
    firstName: value.firstName,
    lastName: value.lastName,
    company: value.company ?? null,
    address1: value.address1,
    address2: value.address2 ?? null,
    city: value.city,
    state: value.state,
    postcode: value.postcode,
    country: value.country,
    email: value.email ?? null,
    phone: value.phone ?? null,
  };
}

export function mapPortalCustomer(customer: {
  _id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  billing?: Parameters<typeof mapAddress>[0];
  shipping?: Parameters<typeof mapAddress>[0];
  ordersCount: number;
  totalSpent: number;
}): PortalCustomer {
  return {
    id: customer._id,
    email: customer.email,
    displayName: displayName(customer),
    firstName: customer.firstName ?? null,
    lastName: customer.lastName ?? null,
    ordersCount: customer.ordersCount,
    totalSpent: customer.totalSpent,
    billing: mapAddress(customer.billing),
    shipping: mapAddress(customer.shipping),
  };
}

function mapLineItem(
  line: {
    sku: string;
    title: string;
    slug: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    purchaseType: "one_time" | "subscribe";
    subscriptionFrequency?: "weekly" | "biweekly" | "monthly";
  },
  index: number,
): PortalOrderLineItem {
  return {
    id: `${line.sku}:${index}`,
    name: line.title,
    sku: line.sku,
    quantity: line.quantity,
    total: line.lineTotal,
    price: line.unitPrice,
    productId: line.sku,
    productSlug: line.slug,
    productType: "simple",
    variationWooCommerceId: null,
    canReorder: Boolean(line.slug),
    purchaseType: line.purchaseType,
    subscriptionFrequency: line.subscriptionFrequency ?? null,
  };
}

export function mapPortalOrderSummary(order: {
  _id: string;
  orderNumber: string;
  status: string;
  createdAt: number;
  total: number;
  environment?: "sandbox" | "live";
  source?: string;
  paymentMethodTitle?: string;
  lineItems: Array<Parameters<typeof mapLineItem>[0]>;
}): PortalOrderSummary {
  const lineItems = order.lineItems.map(mapLineItem);
  const source =
    order.source === "woocommerce"
      ? "woocommerce"
      : order.environment === "sandbox"
        ? "square_sandbox"
        : "square";
  const paymentMethodTitle =
    order.paymentMethodTitle ??
    (order.environment === "sandbox" ? "Square (Sandbox)" : "Square");
  return {
    id: order._id,
    orderNumber: order.orderNumber,
    status: order.status,
    dateCreated: new Date(order.createdAt).toISOString(),
    total: order.total,
    itemCount: lineItems.reduce((sum, line) => sum + line.quantity, 0),
    lineItems,
    paymentMethodTitle,
    createdVia: source === "woocommerce" ? "woocommerce" : "square",
    source,
    trackingNumber: null,
    trackingUrl: null,
  };
}

function mapPortalOrderDetail(order: {
  _id: string;
  orderNumber: string;
  status: string;
  createdAt: number;
  total: number;
  currency: string;
  environment?: "sandbox" | "live";
  receiptUrl?: string;
  billing: Parameters<typeof mapAddress>[0];
  shipping: Parameters<typeof mapAddress>[0];
  lineItems: Array<Parameters<typeof mapLineItem>[0]>;
}): PortalOrderDetail {
  return {
    ...mapPortalOrderSummary(order),
    currency: order.currency,
    subtotal: order.total,
    shippingTotal: 0,
    totalTax: 0,
    customerNote: order.receiptUrl
      ? `Square receipt: ${order.receiptUrl}`
      : null,
    billing: mapAddress(order.billing),
    shipping: mapAddress(order.shipping),
    shipments: [],
    carrier: null,
    shippedAt: null,
  };
}

export async function getCustomerByClerkUserId(clerkUserId: string) {
  const client = getConvexHttpClient();
  if (!client || !clerkUserId) return null;
  return await client.query(api.commerce.getCustomerByClerkUserId, {
    clerkUserId,
  });
}

export async function ensureStorefrontCustomer(input: {
  clerkUserId: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
}) {
  const client = requireConvexHttpClient();
  return await client.mutation(api.commerce.ensureCustomer, {
    clerkUserId: input.clerkUserId,
    email: input.email,
    firstName: input.firstName ?? undefined,
    lastName: input.lastName ?? undefined,
  });
}

export async function getOrdersForCustomer(
  clerkUserId: string,
  _email: string,
  options: { page?: number; limit?: number } = {},
): Promise<{
  orders: PortalOrderSummary[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const client = getConvexHttpClient();
  const page = options.page ?? 1;
  const limit = options.limit ?? 10;
  if (!client) {
    return { orders: [], total: 0, page, totalPages: 1 };
  }

  const all = await client.query(api.commerce.listOrdersForClerkUser, {
    clerkUserId,
  });
  const total = all.length;
  const start = (page - 1) * limit;
  return {
    orders: all.slice(start, start + limit).map(mapPortalOrderSummary),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getRecentOrdersForCustomer(
  clerkUserId: string,
  email: string,
  limit = 5,
): Promise<PortalOrderSummary[]> {
  const { orders } = await getOrdersForCustomer(clerkUserId, email, {
    limit,
    page: 1,
  });
  return orders;
}

export async function getOrderForCustomer(
  orderId: string,
  clerkUserId: string,
  _email?: string,
): Promise<PortalOrderDetail | null> {
  const client = getConvexHttpClient();
  if (!client) return null;

  try {
    const order = await client.query(api.commerce.getOrderForClerkUser, {
      clerkUserId,
      orderId: orderId as never,
    });
    return order ? mapPortalOrderDetail(order) : null;
  } catch {
    return null;
  }
}

export async function getOrderDetailForReorder(
  orderId: string,
  clerkUserId: string,
  email?: string,
): Promise<PortalOrderDetail | null> {
  return await getOrderForCustomer(orderId, clerkUserId, email);
}

export async function getPurchaseForCustomer(
  purchaseId: string,
  clerkUserId: string,
  _email?: string,
): Promise<PortalPurchase | null> {
  const [orderId, indexRaw] = purchaseId.split(":");
  if (!orderId) return null;
  const order = await getOrderForCustomer(orderId, clerkUserId);
  if (!order) return null;
  const index = Number.parseInt(indexRaw ?? "0", 10);
  const line = order.lineItems[index];
  if (!line) return null;
  return {
    id: purchaseId,
    name: line.name,
    sku: line.sku,
    quantity: line.quantity,
    total: line.total,
    datePurchased: order.dateCreated,
    orderId: order.id,
    orderNumber: order.orderNumber,
    productId: line.productId,
    productSlug: line.productSlug,
    productType: line.productType,
    variationWooCommerceId: line.variationWooCommerceId,
    stockStatus: null,
    canReorder: line.canReorder,
  };
}

function purchasesFromOrders(
  orders: Array<{
    _id: string;
    orderNumber: string;
    createdAt: number;
    lineItems: Array<Parameters<typeof mapLineItem>[0]>;
  }>,
): PortalPurchase[] {
  return orders.flatMap((order) =>
    order.lineItems.map((line, index) => ({
      id: `${order._id}:${index}`,
      name: line.title,
      sku: line.sku,
      quantity: line.quantity,
      total: line.lineTotal,
      datePurchased: new Date(order.createdAt).toISOString(),
      orderId: order._id,
      orderNumber: order.orderNumber,
      productId: line.sku,
      productSlug: line.slug,
      productType: "simple",
      variationWooCommerceId: null,
      stockStatus: null,
      canReorder: Boolean(line.slug),
    })),
  );
}

export async function getBuyAgainPatternsForCustomer(
  clerkUserId: string,
  _email: string,
  options: { limit?: number } = {},
): Promise<PurchasePattern[]> {
  const client = getConvexHttpClient();
  if (!client) return [];
  const orders = await client.query(api.commerce.listOrdersForClerkUser, {
    clerkUserId,
  });
  const patterns = aggregatePurchasePatterns(purchasesFromOrders(orders));
  return patterns.slice(0, options.limit ?? 12);
}

export async function getPurchasePatternsForCustomer(
  clerkUserId: string,
  email: string,
): Promise<PurchasePattern[]> {
  return await getBuyAgainPatternsForCustomer(clerkUserId, email, {
    limit: 50,
  });
}

export async function getAccountInsightsForCustomer(
  clerkUserId: string,
  _email: string,
): Promise<AccountInsights> {
  const client = getConvexHttpClient();
  if (!client) {
    return buildAccountInsights({ purchases: [], orderCount: 0 });
  }
  const orders = await client.query(api.commerce.listOrdersForClerkUser, {
    clerkUserId,
  });
  return buildAccountInsights({
    purchases: purchasesFromOrders(orders),
    orderCount: orders.length,
  });
}

export async function getMembershipsForCustomer(
  _customerId: string,
): Promise<PortalMembership[]> {
  return [];
}

export async function getSubscriptionsForCustomer(
  _customerId: string,
  _options?: { limit?: number; email?: string },
): Promise<PortalSubscription[]> {
  return [];
}

export async function getSubscriptionForCustomer() {
  return null;
}
