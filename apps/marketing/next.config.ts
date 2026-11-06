import type { NextConfig } from "next";

import {
  marketingShopRedirects,
  readSiteIndexing,
  readSiteTopology,
  shopRewriteSources,
} from "../../packages/site-routing/src/public-site.ts";

const topology = readSiteTopology(process.env);
const siteIndexing = readSiteIndexing(process.env);

const s3EndpointHostname = process.env.AWS_ENDPOINT_URL_S3
  ? new URL(process.env.AWS_ENDPOINT_URL_S3).hostname
  : null;

const remotePatterns: NonNullable<
  NonNullable<NextConfig["images"]>["remotePatterns"]
> = [
  { protocol: "https", hostname: "images.unsplash.com" },
  { protocol: "https", hostname: "cdn.sanity.io" },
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
  { protocol: "https", hostname: "totalhealthsupply.com" },
  { protocol: "https", hostname: "**.totalhealthsupply.com" },
  { protocol: "https", hostname: "*.storage.dev" },
  { protocol: "https", hostname: "*.tigris.dev" },
];

if (s3EndpointHostname) {
  remotePatterns.push({ protocol: "https", hostname: s3EndpointHostname });
}

const nextConfig: NextConfig = {
  transpilePackages: ["@ths/backend", "@ths/site-routing"],
  ...(topology.kind === "composite"
    ? {
        env: {
          NEXT_PUBLIC_MARKETING_URL: topology.publicOrigin,
          NEXT_PUBLIC_SHOP_URL: topology.publicOrigin,
          NEXT_PUBLIC_THS_SITE_TOPOLOGY: topology.kind,
          THS_SITE_INDEXING: siteIndexing,
        },
      }
    : {
        env: {
          NEXT_PUBLIC_THS_SITE_TOPOLOGY: "standalone",
          THS_SITE_INDEXING: siteIndexing,
        },
      }),
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75],
    remotePatterns,
  },
  async redirects() {
    if (topology.kind !== "composite") return [];
    return marketingShopRedirects.map((rule) => ({
      source: rule.source,
      destination: rule.destination,
      permanent: true,
    }));
  },
  async rewrites() {
    if (topology.kind !== "composite") {
      return { beforeFiles: [], afterFiles: [], fallback: [] };
    }
    const upstream = topology.upstreamOrigin;
    return {
      beforeFiles: shopRewriteSources().map((source) => ({
        source,
        destination: `${upstream}${source}`,
      })),
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
