import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { config } from "dotenv";
import { createClient, type SanityClient } from "next-sanity";
import type {
  WooCommerceExport,
  WooExportCategory,
  WooExportBrand,
  WooExportImage,
  WooExportProduct,
  WooExportVariation,
} from "../lib/woocommerce/export-types";

config({ path: ".env.local" });
config({ path: ".env" });

const DEFAULT_EXPORT_PATHS = [
  path.join(process.cwd(), "woocommerce-export.json"),
  path.join(process.cwd(), "data", "woocommerce-export.json"),
];

const CATEGORY_BATCH_SIZE = 100;
const BRAND_BATCH_SIZE = 100;
const PRODUCT_BATCH_SIZE = 50;

type ImportStep = "categories" | "brands" | "products" | "all";

interface CliOptions {
  exportPath: string;
  dryRun: boolean;
  limit: number | null;
  offset: number;
  step: ImportStep;
}

function parseArgs(argv: string[]): CliOptions {
  let exportPath = "";
  let dryRun = false;
  let limit: number | null = null;
  let offset = 0;
  let step: ImportStep = "all";

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--dry-run") {
      dryRun = true;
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

  return { exportPath, dryRun, limit, offset, step };
}

function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

async function resolveSanityToken(dryRun: boolean): Promise<string | undefined> {
  if (dryRun) {
    return undefined;
  }

  if (process.env.SANITY_API_WRITE_TOKEN) {
    return process.env.SANITY_API_WRITE_TOKEN;
  }

  try {
    const configPath = path.join(homedir(), ".config", "sanity", "config.json");
    const raw = await readFile(configPath, "utf8");
    const config = JSON.parse(raw) as { authToken?: string };
    if (config.authToken) {
      console.log("Using Sanity CLI auth token from ~/.config/sanity/config.json");
      return config.authToken;
    }
  } catch {
    // Fall through to explicit error below.
  }

  throw new Error(
    "Missing SANITY_API_WRITE_TOKEN. Create a token at https://sanity.io/manage or run `npx sanity login`.",
  );
}

function categoryDocId(wooCommerceId: number): string {
  return `productCategory-woo-${wooCommerceId}`;
}

function brandDocId(wooCommerceId: number): string {
  return `brand-woo-${wooCommerceId}`;
}

function productDocId(wooCommerceId: number): string {
  return `product-woo-${wooCommerceId}`;
}

function slugField(value: string) {
  return { _type: "slug" as const, current: value };
}

function mapWooImage(image: WooExportImage) {
  return {
    _type: "wooImage" as const,
    _key: `img-${image.wooCommerceId}`,
    wooCommerceId: image.wooCommerceId,
    sourceUrl: image.sourceUrl,
    alt: image.alt || undefined,
    name: image.name || undefined,
  };
}

function mapVariation(variation: WooExportVariation) {
  return {
    _type: "productVariation" as const,
    _key: `var-${variation.wooCommerceId}`,
    wooCommerceId: variation.wooCommerceId,
    sku: variation.sku || undefined,
    name: variation.name || undefined,
    attributes: variation.attributes.map((attribute, index) => ({
      _key: `attr-${variation.wooCommerceId}-${index}`,
      name: attribute.name,
      option: attribute.option,
    })),
    price: variation.price ?? undefined,
    regularPrice: variation.regularPrice ?? undefined,
    salePrice: variation.salePrice ?? undefined,
    onSale: variation.onSale,
    stockStatus: variation.stockStatus,
    manageStock: variation.manageStock,
    stockQuantity: variation.stockQuantity ?? undefined,
    image: variation.image ? mapWooImage(variation.image) : undefined,
  };
}

function mapCategory(category: WooExportCategory, includeParent: boolean) {
  return {
    _id: categoryDocId(category.wooCommerceId),
    _type: "productCategory" as const,
    wooCommerceId: category.wooCommerceId,
    title: category.title,
    slug: slugField(category.slug),
    description: category.description || undefined,
    parent:
      includeParent && category.parentWooCommerceId
        ? {
            _type: "reference" as const,
            _ref: categoryDocId(category.parentWooCommerceId),
          }
        : undefined,
  };
}

function mapBrand(brand: WooExportBrand) {
  return {
    _id: brandDocId(brand.wooCommerceId),
    _type: "brand" as const,
    wooCommerceId: brand.wooCommerceId,
    title: brand.title,
    slug: slugField(brand.slug),
  };
}

function mapProduct(product: WooExportProduct, importedAt: string) {
  const primaryBrand = product.brands[0];

  return {
    _id: productDocId(product.wooCommerceId),
    _type: "product" as const,
    wooCommerceId: product.wooCommerceId,
    title: product.title,
    slug: slugField(product.slug),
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
    attributes: product.attributes.map((attribute, index) => ({
      _type: "productAttribute" as const,
      _key: `attr-${product.wooCommerceId}-${index}`,
      name: attribute.name,
      slug: attribute.slug,
      visible: attribute.visible,
      usedForVariations: attribute.usedForVariations,
      options: attribute.options,
    })),
    variations: product.variations.map(mapVariation),
    stockStatus: product.stockStatus,
    manageStock: product.manageStock,
    stockQuantity: product.stockQuantity ?? undefined,
    weight: product.weight || undefined,
    dimensions:
      product.dimensions.length || product.dimensions.width || product.dimensions.height
        ? {
            _type: "dimensions" as const,
            length: product.dimensions.length || undefined,
            width: product.dimensions.width || undefined,
            height: product.dimensions.height || undefined,
          }
        : undefined,
    categories: product.categories.map((category) => ({
      _type: "reference" as const,
      _ref: categoryDocId(category.wooCommerceId),
      _key: `cat-${category.wooCommerceId}`,
    })),
    brand: primaryBrand
      ? {
          _type: "reference" as const,
          _ref: brandDocId(primaryBrand.wooCommerceId),
        }
      : undefined,
    tags: product.tags.length > 0 ? product.tags : undefined,
    customerSpecificPricing: product.customerSpecificPricing || undefined,
    legacyPermalink: product.legacyPermalink || undefined,
    seo: {
      _type: "seo" as const,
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

async function commitBatch(
  client: SanityClient,
  docs: Array<Record<string, unknown>>,
  label: string,
  dryRun: boolean,
): Promise<void> {
  if (docs.length === 0) {
    return;
  }

  if (dryRun) {
    console.log(`[dry-run] Would import ${docs.length} ${label} documents`);
    return;
  }

  let transaction = client.transaction();
  for (const doc of docs) {
    transaction = transaction.createOrReplace(doc);
  }

  await transaction.commit();
}

async function importCategories(
  client: SanityClient,
  categories: WooExportCategory[],
  dryRun: boolean,
): Promise<void> {
  const withoutParents = categories.map((category) => mapCategory(category, false));
  const withParents = categories
    .filter((category) => category.parentWooCommerceId)
    .map((category) => mapCategory(category, true));

  console.log(`Importing ${categories.length} categories...`);

  for (const [index, batch] of chunk(withoutParents, CATEGORY_BATCH_SIZE).entries()) {
    await commitBatch(client, batch, "category", dryRun);
    console.log(
      `  Categories pass 1: ${Math.min((index + 1) * CATEGORY_BATCH_SIZE, withoutParents.length)}/${withoutParents.length}`,
    );
  }

  for (const [index, batch] of chunk(withParents, CATEGORY_BATCH_SIZE).entries()) {
    await commitBatch(client, batch, "category parent", dryRun);
    console.log(
      `  Categories pass 2: ${Math.min((index + 1) * CATEGORY_BATCH_SIZE, withParents.length)}/${withParents.length}`,
    );
  }
}

async function importBrands(
  client: SanityClient,
  brands: WooExportBrand[],
  dryRun: boolean,
): Promise<void> {
  const docs = brands.map(mapBrand);
  console.log(`Importing ${brands.length} brands...`);

  for (const [index, batch] of chunk(docs, BRAND_BATCH_SIZE).entries()) {
    await commitBatch(client, batch, "brand", dryRun);
    console.log(
      `  Brands: ${Math.min((index + 1) * BRAND_BATCH_SIZE, docs.length)}/${docs.length}`,
    );
  }
}

async function importProducts(
  client: SanityClient,
  products: WooExportProduct[],
  importedAt: string,
  dryRun: boolean,
): Promise<void> {
  const docs = products.map((product) => mapProduct(product, importedAt));
  console.log(`Importing ${products.length} products...`);

  for (const [index, batch] of chunk(docs, PRODUCT_BATCH_SIZE).entries()) {
    await commitBatch(client, batch, "product", dryRun);
    const imported = Math.min((index + 1) * PRODUCT_BATCH_SIZE, docs.length);
    if (imported % 500 === 0 || imported === docs.length) {
      console.log(`  Products: ${imported}/${docs.length}`);
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const exportPath = await resolveExportPath(options.exportPath);
  const exportData = await loadExport(exportPath);
  const importedAt = new Date().toISOString();

  const productSlice = exportData.products.slice(
    options.offset,
    options.limit == null ? undefined : options.offset + options.limit,
  );

  console.log(`Using export: ${exportPath}`);
  console.log(
    `Export totals: ${exportData.totals.products} products, ${exportData.totals.categories} categories, ${exportData.totals.brands} brands`,
  );

  if (options.limit != null || options.offset > 0) {
    console.log(`Product slice: offset=${options.offset}, limit=${options.limit ?? "none"}`);
  }

  if (options.dryRun) {
    console.log("Dry run enabled — no documents will be written.");
  }

  const projectId = getEnv("NEXT_PUBLIC_SANITY_PROJECT_ID");
  const dataset = getEnv("NEXT_PUBLIC_SANITY_DATASET");
  const apiVersion = process.env.NEXT_PUBLIC_SANITY_API_VERSION ?? "2026-06-18";

  const token = await resolveSanityToken(options.dryRun);

  const client = createClient({
    projectId,
    dataset,
    apiVersion,
    token,
    useCdn: false,
  });

  const shouldImportCategories = options.step === "all" || options.step === "categories";
  const shouldImportBrands = options.step === "all" || options.step === "brands";
  const shouldImportProducts = options.step === "all" || options.step === "products";

  if (shouldImportCategories) {
    await importCategories(client, exportData.categories, options.dryRun);
  }

  if (shouldImportBrands) {
    await importBrands(client, exportData.brands, options.dryRun);
  }

  if (shouldImportProducts) {
    await importProducts(client, productSlice, importedAt, options.dryRun);
  }

  console.log("Import complete.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
