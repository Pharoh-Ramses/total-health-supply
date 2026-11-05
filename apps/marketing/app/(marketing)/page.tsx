import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { stegaClean } from "next-sanity";

import { MarketingDocument } from "@/components/cms/marketing-document";
import { readMarketingPage } from "@/lib/cms/readers";
import { buildPageMetadata, SITE_DEFAULT_DESCRIPTION } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return metadataForPath("/");
}

export default async function HomePage() {
  const page = await readMarketingPage("/");
  if (!page) notFound();
  return <MarketingDocument page={page} path="/" />;
}

async function metadataForPath(path: "/"): Promise<Metadata> {
  const draft = (await draftMode()).isEnabled;
  const page = await readMarketingPage(path, { stega: false });
  if (!page) {
    return buildPageMetadata({ title: "Page not found", path, noIndex: true });
  }
  return buildPageMetadata({
    title: stegaClean(page.seo?.title)?.trim() || stegaClean(page.title) || "Home",
    description: stegaClean(page.seo?.description)?.trim() || SITE_DEFAULT_DESCRIPTION,
    path,
    noIndex: draft || page.seo?.noIndex === true,
  });
}
