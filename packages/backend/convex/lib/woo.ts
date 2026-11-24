import { v, type Infer } from "convex/values";

import type { WooExportProduct, WooExportVariation } from "../../scripts/woo-transform";

export const WOO_PAGE_SIZE = 100;
const REQUEST_TIMEOUT_MS = 30_000;
const RETRY_DELAYS_MS = [2_000, 6_000];
const PRODUCT_FIELDS = [
  "id",
  "sku",
  "name",
  "slug",
  "type",
  "status",
  "catalog_visibility",
  "price",
  "regular_price",
  "images",
  "categories",
  "brands",
  "description",
  "short_description",
  "variations",
].join(",");
const VARIATION_FIELDS = "id,sku,name,price,regular_price,image,attributes";
const ORDER_FIELDS = [
  "id",
  "number",
  "status",
  "currency",
  "date_created_gmt",
  "date_modified_gmt",
  "date_paid_gmt",
  "date_completed_gmt",
  "total",
  "discount_total",
  "shipping_total",
  "total_tax",
  "customer_id",
  "customer_note",
  "billing",
  "shipping",
  "payment_method_title",
  "refunds",
  "line_items",
].join(",");

export type WooConfig = { baseUrl: string; authorization: string };
export type WooStatus = "any" | "trash";

export function wooConfigFromEnv(env: { readonly [name: string]: string | undefined }): WooConfig | null {
  const store = env.WOO_STORE_URL?.trim().replace(/\/+$/, "");
  const key = env.WOO_CONSUMER_KEY?.trim();
  const secret = env.WOO_CONSUMER_SECRET?.trim();
  if (!store || !key || !secret) return null;
  return { baseUrl: `${store}/wp-json/wc/v3`, authorization: `Basic ${btoa(`${key}:${secret}`)}` };
}

export type ProductPage = { products: WooExportProduct[]; variationsOf: number[]; malformed: number; totalPages: number };

export async function fetchProductPage(
  config: WooConfig,
  input: { status: WooStatus; page: number; modifiedAfter: number | null },
): Promise<ProductPage> {
  const params = new URLSearchParams({
    per_page: String(WOO_PAGE_SIZE),
    page: String(input.page),
    orderby: "id",
    order: "asc",
    status: input.status,
    _fields: PRODUCT_FIELDS,
  });
  if (input.modifiedAfter !== null) {
    params.set("modified_after", new Date(input.modifiedAfter).toISOString().slice(0, 19));
    params.set("dates_are_gmt", "true");
  }
  const { body, headers } = await getJson(config, `/products?${params}`);
  if (!Array.isArray(body)) throw new Error("WooCommerce returned a product page that is not a list.");
  const totalPages = Number(headers.get("x-wp-totalpages") ?? "0");
  const products: WooExportProduct[] = [];
  const variationsOf: number[] = [];
  let malformed = 0;
  for (const raw of body) {
    const product = parseProduct(raw);
    if (product === null) {
      malformed += 1;
      continue;
    }
    products.push(product);
    if (product.productType === "variable" && isRecord(raw) && Array.isArray(raw.variations) && raw.variations.length > 0) {
      variationsOf.push(product.wooCommerceId);
    }
  }
  return { products, variationsOf, malformed, totalPages: Number.isSafeInteger(totalPages) ? totalPages : 0 };
}

const wooAddressV = v.object({
  firstName: v.string(),
  lastName: v.string(),
  company: v.optional(v.string()),
  address1: v.string(),
  address2: v.optional(v.string()),
  city: v.string(),
  state: v.string(),
  postcode: v.string(),
  country: v.string(),
  email: v.optional(v.string()),
  phone: v.optional(v.string()),
});

export const wooOrderV = v.object({
  wooCommerceId: v.number(),
  number: v.string(),
  status: v.string(),
  currency: v.string(),
  createdAt: v.number(),
  modifiedAt: v.number(),
  paidAt: v.union(v.number(), v.null()),
  completedAt: v.union(v.number(), v.null()),
  total: v.number(),
  discountTotal: v.number(),
  shippingTotal: v.number(),
  taxTotal: v.number(),
  refundTotal: v.number(),
  /** Zero for a guest checkout. */
  customerWooId: v.number(),
  email: v.string(),
  billing: wooAddressV,
  shipping: wooAddressV,
  paymentMethodTitle: v.union(v.string(), v.null()),
  customerNote: v.union(v.string(), v.null()),
  lines: v.array(
    v.object({
      productId: v.number(),
      variationId: v.number(),
      sku: v.string(),
      title: v.string(),
      quantity: v.number(),
      unitPrice: v.number(),
      lineTotal: v.number(),
    }),
  ),
});
export type WooOrder = Infer<typeof wooOrderV>;

export type OrderPage = { orders: WooOrder[]; malformed: number; totalPages: number };

export async function fetchOrderPage(
  config: WooConfig,
  input: { status: WooStatus; page: number; modifiedAfter: number | null },
): Promise<OrderPage> {
  const params = new URLSearchParams({
    per_page: String(WOO_PAGE_SIZE),
    page: String(input.page),
    orderby: "id",
    order: "asc",
    status: input.status,
    _fields: ORDER_FIELDS,
  });
  if (input.modifiedAfter !== null) {
    params.set("modified_after", new Date(input.modifiedAfter).toISOString().slice(0, 19));
    params.set("dates_are_gmt", "true");
  }
  const { body, headers } = await getJson(config, `/orders?${params}`);
  if (!Array.isArray(body)) throw new Error("WooCommerce returned an order page that is not a list.");
  const totalPages = Number(headers.get("x-wp-totalpages") ?? "0");
  const orders: WooOrder[] = [];
  let malformed = 0;
  for (const raw of body) {
    const order = parseOrder(raw);
    if (order === null) malformed += 1;
    else orders.push(order);
  }
  return { orders, malformed, totalPages: Number.isSafeInteger(totalPages) ? totalPages : 0 };
}

export async function fetchOrder(config: WooConfig, orderId: number): Promise<WooOrder | null> {
  const { body } = await getJson(config, `/orders/${orderId}?${new URLSearchParams({ _fields: ORDER_FIELDS })}`);
  return parseOrder(body);
}

export function parseOrder(raw: unknown): WooOrder | null {
  if (!isRecord(raw) || !isWooId(raw.id)) return null;
  const createdAt = gmt(raw.date_created_gmt);
  if (createdAt === null || !Array.isArray(raw.line_items)) return null;
  const billing = address(raw.billing);
  const refunds = Array.isArray(raw.refunds) ? raw.refunds.filter(isRecord) : [];
  return {
    wooCommerceId: raw.id,
    number: text(raw.number)?.trim() || String(raw.id),
    status: text(raw.status) ?? "unknown",
    currency: text(raw.currency) ?? "USD",
    createdAt,
    modifiedAt: gmt(raw.date_modified_gmt) ?? createdAt,
    paidAt: gmt(raw.date_paid_gmt),
    completedAt: gmt(raw.date_completed_gmt),
    total: money(raw.total),
    discountTotal: money(raw.discount_total),
    shippingTotal: money(raw.shipping_total),
    taxTotal: money(raw.total_tax),
    refundTotal: cents(refunds.reduce((sum, refund) => sum + Math.abs(signedMoney(refund.total)), 0)),
    customerWooId: isWooId(raw.customer_id) ? raw.customer_id : 0,
    email: (billing.email ?? "").trim().toLowerCase(),
    billing,
    shipping: address(raw.shipping),
    paymentMethodTitle: text(raw.payment_method_title)?.trim() || null,
    customerNote: text(raw.customer_note)?.trim() || null,
    lines: raw.line_items.filter(isRecord).map((line) => {
      const quantity = typeof line.quantity === "number" && Number.isFinite(line.quantity) ? line.quantity : 0;
      const lineTotal = money(line.total);
      return {
        productId: isWooId(line.product_id) ? line.product_id : 0,
        variationId: isWooId(line.variation_id) ? line.variation_id : 0,
        sku: (text(line.sku) ?? "").trim(),
        title: text(line.name) ?? "",
        quantity,
        unitPrice: cents(price(line.price) ?? (quantity > 0 ? lineTotal / quantity : 0)),
        lineTotal,
      };
    }),
  };
}

/** Woo sends GMT dates without a zone, and null when unset. */
function gmt(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const at = Date.parse(/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(raw) ? raw : `${raw}Z`);
  return Number.isFinite(at) ? at : null;
}

function signedMoney(raw: unknown): number {
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  return Number.isFinite(value) ? value : 0;
}

function money(raw: unknown): number {
  return cents(Math.max(0, signedMoney(raw)));
}

function cents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function address(raw: unknown): Infer<typeof wooAddressV> {
  const record = isRecord(raw) ? raw : {};
  const field = (name: string) => (text(record[name]) ?? "").trim();
  const optional = (name: string) => field(name) || undefined;
  return {
    firstName: field("first_name"),
    lastName: field("last_name"),
    company: optional("company"),
    address1: field("address_1"),
    address2: optional("address_2"),
    city: field("city"),
    state: field("state"),
    postcode: field("postcode"),
    country: field("country"),
    email: optional("email"),
    phone: optional("phone"),
  };
}

export async function fetchVariations(config: WooConfig, productId: number): Promise<WooExportVariation[]> {
  const variations: WooExportVariation[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const params = new URLSearchParams({ per_page: "100", page: String(page), _fields: VARIATION_FIELDS });
    const { body, headers } = await getJson(config, `/products/${productId}/variations?${params}`);
    if (!Array.isArray(body)) throw new Error(`WooCommerce returned variations for ${productId} that are not a list.`);
    for (const raw of body) {
      const variation = parseVariation(raw);
      if (variation) variations.push(variation);
    }
    if (page >= Number(headers.get("x-wp-totalpages") ?? "1")) break;
  }
  return variations;
}

async function getJson(config: WooConfig, path: string): Promise<{ body: unknown; headers: Headers }> {
  let lastError = "WooCommerce did not answer.";
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt - 1]));
    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}${path}`, {
        headers: { authorization: config.authorization, accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = `WooCommerce did not answer (${error instanceof Error ? error.name : "error"}).`;
      continue;
    }
    if (response.ok) return { body: await response.json(), headers: response.headers };
    lastError = `WooCommerce answered HTTP ${response.status}.`;
    if (response.status === 401 || response.status === 403) {
      throw new Error(`${lastError} Check WOO_CONSUMER_KEY and WOO_CONSUMER_SECRET.`);
    }
    if (response.status < 500 && response.status !== 429) throw new Error(lastError);
  }
  throw new Error(lastError);
}

export async function fetchProduct(config: WooConfig, productId: number): Promise<WooExportProduct | null> {
  const { body } = await getJson(config, `/products/${productId}?${new URLSearchParams({ _fields: PRODUCT_FIELDS })}`);
  return parseProduct(body);
}

/** WooCommerce signs each delivery with base64(HMAC-SHA256(raw body, webhook secret)). */
export async function wooSignatureMatches(secret: string, body: string, signature: string): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  return difference === 0;
}

export function parseProduct(raw: unknown): WooExportProduct | null {
  if (!isRecord(raw) || !isWooId(raw.id) || typeof raw.name !== "string") return null;
  return {
    wooCommerceId: raw.id,
    title: raw.name,
    slug: text(raw.slug) ?? "",
    sku: text(raw.sku),
    productType: text(raw.type),
    status: text(raw.status),
    catalogVisibility: text(raw.catalog_visibility),
    descriptionHtml: text(raw.description),
    shortDescriptionHtml: text(raw.short_description),
    images: Array.isArray(raw.images)
      ? raw.images.filter(isRecord).map((image) => ({ sourceUrl: text(image.src) }))
      : [],
    price: price(raw.price),
    regularPrice: price(raw.regular_price),
    categories: terms(raw.categories),
    brands: terms(raw.brands),
    variations: [],
  };
}

function parseVariation(raw: unknown): WooExportVariation | null {
  if (!isRecord(raw) || !isWooId(raw.id)) return null;
  const attributes = Array.isArray(raw.attributes)
    ? raw.attributes
        .filter(isRecord)
        .map((attr) => ({
          name: text(attr.name) ?? "",
          option: text(attr.option) ?? "",
        }))
        .filter((attr) => attr.option.trim() !== "")
    : undefined;
  return {
    wooCommerceId: raw.id,
    sku: text(raw.sku),
    name: text(raw.name),
    price: price(raw.price),
    regularPrice: price(raw.regular_price),
    image: isRecord(raw.image) ? { sourceUrl: text(raw.image.src) } : null,
    ...(attributes && attributes.length > 0 ? { attributes } : {}),
  };
}

function terms(raw: unknown): Array<{ wooCommerceId: number; title: string; slug: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter((term) => isWooId(term.id) && typeof term.name === "string")
    .map((term) => ({ wooCommerceId: term.id as number, title: term.name as string, slug: text(term.slug) ?? "" }));
}

/** Woo sends prices as strings, and an empty string when unset. */
function price(raw: unknown): number | null {
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function text(raw: unknown): string | null {
  return typeof raw === "string" ? raw : null;
}

function isWooId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
