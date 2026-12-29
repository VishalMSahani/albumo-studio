import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  // The token dependency is installed locally; no workspace-wide watching needed.
  turbopack: { root: process.cwd() },
  distDir: process.env.ALBUMO_TEST_MODE === "1" ? ".next-smoke" : ".next",
  experimental: {
    turbopackFileSystemCacheForDev: false,
  },
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/projects/:id/preview",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/g/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};
export default nextConfig;
