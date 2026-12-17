import {
  marketingPracticePages,
  marketingPolicyPages,
} from "@ths/site-routing";
import { stegaClean } from "next-sanity";

import type { PublishedIndex } from "@/lib/cms/types";
import { policyTitle } from "@/lib/cms/imported-copy";
import type { RouteKind } from "@/lib/routes";

export type IndexEntry = {
  path: string;
  kind: RouteKind;
  title: string;
  label: string;
  updatedAt?: string | null;
  noIndex: boolean;
};

const CODE_ROUTES: IndexEntry[] = [
  {
    path: "/contact",
    kind: "contact",
    title: "Contact",
    label: "Contact",
    noIndex: false,
  },
  {
    path: "/request-a-quote",
    kind: "quote",
    title: "Request pricing",
    label: "Request pricing",
    noIndex: false,
  },
  {
    path: "/how-ordering-works",
    kind: "ordering",
    title: "How ordering works",
    label: "How ordering works",
    noIndex: false,
  },
  {
    path: "/individual-supplies",
    kind: "individual",
    title: "Individual supplies",
    label: "Individual supplies",
    noIndex: false,
  },
  {
    path: "/credit-application",
    kind: "credit",
    title: "Credit application",
    label: "Credit application",
    noIndex: false,
  },
];

const codePaths = new Set(CODE_ROUTES.map((entry) => entry.path));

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
    const title = policyTitle(slug, clean(page.title));
    if (!slug || !title || codePaths.has(`/${slug}`)) continue;
    const label =
      page._type === "practicePage"
        ? clean(page.directoryLabel) || title
        : title;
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

  const fallbacks: IndexEntry[] = [
    {
      path: "/",
      kind: "home",
      title: "Total Health Supply",
      label: "Home",
      noIndex: false,
    },
    ...marketingPracticePages.map(({ slug, title }) => ({
      path: `/${slug}`,
      kind: "practice" as const,
      title,
      label: title,
      noIndex: false,
    })),
    ...marketingPolicyPages.map(({ slug, title }) => ({
      path: `/${slug}`,
      kind: "policy" as const,
      title: policyTitle(slug, title),
      label: policyTitle(slug, title),
      noIndex: false,
    })),
  ];
  const paths = new Set(entries.map((entry) => entry.path));
  entries.push(...fallbacks.filter((entry) => !paths.has(entry.path)));
  entries.push(...CODE_ROUTES);
  return entries;
}

export function publicIndexEntries(index: PublishedIndex): IndexEntry[] {
  return indexEntries(index).filter((entry) => !entry.noIndex);
}

function clean(value: string | null | undefined): string {
  if (!value) return "";
  return stegaClean(value).trim();
}
