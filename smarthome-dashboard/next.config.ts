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
};

export default nextConfig;
