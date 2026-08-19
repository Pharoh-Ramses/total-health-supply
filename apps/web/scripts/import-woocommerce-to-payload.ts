import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { config as loadEnv } from "dotenv";
import type { Payload } from "payload";

import payloadConfig from "../payload.config";
import { getPayload } from "payload";
import {
  consolidateProducts,
  type ConsolidatedProduct,
} from "../lib/woocommerce/consolidate-products";
import type {
  WooCommerceExport,
  WooExportBrand,
  WooExportCategory,
  WooExportImage,
  WooExportProduct,
  WooExportVariation,
} from "../lib/woocommerce/export-types";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

type Step = "all" | "categories" | "brands" | "products";

type Options = {
  clear: boolean;
  dryRun: boolean;
  file: string;
  limit?: number;
  resetState: boolean;
  resume: boolean;
  stateFile?: string;
  step: Step;
};

type CollectionSlug = "brands" | "media" | "product-categories" | "products";

type MediaIdByImageKey = Map<string, string>;

type ImportState = {
  version: 1;
  exportKey: string;
  exportFile: string;
  exportedAt: string;
  siteUrl: string;
  totals: WooCommerceExport["totals"];
  updatedAt: string;
  images: Record<string, string>;
  products: Record<string, string>;
};

type ImportStateManager = {
  enabled: boolean;
  file: string;
  hydrateExistingImages: boolean;
  hydrateExistingProducts: boolean;
  state: ImportState;
  unsavedChanges: number;
};

const DEFAULT_EXPORT_PATH = path.join(
  process.cwd(),
  "data",
  "woocommerce-export.json",
);
const DEFAULT_STATE_DIR = path.join(
  process.cwd(),
  "data",
  ".woocommerce-import-state",
);

function parseOptions(): Options {
  const options: Options = {
    clear: false,
    dryRun: false,
    file: DEFAULT_EXPORT_PATH,
    resetState: false,
    resume: true,
    step: "all",
  };

  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--clear") {
      options.clear = true;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--no-resume") {
      options.resume = false;
    } else if (arg === "--reset-state") {
      options.resetState = true;
    } else if (arg === "--state-file") {
      options.stateFile = path.resolve(args[++index] ?? "");
    } else if (arg === "--file") {
      options.file = path.resolve(args[++index] ?? options.file);
    } else if (arg === "--limit") {
      const limit = Number.parseInt(args[++index] ?? "", 10);
      if (Number.isFinite(limit) && limit > 0) options.limit = limit;
    } else if (arg === "--step") {
      const step = args[++index] as Step | undefined;
      if (step && ["all", "categories", "brands", "products"].includes(step)) {
        options.step = step;
      } else {
        throw new Error("--step must be one of all, categories, brands, products");
      }
    }
  }

  return options;
}

async function readExport(file: string, limit?: number): Promise<WooCommerceExport> {
  const raw = await readFile(file, "utf8");
  const data = JSON.parse(raw) as WooCommerceExport;

  if (limit && limit > 0) {
    return {
      ...data,
      products: data.products.slice(0, limit),
      totals: {
        ...data.totals,
        products: Math.min(data.products.length, limit),
      },
    };
  }

  return data;
}

function createExportKey(exportData: WooCommerceExport, file: string): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        exportedAt: exportData.exportedAt,
        file: path.resolve(file),
        siteUrl: exportData.siteUrl,
        totals: exportData.totals,
      }),
    )
    .digest("hex")
    .slice(0, 16);
}

function createEmptyImportState(
  exportData: WooCommerceExport,
  file: string,
  exportKey: string,
): ImportState {
  return {
    version: 1,
    exportKey,
    exportFile: path.resolve(file),
    exportedAt: exportData.exportedAt,
    siteUrl: exportData.siteUrl,
    totals: exportData.totals,
    updatedAt: new Date().toISOString(),
    images: {},
    products: {},
  };
}

function getStateFile(options: Options, exportKey: string): string {
  return (
    options.stateFile ?? path.join(DEFAULT_STATE_DIR, `${exportKey}.json`)
  );
}

function normalizeLoadedState(
  value: Partial<ImportState>,
  fallback: ImportState,
): ImportState {
  const images =
    value.images && typeof value.images === "object" && !Array.isArray(value.images)
      ? value.images
      : {};
  const products =
    value.products &&
    typeof value.products === "object" &&
    !Array.isArray(value.products)
      ? value.products
      : {};

  return {
    ...fallback,
    ...value,
    version: 1,
    images,
    products,
  };
}

async function loadImportState(
  options: Options,
  exportData: WooCommerceExport,
): Promise<ImportStateManager> {
  const exportKey = createExportKey(exportData, options.file);
  const file = getStateFile(options, exportKey);
  const emptyState = createEmptyImportState(exportData, options.file, exportKey);

  const disabledState: ImportStateManager = {
    enabled: false,
    file,
    hydrateExistingImages: false,
    hydrateExistingProducts: false,
    state: emptyState,
    unsavedChanges: 0,
  };

  if (!options.resume || options.dryRun) {
    console.log("Resume state disabled.");
    return disabledState;
  }

  if (options.clear || options.resetState) {
    await rm(file, { force: true });
    console.log(`Starting with fresh resume state: ${file}`);
    return {
      ...disabledState,
      enabled: true,
    };
  }

  try {
    const raw = await readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<ImportState>;

    if (parsed.version === 1 && parsed.exportKey === exportKey) {
      const state = normalizeLoadedState(parsed, emptyState);
      console.log(
        `Loaded resume state: ${file} (${Object.keys(state.images).length} images, ${Object.keys(state.products).length} products)`,
      );
      return {
        enabled: true,
        file,
        hydrateExistingImages: true,
        hydrateExistingProducts: true,
        state,
        unsavedChanges: 0,
      };
    }

    console.warn(`Ignoring stale resume state for a different export: ${file}`);
  } catch (error) {
    const code =
      typeof error === "object" && error != null && "code" in error
        ? (error as { code?: string }).code
        : undefined;

    if (code !== "ENOENT") {
      console.warn(`Could not read resume state, starting fresh: ${file}`, error);
    }
  }

  console.log(`No resume state found; starting resumable import: ${file}`);
  return {
    enabled: true,
    file,
    hydrateExistingImages: true,
    hydrateExistingProducts: true,
    state: emptyState,
    unsavedChanges: 0,
  };
}

async function saveImportState(
  manager: ImportStateManager,
  force = false,
): Promise<void> {
  if (!manager.enabled) return;
  if (!force && manager.unsavedChanges === 0) return;

  manager.state.updatedAt = new Date().toISOString();
  await mkdir(path.dirname(manager.file), { recursive: true });

  const tempFile = `${manager.file}.${process.pid}.tmp`;
  await writeFile(tempFile, `${JSON.stringify(manager.state, null, 2)}\n`, "utf8");
  await rename(tempFile, manager.file);
  manager.unsavedChanges = 0;
}

async function markImageImported(
  manager: ImportStateManager,
  key: string,
  id: string,
): Promise<void> {
  if (!manager.enabled || manager.state.images[key] === id) return;

  manager.state.images[key] = id;
  manager.unsavedChanges += 1;

  if (manager.unsavedChanges >= 25) {
    await saveImportState(manager);
  }
}

async function markProductImported(
  manager: ImportStateManager,
  wooCommerceId: number,
  id: string,
): Promise<void> {
  if (!manager.enabled) return;

  const key = String(wooCommerceId);
  if (manager.state.products[key] === id) return;

  manager.state.products[key] = id;
  manager.unsavedChanges += 1;

  if (manager.unsavedChanges >= 100) {
    await saveImportState(manager);
  }
}

function toRows<T>(values: T[] | undefined): Array<{ value: T }> {
  return (values ?? []).map((value) => ({ value }));
}

function imageKey(image: WooExportImage): string {
  return image.wooCommerceId > 0
    ? `woo:${image.wooCommerceId}`
    : `url:${image.sourceUrl}`;
}

function mapImage(
  image: WooExportImage | null | undefined,
  mediaIdsByImageKey: MediaIdByImageKey,
) {
  if (!image) return undefined;

  return {
    wooCommerceId: image.wooCommerceId,
    image: mediaIdsByImageKey.get(imageKey(image)),
    sourceUrl: image.sourceUrl,
    alt: image.alt,
    name: image.name,
  };
}

function mapVariation(
  variation: WooExportVariation,
  mediaIdsByImageKey: MediaIdByImageKey,
) {
  return {
    wooCommerceId: variation.wooCommerceId,
    sku: variation.sku,
    name: variation.name,
    descriptionHtml: variation.descriptionHtml,
    attributes: variation.attributes.map((attribute) => ({
      name: attribute.name,
      option: attribute.option,
    })),
    price: variation.price,
    regularPrice: variation.regularPrice,
    salePrice: variation.salePrice,
    onSale: variation.onSale,
    stockStatus: variation.stockStatus,
    manageStock: variation.manageStock,
    stockQuantity: variation.stockQuantity,
    image: mapImage(variation.image, mediaIdsByImageKey),
    legacyPermalink: variation.legacyPermalink,
  };
}

function normalizeSlug(value: string | undefined, fallback: string): string {
  const normalized = (value || fallback)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 180);

  return normalized || fallback;
}

function mapProduct(
  product: ConsolidatedProduct,
  categoryIdsByWooId: Map<number, string>,
  brandIdsByWooId: Map<number, string>,
  importedAt: string,
  mediaIdsByImageKey: MediaIdByImageKey,
) {
  return {
    wooCommerceId: product.wooCommerceId,
    title: product.title,
    slug: normalizeSlug(product.slug, `product-${product.wooCommerceId}`),
    sku: product.sku,
    productType: product.productType,
    status: product.status,
    featured: product.featured,
    catalogVisibility: product.catalogVisibility,
    shortDescriptionHtml: product.shortDescriptionHtml,
    descriptionHtml: product.descriptionHtml,
    images: product.images
      .map((image) => mapImage(image, mediaIdsByImageKey))
      .filter(Boolean),
    price: product.price,
    regularPrice: product.regularPrice,
    salePrice: product.salePrice,
    onSale: product.onSale,
    variations: product.variations.map((variation) =>
      mapVariation(variation, mediaIdsByImageKey),
    ),
    attributes: product.attributes.map((attribute) => ({
      name: attribute.name,
      slug: attribute.slug,
      visible: attribute.visible,
      usedForVariations: attribute.usedForVariations,
      options: toRows(attribute.options),
    })),
    stockStatus: product.stockStatus,
    manageStock: product.manageStock,
    stockQuantity: product.stockQuantity,
    weight: product.weight,
    dimensions: product.dimensions,
    categories: product.categories
      .map((category) => categoryIdsByWooId.get(category.wooCommerceId))
      .filter(Boolean),
    brand: product.brands[0]
      ? brandIdsByWooId.get(product.brands[0].wooCommerceId)
      : undefined,
    tags: toRows(product.tags),
    customerSpecificPricing: product.customerSpecificPricing,
    legacyPermalink: product.legacyPermalink,
    seo: product.seo,
    importedAt,
    lastSyncedAt: importedAt,
    mergedWooCommerceIds: toRows(product.mergedWooCommerceIds),
  };
}

async function findByWooCommerceId(
  payload: Payload,
  collection: CollectionSlug,
  wooCommerceId: number,
): Promise<string | null> {
  const result = await payload.find({
    collection,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { wooCommerceId: { equals: wooCommerceId } },
  });
  const doc = result.docs[0] as { id?: number | string } | undefined;
  return doc?.id == null ? null : String(doc.id);
}

async function upsertByWooCommerceId(
  payload: Payload,
  collection: CollectionSlug,
  wooCommerceId: number,
  data: Record<string, unknown>,
  dryRun: boolean,
): Promise<string> {
  const existingId = await findByWooCommerceId(payload, collection, wooCommerceId);

  if (dryRun) {
    return existingId ?? `dry-run-${collection}-${wooCommerceId}`;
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
  collection: CollectionSlug,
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

function shouldRun(step: Step, target: Exclude<Step, "all">): boolean {
  return step === "all" || step === target;
}

async function importCategories(
  payload: Payload,
  categories: WooExportCategory[],
  dryRun: boolean,
): Promise<Map<number, string>> {
  const idsByWooId = new Map<number, string>();

  for (const [index, category] of categories.entries()) {
    const id = await upsertByWooCommerceId(
      payload,
      "product-categories",
      category.wooCommerceId,
      {
        wooCommerceId: category.wooCommerceId,
        title: category.title,
        slug: category.slug,
        description: category.description,
      },
      dryRun,
    );
    idsByWooId.set(category.wooCommerceId, id);

    if ((index + 1) % 100 === 0 || index + 1 === categories.length) {
      console.log(`Categories ${index + 1}/${categories.length}`);
    }
  }

  for (const category of categories) {
    if (!category.parentWooCommerceId) continue;

    const id = idsByWooId.get(category.wooCommerceId);
    const parent = idsByWooId.get(category.parentWooCommerceId);
    if (!id || !parent || dryRun) continue;

    await payload.update({
      collection: "product-categories",
      id,
      data: { parent },
      overrideAccess: true,
    });
  }

  return idsByWooId;
}

async function importBrands(
  payload: Payload,
  brands: WooExportBrand[],
  dryRun: boolean,
): Promise<Map<number, string>> {
  const idsByWooId = new Map<number, string>();

  for (const [index, brand] of brands.entries()) {
    const id = await upsertByWooCommerceId(
      payload,
      "brands",
      brand.wooCommerceId,
      {
        wooCommerceId: brand.wooCommerceId,
        title: brand.title,
        slug: brand.slug,
      },
      dryRun,
    );
    idsByWooId.set(brand.wooCommerceId, id);

    if ((index + 1) % 100 === 0 || index + 1 === brands.length) {
      console.log(`Brands ${index + 1}/${brands.length}`);
    }
  }

  return idsByWooId;
}

async function getExistingIdMap(
  payload: Payload,
  collection: "brands" | "product-categories",
): Promise<Map<number, string>> {
  const result = await payload.find({
    collection,
    depth: 0,
    limit: 10000,
    overrideAccess: true,
    pagination: false,
  });

  return new Map(
    result.docs.flatMap((doc) => {
      const record = doc as { id?: number | string; wooCommerceId?: number };
      return record.id != null && record.wooCommerceId != null
        ? [[record.wooCommerceId, String(record.id)] as const]
        : [];
    }),
  );
}

function getImageFilename(image: WooExportImage, contentType?: string | null): string {
  const fromUrl = path.basename(new URL(image.sourceUrl).pathname);
  const base = image.name || fromUrl || `woocommerce-image-${image.wooCommerceId}`;
  const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  const ext = path.extname(safeBase);

  if (ext) return safeBase;
  if (contentType === "image/png") return `${safeBase}.png`;
  if (contentType === "image/gif") return `${safeBase}.gif`;
  if (contentType === "image/webp") return `${safeBase}.webp`;
  return `${safeBase}.jpg`;
}

async function findExistingMediaId(
  payload: Payload,
  image: WooExportImage,
): Promise<string | null> {
  const where =
    image.wooCommerceId > 0
      ? { wooCommerceId: { equals: image.wooCommerceId } }
      : { sourceUrl: { equals: image.sourceUrl } };

  const result = await payload.find({
    collection: "media",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where,
  });

  const doc = result.docs[0] as { id?: number | string } | undefined;
  return doc?.id == null ? null : String(doc.id);
}

async function getExistingMediaIdsByImageKey(
  payload: Payload,
): Promise<MediaIdByImageKey> {
  const result = await payload.find({
    collection: "media",
    depth: 0,
    limit: 100000,
    overrideAccess: true,
    pagination: false,
  });

  const idsByImageKey = new Map<string, string>();

  for (const doc of result.docs) {
    const record = doc as {
      id?: number | string;
      sourceUrl?: string;
      wooCommerceId?: number;
    };

    if (record.id == null) continue;

    const id = String(record.id);
    if (typeof record.wooCommerceId === "number" && record.wooCommerceId > 0) {
      idsByImageKey.set(`woo:${record.wooCommerceId}`, id);
    }
    if (typeof record.sourceUrl === "string" && record.sourceUrl.length > 0) {
      idsByImageKey.set(`url:${record.sourceUrl}`, id);
    }
  }

  return idsByImageKey;
}

async function hydrateImageStateFromPayload(
  payload: Payload,
  images: WooExportImage[],
  stateManager: ImportStateManager,
): Promise<void> {
  if (!stateManager.enabled || !stateManager.hydrateExistingImages) return;

  const missingStateImages = images.filter(
    (image) => !stateManager.state.images[imageKey(image)],
  );
  if (missingStateImages.length === 0) return;

  console.log(
    `Checking Payload media for ${missingStateImages.length} images not in resume state...`,
  );

  const existingIdsByImageKey = await getExistingMediaIdsByImageKey(payload);
  let hydrated = 0;

  for (const image of missingStateImages) {
    const key = imageKey(image);
    const id = existingIdsByImageKey.get(key) ?? existingIdsByImageKey.get(`url:${image.sourceUrl}`);

    if (id) {
      stateManager.state.images[key] = id;
      hydrated += 1;
    }
  }

  if (hydrated > 0) {
    stateManager.unsavedChanges += hydrated;
    await saveImportState(stateManager, true);
    console.log(`Hydrated ${hydrated} images from existing Payload media.`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function imageRowHasMedia(value: Record<string, unknown>): boolean {
  const media = value.image;
  return (
    typeof media === "string" ||
    typeof media === "number" ||
    (isRecord(media) && media.id != null)
  );
}

function imageRowHasImportSource(value: Record<string, unknown>): boolean {
  return (
    (typeof value.sourceUrl === "string" && value.sourceUrl.length > 0) ||
    (typeof value.wooCommerceId === "number" && value.wooCommerceId > 0)
  );
}

function existingProductHasMissingMedia(doc: unknown): boolean {
  if (!isRecord(doc)) return false;

  const images = Array.isArray(doc.images) ? doc.images : [];
  for (const image of images) {
    if (isRecord(image) && imageRowHasImportSource(image) && !imageRowHasMedia(image)) {
      return true;
    }
  }

  const variations = Array.isArray(doc.variations) ? doc.variations : [];
  for (const variation of variations) {
    if (!isRecord(variation) || !isRecord(variation.image)) continue;

    if (
      imageRowHasImportSource(variation.image) &&
      !imageRowHasMedia(variation.image)
    ) {
      return true;
    }
  }

  return false;
}

async function getExistingProductIdsByWooId(
  payload: Payload,
): Promise<Map<number, string>> {
  const result = await payload.find({
    collection: "products",
    depth: 0,
    limit: 100000,
    overrideAccess: true,
    pagination: false,
  });

  return new Map(
    result.docs.flatMap((doc) => {
      const record = doc as { id?: number | string; wooCommerceId?: number };
      return record.id != null &&
        record.wooCommerceId != null &&
        !existingProductHasMissingMedia(doc)
        ? [[record.wooCommerceId, String(record.id)] as const]
        : [];
    }),
  );
}

async function hydrateProductStateFromPayload(
  payload: Payload,
  products: ConsolidatedProduct[],
  stateManager: ImportStateManager,
): Promise<void> {
  if (!stateManager.enabled || !stateManager.hydrateExistingProducts) return;

  const missingStateProducts = products.filter(
    (product) => !stateManager.state.products[String(product.wooCommerceId)],
  );
  if (missingStateProducts.length === 0) return;

  console.log(
    `Checking Payload products for ${missingStateProducts.length} products not in resume state...`,
  );

  const existingIdsByWooId = await getExistingProductIdsByWooId(payload);
  let hydrated = 0;

  for (const product of missingStateProducts) {
    const id = existingIdsByWooId.get(product.wooCommerceId);
    if (id) {
      stateManager.state.products[String(product.wooCommerceId)] = id;
      hydrated += 1;
    }
  }

  if (hydrated > 0) {
    stateManager.unsavedChanges += hydrated;
    await saveImportState(stateManager, true);
    console.log(`Hydrated ${hydrated} products from existing Payload products.`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetries(url: string, retries = 3): Promise<Response | null> {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status < 500) return response;
      console.warn(`Image download failed (${response.status}), attempt ${attempt}/${retries}: ${url}`);
    } catch (error) {
      console.warn(`Image download error, attempt ${attempt}/${retries}: ${url}`, error);
    }

    if (attempt < retries) {
      await sleep(1000 * attempt);
    }
  }

  return null;
}

async function uploadWooImage(
  payload: Payload,
  image: WooExportImage,
  dryRun: boolean,
): Promise<string | undefined> {
  const existingId = await findExistingMediaId(payload, image);
  if (existingId) return existingId;

  if (dryRun) return `dry-run-media-${image.wooCommerceId || image.sourceUrl}`;

  const response = await fetchWithRetries(image.sourceUrl);
  if (!response) {
    console.warn(`Skipping image after repeated download failures: ${image.sourceUrl}`);
    return undefined;
  }

  if (!response.ok) {
    console.warn(`Image download failed (${response.status}): ${image.sourceUrl}`);
    return undefined;
  }

  const contentType = response.headers.get("content-type");
  if (contentType && !contentType.startsWith("image/")) {
    console.warn(`Skipping non-image response (${contentType}): ${image.sourceUrl}`);
    return undefined;
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    console.warn(`Skipping image after response read failure: ${image.sourceUrl}`, error);
    return undefined;
  }
  const tempDir = path.join(os.tmpdir(), "woo-payload-images");
  await mkdir(tempDir, { recursive: true });
  const filePath = path.join(tempDir, getImageFilename(image, contentType));

  await writeFile(filePath, bytes);

  try {
    const created = await payload.create({
      collection: "media",
      data: {
        alt: image.alt,
        wooCommerceId: image.wooCommerceId,
        sourceUrl: image.sourceUrl,
      },
      filePath,
      overrideAccess: true,
    });

    return String(created.id);
  } finally {
    await rm(filePath, { force: true });
  }
}

function collectImages(products: ConsolidatedProduct[]): WooExportImage[] {
  const byKey = new Map<string, WooExportImage>();

  for (const product of products) {
    for (const image of product.images) {
      byKey.set(imageKey(image), image);
    }
    for (const variation of product.variations) {
      if (variation.image) byKey.set(imageKey(variation.image), variation.image);
    }
  }

  return [...byKey.values()];
}

async function importProductImages(
  payload: Payload,
  products: ConsolidatedProduct[],
  dryRun: boolean,
  stateManager: ImportStateManager,
): Promise<MediaIdByImageKey> {
  const idsByImageKey = new Map<string, string>();
  const images = collectImages(products);

  await hydrateImageStateFromPayload(payload, images, stateManager);

  const resumedImages = stateManager.enabled
    ? images.filter((image) => stateManager.state.images[imageKey(image)]).length
    : 0;

  console.log(
    `${dryRun ? "Would import" : "Importing"} ${images.length} product images${
      resumedImages > 0 ? ` (${resumedImages} already complete)` : ""
    }...`,
  );

  for (const [index, image] of images.entries()) {
    const key = imageKey(image);
    const resumedId = stateManager.enabled ? stateManager.state.images[key] : undefined;

    if (resumedId) {
      idsByImageKey.set(key, resumedId);
    } else {
      try {
        const id = await uploadWooImage(payload, image, dryRun);
        if (id) {
          idsByImageKey.set(key, id);
          await markImageImported(stateManager, key, id);
        }
      } catch (error) {
        console.warn(`Skipping image after import failure: ${image.sourceUrl}`, error);
      }
    }

    if ((index + 1) % 50 === 0 || index + 1 === images.length) {
      console.log(`Images ${index + 1}/${images.length}`);
    }
  }

  await saveImportState(stateManager, true);
  return idsByImageKey;
}

function countMissingMediaImages(
  product: ConsolidatedProduct,
  mediaIdsByImageKey: MediaIdByImageKey,
): number {
  const seen = new Set<string>();
  let missing = 0;

  const checkImage = (image: WooExportImage | null | undefined) => {
    if (!image) return;

    const key = imageKey(image);
    if (seen.has(key)) return;

    seen.add(key);
    if (!mediaIdsByImageKey.has(key)) missing += 1;
  };

  for (const image of product.images) {
    checkImage(image);
  }
  for (const variation of product.variations) {
    checkImage(variation.image);
  }

  return missing;
}

async function importProducts(
  payload: Payload,
  products: WooExportProduct[],
  categoryIdsByWooId: Map<number, string>,
  brandIdsByWooId: Map<number, string>,
  dryRun: boolean,
  stateManager: ImportStateManager,
): Promise<void> {
  const importedAt = new Date().toISOString();
  const prepared = consolidateProducts(products);

  console.log(
    `Consolidation: ${prepared.stats.inputProducts} Woo products -> ${prepared.stats.outputProducts} Payload products`,
  );

  const mediaIdsByImageKey = await importProductImages(
    payload,
    prepared.products,
    dryRun,
    stateManager,
  );

  await hydrateProductStateFromPayload(payload, prepared.products, stateManager);

  const resumedProducts = stateManager.enabled
    ? prepared.products.filter(
        (product) => stateManager.state.products[String(product.wooCommerceId)],
      ).length
    : 0;
  if (resumedProducts > 0) {
    console.log(
      `Resume state has ${resumedProducts}/${prepared.products.length} products already complete.`,
    );
  }

  for (const [index, product] of prepared.products.entries()) {
    const productStateKey = String(product.wooCommerceId);
    const resumedProductId = stateManager.enabled
      ? stateManager.state.products[productStateKey]
      : undefined;

    if (!resumedProductId) {
      try {
        const missingImageCount = countMissingMediaImages(product, mediaIdsByImageKey);
        const productId = await upsertByWooCommerceId(
          payload,
          "products",
          product.wooCommerceId,
          mapProduct(
            product,
            categoryIdsByWooId,
            brandIdsByWooId,
            importedAt,
            mediaIdsByImageKey,
          ),
          dryRun,
        );

        if (missingImageCount === 0) {
          await markProductImported(stateManager, product.wooCommerceId, productId);
        } else {
          console.warn(
            `Product ${product.wooCommerceId} (${product.title}) imported but not marked complete because ${missingImageCount} image(s) are missing media.`,
          );
        }
      } catch (error) {
        const details = error instanceof Error ? error.message : String(error);
        const validationData =
          typeof error === "object" && error != null && "data" in error
            ? JSON.stringify((error as { data?: unknown }).data)
            : undefined;
        console.warn(
          `Skipping product ${product.wooCommerceId} (${product.title}) with slug "${product.slug}": ${details}`,
        );
        if (validationData) console.warn(validationData);
      }
    }

    if ((index + 1) % 100 === 0 || index + 1 === prepared.products.length) {
      console.log(`Products ${index + 1}/${prepared.products.length}`);
    }
  }

  await saveImportState(stateManager, true);
}

async function main() {
  const options = parseOptions();
  const exportData = await readExport(options.file, options.limit);
  const stateManager = await loadImportState(options, exportData);
  const payload = await getPayload({ config: payloadConfig });

  console.log(
    `Importing WooCommerce export from ${options.file} (${exportData.products.length} products)`,
  );

  if (options.clear) {
    if (shouldRun(options.step, "products")) {
      await clearCollection(payload, "products", options.dryRun);
    }
    if (shouldRun(options.step, "categories")) {
      await clearCollection(payload, "product-categories", options.dryRun);
    }
    if (shouldRun(options.step, "brands")) {
      await clearCollection(payload, "brands", options.dryRun);
    }
  }

  let categoryIdsByWooId = new Map<number, string>();
  let brandIdsByWooId = new Map<number, string>();

  if (shouldRun(options.step, "categories")) {
    categoryIdsByWooId = await importCategories(
      payload,
      exportData.categories,
      options.dryRun,
    );
  } else {
    categoryIdsByWooId = await getExistingIdMap(payload, "product-categories");
  }

  if (shouldRun(options.step, "brands")) {
    brandIdsByWooId = await importBrands(payload, exportData.brands, options.dryRun);
  } else {
    brandIdsByWooId = await getExistingIdMap(payload, "brands");
  }

  if (shouldRun(options.step, "products")) {
    await importProducts(
      payload,
      exportData.products,
      categoryIdsByWooId,
      brandIdsByWooId,
      options.dryRun,
      stateManager,
    );
  }

  await payload.destroy();
  console.log(options.dryRun ? "Dry run complete." : "Payload import complete.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
