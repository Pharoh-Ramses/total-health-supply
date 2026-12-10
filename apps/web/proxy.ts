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
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    "/account(.*)",
    "/cart",
    "/member(.*)",
    "/welcome(.*)",
    "/checkout(.*)",
    "/api/checkout(.*)",
    "/manage(.*)",
    "/__clerk/(.*)",
    // Server actions posted from catalog pages, such as an Rx add to cart, read the session.
    { source: "/((?!_next/static|_next/image).*)", has: [{ type: "header", key: "next-action" }] },
  ],
};
