import { NextResponse } from "next/server";

import { searchProducts } from "@/lib/payload/queries";

export const runtime = "nodejs";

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

  try {
    const results = await searchProducts(q, limit);

    return NextResponse.json(
      { results, query: q },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      },
    );
  } catch (error) {
    console.error("[search] Payload query failed", error);
    return NextResponse.json(
      { results: [], query: q, error: "Search temporarily unavailable" },
      { status: 503 },
    );
  }
}
