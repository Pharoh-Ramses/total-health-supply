import { readFile } from "node:fs/promises";
import path from "node:path";

import { getPayloadClient } from "@/lib/payload/client";
import { asString } from "@/lib/payload/mappers";
import type { LegalPage } from "@/lib/payload/legal-page-types";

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

async function getPayloadLegalPage(slug: string): Promise<LegalPage | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "legal-pages",
    depth: 0,
    limit: 1,
    where: { slug: { equals: slug } },
  });

  const doc = result.docs[0] as unknown as Record<string, unknown> | undefined;
  if (!doc) return null;

  const seo =
    typeof doc.seo === "object" && doc.seo !== null
      ? (doc.seo as Record<string, unknown>)
      : {};

  return {
    title: asString(doc.title) ?? "Legal page",
    slug: asString(doc.slug) ?? slug,
    bodyHtml: asString(doc.bodyHtml),
    seoTitle: asString(seo.metaTitle),
    seoDescription: asString(seo.metaDescription),
  };
}

export async function getLegalPage(slug: string): Promise<LegalPage | null> {
  if (!isLegalPageSlug(slug)) {
    return null;
  }

  const cmsPage = await getPayloadLegalPage(slug);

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
