import type { NextConfig } from "next";

import {
  marketingShopRedirects,
  readSiteIndexing,
  readLinkOrigins,
  readSiteTopology,
  SHOP_ASSET_PREFIX,
  SHOP_IMAGE_PATH,
  shopEditorialRedirects,
} from "../../packages/site-routing/src/public-site.ts";

const topology = readSiteTopology(process.env);
const siteIndexing = readSiteIndexing(process.env);
const routingEnv = {
  ...process.env,
  NEXT_PUBLIC_THS_SITE_TOPOLOGY: topology.kind,
};
const origins = readLinkOrigins(routingEnv, "shop");

const s3EndpointHostname = process.env.AWS_ENDPOINT_URL_S3
  ? new URL(process.env.AWS_ENDPOINT_URL_S3).hostname
  : null;

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_MARKETING_URL: origins.marketing,
    NEXT_PUBLIC_SHOP_URL: origins.shop,
    NEXT_PUBLIC_SITE_URL: origins.shop,
    NEXT_PUBLIC_THS_SITE_TOPOLOGY: topology.kind,
    THS_SITE_INDEXING: siteIndexing,
  },
  transpilePackages: ["@ths/backend", "@ths/site-routing"],
  ...(topology.kind === "composite"
    ? {
        assetPrefix: SHOP_ASSET_PREFIX,
        // Next rewrites /shop-static/_next/:path+ to /_next/:path+ itself.
        // images.path uses that same prefix, so the optimizer does not need a second namespace.
        experimental: {
          serverActions: { allowedOrigins: [topology.publicHost] },
        },
      }
    : {}),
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
        hostname: "*.convex.cloud",
        pathname: "/api/storage/**",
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
    return [
      { source: "/", destination: "/products", permanent: false },
      ...marketingShopRedirects.map((rule) => ({
        source: rule.source,
        destination: rule.destination,
        permanent: true,
      })),

      ...shopEditorialRedirects(routingEnv),
    ];
  },
};

export default nextConfig;
