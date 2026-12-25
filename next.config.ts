import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every route is a static page: there is no server data and no API.
  reactStrictMode: true,
  poweredByHeader: false,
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
