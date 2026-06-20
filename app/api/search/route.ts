import { NextResponse } from "next/server";

import { client } from "@/sanity/lib/client";
import { searchProductsQuery } from "@/lib/sanity/queries";
import type { SearchResult } from "@/lib/sanity/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const limit = Math.min(
    Math.max(Number(searchParams.get("limit") ?? 12), 1),
    48,
  );

  if (q.length < 2) {
    return NextResponse.json({ results: [], query: q });
  }

  const term = `${q}*`;
  const exactSku = q.toUpperCase();

  const results = await client.fetch<SearchResult[]>(
    searchProductsQuery,
    { term, exactSku, limit },
    {
      next: { revalidate: 60, tags: ["search"] },
    },
  );

  return NextResponse.json(
    { results, query: q },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    },
  );
}
