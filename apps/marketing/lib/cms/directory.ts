import type { SanityImageSource } from "@sanity/image-url";
import { stegaClean } from "next-sanity";

import { imageSourceFromAsset } from "@/lib/cms/images";
import { publicIndexEntries } from "@/lib/cms/index-model";
import type { MarketingSection, PublishedIndex } from "@/lib/cms/types";

export type PublicPracticeLink = {
  id: string;
  label: string;
  href: string;
};

export type PracticeDirectoryMode = "published" | "selected";

export type PracticeDirectoryLink = PublicPracticeLink & {
  image: SanityImageSource | null;
};

export type PracticeDirectoryModel = {
  mode: PracticeDirectoryMode;
  links: PracticeDirectoryLink[];
  omitted: string[];
};

type PracticeDirectorySection = Extract<MarketingSection, { _type: "practiceDirectory" }>;

export type PracticeDirectorySource = Pick<PracticeDirectorySection, "practices"> & {
  mode?: string | null;
};

export const emptyPracticeDirectory: PracticeDirectoryModel = {
  mode: "published",
  links: [],
  omitted: [],
};

function readPracticeDirectoryMode(value: string | null | undefined): PracticeDirectoryMode {
  // Studio initialValue is published. Draft stega and unknown strings are not another mode.
  return value && stegaClean(value).trim() === "selected" ? "selected" : "published";
}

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
  const heroImages = new Map(
    index.pages.map((page) => [
      `/${stegaClean(page.slug).trim()}`,
      imageSourceFromAsset(page.heroImage),
    ]),
  );
  const published = publicPracticeLinks(index).map((link) => ({
    ...link,
    image: heroImages.get(link.href) ?? null,
  }));
  const mode = readPracticeDirectoryMode(section.mode);
  if (mode === "published") {
    return { mode, links: published, omitted: [] };
  }

  const byHref = new Map(published.map((link) => [link.href, link]));
  const links: PracticeDirectoryLink[] = [];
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
      image: match.image,
    });
  }

  return { mode, links, omitted };
}

export function paintPracticeDirectory(linkCount: number, draft: boolean): boolean {
  return linkCount > 0 || draft;
}
