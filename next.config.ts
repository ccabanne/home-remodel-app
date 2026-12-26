import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse", "@electric-sql/pglite"],
};

export default nextConfig;
