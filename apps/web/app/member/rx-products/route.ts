import { NextResponse } from "next/server";

import { rxProductsForShopper } from "@/lib/catalog/rx-access";

// Catalog pages render the same for every viewer, without Rx prices. A shopper
// with Rx approval reads them here, under /member, where the proxy reads the session.
export async function GET(request: Request) {
  const slugs = [...new Set(new URL(request.url).searchParams.getAll("slug"))];
  return NextResponse.json(
    { bySlug: await rxProductsForShopper(slugs) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
