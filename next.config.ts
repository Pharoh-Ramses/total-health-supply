import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
      },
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
    ],
  },
};

export default nextConfig;
