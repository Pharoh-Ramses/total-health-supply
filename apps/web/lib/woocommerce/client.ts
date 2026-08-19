import type {
  WooCategory,
  WooCustomer,
  WooMembership,
  WooMembershipPlan,
  WooOrder,
  WooProduct,
  WooVariation,
} from "./types";

const DEFAULT_PER_PAGE = 100;

export class WooCommerceApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly path: string,
    readonly responseBody: string,
  ) {
    super(message);
    this.name = "WooCommerceApiError";
  }
}

function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

function getSiteUrl(): string {
  const raw =
    process.env.WOO_SITE_URL?.replace(/\/$/, "") ??
    "https://totalhealth.supply";
  return raw.replace(/\/wp-admin\/?$/, "");
}

function getAuthHeader(): string {
  const key = getRequiredEnv("WOO_API_KEY");
  const secret = getRequiredEnv("WOO_API_SECRET");
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

async function wooFetch<T>(
  path: string,
  params: Record<string, string | number> = {},
  attempt = 1,
): Promise<{ data: T; total: number | null }> {
  const url = new URL(`${getSiteUrl()}/wp-json/wc/v3/${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    headers: {
      Authorization: getAuthHeader(),
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    const body = await response.text();
    const retryable = response.status >= 500 || response.status === 429;

    if (retryable && attempt < 4) {
      const delayMs = attempt * 2000;
      console.warn(
        `  retrying ${path} after ${response.status} (attempt ${attempt + 1}/4)...`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return wooFetch<T>(path, params, attempt + 1);
    }

    throw new WooCommerceApiError(
      `WooCommerce API error ${response.status} for ${path}: ${body.slice(0, 300)}`,
      response.status,
      path,
      body,
    );
  }

  const totalHeader = response.headers.get("x-wp-total");
  const data = (await response.json()) as T;
  return {
    data,
    total: totalHeader ? Number(totalHeader) : null,
  };
}

async function fetchAllPages<T>(
  path: string,
  params: Record<string, string | number> = {},
  label = path,
  limit?: number,
): Promise<T[]> {
  const perPage = Number(params.per_page ?? DEFAULT_PER_PAGE);
  const results: T[] = [];
  let page = 1;
  let total: number | null = null;

  while (true) {
    const { data, total: reportedTotal } = await wooFetch<T[]>(path, {
      ...params,
      per_page: perPage,
      page,
    });

    if (reportedTotal != null) {
      total = reportedTotal;
    }

    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    results.push(...data);

    if (limit != null && results.length >= limit) {
      return results.slice(0, limit);
    }

    if (total != null) {
      console.log(`  ${label}: ${results.length}/${total}`);
    } else {
      console.log(`  ${label}: page ${page} (${results.length} items)`);
    }

    if (total != null && results.length >= total) {
      break;
    }

    if (data.length < perPage) {
      break;
    }

    page += 1;
  }

  return results;
}

export async function fetchWooCategories(): Promise<WooCategory[]> {
  return fetchAllPages<WooCategory>(
    "products/categories",
    { per_page: DEFAULT_PER_PAGE },
    "categories",
  );
}

export async function fetchWooProducts(limit?: number): Promise<WooProduct[]> {
  return fetchAllPages<WooProduct>(
    "products",
    { per_page: DEFAULT_PER_PAGE, status: "any" },
    "products",
    limit,
  );
}

export async function fetchWooCustomers(
  limit?: number,
  role = "all",
): Promise<WooCustomer[]> {
  return fetchAllPages<WooCustomer>(
    "customers",
    {
      per_page: DEFAULT_PER_PAGE,
      orderby: "registered_date",
      order: "asc",
      role,
    },
    "customers",
    limit,
  );
}

export async function fetchWooOrders(options: {
  after?: string;
  before?: string;
  limit?: number;
  status?: string;
} = {}): Promise<WooOrder[]> {
  const params: Record<string, string | number> = {
    per_page: DEFAULT_PER_PAGE,
    status: options.status ?? "any",
    orderby: "date",
    order: "asc",
  };

  if (options.after) params.after = options.after;
  if (options.before) params.before = options.before;

  return fetchAllPages<WooOrder>("orders", params, "orders", options.limit);
}

export async function fetchWooMembershipPlans(
  limit?: number,
  path = "memberships/plans",
): Promise<WooMembershipPlan[]> {
  return fetchAllPages<WooMembershipPlan>(
    path,
    { per_page: DEFAULT_PER_PAGE },
    "membership plans",
    limit,
  );
}

export async function fetchWooMemberships(
  limit?: number,
  path = "memberships/members",
): Promise<WooMembership[]> {
  return fetchAllPages<WooMembership>(
    path,
    { per_page: DEFAULT_PER_PAGE },
    "memberships",
    limit,
  );
}

export async function fetchWooVariations(
  productId: number,
): Promise<WooVariation[]> {
  return fetchAllPages<WooVariation>(
    `products/${productId}/variations`,
    { per_page: DEFAULT_PER_PAGE },
    `variations for product ${productId}`,
  );
}

export function extractBrands(products: WooProduct[]) {
  const brands = new Map<number, { id: number; name: string; slug: string }>();

  for (const product of products) {
    for (const brand of product.brands ?? []) {
      brands.set(brand.id, brand);
    }
  }

  return [...brands.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function getWooSiteUrl(): string {
  return getSiteUrl();
}
