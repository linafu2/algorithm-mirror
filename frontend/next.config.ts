import path from "node:path";

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the project root so a lockfile in a parent directory (e.g. the home
  // folder) cannot change how Next.js resolves the workspace.
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
