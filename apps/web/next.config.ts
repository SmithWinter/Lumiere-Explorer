import { createRequire } from "node:module";
import path from "node:path";
import type { NextConfig } from "next";

// The monorepo keeps one .env at the repository root; Next only reads the app directory by default.
const repositoryRoot = path.resolve(__dirname, "../..");
const nextRequire = createRequire(require.resolve("next/package.json"));
const { loadEnvConfig } = nextRequire("@next/env") as {
  loadEnvConfig: (directory: string, dev?: boolean) => unknown;
};
loadEnvConfig(repositoryRoot, process.env.NODE_ENV === "development");

// Baked into the client bundle at build time: either a path on the same origin ("/api") or an absolute
// http(s) URL of the API. Anything else would produce broken requests in the browser, so fail the build.
function resolveApiUrl(value: string | undefined) {
  const apiUrl = value?.trim() || "/api";
  const isRelativePath = apiUrl.startsWith("/") && !apiUrl.startsWith("//");
  const isHttpUrl = URL.canParse(apiUrl) && /^https?:$/.test(new URL(apiUrl).protocol);
  if (!isRelativePath && !isHttpUrl) {
    throw new Error(
      `Invalid WIKIEXPLORER_NEXT_PUBLIC_API_URL "${apiUrl}": use a path starting with "/" (for example /api) or an http(s) URL (for example http://localhost:4000/api).`,
    );
  }
  return apiUrl;
}

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: repositoryRoot,
  turbopack: { root: repositoryRoot },
  trailingSlash: true,
  env: {
    WIKIEXPLORER_NEXT_PUBLIC_API_URL: resolveApiUrl(process.env.WIKIEXPLORER_NEXT_PUBLIC_API_URL),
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
