import { withPayload } from "@payloadcms/next/withPayload";
import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

const s3EndpointHostname = process.env.AWS_ENDPOINT_URL_S3
  ? new URL(process.env.AWS_ENDPOINT_URL_S3).hostname
  : null;

/**
 * High-value practice landing slugs (canonical paths omit trailing slash).
 *
 * Baseline seed / `defaultPracticeSolutionSlugs` (this stack): medspa, obgyn, sud,
 * assisted-living, concierge-medical, laboratory. Content PRs earlier in the full
 * merge order add peptides-iv, urgent-care, and DPC to defaults/seed — keep those
 * redirects here so trailing-slash legacy hits stay correct once those pages ship.
 *
 * Explicit `/{slug}/` → `/{slug}` rules below are intentional (SEO contract +
 * documented high-value list). They overlap Next’s default `trailingSlash: false`
 * site-wide 308 behavior; we keep them so high-value paths stay visible in config
 * next to cross-path maps like `/shop` → `/products`.
 */
const PRACTICE_REDIRECT_SLUGS = [
  // Baseline defaults / seed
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
 *     source: "/product/:legacySlug",       // or "/product/:slug/"
 *     destination: "/products/:nextSlug",   // mapped Next catalog slug
 *     permanent: true,
 *   }
 *
 * Prefer building that list from `woocommerce-export.json` (or a dedicated CSV)
 * via a script that emits a typed module imported into `redirects()`, rather
 * than hand-maintaining tens of thousands of rules in this file.
 */
const nextConfig: NextConfig = {
  transpilePackages: ["@ths/backend"],
  // sharp@0.35 loads libvips from a sibling optional package that NFT often
  // omits on Vercel (ERR_DLOPEN_FAILED: libvips-cpp.so.*). Trace monorepo-root
  // linux-x64 binaries into every serverless function that may import Payload.
  outputFileTracingRoot: monorepoRoot,
  outputFileTracingIncludes: {
    "/*": [
      "../../node_modules/@img/sharp-libvips-linux-x64/**/*",
      "../../node_modules/@img/sharp-linux-x64/**/*",
      "../../node_modules/sharp/**/*",
    ],
  },
  serverExternalPackages: ["sharp", "@img/sharp-libvips-linux-x64", "@img/sharp-linux-x64"],
  images: {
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

      // Legacy storefront path → Next catalog index
      {
        source: "/shop",
        destination: "/products",
        permanent: true,
      },
      {
        source: "/shop/",
        destination: "/products",
        permanent: true,
      },
    ];
  },
};

export default withPayload(nextConfig);
