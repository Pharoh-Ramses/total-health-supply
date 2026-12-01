import {
  marketingPracticePages,
  marketingPolicyPages,
} from "@ths/site-routing";

export const ROUTE_KINDS = [
  "home",
  "practice",
  "landing",
  "policy",
  "contact",
  "quote",
  "ordering",
  "individual",
  "credit",
] as const;

export type RouteKind = (typeof ROUTE_KINDS)[number];

export type MarketingRoute = {
  kind: RouteKind;
  path: string;
};

const routes = [
  { kind: "home", path: "/" },
  { kind: "contact", path: "/contact" },
  { kind: "quote", path: "/request-a-quote" },
  { kind: "ordering", path: "/how-ordering-works" },
  { kind: "individual", path: "/individual-supplies" },
  { kind: "credit", path: "/credit-application" },
  ...marketingPracticePages.map(({ slug }) => ({
    kind: "practice" as const,
    path: `/${slug}`,
  })),
  ...marketingPolicyPages.map(({ slug }) => ({
    kind: "policy" as const,
    path: `/${slug}`,
  })),
] as const satisfies readonly MarketingRoute[];

export function marketingRoutes(): readonly MarketingRoute[] {
  return routes;
}

export function isMarketingPath(path: string): boolean {
  return routes.some((route) => route.path === path);
}

export function marketingAssetPaths(): readonly string[] {
  return [
    "/ths-logo.svg",
    "/favicon-32x32.png",
    "/favicon-16x16.png",
    "/apple-touch-icon.png",
    "/android-chrome-192x192.png",
    "/android-chrome-512x512.png",
    "/images/practices/assisted-living-solutions.jpg",
    "/images/practices/concierge-medical-solutions.jpg",
    "/images/practices/direct-primary-care-solutions.jpg",
    "/images/practices/laboratory-solutions.jpg",
    "/images/practices/medspa-solutions.jpg",
    "/images/practices/obgyn-solutions.jpg",
    "/images/practices/peptides-iv-solutions.jpg",
    "/images/practices/sud-solutions.jpg",
    "/images/practices/urgent-care-solutions.jpg",
  ];
}
