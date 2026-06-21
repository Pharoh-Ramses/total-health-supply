import { readFile } from "node:fs/promises";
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
  step: Step;
};

type CollectionSlug = "brands" | "product-categories" | "products";

const DEFAULT_EXPORT_PATH = path.join(
  process.cwd(),
  "data",
  "woocommerce-export.json",
);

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

function toRows<T>(values: T[] | undefined): Array<{ value: T }> {
  return (values ?? []).map((value) => ({ value }));
}

function mapImage(image: WooExportImage | null | undefined) {
  if (!image) return undefined;

  return {
    wooCommerceId: image.wooCommerceId,
    sourceUrl: image.sourceUrl,
    alt: image.alt,
    name: image.name,
  };
}

function mapVariation(variation: WooExportVariation) {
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
    image: mapImage(variation.image),
    legacyPermalink: variation.legacyPermalink,
  };
}

function mapProduct(
  product: ConsolidatedProduct,
  categoryIdsByWooId: Map<number, string>,
  brandIdsByWooId: Map<number, string>,
  importedAt: string,
) {
  return {
    wooCommerceId: product.wooCommerceId,
    title: product.title,
    slug: product.slug,
    sku: product.sku,
    productType: product.productType,
    status: product.status,
    featured: product.featured,
    catalogVisibility: product.catalogVisibility,
    shortDescriptionHtml: product.shortDescriptionHtml,
    descriptionHtml: product.descriptionHtml,
    images: product.images.map(mapImage).filter(Boolean),
    price: product.price,
    regularPrice: product.regularPrice,
    salePrice: product.salePrice,
    onSale: product.onSale,
    variations: product.variations.map(mapVariation),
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

async function importProducts(
  payload: Payload,
  products: WooExportProduct[],
  categoryIdsByWooId: Map<number, string>,
  brandIdsByWooId: Map<number, string>,
  dryRun: boolean,
): Promise<void> {
  const importedAt = new Date().toISOString();
  const prepared = consolidateProducts(products);

  console.log(
    `Consolidation: ${prepared.stats.inputProducts} Woo products -> ${prepared.stats.outputProducts} Payload products`,
  );

  for (const [index, product] of prepared.products.entries()) {
    await upsertByWooCommerceId(
      payload,
      "products",
      product.wooCommerceId,
      mapProduct(product, categoryIdsByWooId, brandIdsByWooId, importedAt),
      dryRun,
    );

    if ((index + 1) % 100 === 0 || index + 1 === prepared.products.length) {
      console.log(`Products ${index + 1}/${prepared.products.length}`);
    }
  }
}

async function main() {
  const options = parseOptions();
  const exportData = await readExport(options.file, options.limit);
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
    );
  }

  await payload.destroy();
  console.log(options.dryRun ? "Dry run complete." : "Payload import complete.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
