import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@prisma/client", "ioredis"],
  // Standalone output = self-contained server in `.next/standalone`
  // that Electron bundles into the single Windows .exe (no Node.js needed).
  output: "standalone",
};

export default nextConfig;
