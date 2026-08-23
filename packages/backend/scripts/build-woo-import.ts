import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { transformWooCatalog } from "./woo-transform";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

const exportPath =
  process.env.WOO_EXPORT_PATH ??
  path.join(repoRoot, "apps/web/woocommerce-export.json");
const outDir =
  process.env.WOO_IMPORT_OUT ?? path.join(repoRoot, "data/convex-import");

function omitUndefined<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== undefined),
  ) as T;
}

async function writeJsonl(filePath: string, rows: Array<Record<string, unknown>>) {
  const body = rows.map((row) => JSON.stringify(omitUndefined(row))).join("\n");
  await writeFile(filePath, body ? `${body}\n` : "", "utf8");
}

async function main() {
  console.log(`Reading ${exportPath}`);
  const raw = JSON.parse(await readFile(exportPath, "utf8")) as {
    products: unknown[];
    categories: unknown[];
    brands: unknown[];
    totals?: unknown;
  };
  const { skus, categories, brands, stats } = transformWooCatalog({
    products: raw.products as never,
    categories: raw.categories as never,
    brands: raw.brands as never,
  });

  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "empty.jsonl"), "", "utf8");
  await writeJsonl(
    path.join(outDir, "brands.jsonl"),
    brands.map((brand) =>
      brand.wooCommerceId < 0
        ? {
            slug: brand.slug,
            title: brand.title,
            productCount: brand.productCount,
          }
        : brand,
    ),
  );
  await writeJsonl(
    path.join(outDir, "categories.jsonl"),
    categories.map((category) => ({
      ...category,
      parentWooCommerceId: category.parentWooCommerceId,
    })),
  );
  await writeJsonl(
    path.join(outDir, "skus.jsonl"),
    skus.map((sku) => ({
      ...sku,
      description: sku.description,
      brand: sku.brand,
      imageUrl: sku.imageUrl,
    })),
  );
  await writeFile(
    path.join(outDir, "stats.json"),
    `${JSON.stringify(stats, null, 2)}\n`,
    "utf8",
  );

  console.log(JSON.stringify(stats, null, 2));
  console.log(`Wrote JSONL to ${outDir}`);
}

await main();
