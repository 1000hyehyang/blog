import type { NextConfig } from "next";

import { remoteImagePatterns } from "./src/config/images";

const searchBots =
  /bot|spider|crawler|Yeti|Google-|\w-Google|googleweblight|Slurp|yandex|sogou|ia_archiver/;
const previewBots =
  /BingPreview|Chrome-Lighthouse|tumblr|vkShare|quora link preview|facebookexternalhit|facebookcatalog|WhatsApp|SkypeUriPreview/;

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  agentRules: false,
  cacheComponents: true,
  htmlLimitedBots: new RegExp(
    `${searchBots.source}|${previewBots.source}`,
    "i",
  ),
  partialPrefetching: false,
  distDir: process.env.BLOG_E2E === "1" ? ".next/e2e" : ".next",
  devIndicators: false,
  allowedDevOrigins: ["127.0.0.1"],
  outputFileTracingIncludes: { "/*": ["./content/posts/**/*.md"] },
  async headers() {
    const headers = [...securityHeaders];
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
