import { NextResponse } from "next/server";

import { readSavedProductsStore, setProductSaved } from "@/lib/members/shopper";

// Catalog pages sit outside the Clerk proxy matcher, so a server action posted
// from one cannot read auth(). Save buttons call this route under /member,
// which the proxy covers.

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  return NextResponse.json(await readSavedProductsStore(), { headers: noStore });
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const { skuId, saved } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof skuId !== "string" || typeof saved !== "boolean") {
    return NextResponse.json({ ok: false, refusal: { code: "bad_request", message: "Send skuId and saved." } }, { status: 400 });
  }
  return NextResponse.json(await setProductSaved(skuId, saved), { headers: noStore });
}
