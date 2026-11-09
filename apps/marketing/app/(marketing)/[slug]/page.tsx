import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { stegaClean } from "next-sanity";

import { EditorialFallbackPage } from "@/components/editorial-fallback-page";
import { getEditorialFallback } from "@/lib/content/editorial-fallback";
import { MarketingDocument } from "@/components/cms/marketing-document";
import { parseSlug } from "@/lib/cms/paths";
import { readMarketingPage } from "@/lib/cms/readers";
import {
  buildPageMetadata,
  SITE_DEFAULT_DESCRIPTION,
} from "@/lib/seo/metadata";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const slug = parseSlug((await params).slug);
  if (!slug) {
    return buildPageMetadata({
      title: "Page not found",
      path: "/",
      noIndex: true,
    });
  }
  const path = `/${slug}` as const;
  const draft = (await draftMode()).isEnabled;
  const page = await readMarketingPage(path, { stega: false });
  if (!page) {
    const fallback = await getEditorialFallback(slug);
    if (!fallback)
      return buildPageMetadata({
        title: "Page not found",
        path,
        noIndex: true,
      });
    const description =
      fallback.kind === "practice"
        ? (fallback.page.seoDescription ?? fallback.page.description)
        : fallback.page.seoDescription;
    return buildPageMetadata({
      title: fallback.page.seoTitle ?? fallback.page.title,
      description,
      image:
        fallback.kind === "practice" ? fallback.page.heroImageUrl : undefined,
      path,
      noIndex: draft,
    });
  }
  return buildPageMetadata({
    title:
      stegaClean(page.seo?.title)?.trim() || stegaClean(page.title) || slug,
    description:
      stegaClean(page.seo?.description)?.trim() || SITE_DEFAULT_DESCRIPTION,
    path,
    noIndex: draft || page.seo?.noIndex === true,
  });
}

export default async function SlugRoute({ params }: PageProps) {
  const slug = parseSlug((await params).slug);
  if (!slug) notFound();
  const path = `/${slug}` as const;
  const page = await readMarketingPage(path);
  if (page) return <MarketingDocument page={page} path={path} />;
  const fallback = await getEditorialFallback(slug);
  if (!fallback) notFound();
  return <EditorialFallbackPage fallback={fallback} />;
}
