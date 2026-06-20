import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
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
import payloadConfig from "../payload.config";

config({ path: ".env.local" });
config({ path: ".env" });

const DEFAULT_EXPORT_PATHS = [
  path.join(process.cwd(), "woocommerce-export.json"),
  path.join(process.cwd(), "data", "woocommerce-export.json"),
];

const CATEGORY_BATCH_SIZE = 100;
const BRAND_BATCH_SIZE = 100;
const PRODUCT_BATCH_SIZE = 25;

type ImportStep = "categories" | "brands" | "products" | "all";
type ImportCollection = "product-categories" | "brands" | "products";

interface CliOptions {
  exportPath: string;
  dryRun: boolean;
  clear: boolean;
  consolidate: boolean;
  limit: number | null;
  offset: number;
  step: ImportStep;
}

function parseArgs(argv: string[]): CliOptions {
  let exportPath = "";
  let dryRun = false;
  let clear = false;
  let consolidate = true;
  let limit: number | null = null;
  let offset = 0;
  let step: ImportStep = "all";

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg === "--clear") {
      clear = true;
      continue;
    }

    if (arg === "--no-consolidate") {
      consolidate = false;
      continue;
    }

    if (arg === "--limit") {
      const value = Number.parseInt(argv[index + 1] ?? "", 10);
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error("--limit requires a positive integer");
      }
      limit = value;
      index += 1;
      continue;
    }

    if (arg === "--offset") {
      const value = Number.parseInt(argv[index + 1] ?? "", 10);
      if (!Number.isFinite(value) || value < 0) {
        throw new Error("--offset requires a non-negative integer");
      }
      offset = value;
      index += 1;
      continue;
    }

    if (arg === "--step") {
      const value = argv[index + 1] as ImportStep | undefined;
      if (!value || !["categories", "brands", "products", "all"].includes(value)) {
        throw new Error("--step must be one of: categories, brands, products, all");
      }
      step = value;
      index += 1;
      continue;
    }

    if (arg === "--export") {
      exportPath = argv[index + 1] ?? "";
      if (!exportPath) {
        throw new Error("--export requires a file path");
      }
      index += 1;
    }
  }

  return { exportPath, dryRun, clear, consolidate, limit, offset, step };
}

function collectionsForStep(step: ImportStep): ImportCollection[] {
  if (step === "categories") return ["product-categories"];
  if (step === "brands") return ["brands"];
  if (step === "products") return ["products"];
  return ["product-categories", "brands", "products"];
}

function mapWooImage(image: WooExportImage) {
  return {
    wooCommerceId: image.wooCommerceId,
    sourceUrl: image.sourceUrl,
    alt: image.alt || undefined,
    name: image.name || undefined,
  };
}

function mapVariation(variation: WooExportVariation) {
  return {
    wooCommerceId: variation.wooCommerceId,
    sku: variation.sku || undefined,
    name: variation.name || undefined,
    descriptionHtml: variation.descriptionHtml || undefined,
    attributes: variation.attributes,
    price: variation.price ?? undefined,
    regularPrice: variation.regularPrice ?? undefined,
    salePrice: variation.salePrice ?? undefined,
    onSale: variation.onSale,
    stockStatus: variation.stockStatus,
    manageStock: variation.manageStock,
    stockQuantity: variation.stockQuantity ?? undefined,
    image: variation.image ? mapWooImage(variation.image) : undefined,
    legacyPermalink: variation.legacyPermalink || undefined,
  };
}

function mapAttributes(product: ConsolidatedProduct) {
  return product.attributes.map((attribute) => ({
    name: attribute.name,
    slug: attribute.slug,
    visible: attribute.visible,
    usedForVariations: attribute.usedForVariations,
    options: attribute.options.map((option) => ({ value: option })),
  }));
}

function computeSortPrice(product: {
  price?: number | null;
  variations?: Array<{ price?: number | null }>;
}) {
  const variationPrices = (product.variations ?? [])
    .map((variation) => variation.price)
    .filter((price): price is number => price != null);

  return product.price ?? (variationPrices.length > 0 ? Math.min(...variationPrices) : null);
}

function mapProduct(product: ConsolidatedProduct, importedAt: string, categoryIdMap: Map<number, string | number>, brandIdMap: Map<number, string | number>) {
  const primaryBrand = product.brands[0];

  return {
    wooCommerceId: product.wooCommerceId,
    title: product.title,
    slug: product.slug,
    sku: product.sku || undefined,
    productType: product.productType,
    status: product.status,
    featured: product.featured,
    catalogVisibility: product.catalogVisibility,
    shortDescriptionHtml: product.shortDescriptionHtml || undefined,
    descriptionHtml: product.descriptionHtml || undefined,
    images: product.images.map(mapWooImage),
    price: product.price ?? undefined,
    regularPrice: product.regularPrice ?? undefined,
    salePrice: product.salePrice ?? undefined,
    onSale: product.onSale,
    sortPrice: computeSortPrice({
      price: product.price,
      variations: product.variations,
    }),
    attributes: mapAttributes(product),
    variations: product.variations.map(mapVariation),
    stockStatus: product.stockStatus,
    manageStock: product.manageStock,
    stockQuantity: product.stockQuantity ?? undefined,
    weight: product.weight || undefined,
    dimensions:
      product.dimensions.length || product.dimensions.width || product.dimensions.height
        ? {
            length: product.dimensions.length || undefined,
            width: product.dimensions.width || undefined,
            height: product.dimensions.height || undefined,
          }
        : undefined,
    categories: product.categories
      .map((category) => categoryIdMap.get(category.wooCommerceId))
      .filter((id): id is string | number => id != null),
    brand: primaryBrand ? brandIdMap.get(primaryBrand.wooCommerceId) : undefined,
    tags: product.tags.map((tag) => ({ tag })),
    customerSpecificPricing: product.customerSpecificPricing || undefined,
    legacyPermalink: product.legacyPermalink || undefined,
    mergedWooCommerceIds:
      product.mergedWooCommerceIds.length > 1
        ? product.mergedWooCommerceIds.map((id) => ({ id }))
        : undefined,
    seo: {
      metaTitle: product.seo.metaTitle,
      metaDescription: product.seo.metaDescription || undefined,
      focusKeyword: product.seo.focusKeyword || undefined,
    },
    importedAt,
    lastSyncedAt: importedAt,
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

async function resolveExportPath(explicitPath: string): Promise<string> {
  if (explicitPath) {
    return explicitPath;
  }

  for (const candidate of DEFAULT_EXPORT_PATHS) {
    try {
      await readFile(candidate, "utf8");
      return candidate;
    } catch {
      continue;
    }
  }

  throw new Error(
    `Could not find WooCommerce export. Pass --export or place the file at ${DEFAULT_EXPORT_PATHS.join(" or ")}`,
  );
}

async function loadExport(exportPath: string): Promise<WooCommerceExport> {
  const raw = await readFile(exportPath, "utf8");
  return JSON.parse(raw) as WooCommerceExport;
}

async function clearCollection(
  payload: Awaited<ReturnType<typeof getPayload>>,
  collection: ImportCollection,
  dryRun: boolean,
) {
  const existing = await payload.find({
    collection,
    limit: 1,
    depth: 0,
    pagination: false,
    select: { id: true },
  });

  if (existing.totalDocs === 0) {
    console.log(`  No ${collection} documents to delete.`);
    return;
  }

  console.log(`  Clearing ${collection} (${existing.totalDocs} documents)...`);

  if (dryRun) {
    console.log(`[dry-run] Would delete ${existing.totalDocs} ${collection} documents.`);
    return;
  }

  await payload.delete({
    collection,
    where: { id: { exists: true } },
  });
}

async function upsertByWooCommerceId(
  payload: Awaited<ReturnType<typeof getPayload>>,
  collection: ImportCollection,
  wooCommerceId: number,
  data: Record<string, unknown>,
  dryRun: boolean,
) {
  if (dryRun) return;

  const existing = await payload.find({
    collection,
    where: { wooCommerceId: { equals: wooCommerceId } },
    limit: 1,
    depth: 0,
    pagination: false,
    select: { id: true },
  });

  if (existing.docs[0]) {
    await payload.update({
      collection,
      id: existing.docs[0].id,
      data,
    });
    return;
  }

  await payload.create({
    collection,
    data,
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const exportPath = await resolveExportPath(options.exportPath);
  const exportData = await loadExport(exportPath);
  const importedAt = new Date().toISOString();
  const payload = await getPayload({ config: payloadConfig });

  if (options.clear) {
    console.log("Clearing Payload collections...");
    for (const collection of collectionsForStep(options.step)) {
      await clearCollection(payload, collection, options.dryRun);
    }
  }

  const categoryIdMap = new Map<number, string | number>();
  const brandIdMap = new Map<number, string | number>();

  if (options.step === "categories" || options.step === "all") {
    const categories = exportData.categories;
    console.log(`Importing ${categories.length} categories...`);

    for (const [index, batch] of chunk(categories, CATEGORY_BATCH_SIZE).entries()) {
      for (const category of batch) {
        const data = {
          wooCommerceId: category.wooCommerceId,
          title: category.title,
          slug: category.slug,
          description: category.description || undefined,
        };

        if (!options.dryRun) {
          await upsertByWooCommerceId(
            payload,
            "product-categories",
            category.wooCommerceId,
            data,
            options.dryRun,
          );
          const saved = await payload.find({
            collection: "product-categories",
            where: { wooCommerceId: { equals: category.wooCommerceId } },
            limit: 1,
            depth: 0,
            pagination: false,
            select: { id: true },
          });
          if (saved.docs[0]) {
            categoryIdMap.set(category.wooCommerceId, saved.docs[0].id);
          }
        }
      }

      console.log(
        `  Categories pass 1: ${Math.min((index + 1) * CATEGORY_BATCH_SIZE, categories.length)}/${categories.length}`,
      );
    }

    const withParents = categories.filter((category) => category.parentWooCommerceId);
    for (const [index, batch] of chunk(withParents, CATEGORY_BATCH_SIZE).entries()) {
      for (const category of batch) {
        const parentId = category.parentWooCommerceId
          ? categoryIdMap.get(category.parentWooCommerceId)
          : undefined;

        if (!options.dryRun && parentId) {
          const existing = await payload.find({
            collection: "product-categories",
            where: { wooCommerceId: { equals: category.wooCommerceId } },
            limit: 1,
            depth: 0,
            pagination: false,
            select: { id: true },
          });

          if (existing.docs[0]) {
            await payload.update({
              collection: "product-categories",
              id: existing.docs[0].id,
              data: { parent: parentId },
            });
          }
        }
      }

      console.log(
        `  Categories pass 2: ${Math.min((index + 1) * CATEGORY_BATCH_SIZE, withParents.length)}/${withParents.length}`,
      );
    }
  }

  if (options.step === "brands" || options.step === "all") {
    const brands = exportData.brands;
    console.log(`Importing ${brands.length} brands...`);

    for (const [index, batch] of chunk(brands, BRAND_BATCH_SIZE).entries()) {
      for (const brand of batch) {
        await upsertByWooCommerceId(
          payload,
          "brands",
          brand.wooCommerceId,
          {
            wooCommerceId: brand.wooCommerceId,
            title: brand.title,
            slug: brand.slug,
          },
          options.dryRun,
        );

        if (!options.dryRun) {
          const saved = await payload.find({
            collection: "brands",
            where: { wooCommerceId: { equals: brand.wooCommerceId } },
            limit: 1,
            depth: 0,
            pagination: false,
            select: { id: true },
          });
          if (saved.docs[0]) {
            brandIdMap.set(brand.wooCommerceId, saved.docs[0].id);
          }
        }
      }

      console.log(
        `  Brands: ${Math.min((index + 1) * BRAND_BATCH_SIZE, brands.length)}/${brands.length}`,
      );
    }
  }

  if (options.step === "products" || options.step === "all") {
    if (categoryIdMap.size === 0) {
      const categories = await payload.find({
        collection: "product-categories",
        limit: 10000,
        depth: 0,
        pagination: false,
        select: { id: true, wooCommerceId: true },
      });
      for (const category of categories.docs) {
        categoryIdMap.set(category.wooCommerceId, category.id);
      }
    }

    if (brandIdMap.size === 0) {
      const brands = await payload.find({
        collection: "brands",
        limit: 10000,
        depth: 0,
        pagination: false,
        select: { id: true, wooCommerceId: true },
      });
      for (const brand of brands.docs) {
        brandIdMap.set(brand.wooCommerceId, brand.id);
      }
    }

    const sourceProducts = options.consolidate
      ? consolidateProducts(exportData.products as WooExportProduct[])
      : (exportData.products as ConsolidatedProduct[]);

    const slice = sourceProducts.slice(
      options.offset,
      options.limit ? options.offset + options.limit : undefined,
    );

    console.log(`Importing ${slice.length} products...`);

    for (const [index, batch] of chunk(slice, PRODUCT_BATCH_SIZE).entries()) {
      for (const product of batch) {
        const data = mapProduct(product, importedAt, categoryIdMap, brandIdMap);
        await upsertByWooCommerceId(
          payload,
          "products",
          product.wooCommerceId,
          data,
          options.dryRun,
        );
      }

      console.log(
        `  Products: ${Math.min((index + 1) * PRODUCT_BATCH_SIZE, slice.length)}/${slice.length}`,
      );
    }
  }

  console.log(options.dryRun ? "Dry run complete." : "Import complete.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
