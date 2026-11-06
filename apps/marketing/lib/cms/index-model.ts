import { stegaClean } from "next-sanity";

import type { PublishedIndex } from "@/lib/cms/types";

export type IndexEntry = {
  path: string;
  kind: "home" | "practice" | "landing" | "policy" | "contact";
  title: string;
  label: string;
  updatedAt?: string | null;
  noIndex: boolean;
};

const CODE_CONTACT: IndexEntry = {
  path: "/contact",
  kind: "contact",
  title: "Contact",
  label: "Contact",
  noIndex: false,
};

export function indexEntries(index: PublishedIndex): IndexEntry[] {
  const entries: IndexEntry[] = [];
  const homeTitle = clean(index.home?.title);
  if (index.home && homeTitle) {
    entries.push({
      path: "/",
      kind: "home",
      title: homeTitle,
      label: homeTitle,
      updatedAt: index.home._updatedAt,
      noIndex: index.home.noIndex === true,
    });
  }

  for (const page of index.pages) {
    const slug = clean(page.slug);
    const title = clean(page.title);
    if (!slug || !title) continue;
    const label =
      page._type === "practicePage" ? clean(page.directoryLabel) || title : title;
    entries.push({
      path: `/${slug}`,
      kind:
        page._type === "practicePage"
          ? "practice"
          : page._type === "policyPage"
            ? "policy"
            : "landing",
      title,
      label,
      updatedAt: page._updatedAt,
      noIndex: page.noIndex === true,
    });
  }

  entries.push(CODE_CONTACT);
  return entries;
}

export function publicIndexEntries(index: PublishedIndex): IndexEntry[] {
  return indexEntries(index).filter((entry) => !entry.noIndex);
}

function clean(value: string | null | undefined): string {
  if (!value) return "";
  return stegaClean(value).trim();
}
