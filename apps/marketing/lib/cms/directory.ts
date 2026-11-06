import { stegaClean } from "next-sanity";

import { publicIndexEntries } from "@/lib/cms/index-model";
import type { MarketingSection, PublishedIndex } from "@/lib/cms/types";

export type PublicPracticeLink = {
  id: string;
  label: string;
  href: string;
};

export type PracticeDirectoryModel = {
  links: PublicPracticeLink[];
  omitted: string[];
};

export type PracticeDirectorySource = Pick<
  Extract<MarketingSection, { _type: "practiceDirectory" }>,
  "mode" | "practices"
>;

export function publicPracticeLinks(index: PublishedIndex): PublicPracticeLink[] {
  return publicIndexEntries(index)
    .filter((entry) => entry.kind === "practice")
    .map((entry) => ({
      id: entry.path,
      label: entry.label,
      href: entry.path,
    }));
}

export function resolvePracticeDirectory(
  section: PracticeDirectorySource,
  index: PublishedIndex,
): PracticeDirectoryModel {
  const published = publicPracticeLinks(index);
  if (section.mode === "published") {
    return { links: published, omitted: [] };
  }
  if (section.mode !== "selected") {
    const unreachable: never = section.mode;
    return unreachable;
  }

  const byHref = new Map(published.map((link) => [link.href, link]));
  const links: PublicPracticeLink[] = [];
  const omitted: string[] = [];
  const seen = new Set<string>();

  for (const practice of section.practices ?? []) {
    const slug = stegaClean(practice.slug).trim();
    const href = slug ? `/${slug}` : "";
    const label =
      stegaClean(practice.directoryLabel).trim() || stegaClean(practice.title).trim();
    const match = href ? byHref.get(href) : undefined;
    if (!match) {
      omitted.push(label || practice._id);
      continue;
    }
    if (seen.has(href)) continue;
    seen.add(href);
    links.push({
      id: practice._id,
      label: label || match.label,
      href,
    });
  }

  return { links, omitted };
}

export function paintPracticeDirectory(linkCount: number, draft: boolean): boolean {
  return linkCount > 0 || draft;
}
