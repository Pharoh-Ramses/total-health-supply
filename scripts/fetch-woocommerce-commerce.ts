import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { config } from "dotenv";

import {
  fetchWooCustomers,
  fetchWooMembershipPlans,
  fetchWooMemberships,
  fetchWooOrders,
  getWooSiteUrl,
  WooCommerceApiError,
} from "../lib/woocommerce/client";
import type {
  WooCommerceCommerceExport,
  WooExportAddress,
  WooExportMember,
  WooExportMembershipPlan,
  WooExportMetaData,
  WooExportOrder,
  WooExportOrderCouponLine,
  WooExportOrderFeeLine,
  WooExportOrderLineItem,
  WooExportOrderRefund,
  WooExportOrderShippingLine,
  WooExportOrderTaxLine,
  WooExportPurchase,
  WooExportUser,
} from "../lib/woocommerce/commerce-export-types";
import type {
  WooAddress,
  WooCustomer,
  WooMembership,
  WooMembershipPlan,
  WooMetaData,
  WooOrder,
  WooOrderCouponLine,
  WooOrderFeeLine,
  WooOrderLineItem,
  WooOrderRefund,
  WooOrderShippingLine,
  WooOrderTaxLine,
} from "../lib/woocommerce/types";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const OUTPUT_PATH = path.join(
  process.cwd(),
  "data",
  "woocommerce-commerce-export.json",
);

type Options = {
  after?: string;
  before?: string;
  file: string;
  limitMembers?: number;
  limitOrders?: number;
  limitUsers?: number;
  membershipMembersPath: string;
  membershipPlansPath: string;
  orderStatus: string;
  skipMemberships: boolean;
  userRole: string;
};

function parsePositiveInteger(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseOptions(): Options {
  const options: Options = {
    after: process.env.WOO_ORDERS_AFTER,
    before: process.env.WOO_ORDERS_BEFORE,
    file: process.env.WOO_COMMERCE_EXPORT_PATH
      ? path.resolve(process.env.WOO_COMMERCE_EXPORT_PATH)
      : OUTPUT_PATH,
    limitMembers: parsePositiveInteger(process.env.WOO_FETCH_MEMBER_LIMIT),
    limitOrders: parsePositiveInteger(process.env.WOO_FETCH_ORDER_LIMIT),
    limitUsers: parsePositiveInteger(process.env.WOO_FETCH_USER_LIMIT),
    membershipMembersPath:
      process.env.WOO_MEMBERSHIP_MEMBERS_PATH ?? "memberships/members",
    membershipPlansPath:
      process.env.WOO_MEMBERSHIP_PLANS_PATH ?? "memberships/plans",
    orderStatus: process.env.WOO_ORDERS_STATUS ?? "any",
    skipMemberships: process.env.WOO_FETCH_SKIP_MEMBERSHIPS === "true",
    userRole: process.env.WOO_USER_ROLE ?? "all",
  };

  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--after") {
      options.after = args[++index];
    } else if (arg === "--before") {
      options.before = args[++index];
    } else if (arg === "--file") {
      options.file = path.resolve(args[++index] ?? options.file);
    } else if (arg === "--limit") {
      const limit = parsePositiveInteger(args[++index]);
      options.limitMembers = limit;
      options.limitOrders = limit;
      options.limitUsers = limit;
    } else if (arg === "--limit-members") {
      options.limitMembers = parsePositiveInteger(args[++index]);
    } else if (arg === "--limit-orders") {
      options.limitOrders = parsePositiveInteger(args[++index]);
    } else if (arg === "--limit-users") {
      options.limitUsers = parsePositiveInteger(args[++index]);
    } else if (arg === "--membership-members-path") {
      options.membershipMembersPath = args[++index] ?? options.membershipMembersPath;
    } else if (arg === "--membership-plans-path") {
      options.membershipPlansPath = args[++index] ?? options.membershipPlansPath;
    } else if (arg === "--order-status") {
      options.orderStatus = args[++index] ?? options.orderStatus;
    } else if (arg === "--user-role") {
      options.userRole = args[++index] ?? options.userRole;
    } else if (arg === "--skip-memberships") {
      options.skipMemberships = true;
    } else if (arg === "--include-memberships") {
      options.skipMemberships = false;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

function parseMoney(value: unknown): number | null {
  if (value == null || value === "") return null;

  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeDate(value: unknown): string | null | undefined {
  if (value == null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function mapMetaData(metaData: WooMetaData[] | undefined): WooExportMetaData[] {
  return (metaData ?? []).map((item) => ({
    key: item.key,
    value: item.value,
  }));
}

function mapAddress(address: WooAddress | undefined | null): WooExportAddress {
  return {
    firstName: normalizeString(address?.first_name),
    lastName: normalizeString(address?.last_name),
    company: normalizeString(address?.company),
    address1: normalizeString(address?.address_1),
    address2: normalizeString(address?.address_2),
    city: normalizeString(address?.city),
    state: normalizeString(address?.state),
    postcode: normalizeString(address?.postcode),
    country: normalizeString(address?.country),
    email: normalizeString(address?.email),
    phone: normalizeString(address?.phone),
  };
}

function displayNameForCustomer(customer: WooCustomer): string | undefined {
  return normalizeString(
    [customer.first_name, customer.last_name].filter(Boolean).join(" "),
  ) ?? normalizeString(customer.username) ?? normalizeString(customer.email);
}

function mapUser(customer: WooCustomer): WooExportUser {
  return {
    wooCommerceId: customer.id,
    email: customer.email,
    username: normalizeString(customer.username),
    firstName: normalizeString(customer.first_name),
    lastName: normalizeString(customer.last_name),
    displayName: displayNameForCustomer(customer),
    role: normalizeString(customer.role),
    dateCreated: normalizeDate(customer.date_created),
    dateModified: normalizeDate(customer.date_modified),
    isPayingCustomer: Boolean(customer.is_paying_customer),
    ordersCount: customer.orders_count,
    totalSpent: parseMoney(customer.total_spent),
    billing: mapAddress(customer.billing),
    shipping: mapAddress(customer.shipping),
    avatarUrl: normalizeString(customer.avatar_url),
    metaData: mapMetaData(customer.meta_data),
  };
}

function mapLineItem(item: WooOrderLineItem): WooExportOrderLineItem {
  return {
    wooCommerceLineItemId: item.id,
    name: item.name,
    sku: normalizeString(item.sku),
    productWooCommerceId: normalizeNumber(item.product_id),
    variationWooCommerceId: normalizeNumber(item.variation_id),
    quantity: item.quantity,
    subtotal: parseMoney(item.subtotal),
    subtotalTax: parseMoney(item.subtotal_tax),
    total: parseMoney(item.total),
    totalTax: parseMoney(item.total_tax),
    price: parseMoney(item.price),
    taxClass: normalizeString(item.tax_class),
    metaData: mapMetaData(item.meta_data),
  };
}

function mapTaxLine(line: WooOrderTaxLine): WooExportOrderTaxLine {
  return {
    wooCommerceId: line.id,
    rateCode: normalizeString(line.rate_code),
    rateWooCommerceId: normalizeNumber(line.rate_id) ?? undefined,
    label: normalizeString(line.label),
    compound: line.compound,
    taxTotal: parseMoney(line.tax_total),
    shippingTaxTotal: parseMoney(line.shipping_tax_total),
    metaData: mapMetaData(line.meta_data),
  };
}

function mapShippingLine(line: WooOrderShippingLine): WooExportOrderShippingLine {
  return {
    wooCommerceId: line.id,
    methodTitle: normalizeString(line.method_title),
    methodId: normalizeString(line.method_id),
    instanceId: normalizeString(line.instance_id),
    total: parseMoney(line.total),
    totalTax: parseMoney(line.total_tax),
    metaData: mapMetaData(line.meta_data),
  };
}

function mapFeeLine(line: WooOrderFeeLine): WooExportOrderFeeLine {
  return {
    wooCommerceId: line.id,
    name: normalizeString(line.name),
    taxClass: normalizeString(line.tax_class),
    taxStatus: normalizeString(line.tax_status),
    total: parseMoney(line.total),
    totalTax: parseMoney(line.total_tax),
    metaData: mapMetaData(line.meta_data),
  };
}

function mapCouponLine(line: WooOrderCouponLine): WooExportOrderCouponLine {
  return {
    wooCommerceId: line.id,
    code: normalizeString(line.code),
    discount: parseMoney(line.discount),
    discountTax: parseMoney(line.discount_tax),
    metaData: mapMetaData(line.meta_data),
  };
}

function mapRefund(refund: WooOrderRefund): WooExportOrderRefund {
  return {
    wooCommerceId: refund.id,
    reason: normalizeString(refund.reason),
    total: parseMoney(refund.total),
  };
}

function mapOrder(order: WooOrder): WooExportOrder {
  const billing = mapAddress(order.billing);

  return {
    wooCommerceId: order.id,
    orderNumber: normalizeString(order.number),
    orderKey: normalizeString(order.order_key),
    createdVia: normalizeString(order.created_via),
    status: order.status,
    currency: normalizeString(order.currency),
    version: normalizeString(order.version),
    pricesIncludeTax: Boolean(order.prices_include_tax),
    dateCreated: normalizeDate(order.date_created),
    dateModified: normalizeDate(order.date_modified),
    datePaid: normalizeDate(order.date_paid),
    dateCompleted: normalizeDate(order.date_completed),
    discountTotal: parseMoney(order.discount_total),
    discountTax: parseMoney(order.discount_tax),
    shippingTotal: parseMoney(order.shipping_total),
    shippingTax: parseMoney(order.shipping_tax),
    cartTax: parseMoney(order.cart_tax),
    total: parseMoney(order.total),
    totalTax: parseMoney(order.total_tax),
    customerWooCommerceId: normalizeNumber(order.customer_id),
    customerEmail: billing.email,
    customerIpAddress: normalizeString(order.customer_ip_address),
    customerUserAgent: normalizeString(order.customer_user_agent),
    customerNote: normalizeString(order.customer_note),
    paymentMethod: normalizeString(order.payment_method),
    paymentMethodTitle: normalizeString(order.payment_method_title),
    transactionId: normalizeString(order.transaction_id),
    billing,
    shipping: mapAddress(order.shipping),
    lineItems: (order.line_items ?? []).map(mapLineItem),
    taxLines: (order.tax_lines ?? []).map(mapTaxLine),
    shippingLines: (order.shipping_lines ?? []).map(mapShippingLine),
    feeLines: (order.fee_lines ?? []).map(mapFeeLine),
    couponLines: (order.coupon_lines ?? []).map(mapCouponLine),
    refunds: (order.refunds ?? []).map(mapRefund),
    metaData: mapMetaData(order.meta_data),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function recordString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = normalizeString(record[key]);
    if (value) return value;
  }

  return undefined;
}

function recordDate(record: Record<string, unknown>, keys: string[]): string | null | undefined {
  for (const key of keys) {
    if (key in record) return normalizeDate(record[key]);
  }

  return undefined;
}

function recordNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    if (key in record) return normalizeNumber(record[key]);
  }

  return null;
}

function mapMembershipPlan(plan: WooMembershipPlan): WooExportMembershipPlan {
  return {
    wooCommerceId: plan.id,
    name: normalizeString(plan.name) ?? `Plan ${plan.id}`,
    slug: normalizeString(plan.slug),
    status: normalizeString(plan.status),
    accessMethod: normalizeString(plan.access_method),
    metaData: mapMetaData(plan.meta_data),
    rawData: plan,
  };
}

function mapMember(member: WooMembership): WooExportMember {
  const record = member as Record<string, unknown>;
  const planRecord = isRecord(record.plan) ? record.plan : undefined;
  const customerWooCommerceId = recordNumber(record, ["customer_id", "customerId"]);
  const userWooCommerceId = recordNumber(record, ["user_id", "userId"]);

  return {
    wooCommerceId: member.id,
    customerWooCommerceId: customerWooCommerceId ?? userWooCommerceId,
    userWooCommerceId: userWooCommerceId ?? customerWooCommerceId,
    planWooCommerceId:
      recordNumber(record, ["plan_id", "planId"]) ??
      (planRecord ? recordNumber(planRecord, ["id"]) : null),
    planName:
      recordString(record, ["plan_name", "planName"]) ??
      (planRecord ? recordString(planRecord, ["name"]) : undefined),
    status: normalizeString(member.status),
    orderWooCommerceId: recordNumber(record, ["order_id", "orderId"]),
    productWooCommerceId: recordNumber(record, ["product_id", "productId"]),
    dateCreated: recordDate(record, ["date_created", "dateCreated"]),
    dateModified: recordDate(record, ["date_modified", "dateModified"]),
    startDate: recordDate(record, ["start_date", "startDate"]),
    endDate: recordDate(record, ["end_date", "endDate"]),
    pausedDate: recordDate(record, ["paused_date", "pausedDate"]),
    cancelledDate: recordDate(record, ["cancelled_date", "cancelledDate"]),
    metaData: mapMetaData(member.meta_data),
    rawData: member,
  };
}

function derivePurchases(orders: WooExportOrder[]): WooExportPurchase[] {
  return orders.flatMap((order) =>
    order.lineItems.map((lineItem) => ({
      purchaseKey: `${order.wooCommerceId}:${lineItem.wooCommerceLineItemId}`,
      orderWooCommerceId: order.wooCommerceId,
      orderNumber: order.orderNumber,
      lineItemWooCommerceId: lineItem.wooCommerceLineItemId,
      customerWooCommerceId: order.customerWooCommerceId,
      customerEmail: order.customerEmail,
      datePurchased: order.datePaid ?? order.dateCreated,
      orderStatus: order.status,
      productWooCommerceId: lineItem.productWooCommerceId,
      variationWooCommerceId: lineItem.variationWooCommerceId,
      name: lineItem.name,
      sku: lineItem.sku,
      quantity: lineItem.quantity,
      subtotal: lineItem.subtotal,
      total: lineItem.total,
      totalTax: lineItem.totalTax,
      price: lineItem.price,
    })),
  );
}

async function fetchMembershipData(options: Options): Promise<{
  members: WooExportMember[];
  membershipPlans: WooExportMembershipPlan[];
}> {
  if (options.skipMemberships) {
    console.log("Skipping membership fetch (WOO_FETCH_SKIP_MEMBERSHIPS=true).");
    return { members: [], membershipPlans: [] };
  }

  let membershipPlans: WooExportMembershipPlan[] = [];

  try {
    console.log("Fetching WooCommerce membership plans...");
    membershipPlans = (
      await fetchWooMembershipPlans(undefined, options.membershipPlansPath)
    ).map(mapMembershipPlan);
  } catch (error) {
    if (error instanceof WooCommerceApiError && error.status === 404) {
      console.warn(
        "Membership plan endpoint was not found; continuing with member fetch only.",
      );
    } else {
      throw error;
    }
  }

  try {
    console.log("Fetching WooCommerce members...");
    const members = (
      await fetchWooMemberships(options.limitMembers, options.membershipMembersPath)
    ).map(mapMember);

    return { members, membershipPlans };
  } catch (error) {
    if (error instanceof WooCommerceApiError && error.status === 404) {
      console.warn(
        "Membership member endpoint was not found. If a membership plugin is installed, set WOO_MEMBERSHIP_MEMBERS_PATH; otherwise use --skip-memberships.",
      );
      return { members: [], membershipPlans };
    }

    throw error;
  }
}

async function main() {
  const options = parseOptions();

  console.log("Fetching WooCommerce users/customers...");
  const users = (await fetchWooCustomers(options.limitUsers, options.userRole)).map(
    mapUser,
  );

  console.log("Fetching WooCommerce orders...");
  const orders = (
    await fetchWooOrders({
      after: options.after,
      before: options.before,
      limit: options.limitOrders,
      status: options.orderStatus,
    })
  ).map(mapOrder);

  const purchases = derivePurchases(orders);
  const { members, membershipPlans } = await fetchMembershipData(options);

  const exportData: WooCommerceCommerceExport = {
    exportedAt: new Date().toISOString(),
    siteUrl: getWooSiteUrl(),
    totals: {
      users: users.length,
      orders: orders.length,
      purchases: purchases.length,
      members: members.length,
      membershipPlans: membershipPlans.length,
    },
    users,
    orders,
    purchases,
    members,
    membershipPlans,
  };

  await mkdir(path.dirname(options.file), { recursive: true });
  await writeFile(options.file, `${JSON.stringify(exportData, null, 2)}\n`, "utf8");

  console.log(`Wrote export to ${options.file}`);
  console.log(
    `Summary: ${exportData.totals.users} users, ${exportData.totals.orders} orders, ${exportData.totals.purchases} purchases, ${exportData.totals.members} members.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
