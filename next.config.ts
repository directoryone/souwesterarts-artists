import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sanitize-html"],
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
    // Size the static-generation worker pool against available memory rather
    // than core count. Without it ~10% of production builds died with SIGKILL
    // / "Out of Memory", and a dead build is silent: the repo takes the version
    // bump, the build fails, and the site keeps serving the previous release.
    memoryBasedWorkersCount: true,
    // Lowers webpack's peak memory during compile. great-work-guild OOM'd twice
    // in a row on v1.0.960 after flipbooks added pdf.js to the client bundle.
    webpackMemoryOptimizations: true,
  },
  async rewrites() {
    return [
      { source: "/:key([a-zA-Z0-9\\-]{8,128}).txt", destination: "/api/indexnow-key" },
    ];
  },
  images: {
    // Every (image, width) variant the optimizer builds is a full fetch of the
    // original from Supabase storage, and storage only sends max-age=3600, so
    // variants expired hourly. One crawl on 2026-12-02 pulled 4.7 GB of cached
    // egress — the free plan's whole month. Fewer widths and a week-long cache
    // cut both the fan-out and the refetches. 7 days, not longer, because the
    // site scanner re-uploads covers to the same path.
    minimumCacheTTL: 604800,
    // This Vercel team is on Hobby and ran out of image optimization on
    // 2026-12-03: every uncached variant answered 402 and images broke site-wide.
    // Serve the stored originals directly instead (they were recompressed to
    // ≤2000px the same day). Remove this line to go back to the optimizer.
    unoptimized: true,
    deviceSizes: [640, 828, 1200, 1920],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
      {
        protocol: "https",
        hostname: "souwesterlodge.com",
      },
    ],
  },
};

// widenClientFileUpload + sourcemap generation are only useful when there's
// an auth token to actually upload them — without one (this spawn has none
// configured) the build was doing the expensive file-widening/sourcemap work
// every time and then discarding it, which was a real contributor to
// build-time OOM kills. Skip that work entirely when there's no token;
// runtime error capture (DSN-based) is unaffected either way.
const hasSentryAuthToken = !!process.env.SENTRY_AUTH_TOKEN;

export default withSentryConfig(nextConfig, {
  org: "chris-bolton",
  project: "directoryone",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: hasSentryAuthToken,
  disableLogger: true,
  sourcemaps: {
    disable: !hasSentryAuthToken,
  },
});
