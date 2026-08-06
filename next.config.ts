import { withPayload } from "@payloadcms/next/withPayload";
import type { NextConfig } from "next";

const s3EndpointHostname = process.env.AWS_ENDPOINT_URL_S3
  ? new URL(process.env.AWS_ENDPOINT_URL_S3).hostname
  : null;

/**
 * High-value practice landing slugs (canonical paths omit trailing slash).
 * Keep in sync with `defaultPracticeSolutionSlugs` / seed as new practices ship.
 */
const PRACTICE_REDIRECT_SLUGS = [
  "medspa-solutions",
  "obgyn-solutions",
  "sud-solutions",
  "assisted-living-solutions",
  "concierge-medical-solutions",
  "laboratory-solutions",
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
