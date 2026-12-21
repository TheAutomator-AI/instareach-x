import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Real-time SaaS dashboard uses live API and WebSocket telemetry */
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
