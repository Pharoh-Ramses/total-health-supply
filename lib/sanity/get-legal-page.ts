import { readFile } from "node:fs/promises";
import path from "node:path";

import type { LegalPage } from "@/lib/sanity/legal-page-types";
import { legalPageBySlugQuery } from "@/lib/sanity/queries";
import { client } from "@/sanity/lib/client";

const LEGAL_PAGE_SLUGS = [
  "privacy-policy",
  "fulfillment-policy-page",
  "credit-program-terms-and-conditions",
] as const;

export type LegalPageSlug = (typeof LEGAL_PAGE_SLUGS)[number];

export function isLegalPageSlug(slug: string): slug is LegalPageSlug {
  return LEGAL_PAGE_SLUGS.includes(slug as LegalPageSlug);
}

async function getDefaultLegalPage(slug: LegalPageSlug): Promise<LegalPage | null> {
  const basePath = path.join(process.cwd(), "content", "legal", slug);

  try {
    const [metaRaw, bodyHtml] = await Promise.all([
      readFile(`${basePath}.meta.json`, "utf8"),
      readFile(`${basePath}.html`, "utf8"),
    ]);
    const meta = JSON.parse(metaRaw) as { title: string; slug: string };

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

export async function getLegalPage(slug: string): Promise<LegalPage | null> {
  if (!isLegalPageSlug(slug)) {
    return null;
  }

  const cmsPage = await client.fetch<LegalPage | null>(legalPageBySlugQuery, {
    slug,
  });

  if (cmsPage?.bodyHtml) {
    return cmsPage;
  }

  const fallback = await getDefaultLegalPage(slug);
  if (!fallback) {
    return cmsPage;
  }

  if (cmsPage) {
    return {
      ...fallback,
      ...cmsPage,
      bodyHtml: cmsPage.bodyHtml ?? fallback.bodyHtml,
    };
  }

  return fallback;
}
