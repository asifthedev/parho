import type { NextConfig } from "next";

// Security headers for every response. The CSP only sets rules that can't break the PDF worker,
// R2 downloads or the ElevenLabs voice connection: no framing, no plugins, no <base> or off-site form posts.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The microphone is used by Talk; nothing else needs device access.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// The Docker image builds a self-contained server (NEXT_OUTPUT=standalone); Vercel builds normally.
const standalone = process.env.NEXT_OUTPUT === "standalone";

const nextConfig: NextConfig = {
  ...(standalone
    ? {
        output: "standalone" as const,
        // Make sure the Prisma query engine is copied into the standalone server.
        outputFileTracingIncludes: { "/**": ["./node_modules/.prisma/client/**/*", "./node_modules/@prisma/client/**/*"] },
      }
    : {}),
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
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
