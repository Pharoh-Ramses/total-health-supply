import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@ths/backend"],
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  outputFileTracingIncludes: {
    "/training/media/*": ["../../docs/inventory-training/*.{mp4,vtt}"],
  },
};

export default nextConfig;
