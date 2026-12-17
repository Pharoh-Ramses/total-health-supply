import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@ths/backend"],
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  outputFileTracingIncludes: {
    "/training/media/*": ["../../docs/*-training/*.vtt"],
  },
};

export default nextConfig;
