import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A stray ~/package-lock.json made Next pick the home folder as the workspace root.
  turbopack: { root: path.resolve(__dirname) },
  // The dashboard is opened by its LAN IP, not just localhost (see CLAUDE.md
  // "Network scope"). The dev server only lets localhost use its live-reload
  // socket and /_next dev resources, so allow the private (home network)
  // address ranges too. Dev-only: `next start` ignores this.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  // Next 16 keeps a dev build cache on disk (.next/dev) between restarts. Here it has
  // twice kept serving an old globals.css after edits, even across a restart, so it's
  // off: dev starts a little slower, but always shows the current styles.
  experimental: { turbopackFileSystemCacheForDev: false },
};

export default nextConfig;
