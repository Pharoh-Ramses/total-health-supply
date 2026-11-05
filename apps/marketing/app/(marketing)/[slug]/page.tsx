import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { stegaClean } from "next-sanity";

import { MarketingDocument } from "@/components/cms/marketing-document";
import { parseSlug } from "@/lib/cms/paths";
import { readMarketingPage } from "@/lib/cms/readers";
import { buildPageMetadata, SITE_DEFAULT_DESCRIPTION } from "@/lib/seo/metadata";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const slug = parseSlug((await params).slug);
  if (!slug) {
    return buildPageMetadata({ title: "Page not found", path: "/", noIndex: true });
  }
  const path = `/${slug}` as const;
  const draft = (await draftMode()).isEnabled;
  const page = await readMarketingPage(path, { stega: false });
  if (!page) {
    return buildPageMetadata({ title: "Page not found", path, noIndex: true });
  }
  return buildPageMetadata({
    title: stegaClean(page.seo?.title)?.trim() || stegaClean(page.title) || slug,
    description: stegaClean(page.seo?.description)?.trim() || SITE_DEFAULT_DESCRIPTION,
    path,
    noIndex: draft || page.seo?.noIndex === true,
  });
}

export default async function SlugRoute({ params }: PageProps) {
  const slug = parseSlug((await params).slug);
  if (!slug) notFound();
  const path = `/${slug}` as const;
  const page = await readMarketingPage(path);
  if (!page) notFound();
  return <MarketingDocument page={page} path={path} />;
}
