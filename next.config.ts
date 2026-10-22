import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  env: {
    WIKIEXPLORER_NEXT_PUBLIC_API_URL: process.env.WIKIEXPLORER_NEXT_PUBLIC_API_URL ?? "/api",
  },
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    unoptimized: true,
  },
  async headers() {
    const developmentAssetHeaders =
      process.env.NODE_ENV === "development"
        ? [{ key: "Cache-Control", value: "no-store" }]
        : [];
    const routes = [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];

    if (developmentAssetHeaders.length > 0) {
      routes.unshift({
        source: "/_next/static/:path*",
        headers: developmentAssetHeaders,
      });
    }

    return routes;
  },
};

export default nextConfig;
