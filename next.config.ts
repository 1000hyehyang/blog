import type { NextConfig } from "next";

import { remoteImagePatterns } from "./src/config/images";

const nextConfig: NextConfig = {
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: false,
  distDir: process.env.BLOG_E2E === "1" ? ".next/e2e" : ".next",
  devIndicators: false,
  allowedDevOrigins: ["127.0.0.1"],
  outputFileTracingIncludes: { "/*": ["./content/posts/**/*.md"] },
  async headers() {
    const headers = [{ key: "X-Content-Type-Options", value: "nosniff" }];
    if (process.env.VERCEL_ENV === "preview")
      headers.push({ key: "X-Robots-Tag", value: "noindex" });
    return [{ source: "/:path*", headers }];
  },
  images: {
    remotePatterns: remoteImagePatterns,
  },
  experimental: {
    agentUpgrade: false,
    staleTimes: {
      static: 30,
      dynamic: 0,
    },
  },
};

export default nextConfig;
