import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import {
  extractBrands,
  fetchWooCategories,
  fetchWooProducts,
  fetchWooVariations,
  getWooSiteUrl,
} from "../lib/woocommerce/client";
import type { WooMetaData, WooProduct, WooVariation } from "../lib/woocommerce/types";

config({ path: ".env.local" });
config({ path: ".env" });

const OUTPUT_PATH = path.join(
  process.cwd(),
  "data",
  "woocommerce-export.json",
);

const FETCH_LIMIT = Number.parseInt(process.env.WOO_FETCH_LIMIT ?? "", 10);
const SKIP_VARIATIONS = process.env.WOO_FETCH_SKIP_VARIATIONS === "false";

interface SanityReadyExport {
  exportedAt: string;
  siteUrl: string;
  totals: {
    products: number;
    categories: number;
    brands: number;
    variations: number;
  };
  categories: Array<{
    wooCommerceId: number;
    title: string;
    slug: string;
    parentWooCommerceId: number | null;
    description: string;
  }>;
  brands: Array<{
    wooCommerceId: number;
    title: string;
    slug: string;
  }>;
  products: ReturnType<typeof mapProduct>[];
}

function parsePrice(value: string): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getMetaValue(meta: WooMetaData[], key: string): string | undefined {
  const entry = meta.find((item) => item.key === key);
  if (entry == null || entry.value == null) {
    return undefined;
  }

  return typeof entry.value === "string" ? entry.value : String(entry.value);
}

function mapVariation(variation: WooVariation) {
  return {
    wooCommerceId: variation.id,
    sku: variation.sku,
    name: variation.name,
    attributes: variation.attributes.map((attribute) => ({
      name: attribute.name,
      option: attribute.option,
    })),
    price: parsePrice(variation.price),
    regularPrice: parsePrice(variation.regular_price),
    salePrice: parsePrice(variation.sale_price),
    onSale: variation.on_sale,
    stockStatus: variation.stock_status,
    manageStock: variation.manage_stock,
    stockQuantity: variation.stock_quantity,
    image: variation.image
      ? {
          wooCommerceId: variation.image.id,
          sourceUrl: variation.image.src,
          alt: variation.image.alt,
          name: variation.image.name,
        }
      : null,
  };
}

function mapProduct(product: WooProduct, variationDetails: WooVariation[]) {
  return {
    wooCommerceId: product.id,
    title: product.name,
    slug: product.slug,
    sku: product.sku,
    productType: product.type,
    status: product.status,
    featured: product.featured,
    catalogVisibility: product.catalog_visibility,
    shortDescriptionHtml: product.short_description,
    descriptionHtml: product.description,
    images: product.images.map((image) => ({
      wooCommerceId: image.id,
      sourceUrl: image.src,
      alt: image.alt,
      name: image.name,
    })),
    price: parsePrice(product.price),
    regularPrice: parsePrice(product.regular_price),
    salePrice: parsePrice(product.sale_price),
    onSale: product.on_sale,
    attributes: product.attributes.map((attribute) => ({
      name: attribute.name,
      slug: attribute.slug,
      visible: attribute.visible,
      usedForVariations: attribute.variation,
      options: attribute.options,
    })),
    variations: variationDetails.map(mapVariation),
    stockStatus: product.stock_status,
    manageStock: product.manage_stock,
    stockQuantity: product.stock_quantity,
    weight: product.weight,
    dimensions: product.dimensions,
    categories: product.categories.map((category) => ({
      wooCommerceId: category.id,
      title: category.name.replace(/&amp;/g, "&"),
      slug: category.slug,
    })),
    brands: (product.brands ?? []).map((brand) => ({
      wooCommerceId: brand.id,
      title: brand.name,
      slug: brand.slug,
    })),
    tags: product.tags.map((tag) => tag.name),
    customerSpecificPricing: getMetaValue(product.meta_data, "CSP"),
    legacyPermalink: product.permalink,
    seo: {
      metaTitle: product.name,
      metaDescription: getMetaValue(product.meta_data, "_yoast_wpseo_metadesc"),
      focusKeyword: getMetaValue(product.meta_data, "_yoast_wpseo_focuskw"),
    },
  };
}

async function main() {
  console.log("Fetching WooCommerce categories...");
  const categories = await fetchWooCategories();

  console.log("Fetching WooCommerce products...");
  const products = await fetchWooProducts(
    Number.isFinite(FETCH_LIMIT) && FETCH_LIMIT > 0 ? FETCH_LIMIT : undefined,
  );
  const brands = extractBrands(products);

  if (SKIP_VARIATIONS) {
    console.log("Skipping variation fetch (WOO_FETCH_SKIP_VARIATIONS=true).");
  }

  console.log(
    `Fetched ${products.length} products, ${categories.length} categories, ${brands.length} brands.`,
  );

  let variationCount = 0;
  const mappedProducts = [];

  for (const [index, product] of products.entries()) {
    let variationDetails: WooVariation[] = [];

    if (product.type === "variable" && product.variations.length > 0) {
      if (!SKIP_VARIATIONS) {
        variationDetails = await fetchWooVariations(product.id);
        variationCount += variationDetails.length;
      }
    }

    mappedProducts.push(mapProduct(product, variationDetails));

    if ((index + 1) % 25 === 0 || index + 1 === products.length) {
      console.log(`Processed ${index + 1}/${products.length} products...`);
    }
  }

  const exportData: SanityReadyExport = {
    exportedAt: new Date().toISOString(),
    siteUrl: getWooSiteUrl(),
    totals: {
      products: mappedProducts.length,
      categories: categories.length,
      brands: brands.length,
      variations: variationCount,
    },
    categories: categories.map((category) => ({
      wooCommerceId: category.id,
      title: category.name.replace(/&amp;/g, "&"),
      slug: category.slug,
      parentWooCommerceId: category.parent || null,
      description: category.description,
    })),
    brands: brands.map((brand) => ({
      wooCommerceId: brand.id,
      title: brand.name,
      slug: brand.slug,
    })),
    products: mappedProducts,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(exportData, null, 2)}\n`, "utf8");

  console.log(`Wrote export to ${OUTPUT_PATH}`);
  console.log(
    `Summary: ${exportData.totals.products} products, ${exportData.totals.variations} variations.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
