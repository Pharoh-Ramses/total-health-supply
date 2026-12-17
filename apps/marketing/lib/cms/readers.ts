import "server-only";

import { draftMode } from "next/headers";
import { createClient, type QueryParams } from "next-sanity";

import { assertSingleLeadingHero } from "@/lib/cms/paths";
import { customerPage } from "@/lib/cms/imported-copy";
import { PAGE_BY_PATH_QUERY, PUBLISHED_INDEX_QUERY } from "@/lib/cms/queries";
import type { MarketingPage, PublishedIndex } from "@/lib/cms/types";
import {
  apiVersion,
  dataset,
  editorialTag,
  projectId,
  publishedRevalidateSeconds,
  studioUrl,
} from "@/sanity/project";

type ReadOptions = {
  stega?: boolean;
};

function contentClient(token?: string) {
  return createClient({
    projectId,
    dataset,
    apiVersion,
    useCdn: false,
    token,
    stega: {
      enabled: true,
      studioUrl,
    },
  });
}

async function editorialFetch<T>(
  query: string,
  params: QueryParams,
  options: ReadOptions,
): Promise<T> {
  const draft = (await draftMode()).isEnabled;
  const token = process.env.SANITY_API_READ_TOKEN?.trim();
  if (draft && !token) {
    throw new Error("Draft mode requires SANITY_API_READ_TOKEN.");
  }

  const client = contentClient(draft ? token : undefined);
  if (draft) {
    return client.fetch<T>(query, params, {
      perspective: "drafts",
      useCdn: false,
      stega: options.stega ?? true,
      cache: "no-store",
    });
  }

  return client.fetch<T>(query, params, {
    perspective: "published",
    useCdn: false,
    stega: false,
    next: {
      revalidate: publishedRevalidateSeconds,
      tags: [editorialTag],
    },
  });
}

export async function readMarketingPage(
  path: "/" | `/${string}`,
  options: ReadOptions = {},
): Promise<MarketingPage | null> {
  const slug = path === "/" ? "" : path.slice(1);
  const result = await editorialFetch<{
    count: number;
    page: MarketingPage | null;
  }>(PAGE_BY_PATH_QUERY, { path, slug }, options);

  if (result.count > 1) {
    throw new Error(`More than one published document matches ${path}.`);
  }
  if (result.count !== 1 || !result.page) return null;

  const sections = result.page.sections ?? [];
  const heroError = assertSingleLeadingHero(sections);
  if (heroError) {
    throw new Error(`${path}: ${heroError}`);
  }
  return customerPage({ ...result.page, sections });
}

export async function readPublishedIndex(
  options: ReadOptions = {},
): Promise<PublishedIndex> {
  return editorialFetch<PublishedIndex>(PUBLISHED_INDEX_QUERY, {}, options);
}

export function readTokenClient() {
  const token = process.env.SANITY_API_READ_TOKEN?.trim();
  if (!token) return null;
  return contentClient(token);
}
