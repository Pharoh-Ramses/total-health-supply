import { marketingPolicyPages } from "@ths/site-routing";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { LegalPage } from "@/lib/content/legal-page-types";

export const LEGAL_PAGE_SLUGS = marketingPolicyPages.map(({ slug }) => slug);

export type LegalPageSlug = (typeof LEGAL_PAGE_SLUGS)[number];

const legalPageSlugSet: ReadonlySet<string> = new Set(LEGAL_PAGE_SLUGS);

export function isLegalPageSlug(slug: string): slug is LegalPageSlug {
  return legalPageSlugSet.has(slug);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readLegalMeta(raw: string): { title: string; slug: string } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (typeof parsed.title !== "string" || typeof parsed.slug !== "string") {
    return null;
  }
  const title = parsed.title.trim();
  const slug = parsed.slug.trim();
  if (!title || !slug) return null;
  return { title, slug };
}

export async function getLegalPage(slug: string): Promise<LegalPage | null> {
  if (!isLegalPageSlug(slug)) {
    return null;
  }

  const basePath = path.join(process.cwd(), "content", "legal", slug);

  try {
    const [metaRaw, bodyHtml] = await Promise.all([
      readFile(`${basePath}.meta.json`, "utf8"),
      readFile(`${basePath}.html`, "utf8"),
    ]);
    const meta = readLegalMeta(metaRaw);
    if (!meta || meta.slug !== slug) return null;

    return {
      title: meta.title,
      slug: meta.slug,
      bodyHtml,
      seoTitle: meta.title,
      seoDescription: null,
    };
  } catch {
    return null;
  }
}
