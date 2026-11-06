import type { NextConfig } from "next";

import {
  marketingShopRedirects,
  readSiteIndexing,
  readSiteTopology,
  SHOP_ASSET_PREFIX,
  SHOP_IMAGE_PATH,
} from "../../packages/site-routing/src/public-site.ts";

const topology = readSiteTopology(process.env);
const siteIndexing = readSiteIndexing(process.env);

const s3EndpointHostname = process.env.AWS_ENDPOINT_URL_S3
  ? new URL(process.env.AWS_ENDPOINT_URL_S3).hostname
  : null;

/**
 * High-value practice landing slugs (canonical paths omit trailing slash).
 *
 * Baseline seed / `defaultPracticeSolutionSlugs` (this stack): medspa, obgyn, sud,
 * assisted-living, concierge-medical, laboratory. Content PRs earlier in the full
 * merge order add peptides-iv, urgent-care, and DPC to defaults — keep those
 * redirects here so trailing-slash legacy hits stay correct once those pages ship.
 *
 * Explicit `/{slug}/` → `/{slug}` rules below are intentional (SEO contract +
 * documented high-value list). They overlap Next’s default `trailingSlash: false`
 * site-wide 308 behavior; we keep them so high-value paths stay visible in config
 * next to cross-path maps like `/shop` → `/products`.
 */
const PRACTICE_REDIRECT_SLUGS = [
  // Baseline defaults
  "medspa-solutions",
  "obgyn-solutions",
  "sud-solutions",
  "assisted-living-solutions",
  "concierge-medical-solutions",
  "laboratory-solutions",
  // Content PRs (full practice list complete after those land)
  "peptides-iv-solutions",
  "urgent-care-solutions",
  "direct-primary-care-solutions",
] as const;

/**
 * Permanent redirects for legacy / alternate live paths.
 *
 * Future Woo product URL map (deferred — do not invent a full ~68k map here):
 * When product redirects are ready, generate entries from a Woo export map, e.g.:
 *
 *   {
 *     source: "/product/:legacySlug",
 *     destination: "/products/:nextSlug",
 *     permanent: true,
 *   }
 *
 * Prefer building that list from a catalog export via a script that emits a typed
 * module imported into `redirects()`, rather than hand-maintaining tens of
 * thousands of rules in this file.
 */
const nextConfig: NextConfig = {
  transpilePackages: ["@ths/backend", "@ths/site-routing"],
  ...(topology.kind === "composite"
    ? {
        assetPrefix: SHOP_ASSET_PREFIX,
        // Next rewrites /shop-static/_next/:path+ to /_next/:path+ itself.
        // images.path uses that same prefix, so the optimizer does not need a second namespace.
        env: {
          NEXT_PUBLIC_THS_SITE_TOPOLOGY: topology.kind,
          NEXT_PUBLIC_SITE_URL: topology.publicOrigin,
          THS_SITE_INDEXING: siteIndexing,
        },
        experimental: {
          serverActions: { allowedOrigins: [topology.publicHost] },
        },
      }
    : {
        env: {
          NEXT_PUBLIC_THS_SITE_TOPOLOGY: "standalone",
          THS_SITE_INDEXING: siteIndexing,
        },
      }),
  images: {
    ...(topology.kind === "composite" ? { path: SHOP_IMAGE_PATH } : {}),
    formats: ["image/avif", "image/webp"],
    qualities: [75],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "totalhealth.supply",
        pathname: "/wp-content/uploads/**",
      },
      {
        protocol: "https",
        hostname: "www.totalhealth.supply",
        pathname: "/wp-content/uploads/**",
      },
      {
        protocol: "https",
        hostname: "totalhealthsupply.com",
      },
      {
        protocol: "https",
        hostname: "**.totalhealthsupply.com",
      },
      {
        protocol: "https",
        hostname: "*.storage.dev",
      },
      {
        protocol: "https",
        hostname: "*.tigris.dev",
      },
      ...(s3EndpointHostname
        ? [
            {
              protocol: "https" as const,
              hostname: s3EndpointHostname,
            },
          ]
        : []),
    ],
  },

  async redirects() {
    const practiceTrailingSlash = PRACTICE_REDIRECT_SLUGS.map((slug) => ({
      source: `/${slug}/`,
      destination: `/${slug}`,
      permanent: true,
    }));

    return [
      ...practiceTrailingSlash,

      ...marketingShopRedirects.map((rule) => ({
        source: rule.source,
        destination: rule.destination,
        permanent: true,
      })),
    ];
  },
};

export default nextConfig;
