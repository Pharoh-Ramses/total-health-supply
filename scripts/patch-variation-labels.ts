import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { createClient, type SanityClient } from "next-sanity";

import { consolidateProducts } from "../lib/woocommerce/consolidate-products";
import type { WooCommerceExport, WooExportVariation } from "../lib/woocommerce/export-types";

config({ path: ".env.local" });
config({ path: ".env" });

const DEFAULT_EXPORT_PATHS = [
  path.join(process.cwd(), "woocommerce-export.json"),
  path.join(process.cwd(), "data", "woocommerce-export.json"),
];

const BATCH_SIZE = 25;

function parseArgs(argv: string[]) {
  let exportPath = "";
  let dryRun = false;
  let limit: number | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg === "--export") {
      exportPath = argv[index + 1] ?? "";
      index += 1;
      continue;
    }

    if (arg === "--limit") {
      limit = Number.parseInt(argv[index + 1] ?? "", 10);
      index += 1;
    }
  }

  return { exportPath, dryRun, limit };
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
    `Export file not found. Pass --export or place woocommerce-export.json in the project root or data/.`,
  );
}

function productDocId(wooCommerceId: number): string {
  return `product-woo-${wooCommerceId}`;
}

function mapWooImage(image: NonNullable<WooExportVariation["image"]>) {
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
    descriptionHtml: variation.descriptionHtml || undefined,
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
    legacyPermalink: variation.legacyPermalink || undefined,
  };
}

function createClientFromEnv(): SanityClient {
  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
  const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET;
  const token = process.env.SANITY_API_WRITE_TOKEN;

  if (!projectId || !dataset || !token) {
    throw new Error(
      "Missing NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET, or SANITY_API_WRITE_TOKEN.",
    );
  }

  return createClient({
    projectId,
    dataset,
    apiVersion: "2024-01-01",
    token,
    useCdn: false,
  });
}

async function main() {
  const { exportPath: explicitPath, dryRun, limit } = parseArgs(process.argv.slice(2));
  const exportPath = await resolveExportPath(explicitPath);
  const raw = await readFile(exportPath, "utf8");
  const data = JSON.parse(raw) as WooCommerceExport;
  const { products } = consolidateProducts(data.products);
  const variableProducts = products.filter(
    (product) => product.productType === "variable" && product.variations.length > 0,
  );
  const targets = limit ? variableProducts.slice(0, limit) : variableProducts;

  console.log(
    `Patching ${targets.length} variable products from ${exportPath}${dryRun ? " (dry run)" : ""}...`,
  );

  if (dryRun) {
    for (const [index, product] of targets.entries()) {
      console.log(
        `  [${index + 1}/${targets.length}] ${product.title} — ${product.variations.length} variations`,
      );
      for (const variation of product.variations.slice(0, 3)) {
        console.log(`    · ${variation.name} (${variation.sku})`);
      }
      if (product.variations.length > 3) {
        console.log(`    · …and ${product.variations.length - 3} more`);
      }
    }
    console.log(`Done. Would patch ${targets.length} products.`);
    return;
  }

  const client = createClientFromEnv();
  let patched = 0;

  for (let index = 0; index < targets.length; index += BATCH_SIZE) {
    const batch = targets.slice(index, index + BATCH_SIZE);
    let transaction = client.transaction();

    for (const product of batch) {
      transaction = transaction.patch(productDocId(product.wooCommerceId), (patch) =>
        patch.set({
          attributes: product.attributes.map((attribute, attributeIndex) => ({
            _type: "productAttribute",
            _key: `attr-${product.wooCommerceId}-${attributeIndex}`,
            name: attribute.name,
            slug: attribute.slug,
            visible: attribute.visible,
            usedForVariations: attribute.usedForVariations,
            options: attribute.options,
          })),
          variations: product.variations.map(mapVariation),
        }),
      );
      patched += 1;
    }

    await transaction.commit();
    console.log(`  Patched ${Math.min(index + BATCH_SIZE, targets.length)}/${targets.length}`);
  }

  console.log(`Done. Patched ${patched} products.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
