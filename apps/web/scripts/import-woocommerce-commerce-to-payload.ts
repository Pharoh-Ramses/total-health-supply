import { readFile } from "node:fs/promises";
import path from "node:path";

import { config as loadEnv } from "dotenv";
import { getPayload, type Payload } from "payload";

import payloadConfig from "../payload.config";
import type {
  WooCommerceCommerceExport,
  WooExportAddress,
  WooExportMember,
  WooExportMembershipPlan,
  WooExportOrder,
  WooExportOrderCouponLine,
  WooExportOrderFeeLine,
  WooExportOrderRefund,
  WooExportOrderShippingLine,
  WooExportOrderTaxLine,
  WooExportPurchase,
  WooExportUser,
} from "../lib/woocommerce/commerce-export-types";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

const DEFAULT_EXPORT_PATH = path.join(
  process.cwd(),
  "data",
  "woocommerce-commerce-export.json",
);

type Step =
  | "all"
  | "users"
  | "orders"
  | "plans"
  | "members"
  | "purchases"
  | "customer-stats";

const CUSTOMER_STATS_ORDER_STATUSES = new Set(["completed", "processing"]);

type Options = {
  clear: boolean;
  dryRun: boolean;
  file: string;
  limit?: number;
  step: Step;
};

type CommerceCollectionSlug =
  | "customers"
  | "orders"
  | "membership-plans"
  | "members"
  | "purchases";

type CustomerIdMaps = {
  byEmail: Map<string, string>;
  byWooId: Map<number, string>;
};

type ProductIdMaps = {
  byWooId: Map<number, string>;
};

type QueryablePool = {
  query: (query: string, values?: unknown[]) => Promise<unknown>;
};

function parsePositiveInteger(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseOptions(): Options {
  const options: Options = {
    clear: false,
    dryRun: false,
    file: DEFAULT_EXPORT_PATH,
    step: "all",
  };

  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--clear") {
      options.clear = true;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--file") {
      options.file = path.resolve(args[++index] ?? options.file);
    } else if (arg === "--limit") {
      options.limit = parsePositiveInteger(args[++index]);
    } else if (arg === "--step") {
      const step = args[++index] as Step | undefined;
      if (
        step &&
        [
          "all",
          "users",
          "orders",
          "plans",
          "members",
          "purchases",
          "customer-stats",
        ].includes(step)
      ) {
        options.step = step;
      } else {
        throw new Error(
          "--step must be one of all, users, orders, plans, members, purchases, customer-stats",
        );
      }
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

async function readExport(
  file: string,
  limit?: number,
): Promise<WooCommerceCommerceExport> {
  const raw = await readFile(file, "utf8");
  const data = JSON.parse(raw) as WooCommerceCommerceExport;

  if (!limit) return data;

  const orders = data.orders.slice(0, limit);
  const orderIds = new Set(orders.map((order) => order.wooCommerceId));
  const purchases = data.purchases.filter((purchase) =>
    orderIds.has(purchase.orderWooCommerceId),
  );

  return {
    ...data,
    users: data.users.slice(0, limit),
    orders,
    purchases,
    members: data.members.slice(0, limit),
    membershipPlans: data.membershipPlans.slice(0, limit),
    totals: {
      users: Math.min(data.users.length, limit),
      orders: orders.length,
      purchases: purchases.length,
      members: Math.min(data.members.length, limit),
      membershipPlans: Math.min(data.membershipPlans.length, limit),
    },
  };
}

function shouldRun(step: Step, target: Exclude<Step, "all">): boolean {
  return step === "all" || step === target;
}

function shouldSyncCustomerStats(step: Step): boolean {
  return step === "all" || step === "orders" || step === "customer-stats";
}

function asDate(value: string | null | undefined): string | undefined {
  return value ?? undefined;
}

function getQueryablePool(payload: Payload): QueryablePool {
  const pool = (payload.db as { pool?: QueryablePool }).pool;

  if (!pool) {
    throw new Error("Customer stats sync requires the Postgres database pool.");
  }

  return pool;
}

function asRelationship(value: string | undefined): string | undefined {
  return value;
}

function normalizeEmail(value: string | undefined): string | undefined {
  const trimmed = value?.trim().toLowerCase();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function mapAddress(address: WooExportAddress): Record<string, unknown> {
  return {
    firstName: address.firstName,
    lastName: address.lastName,
    company: address.company,
    address1: address.address1,
    address2: address.address2,
    city: address.city,
    state: address.state,
    postcode: address.postcode,
    country: address.country,
    email: normalizeEmail(address.email),
    phone: address.phone,
  };
}

function mapTaxLine(line: WooExportOrderTaxLine): Record<string, unknown> {
  return {
    wooCommerceId: line.wooCommerceId,
    rateCode: line.rateCode,
    rateWooCommerceId: line.rateWooCommerceId,
    label: line.label,
    compound: line.compound,
    taxTotal: line.taxTotal,
    shippingTaxTotal: line.shippingTaxTotal,
    metaData: line.metaData,
  };
}

function mapShippingLine(line: WooExportOrderShippingLine): Record<string, unknown> {
  return {
    wooCommerceId: line.wooCommerceId,
    methodTitle: line.methodTitle,
    methodId: line.methodId,
    instanceId: line.instanceId,
    total: line.total,
    totalTax: line.totalTax,
    metaData: line.metaData,
  };
}

function mapFeeLine(line: WooExportOrderFeeLine): Record<string, unknown> {
  return {
    wooCommerceId: line.wooCommerceId,
    name: line.name,
    taxClass: line.taxClass,
    taxStatus: line.taxStatus,
    total: line.total,
    totalTax: line.totalTax,
    metaData: line.metaData,
  };
}

function mapCouponLine(line: WooExportOrderCouponLine): Record<string, unknown> {
  return {
    wooCommerceId: line.wooCommerceId,
    code: line.code,
    discount: line.discount,
    discountTax: line.discountTax,
    metaData: line.metaData,
  };
}

function mapRefund(refund: WooExportOrderRefund): Record<string, unknown> {
  return {
    wooCommerceId: refund.wooCommerceId,
    reason: refund.reason,
    total: refund.total,
  };
}

async function findByField(
  payload: Payload,
  collection: CommerceCollectionSlug,
  field: string,
  value: number | string,
): Promise<string | null> {
  const result = await payload.find({
    collection,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { [field]: { equals: value } },
  });

  const doc = result.docs[0] as { id?: number | string } | undefined;
  return doc?.id == null ? null : String(doc.id);
}

async function upsertByField(
  payload: Payload,
  collection: CommerceCollectionSlug,
  field: string,
  value: number | string,
  data: Record<string, unknown>,
  dryRun: boolean,
): Promise<string> {
  const existingId = await findByField(payload, collection, field, value);

  if (dryRun) {
    return existingId ?? `dry-run-${collection}-${value}`;
  }

  if (existingId) {
    const updated = await payload.update({
      collection,
      id: existingId,
      data,
      overrideAccess: true,
    });
    return String(updated.id);
  }

  const created = await payload.create({
    collection,
    data,
    overrideAccess: true,
  });
  return String(created.id);
}

async function clearCollection(
  payload: Payload,
  collection: CommerceCollectionSlug,
  dryRun: boolean,
): Promise<void> {
  console.log(`${dryRun ? "Would clear" : "Clearing"} ${collection}...`);

  if (dryRun) return;

  await payload.delete({
    collection,
    overrideAccess: true,
    where: { id: { exists: true } },
  });
}

async function getExistingCustomerMaps(payload: Payload): Promise<CustomerIdMaps> {
  const result = await payload.find({
    collection: "customers",
    depth: 0,
    limit: 100000,
    overrideAccess: true,
    pagination: false,
  });

  const byWooId = new Map<number, string>();
  const byEmail = new Map<string, string>();

  for (const doc of result.docs) {
    const record = doc as {
      id?: number | string;
      wooCommerceId?: number;
      email?: string;
    };
    if (record.id == null) continue;

    const id = String(record.id);
    if (typeof record.wooCommerceId === "number") byWooId.set(record.wooCommerceId, id);

    const email = normalizeEmail(record.email);
    if (email) byEmail.set(email, id);
  }

  return { byEmail, byWooId };
}

async function getExistingIdMapByNumberField(
  payload: Payload,
  collection: CommerceCollectionSlug,
  field = "wooCommerceId",
): Promise<Map<number, string>> {
  const result = await payload.find({
    collection,
    depth: 0,
    limit: 100000,
    overrideAccess: true,
    pagination: false,
  });

  return new Map(
    result.docs.flatMap((doc) => {
      const record = doc as Record<string, unknown> & { id?: number | string };
      const value = record[field];
      return record.id != null && typeof value === "number"
        ? [[value, String(record.id)] as const]
        : [];
    }),
  );
}

async function getProductIdMaps(payload: Payload): Promise<ProductIdMaps> {
  const result = await payload.find({
    collection: "products",
    depth: 0,
    limit: 100000,
    overrideAccess: true,
    pagination: false,
  });

  const byWooId = new Map<number, string>();

  for (const doc of result.docs) {
    const record = doc as {
      id?: number | string;
      mergedWooCommerceIds?: Array<{ value?: number }>;
      variations?: Array<{ wooCommerceId?: number }>;
      wooCommerceId?: number;
    };
    if (record.id == null) continue;

    const id = String(record.id);
    if (typeof record.wooCommerceId === "number") byWooId.set(record.wooCommerceId, id);

    for (const row of record.mergedWooCommerceIds ?? []) {
      if (typeof row.value === "number") byWooId.set(row.value, id);
    }

    for (const variation of record.variations ?? []) {
      if (typeof variation.wooCommerceId === "number") {
        byWooId.set(variation.wooCommerceId, id);
      }
    }
  }

  return { byWooId };
}

function findCustomerId(
  customers: CustomerIdMaps,
  wooCommerceId: number | null,
  email?: string,
): string | undefined {
  if (wooCommerceId != null) {
    const byWooId = customers.byWooId.get(wooCommerceId);
    if (byWooId) return byWooId;
  }

  const normalizedEmail = normalizeEmail(email);
  return normalizedEmail ? customers.byEmail.get(normalizedEmail) : undefined;
}

function findProductId(
  products: ProductIdMaps,
  productWooCommerceId: number | null,
  variationWooCommerceId?: number | null,
): string | undefined {
  if (productWooCommerceId != null) {
    const byProductId = products.byWooId.get(productWooCommerceId);
    if (byProductId) return byProductId;
  }

  if (variationWooCommerceId != null) {
    return products.byWooId.get(variationWooCommerceId);
  }

  return undefined;
}

async function importUsers(
  payload: Payload,
  users: WooExportUser[],
  dryRun: boolean,
): Promise<CustomerIdMaps> {
  const ids: CustomerIdMaps = { byEmail: new Map(), byWooId: new Map() };
  const importedAt = new Date().toISOString();

  for (const [index, user] of users.entries()) {
    const email = normalizeEmail(user.email);
    const id = await upsertByField(
      payload,
      "customers",
      "wooCommerceId",
      user.wooCommerceId,
      {
        wooCommerceId: user.wooCommerceId,
        email,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        displayName: user.displayName,
        role: user.role,
        dateCreated: asDate(user.dateCreated),
        dateModified: asDate(user.dateModified),
        isPayingCustomer: user.isPayingCustomer,
        ordersCount: user.ordersCount,
        totalSpent: user.totalSpent,
        billing: mapAddress(user.billing),
        shipping: mapAddress(user.shipping),
        avatarUrl: user.avatarUrl,
        metaData: user.metaData,
        importedAt,
        lastSyncedAt: importedAt,
      },
      dryRun,
    );

    ids.byWooId.set(user.wooCommerceId, id);
    if (email) ids.byEmail.set(email, id);

    if ((index + 1) % 100 === 0 || index + 1 === users.length) {
      console.log(`Users ${index + 1}/${users.length}`);
    }
  }

  return ids;
}

async function importMembershipPlans(
  payload: Payload,
  plans: WooExportMembershipPlan[],
  dryRun: boolean,
): Promise<Map<number, string>> {
  const idsByWooId = new Map<number, string>();
  const importedAt = new Date().toISOString();

  for (const [index, plan] of plans.entries()) {
    const id = await upsertByField(
      payload,
      "membership-plans",
      "wooCommerceId",
      plan.wooCommerceId,
      {
        wooCommerceId: plan.wooCommerceId,
        name: plan.name,
        slug: plan.slug,
        status: plan.status,
        accessMethod: plan.accessMethod,
        metaData: plan.metaData,
        rawData: plan.rawData,
        importedAt,
        lastSyncedAt: importedAt,
      },
      dryRun,
    );
    idsByWooId.set(plan.wooCommerceId, id);

    if ((index + 1) % 100 === 0 || index + 1 === plans.length) {
      console.log(`Membership plans ${index + 1}/${plans.length}`);
    }
  }

  return idsByWooId;
}

function mapLineItem(
  order: WooExportOrder,
  products: ProductIdMaps,
): Array<Record<string, unknown>> {
  return order.lineItems.map((lineItem) => ({
    wooCommerceLineItemId: lineItem.wooCommerceLineItemId,
    product: asRelationship(
      findProductId(
        products,
        lineItem.productWooCommerceId,
        lineItem.variationWooCommerceId,
      ),
    ),
    productWooCommerceId: lineItem.productWooCommerceId,
    variationWooCommerceId: lineItem.variationWooCommerceId,
    name: lineItem.name,
    sku: lineItem.sku,
    quantity: lineItem.quantity,
    subtotal: lineItem.subtotal,
    subtotalTax: lineItem.subtotalTax,
    total: lineItem.total,
    totalTax: lineItem.totalTax,
    price: lineItem.price,
    taxClass: lineItem.taxClass,
    metaData: lineItem.metaData,
  }));
}

async function importOrders(
  payload: Payload,
  orders: WooExportOrder[],
  customers: CustomerIdMaps,
  products: ProductIdMaps,
  dryRun: boolean,
): Promise<Map<number, string>> {
  const idsByWooId = new Map<number, string>();
  const importedAt = new Date().toISOString();

  for (const [index, order] of orders.entries()) {
    const id = await upsertByField(
      payload,
      "orders",
      "wooCommerceId",
      order.wooCommerceId,
      {
        wooCommerceId: order.wooCommerceId,
        orderNumber: order.orderNumber,
        orderKey: order.orderKey,
        createdVia: order.createdVia,
        status: order.status,
        currency: order.currency,
        version: order.version,
        pricesIncludeTax: order.pricesIncludeTax,
        customer: asRelationship(
          findCustomerId(customers, order.customerWooCommerceId, order.customerEmail),
        ),
        customerWooCommerceId: order.customerWooCommerceId,
        customerEmail: normalizeEmail(order.customerEmail),
        dateCreated: asDate(order.dateCreated),
        dateModified: asDate(order.dateModified),
        datePaid: asDate(order.datePaid),
        dateCompleted: asDate(order.dateCompleted),
        discountTotal: order.discountTotal,
        discountTax: order.discountTax,
        shippingTotal: order.shippingTotal,
        shippingTax: order.shippingTax,
        cartTax: order.cartTax,
        total: order.total,
        totalTax: order.totalTax,
        customerIpAddress: order.customerIpAddress,
        customerUserAgent: order.customerUserAgent,
        customerNote: order.customerNote,
        paymentMethod: order.paymentMethod,
        paymentMethodTitle: order.paymentMethodTitle,
        transactionId: order.transactionId,
        billing: mapAddress(order.billing),
        shipping: mapAddress(order.shipping),
        lineItems: mapLineItem(order, products),
        taxLines: order.taxLines.map(mapTaxLine),
        shippingLines: order.shippingLines.map(mapShippingLine),
        feeLines: order.feeLines.map(mapFeeLine),
        couponLines: order.couponLines.map(mapCouponLine),
        refunds: order.refunds.map(mapRefund),
        metaData: order.metaData,
        importedAt,
        lastSyncedAt: importedAt,
      },
      dryRun,
    );
    idsByWooId.set(order.wooCommerceId, id);

    if ((index + 1) % 100 === 0 || index + 1 === orders.length) {
      console.log(`Orders ${index + 1}/${orders.length}`);
    }
  }

  return idsByWooId;
}

async function importMembers(
  payload: Payload,
  members: WooExportMember[],
  customers: CustomerIdMaps,
  membershipPlanIdsByWooId: Map<number, string>,
  orderIdsByWooId: Map<number, string>,
  products: ProductIdMaps,
  dryRun: boolean,
): Promise<void> {
  const importedAt = new Date().toISOString();

  for (const [index, member] of members.entries()) {
    await upsertByField(
      payload,
      "members",
      "wooCommerceId",
      member.wooCommerceId,
      {
        wooCommerceId: member.wooCommerceId,
        customer: asRelationship(
          findCustomerId(customers, member.customerWooCommerceId, undefined),
        ),
        customerWooCommerceId: member.customerWooCommerceId,
        userWooCommerceId: member.userWooCommerceId,
        plan:
          member.planWooCommerceId == null
            ? undefined
            : membershipPlanIdsByWooId.get(member.planWooCommerceId),
        planWooCommerceId: member.planWooCommerceId,
        planName: member.planName,
        status: member.status,
        order:
          member.orderWooCommerceId == null
            ? undefined
            : orderIdsByWooId.get(member.orderWooCommerceId),
        orderWooCommerceId: member.orderWooCommerceId,
        product: asRelationship(
          findProductId(products, member.productWooCommerceId, undefined),
        ),
        productWooCommerceId: member.productWooCommerceId,
        dateCreated: asDate(member.dateCreated),
        dateModified: asDate(member.dateModified),
        startDate: asDate(member.startDate),
        endDate: asDate(member.endDate),
        pausedDate: asDate(member.pausedDate),
        cancelledDate: asDate(member.cancelledDate),
        metaData: member.metaData,
        rawData: member.rawData,
        importedAt,
        lastSyncedAt: importedAt,
      },
      dryRun,
    );

    if ((index + 1) % 100 === 0 || index + 1 === members.length) {
      console.log(`Members ${index + 1}/${members.length}`);
    }
  }
}

async function importPurchases(
  payload: Payload,
  purchases: WooExportPurchase[],
  customers: CustomerIdMaps,
  orderIdsByWooId: Map<number, string>,
  products: ProductIdMaps,
  dryRun: boolean,
): Promise<void> {
  const importedAt = new Date().toISOString();

  for (const [index, purchase] of purchases.entries()) {
    await upsertByField(
      payload,
      "purchases",
      "purchaseKey",
      purchase.purchaseKey,
      {
        purchaseKey: purchase.purchaseKey,
        order: orderIdsByWooId.get(purchase.orderWooCommerceId),
        orderWooCommerceId: purchase.orderWooCommerceId,
        orderNumber: purchase.orderNumber,
        lineItemWooCommerceId: purchase.lineItemWooCommerceId,
        customer: asRelationship(
          findCustomerId(
            customers,
            purchase.customerWooCommerceId,
            purchase.customerEmail,
          ),
        ),
        customerWooCommerceId: purchase.customerWooCommerceId,
        customerEmail: normalizeEmail(purchase.customerEmail),
        product: asRelationship(
          findProductId(
            products,
            purchase.productWooCommerceId,
            purchase.variationWooCommerceId,
          ),
        ),
        productWooCommerceId: purchase.productWooCommerceId,
        variationWooCommerceId: purchase.variationWooCommerceId,
        name: purchase.name,
        sku: purchase.sku,
        quantity: purchase.quantity,
        subtotal: purchase.subtotal,
        total: purchase.total,
        totalTax: purchase.totalTax,
        price: purchase.price,
        datePurchased: asDate(purchase.datePurchased),
        orderStatus: purchase.orderStatus,
        importedAt,
        lastSyncedAt: importedAt,
      },
      dryRun,
    );

    if ((index + 1) % 100 === 0 || index + 1 === purchases.length) {
      console.log(`Purchases ${index + 1}/${purchases.length}`);
    }
  }
}

type CustomerOrderStats = {
  ordersCount: number;
  totalSpent: number;
};

function getInitialCustomerOrderStats(): CustomerOrderStats {
  return { ordersCount: 0, totalSpent: 0 };
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function buildCustomerOrderStats(
  orders: WooExportOrder[],
  customers: CustomerIdMaps,
): Map<string, CustomerOrderStats> {
  const statsByCustomerId = new Map<string, CustomerOrderStats>();

  for (const order of orders) {
    if (!CUSTOMER_STATS_ORDER_STATUSES.has(order.status)) continue;

    const customerId = findCustomerId(
      customers,
      order.customerWooCommerceId,
      order.customerEmail,
    );
    if (!customerId) continue;

    const stats = statsByCustomerId.get(customerId) ?? getInitialCustomerOrderStats();
    stats.ordersCount += 1;
    stats.totalSpent = roundCurrency(stats.totalSpent + (order.total ?? 0));
    statsByCustomerId.set(customerId, stats);
  }

  return statsByCustomerId;
}

async function syncCustomerOrderStats(
  payload: Payload,
  orders: WooExportOrder[],
  customers: CustomerIdMaps,
  dryRun: boolean,
): Promise<void> {
  const statsByCustomerId = buildCustomerOrderStats(orders, customers);

  console.log(
    `${dryRun ? "Would reset" : "Resetting"} customer order stats to zero...`,
  );

  const statsEntries = Array.from(statsByCustomerId.entries());

  if (!dryRun) {
    const pool = getQueryablePool(payload);

    await pool.query(
      "UPDATE payload_customers SET orders_count = 0, total_spent = 0, updated_at = NOW()",
    );

    for (let index = 0; index < statsEntries.length; index += 500) {
      const batch = statsEntries.slice(index, index + 500);
      const values: unknown[] = [];
      const placeholders = batch.map(([customerId, stats], batchIndex) => {
        const offset = batchIndex * 3;
        values.push(customerId, stats.ordersCount, roundCurrency(stats.totalSpent));
        return `($${offset + 1}::text, $${offset + 2}::numeric, $${offset + 3}::numeric)`;
      });

      await pool.query(
        `WITH stats(id, orders_count, total_spent) AS (VALUES ${placeholders.join(", ")})
         UPDATE payload_customers AS customers
         SET orders_count = stats.orders_count,
             total_spent = stats.total_spent,
             updated_at = NOW()
         FROM stats
         WHERE customers.id::text = stats.id`,
        values,
      );

      console.log(
        `Synced customer stats ${Math.min(index + batch.length, statsEntries.length)}/${statsEntries.length}`,
      );
    }
  }

  console.log(
    `${dryRun ? "Would update" : "Updated"} order stats for ${statsEntries.length} customers with paid orders.`,
  );
}

async function main() {
  const options = parseOptions();
  const exportData = await readExport(options.file, options.limit);
  const payload = await getPayload({ config: payloadConfig });

  console.log(
    `Importing WooCommerce commerce export from ${options.file} (${exportData.orders.length} orders, ${exportData.users.length} users)`,
  );

  if (options.clear) {
    if (shouldRun(options.step, "purchases")) {
      await clearCollection(payload, "purchases", options.dryRun);
    }
    if (shouldRun(options.step, "members")) {
      await clearCollection(payload, "members", options.dryRun);
    }
    if (shouldRun(options.step, "orders")) {
      await clearCollection(payload, "orders", options.dryRun);
    }
    if (shouldRun(options.step, "plans") || shouldRun(options.step, "members")) {
      await clearCollection(payload, "membership-plans", options.dryRun);
    }
    if (shouldRun(options.step, "users")) {
      await clearCollection(payload, "customers", options.dryRun);
    }
  }

  const products = await getProductIdMaps(payload);

  let customers: CustomerIdMaps;
  if (shouldRun(options.step, "users")) {
    customers = await importUsers(payload, exportData.users, options.dryRun);
  } else {
    customers = await getExistingCustomerMaps(payload);
  }

  let membershipPlanIdsByWooId: Map<number, string>;
  if (shouldRun(options.step, "plans") || shouldRun(options.step, "members")) {
    membershipPlanIdsByWooId = await importMembershipPlans(
      payload,
      exportData.membershipPlans,
      options.dryRun,
    );
  } else {
    membershipPlanIdsByWooId = await getExistingIdMapByNumberField(
      payload,
      "membership-plans",
    );
  }

  let orderIdsByWooId: Map<number, string>;
  if (shouldRun(options.step, "orders")) {
    orderIdsByWooId = await importOrders(
      payload,
      exportData.orders,
      customers,
      products,
      options.dryRun,
    );
  } else {
    orderIdsByWooId = await getExistingIdMapByNumberField(payload, "orders");
  }

  if (shouldSyncCustomerStats(options.step)) {
    await syncCustomerOrderStats(
      payload,
      exportData.orders,
      customers,
      options.dryRun,
    );
  }

  if (shouldRun(options.step, "members")) {
    await importMembers(
      payload,
      exportData.members,
      customers,
      membershipPlanIdsByWooId,
      orderIdsByWooId,
      products,
      options.dryRun,
    );
  }

  if (shouldRun(options.step, "purchases")) {
    await importPurchases(
      payload,
      exportData.purchases,
      customers,
      orderIdsByWooId,
      products,
      options.dryRun,
    );
  }

  await payload.destroy();
  console.log(options.dryRun ? "Dry run complete." : "Commerce import complete.");
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
