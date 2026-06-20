import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { getPayload } from "payload";

import { consolidateProducts } from "../lib/woocommerce/consolidate-products";
import type { WooCommerceExport, WooExportVariation } from "../lib/woocommerce/export-types";
import payloadConfig from "../payload.config";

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

function mapWooImage(image: NonNullable<WooExportVariation["image"]>) {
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

async function main() {
  const { exportPath, dryRun, limit } = parseArgs(process.argv.slice(2));
  const resolvedPath = await resolveExportPath(exportPath);
  const raw = await readFile(resolvedPath, "utf8");
  const exportData = JSON.parse(raw) as WooCommerceExport;
  const products = consolidateProducts(exportData.products).slice(
    0,
    limit ?? undefined,
  );

  const payload = await getPayload({ config: payloadConfig });
  console.log(`Patching variation labels for ${products.length} products...`);

  for (const [index, batch] of chunk(products, BATCH_SIZE).entries()) {
    for (const product of batch) {
      const existing = await payload.find({
        collection: "products",
        where: { wooCommerceId: { equals: product.wooCommerceId } },
        limit: 1,
        depth: 0,
        pagination: false,
        select: { id: true },
      });

      const doc = existing.docs[0];
      if (!doc) continue;

      const variations = product.variations.map(mapVariation);
      if (dryRun) continue;

      await payload.update({
        collection: "products",
        id: doc.id,
        data: { variations },
      });
    }

    console.log(
      `  Patched ${Math.min((index + 1) * BATCH_SIZE, products.length)}/${products.length}`,
    );
  }

  console.log(dryRun ? "Dry run complete." : "Variation labels patched.");
  process.exit(0);
}

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
