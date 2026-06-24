import { withPayload } from "@payloadcms/next/withPayload";
import type { NextConfig } from "next";

const s3EndpointHostname = process.env.AWS_ENDPOINT_URL_S3
  ? new URL(process.env.AWS_ENDPOINT_URL_S3).hostname
  : null;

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
};

export default withPayload(nextConfig);
