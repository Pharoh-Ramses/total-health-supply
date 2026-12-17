import { legacyShopPath } from "@ths/site-routing/legacy";
import { NextResponse } from "next/server";
import { getLinkOrigins } from "@/lib/link-origins";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher([
  "/account(.*)",
  "/member(.*)",
  "/welcome(.*)",
  "/checkout(.*)",
  "/api/checkout(.*)",
  "/manage(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  if (req.method === "GET" || req.method === "HEAD") {
    const path =
      legacyShopPath(new URL(req.url)) ??
      (req.nextUrl.pathname === "/" ? "/products" : null);
    if (path)
      return NextResponse.redirect(new URL(path, getLinkOrigins().shop));
  }
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    "/",
    "/shop/:path*",
    "/product/:path*",
    "/product-category/:path*",
    "/my-account/:path*",
    "/account(.*)",
    "/cart",
    "/member(.*)",
    "/welcome(.*)",
    "/checkout(.*)",
    "/api/checkout(.*)",
    "/manage(.*)",
    "/__clerk/(.*)",
    // Server actions posted from catalog pages, such as an Rx add to cart, read the session.
    {
      source: "/((?!_next/static|_next/image).*)",
      has: [{ type: "header", key: "next-action" }],
    },
  ],
};
