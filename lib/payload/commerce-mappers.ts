import type { Customer, Member, Order, Product, Purchase, Subscription } from "@/payload-types";

import { asNumber, asString, getRelationId } from "./mappers";
import type {
  PortalAddress,
  PortalCustomer,
  PortalMembership,
  PortalOrderDetail,
  PortalOrderLineItem,
  PortalOrderSummary,
  PortalPurchase,
  PortalSubscription,
} from "./commerce-types";
import type { StockStatus } from "./types";
import type { SubscriptionFrequency } from "@/lib/cart/subscribe";

type AnyRecord = Record<string, unknown>;

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapAddress(value: unknown): PortalAddress | null {
  if (!isRecord(value)) {
    return null;
  }

  return {
    firstName: asString(value.firstName),
    lastName: asString(value.lastName),
    company: asString(value.company),
    address1: asString(value.address1),
    address2: asString(value.address2),
    city: asString(value.city),
    state: asString(value.state),
    postcode: asString(value.postcode),
    country: asString(value.country),
    email: asString(value.email),
    phone: asString(value.phone),
  };
}

function getPopulatedProduct(value: unknown): Product | null {
  if (!isRecord(value) || typeof value.slug !== "string") {
    return null;
  }

  return value as unknown as Product;
}

function canReorderLineItem(
  product: Product | null,
  variationWooCommerceId: number | null,
): boolean {
  if (!product?.slug) {
    return false;
  }

  if (product.productType === "variable") {
    return variationWooCommerceId != null;
  }

  return product.productType === "simple";
}

function readLineMeta(
  line: NonNullable<Order["lineItems"]>[number],
  key: string,
): string | null {
  const entry = line.metaData?.find((item) => item.key === key);
  if (!entry) {
    return null;
  }

  return asString(entry.value);
}

function mapLineItem(line: NonNullable<Order["lineItems"]>[number]): PortalOrderLineItem {
  const product = getPopulatedProduct(line.product);
  const variationWooCommerceId = line.variationWooCommerceId ?? null;
  const purchaseTypeRaw = readLineMeta(line, "purchase_type");
  const frequencyRaw = readLineMeta(line, "subscription_frequency");

  return {
    id: line.id ?? (line.wooCommerceLineItemId != null
      ? `${line.wooCommerceLineItemId}`
      : line.name),
    name: line.name,
    sku: line.sku ?? null,
    quantity: line.quantity,
    total: line.total ?? null,
    price: line.price ?? null,
    productId: getRelationId(line.product),
    productSlug: product?.slug ?? null,
    productType: product?.productType ?? null,
    variationWooCommerceId,
    canReorder: canReorderLineItem(product, variationWooCommerceId),
    purchaseType: purchaseTypeRaw === "subscribe" ? "subscribe" : purchaseTypeRaw === "one_time" ? "one_time" : null,
    subscriptionFrequency:
      frequencyRaw === "weekly" ||
      frequencyRaw === "biweekly" ||
      frequencyRaw === "monthly"
        ? frequencyRaw
        : null,
  };
}

export function mapPortalCustomer(customer: Customer): PortalCustomer {
  return {
    id: customer.id,
    email: customer.email ?? null,
    displayName: customer.displayName ?? null,
    firstName: customer.firstName ?? null,
    lastName: customer.lastName ?? null,
    ordersCount: customer.ordersCount ?? 0,
    totalSpent: customer.totalSpent ?? 0,
    billing: mapAddress(customer.billing),
    shipping: mapAddress(customer.shipping),
  };
}

function resolveOrderSource(order: Order): PortalOrderSummary["source"] {
  const method = (order.paymentMethodTitle ?? "").toLowerCase();
  const createdVia = (order.createdVia ?? "").toLowerCase();
  const paymentMethod = (order.paymentMethod ?? "").toLowerCase();

  if (
    method.includes("sandbox") ||
    createdVia.includes("sandbox") ||
    (paymentMethod === "square" && method.includes("sandbox"))
  ) {
    return "square_sandbox";
  }

  if (
    paymentMethod === "square" ||
    createdVia === "square" ||
    method.includes("square") ||
    Boolean(order.squarePaymentId)
  ) {
    return "square";
  }

  if (
    order.wooCommerceId != null ||
    createdVia.includes("checkout") ||
    createdVia.includes("admin") ||
    createdVia.includes("rest-api")
  ) {
    return "woocommerce";
  }

  return "other";
}

export function mapPortalOrderSummary(order: Order): PortalOrderSummary {
  const lineItems = (order.lineItems ?? []).map(mapLineItem);

  return {
    id: order.id,
    orderNumber: order.orderNumber ?? null,
    status: order.status,
    dateCreated: order.dateCreated ?? null,
    total: order.total ?? null,
    itemCount: lineItems.reduce((sum, item) => sum + item.quantity, 0),
    lineItems,
    paymentMethodTitle: order.paymentMethodTitle ?? null,
    createdVia: order.createdVia ?? null,
    source: resolveOrderSource(order),
    trackingNumber: order.trackingNumber ?? null,
    trackingUrl: order.trackingUrl ?? null,
  };
}

export function mapPortalOrderDetail(order: Order): PortalOrderDetail {
  const summary = mapPortalOrderSummary(order);
  const lineSubtotal = summary.lineItems.reduce(
    (sum, item) => sum + (item.total ?? 0),
    0,
  );
  const shipments = (order.shipments ?? [])
    .map((row) => {
      const trackingNumber = row.trackingNumber?.trim();
      if (!trackingNumber) {
        return null;
      }

      return {
        trackingNumber,
        trackingUrl: row.trackingUrl ?? summary.trackingUrl,
        carrier: row.carrier ?? null,
        shippedAt: row.shippedAt ?? null,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  if (shipments.length === 0 && summary.trackingNumber) {
    shipments.push({
      trackingNumber: summary.trackingNumber,
      trackingUrl: summary.trackingUrl,
      carrier: order.carrier ?? null,
      shippedAt: order.shippedAt ?? null,
    });
  }

  return {
    ...summary,
    currency: order.currency ?? "USD",
    subtotal: lineSubtotal > 0 ? lineSubtotal : null,
    shippingTotal: order.shippingTotal ?? null,
    totalTax: order.totalTax ?? null,
    paymentMethodTitle: order.paymentMethodTitle ?? null,
    customerNote: order.customerNote ?? null,
    billing: mapAddress(order.billing),
    shipping: mapAddress(order.shipping),
    shipments,
    carrier: order.carrier ?? null,
    shippedAt: order.shippedAt ?? null,
  };
}

export function mapPortalPurchase(purchase: Purchase): PortalPurchase {
  const product = getPopulatedProduct(purchase.product);
  const variationWooCommerceId = purchase.variationWooCommerceId ?? null;
  const stockStatus =
    typeof product?.stockStatus === "string"
      ? (product.stockStatus as StockStatus)
      : null;

  return {
    id: purchase.id,
    name: purchase.name,
    sku: purchase.sku ?? null,
    quantity: purchase.quantity,
    total: purchase.total ?? null,
    datePurchased: purchase.datePurchased ?? null,
    orderId: getRelationId(purchase.order),
    orderNumber: purchase.orderNumber ?? null,
    productId: getRelationId(purchase.product),
    productSlug: product?.slug ?? null,
    productType: product?.productType ?? null,
    variationWooCommerceId,
    stockStatus,
    canReorder: canReorderLineItem(product, variationWooCommerceId),
  };
}

export function mapPortalMembership(member: Member): PortalMembership {
  const plan = isRecord(member.plan) ? member.plan : null;

  return {
    id: member.id,
    planName: member.planName ?? asString(plan?.name),
    status: member.status ?? null,
    startDate: member.startDate ?? null,
    endDate: member.endDate ?? null,
  };
}

export function mapPortalSubscription(
  subscription: Subscription,
): PortalSubscription {
  return {
    id: subscription.id,
    name: subscription.name,
    sku: subscription.sku ?? null,
    productSlug: subscription.productSlug ?? null,
    quantity: subscription.quantity,
    frequency: subscription.frequency as SubscriptionFrequency,
    status: subscription.status,
    unitPrice: subscription.unitPrice ?? null,
    discountPercent: subscription.discountPercent ?? null,
    startedAt: subscription.startedAt ?? null,
    nextDeliveryAt: subscription.nextDeliveryAt ?? null,
    pausedAt: subscription.pausedAt ?? null,
    cancelledAt: subscription.cancelledAt ?? null,
  };
}

export function getOrderSubtotal(order: Order): number | null {
  const subtotal = (order.lineItems ?? []).reduce(
    (sum, item) => sum + (asNumber(item.total) ?? 0),
    0,
  );

  return subtotal > 0 ? subtotal : null;
}
