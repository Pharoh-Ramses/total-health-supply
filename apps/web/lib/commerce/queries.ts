import { getAccountOrder, type AccountOrder } from "./account";
import { trackingUrlFor } from "@/lib/shipstation/tracking";
import { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";

import {
  aggregatePurchasePatterns,
  type PurchasePattern,
} from "@/lib/commerce/purchase-patterns";
import type {
  PortalAddress,
  PortalCustomer,
  PortalOrderDetail,
  PortalOrderLineItem,
  PortalOrderSummary,
  PortalPurchase,
} from "@/lib/commerce/types";
import { getShopperConvexClient } from "@/lib/convex/client";

function displayName(customer: {
  firstName?: string;
  lastName?: string;
  email: string;
}): string {
  const name = [customer.firstName, customer.lastName]
    .filter(Boolean)
    .join(" ");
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
  paymentMethodTitle?: string | null;
  lineItems: Array<Parameters<typeof mapLineItem>[0]>;
}): PortalOrderSummary {
  const lineItems = order.lineItems.map(mapLineItem);
  const source =
    order.source === "woocommerce"
      ? "woocommerce"
      : order.source === "invoice"
        ? "other"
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

export function mapPortalOrderDetail(order: AccountOrder): PortalOrderDetail {
  return {
    ...mapPortalOrderSummary(order),
    currency: order.currency,
    subtotal: order.lineItems.reduce((sum, line) => sum + line.lineTotal, 0),
    shippingTotal: null,
    totalTax: null,
    customerNote: order.receiptUrl
      ? `Square receipt: ${order.receiptUrl}`
      : null,
    billing: mapAddress(order.billing),
    shipping: mapAddress(order.shipping),
    shipments: order.tracking.flatMap((shipment) =>
      shipment.number?.trim()
        ? [
            {
              trackingNumber: shipment.number.trim(),
              trackingUrl: trackingUrlFor(shipment.carrier, shipment.number),
              carrier: shipment.carrier,
              shippedAt: shipment.shippedAt,
            },
          ]
        : [],
    ),
    carrier: null,
    shippedAt: null,
  };
}

export async function getStorefrontCustomer() {
  const client = await getShopperConvexClient();
  if (!client) return null;
  return await client.query(api.commerce.getCustomer, {});
}

export async function ensureStorefrontCustomer(input: {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
}) {
  const client = await getShopperConvexClient();
  if (!client) throw new Error("Sign in is required.");
  return await client.mutation(api.commerce.ensureCustomer, {
    email: input.email,
    firstName: input.firstName ?? undefined,
    lastName: input.lastName ?? undefined,
  });
}

export async function getOrderForCustomer(
  orderId: string,
): Promise<PortalOrderDetail | null> {
  const order = await getAccountOrder(orderId);
  return order ? mapPortalOrderDetail(order) : null;
}

export async function getOrderDetailForReorder(
  orderId: string,
): Promise<PortalOrderDetail | null> {
  return await getOrderForCustomer(orderId);
}

export async function getPurchaseForCustomer(
  purchaseId: string,
): Promise<PortalPurchase | null> {
  const [orderId, indexRaw] = purchaseId.split(":");
  if (!orderId) return null;
  const order = await getOrderForCustomer(orderId);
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
  options: { limit?: number } = {},
): Promise<PurchasePattern[]> {
  const client = await getShopperConvexClient();
  if (!client) return [];
  const orders: NonNullable<Awaited<ReturnType<typeof getAccountOrder>>>[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: FunctionReturnType<typeof api.account.orders> =
      await client.query(api.account.orders, {
        paginationOpts: { numItems: 100, cursor },
      });
    const details = await Promise.all(
      page.page.map((row) =>
        client.query(api.account.order, { orderId: row._id }),
      ),
    );
    orders.push(...details.filter((row) => row !== null));
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  const patterns = aggregatePurchasePatterns(purchasesFromOrders(orders));
  return patterns.slice(0, options.limit ?? 12);
}
