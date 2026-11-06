import type { NextConfig } from "next";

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
  transpilePackages: ["@ths/backend"],
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75],
    remotePatterns,
  },
};

export default nextConfig;
