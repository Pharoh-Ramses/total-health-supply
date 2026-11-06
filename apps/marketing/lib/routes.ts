import { LEGAL_PAGE_SLUGS } from "@/lib/content/get-legal-page";
import { defaultPracticeSolutionSlugs } from "@/lib/content/practice-solution-defaults";

export const ROUTE_KINDS = ["home", "practice", "policy", "contact"] as const;

export type RouteKind = (typeof ROUTE_KINDS)[number];

export type MarketingRoute = {
  kind: RouteKind;
  path: string;
};

const practiceRoutes: MarketingRoute[] = defaultPracticeSolutionSlugs.map(
  (slug) => ({
    kind: "practice",
    path: `/${slug}`,
  }),
);

const policyRoutes: MarketingRoute[] = LEGAL_PAGE_SLUGS.map((slug) => ({
  kind: "policy",
  path: `/${slug}`,
}));

const routes = [
  { kind: "home", path: "/" },
  { kind: "contact", path: "/contact" },
  ...practiceRoutes,
  ...policyRoutes,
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
    ...defaultPracticeSolutionSlugs.map(
      (slug) => `/images/practices/${slug}.jpg`,
    ),
  ];
}
