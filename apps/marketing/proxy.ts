import { legacyShopPath } from "@ths/site-routing/legacy";
import { NextResponse, type NextRequest } from "next/server";

import { currentOrigins } from "@/lib/origins";

export function proxy(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const origins = currentOrigins();
  const url = request.nextUrl;
  const path = legacyShopPath(new URL(request.url));
  if (path) return NextResponse.redirect(new URL(path, origins.shop));
  if (
    origins.shop !== origins.marketing &&
    (url.pathname === "/cart" || url.pathname === "/checkout")
  ) {
    return NextResponse.redirect(new URL(url.pathname, origins.shop));
  }
}

export const config = {
  matcher: [
    "/",
    "/shop/:path*",
    "/product/:path*",
    "/product-category/:path*",
    "/my-account/:path*",
    "/account/buy-again",
    "/cart",
    "/checkout/:path*",
  ],
};
