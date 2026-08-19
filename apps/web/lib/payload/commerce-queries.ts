import type { Where } from "payload";

import type { Customer, Member, Order, Purchase, Subscription } from "@/payload-types";

import {
  aggregatePurchasePatterns,
  buildAccountInsights,
  type AccountInsights,
  type PurchasePattern,
} from "@/lib/commerce/purchase-patterns";
import { getPayloadClient } from "./client";
import {
  mapPortalMembership,
  mapPortalOrderDetail,
  mapPortalOrderSummary,
  mapPortalPurchase,
  mapPortalSubscription,
} from "./commerce-mappers";
import type {
  PortalMembership,
  PortalOrderDetail,
  PortalOrderSummary,
  PortalPurchase,
  PortalSubscription,
} from "./commerce-types";
import { getRelationId } from "./mappers";

const ORDER_LIST_DEPTH = 1;
const ORDER_DETAIL_DEPTH = 2;
const PURCHASE_DEPTH = 2;
const PATTERN_PURCHASE_LIMIT = 250;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function customerOrderWhere(customerId: string, email: string): Where {
  return {
    or: [
      { customer: { equals: customerId } },
      { customerEmail: { equals: email } },
    ],
  };
}

export async function getCustomerByEmail(
  email: string,
): Promise<Customer | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "customers",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { email: { equals: normalized } },
  });

  return (result.docs[0] as Customer | undefined) ?? null;
}

export async function getCustomerByClerkUserId(
  clerkUserId: string,
): Promise<Customer | null> {
  if (!clerkUserId) {
    return null;
  }

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "customers",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { clerkUserId: { equals: clerkUserId } },
  });

  return (result.docs[0] as Customer | undefined) ?? null;
}

export async function getOrdersForCustomer(
  customerId: string,
  email: string,
  options: { page?: number; limit?: number } = {},
): Promise<{ orders: PortalOrderSummary[]; total: number; page: number; totalPages: number }> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 10;
  const payload = await getPayloadClient();

  const result = await payload.find({
    collection: "orders",
    depth: ORDER_LIST_DEPTH,
    limit,
    overrideAccess: true,
    page,
    sort: "-dateCreated",
    where: customerOrderWhere(customerId, normalizeEmail(email)),
  });

  return {
    orders: (result.docs as Order[]).map(mapPortalOrderSummary),
    total: result.totalDocs,
    page: result.page ?? page,
    totalPages: result.totalPages,
  };
}

export async function getRecentOrdersForCustomer(
  customerId: string,
  email: string,
  limit = 5,
): Promise<PortalOrderSummary[]> {
  const { orders } = await getOrdersForCustomer(customerId, email, {
    limit,
    page: 1,
  });
  return orders;
}

export async function getOrderForCustomer(
  orderId: string,
  customerId: string,
  email: string,
): Promise<PortalOrderDetail | null> {
  const payload = await getPayloadClient();
  const order = await payload.findByID({
    collection: "orders",
    depth: ORDER_DETAIL_DEPTH,
    id: orderId,
    overrideAccess: true,
  });

  if (!order) {
    return null;
  }

  const orderCustomerId = getRelationId((order as Order).customer);
  const orderEmail = normalizeEmail((order as Order).customerEmail ?? "");
  const normalizedEmail = normalizeEmail(email);

  if (orderCustomerId !== customerId && orderEmail !== normalizedEmail) {
    return null;
  }

  return mapPortalOrderDetail(order as Order);
}

export async function getPurchasesForCustomer(
  customerId: string,
  email: string,
  options: { page?: number; limit?: number } = {},
): Promise<{ purchases: PortalPurchase[]; total: number; page: number; totalPages: number }> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 12;
  const payload = await getPayloadClient();
  const normalizedEmail = normalizeEmail(email);

  const result = await payload.find({
    collection: "purchases",
    depth: PURCHASE_DEPTH,
    limit,
    overrideAccess: true,
    page,
    sort: "-datePurchased",
    where: {
      or: [
        { customer: { equals: customerId } },
        { customerEmail: { equals: normalizedEmail } },
      ],
    },
  });

  return {
    purchases: (result.docs as Purchase[]).map(mapPortalPurchase),
    total: result.totalDocs,
    page: result.page ?? page,
    totalPages: result.totalPages,
  };
}

export async function getRecentPurchasesForCustomer(
  customerId: string,
  email: string,
  limit = 8,
): Promise<PortalPurchase[]> {
  const { purchases } = await getPurchasesForCustomer(customerId, email, {
    limit,
    page: 1,
  });
  return purchases;
}

export async function getMembershipsForCustomer(
  customerId: string,
): Promise<PortalMembership[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "members",
    depth: 1,
    limit: 20,
    overrideAccess: true,
    sort: "-startDate",
    where: { customer: { equals: customerId } },
  });

  return (result.docs as Member[]).map(mapPortalMembership);
}

export async function getSubscriptionsForCustomer(
  customerId: string,
  options?: { includeCancelled?: boolean; limit?: number; email?: string | null },
): Promise<PortalSubscription[]> {
  const payload = await getPayloadClient();
  const includeCancelled = options?.includeCancelled ?? false;
  const limit = options?.limit ?? 50;
  const email = options?.email ? normalizeEmail(options.email) : "";

  const ownerWhere: Where = email
    ? {
        or: [
          { customer: { equals: customerId } },
          { customerEmail: { equals: email } },
        ],
      }
    : { customer: { equals: customerId } };

  const result = await payload.find({
    collection: "subscriptions",
    depth: 0,
    limit,
    overrideAccess: true,
    sort: "-startedAt",
    where: includeCancelled
      ? ownerWhere
      : {
          and: [
            ownerWhere,
            { status: { not_equals: "cancelled" } },
          ],
        },
  });

  return (result.docs as Subscription[]).map(mapPortalSubscription);
}

export async function getSubscriptionForCustomer(
  subscriptionId: string,
  customerId: string,
): Promise<PortalSubscription | null> {
  const payload = await getPayloadClient();
  const subscription = await payload.findByID({
    collection: "subscriptions",
    depth: 0,
    id: subscriptionId,
    overrideAccess: true,
  });

  if (!subscription) {
    return null;
  }

  const ownerId = getRelationId((subscription as Subscription).customer);
  if (ownerId !== customerId) {
    return null;
  }

  return mapPortalSubscription(subscription as Subscription);
}

export async function getPurchaseForCustomer(
  purchaseId: string,
  customerId: string,
  email: string,
): Promise<PortalPurchase | null> {
  const payload = await getPayloadClient();
  const purchase = await payload.findByID({
    collection: "purchases",
    depth: PURCHASE_DEPTH,
    id: purchaseId,
    overrideAccess: true,
  });

  if (!purchase) {
    return null;
  }

  const purchaseCustomerId = getRelationId((purchase as Purchase).customer);
  const purchaseEmail = normalizeEmail((purchase as Purchase).customerEmail ?? "");
  const normalizedEmail = normalizeEmail(email);

  if (purchaseCustomerId !== customerId && purchaseEmail !== normalizedEmail) {
    return null;
  }

  return mapPortalPurchase(purchase as Purchase);
}

export async function getOrderDetailForReorder(
  orderId: string,
  customerId: string,
  email: string,
): Promise<PortalOrderDetail | null> {
  return getOrderForCustomer(orderId, customerId, email);
}

async function loadPurchasesForPatterns(
  customerId: string,
  email: string,
): Promise<PortalPurchase[]> {
  const payload = await getPayloadClient();
  const normalizedEmail = normalizeEmail(email);

  const result = await payload.find({
    collection: "purchases",
    depth: PURCHASE_DEPTH,
    limit: PATTERN_PURCHASE_LIMIT,
    overrideAccess: true,
    pagination: false,
    sort: "-datePurchased",
    where: {
      or: [
        { customer: { equals: customerId } },
        { customerEmail: { equals: normalizedEmail } },
      ],
    },
  });

  return (result.docs as Purchase[]).map(mapPortalPurchase);
}

/**
 * Aggregate purchase history into reorder patterns for the account portal.
 * Square sandbox and imported Woo purchases share the same customer query.
 */
export async function getPurchasePatternsForCustomer(
  customerId: string,
  email: string,
): Promise<PurchasePattern[]> {
  const purchases = await loadPurchasesForPatterns(customerId, email);
  return aggregatePurchasePatterns(purchases);
}

export async function getAccountInsightsForCustomer(
  customerId: string,
  email: string,
): Promise<AccountInsights> {
  const [purchases, orderStats] = await Promise.all([
    loadPurchasesForPatterns(customerId, email),
    getOrdersForCustomer(customerId, email, { page: 1, limit: 1 }),
  ]);

  return buildAccountInsights({
    purchases,
    orderCount: orderStats.total,
  });
}

/**
 * Deduplicated buy-again list ranked by frequency, then recency.
 */
export async function getBuyAgainPatternsForCustomer(
  customerId: string,
  email: string,
  options: { limit?: number } = {},
): Promise<PurchasePattern[]> {
  const limit = options.limit ?? 24;
  const patterns = await getPurchasePatternsForCustomer(customerId, email);
  return patterns.filter((pattern) => pattern.canReorder).slice(0, limit);
}
