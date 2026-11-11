import type { ProductListItem } from "@/lib/catalog/types";

export const SAVED_PRODUCTS_KEY = "ths.savedProducts.v1";

/** A product saved in this browser before the shopper has a client. */
export type BrowserSavedProduct = {
  skuId: string;
  slug: string;
  title: string;
  sku: string | null;
  imageUrl: string | null;
  savedAt: number;
};

export type SaveableProduct = Pick<ProductListItem, "_id" | "slug" | "title" | "sku" | "imageUrl">;

const EMPTY: BrowserSavedProduct[] = [];

function parseItem(value: unknown): BrowserSavedProduct | null {
  if (typeof value !== "object" || value === null) return null;
  const item = value as Record<string, unknown>;
  const nullableString = (field: unknown) => field === null || typeof field === "string";
  if (
    typeof item.skuId !== "string" ||
    item.skuId === "" ||
    typeof item.slug !== "string" ||
    typeof item.title !== "string" ||
    !nullableString(item.sku) ||
    !nullableString(item.imageUrl) ||
    typeof item.savedAt !== "number" ||
    !Number.isFinite(item.savedAt)
  ) {
    return null;
  }
  return {
    skuId: item.skuId,
    slug: item.slug,
    title: item.title,
    sku: item.sku as string | null,
    imageUrl: item.imageUrl as string | null,
    savedAt: item.savedAt,
  };
}

/** Reads the stored value. Anything malformed reads as nothing saved. */
export function parseSavedProducts(raw: string | null): BrowserSavedProduct[] {
  if (raw === null) return EMPTY;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!Array.isArray(value)) return EMPTY;
  const items = value.map(parseItem);
  return items.every((item): item is BrowserSavedProduct => item !== null) ? items : EMPTY;
}

/** Saves the product, or removes it when it is already saved. */
export function toggleSavedProduct(
  items: ReadonlyArray<BrowserSavedProduct>,
  product: SaveableProduct,
  now: number,
): BrowserSavedProduct[] {
  if (items.some((item) => item.skuId === product._id)) {
    return items.filter((item) => item.skuId !== product._id);
  }
  return [
    {
      skuId: product._id,
      slug: product.slug,
      title: product.title,
      sku: product.sku,
      imageUrl: product.imageUrl,
      savedAt: now,
    },
    ...items,
  ];
}

const listeners = new Set<() => void>();
// Private browsing can make localStorage throw. Saves then last for the tab.
let memoryRaw: string | null = null;
let storageBroken = false;
let cache: { raw: string | null; items: BrowserSavedProduct[] } = { raw: null, items: EMPTY };

function readRaw(): string | null {
  if (storageBroken) return memoryRaw;
  try {
    return window.localStorage.getItem(SAVED_PRODUCTS_KEY);
  } catch {
    storageBroken = true;
    return memoryRaw;
  }
}

function writeRaw(raw: string | null) {
  memoryRaw = raw;
  if (!storageBroken) {
    try {
      if (raw === null) window.localStorage.removeItem(SAVED_PRODUCTS_KEY);
      else window.localStorage.setItem(SAVED_PRODUCTS_KEY, raw);
    } catch {
      storageBroken = true;
    }
  }
  for (const listener of listeners) listener();
}

export function getBrowserSavedProducts(): BrowserSavedProduct[] {
  const raw = readRaw();
  if (raw !== cache.raw) cache = { raw, items: parseSavedProducts(raw) };
  return cache.items;
}

export function getServerBrowserSavedProducts(): BrowserSavedProduct[] {
  return EMPTY;
}

/** Subscribes to changes from this tab and, through the storage event, from other tabs. */
export function subscribeBrowserSavedProducts(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SAVED_PRODUCTS_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function toggleBrowserSavedProduct(product: SaveableProduct): void {
  const next = toggleSavedProduct(getBrowserSavedProducts(), product, Date.now());
  writeRaw(next.length === 0 ? null : JSON.stringify(next));
}

export function clearBrowserSavedProducts(): void {
  writeRaw(null);
}
