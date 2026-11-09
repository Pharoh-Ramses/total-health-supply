import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ConvexHttpClient } from "convex/browser";

import { api } from "@ths/backend/api";
import {
  applyContentImport,
  importClientOptions,
  importMode,
  readExpectedRevisions,
  sanityImportAdapters,
} from "../lib/cms/import-apply";
import { planContentImport, type ImportPlan } from "../lib/cms/import-plan";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(appRoot, "../..");
const apply = importMode(process.argv) === "apply";
const expectedRevisions = readExpectedRevisions(process.argv);

const legalDir = path.join(appRoot, "content", "legal");
const policies = readdirSync(legalDir)
  .filter((name) => name.endsWith(".meta.json"))
  .sort()
  .map((name) => {
    const meta = JSON.parse(readFileSync(path.join(legalDir, name), "utf8")) as {
      title: string;
      slug: string;
    };
    return {
      slug: meta.slug,
      title: meta.title,
      html: readFileSync(path.join(legalDir, `${meta.slug}.html`), "utf8"),
    };
  });

const imageDir = path.join(appRoot, "public", "images", "practices");
const assets = readdirSync(imageDir)
  .filter((name) => name.endsWith(".jpg"))
  .sort()
  .map((name) => {
    const bytes = readFileSync(path.join(imageDir, name));
    return {
      path: `/images/practices/${name}`,
      sha1: createHash("sha1").update(bytes).digest("hex"),
    };
  });

const source = {
  homepage: defaultHomepageContent,
  practices: defaultPracticeSolutions,
  policies,
  assets,
};
const plan = planContentImport(source);

if (!apply) {
  const promotions = await inventoryPromotions();
  const manifest = summarize(plan, promotions);
  const evidenceDir = path.join(repoRoot, "docs", "marketing-evidence", "M2");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(path.join(evidenceDir, "import-dryrun.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({ wrote: "docs/marketing-evidence/M2/import-dryrun.json", mode: "dry-run", ...manifest.counts }));
} else {
  const { getCliClient } = await import("sanity/cli");
  const client = getCliClient(importClientOptions);
  const configured = client.config();
  if (configured.projectId !== "ls1p5cep" || configured.dataset !== "development") {
    throw new Error("Content apply is restricted to Total Health Supply's development dataset.");
  }
  if (!configured.token) {
    throw new Error(
      "Run through sanity exec scripts/import-content.ts --with-user-token -- --apply.",
    );
  }
  const adapters = sanityImportAdapters(client);
  const execution = await applyContentImport({
    source,
    images: adapters.images,
    store: adapters.store,
    readBytes: readAssetBytes,
    expectedRevisions,
  });
  const conflicts = execution.documents.filter((document) => document.action === "conflict");
  console.log(JSON.stringify({ mode: "apply", projectId: "ls1p5cep", dataset: "development", ...execution }));
  if (conflicts.length > 0) process.exitCode = 2;
}

function summarize(plan: ImportPlan, promotionInventory: PromotionInventory) {
  const counts: Record<string, number> = {};
  for (const document of plan.documents) {
    counts[document.type] = (counts[document.type] ?? 0) + 1;
  }
  return {
    mode: "dry-run",
    counts,
    documents: plan.documents.map((document) => ({
      id: document.publish ? document.publishedId : document.draftId,
      type: document.type,
      publish: document.publish,
      sourcePath: document.sourcePath,
      sourceHash: document.sourceHash,
      issues: document.issues,
      sections: Array.isArray(document.document.sections)
        ? document.document.sections.map((section) =>
            section && typeof section === "object" && "_type" in section ? section._type : "unknown",
          )
        : [],
    })),
    assets: plan.assets,
    promotions: promotionInventory,
  };
}

type PromotionInventory =
  | { reachable: false; reason: string }
  | {
      reachable: true;
      count: number;
      withDescription: number;
      promotions: Array<{ id: string; description: string | null; enabled: boolean }>;
    };

function readAssetBytes(assetPath: string): Buffer | null {
  if (!assetPath.startsWith("/images/")) return null;
  const filePath = path.join(appRoot, "public", assetPath);
  if (!existsSync(filePath)) return null;
  return readFileSync(filePath);
}

async function inventoryPromotions(): Promise<PromotionInventory> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!url) return { reachable: false, reason: "NEXT_PUBLIC_CONVEX_URL is unset" };
  try {
    const client = new ConvexHttpClient(url);
    const rows = await client.query(api.promotions.listForStorefront, { storefrontSlug: "ths" });
    const promotions = rows.map((row) => ({
      id: row._id,
      description: row.description?.trim() || null,
      enabled: row.enabled,
    }));
    return {
      reachable: true,
      count: promotions.length,
      withDescription: promotions.filter((row) => Boolean(row.description)).length,
      promotions,
    };
  } catch {
    return { reachable: false, reason: "promotions.listForStorefront failed" };
  }
}
