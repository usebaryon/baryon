import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the fork test runs its own dev server beside the normal one, in its own folder
  distDir: process.env.BARYON_DIST_DIR || ".next",
  poweredByHeader: false,
  // No other site may frame the app (a framed page could trick an owner into signing), run it as a
  // plugin, or send its forms elsewhere.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
      ],
    },
    // the worker file itself is always checked for a new version
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
  ],
  // The first address sends people to the real one. Its /api stays put: the Telegram webhook and the
  // scheduled runs call it and do not follow redirects.
  redirects: async () => [{ source: "/:path((?!api/).*)", has: [{ type: "host", value: "baryon-opal.vercel.app" }], destination: "https://usebaryon.com/:path", permanent: true }],
  cacheComponents: true,
  partialPrefetching: true,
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
