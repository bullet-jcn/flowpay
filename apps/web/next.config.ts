import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const apiOrigin = new URL(
      process.env.FLOWPAY_API_ORIGIN ?? "http://127.0.0.1:3001",
    ).origin;

    const apiRoutes = [
      "/api/auth/ok",
      "/api/auth/sign-in/email",
      "/api/auth/sign-out",
      "/api/v1/:path*",
    ].map((source) => ({ source, destination: `${apiOrigin}${source}` }));
    return [
      { source: "/api/health/ready", destination: `${apiOrigin}/health/ready` },
      ...apiRoutes,
    ];
  },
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
