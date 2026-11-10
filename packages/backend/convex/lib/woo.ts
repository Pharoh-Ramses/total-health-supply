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
const VARIATION_FIELDS = "id,sku,name,price,regular_price,image";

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
  return {
    wooCommerceId: raw.id,
    sku: text(raw.sku),
    name: text(raw.name),
    price: price(raw.price),
    regularPrice: price(raw.regular_price),
    image: isRecord(raw.image) ? { sourceUrl: text(raw.image.src) } : null,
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
