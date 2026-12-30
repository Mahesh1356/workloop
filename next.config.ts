import type { NextConfig } from "next";
import pkg from "./package.json";

const isDev = process.env.NODE_ENV !== "production";

/** Origin of the Supabase project (for images from signed storage links and Realtime). */
function supabaseOrigins(): { http: string[]; ws: string[] } {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!raw) return { http: ["https://*.supabase.co"], ws: ["wss://*.supabase.co"] };
  try {
    const u = new URL(raw);
    const wsProto = u.protocol === "https:" ? "wss:" : "ws:";
    return { http: [u.origin], ws: [`${wsProto}//${u.host}`] };
  } catch {
    return { http: [], ws: [] };
  }
}

function contentSecurityPolicy(): string {
  const sb = supabaseOrigins();
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-inline' is a formally accepted risk (WL-67, docs/SECURITY.md):
    // Next.js inlines bootstrap scripts into the static shell, and nonces
    // would force every page to render per request, losing the static shell
    // and cacheComponents. Revisit if the app moves to per-request rendering.
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...sb.http],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...sb.http, ...sb.ws, ...(isDev ? ["ws://localhost:*", "ws://127.0.0.1:*"] : [])],
    "media-src": ["'self'", "blob:", ...sb.http],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "frame-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  // Upgrade http links to https in production, except when the site itself is served over
  // plain http (APP_URL=http://…, as in CI against a local Supabase), where the upgrade would
  // break every image from Supabase Storage.
  if (!isDev && !(process.env.APP_URL ?? "").startsWith("http://")) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: {
    // The signed-in app renders in the browser on purpose (static shell, data from the API),
    // so it can't be "instant" by Next.js's server-side check. Only validate segments that opt in
    // with `export const instant = true`, instead of warning on every page in development.
    instantInsights: { validationLevel: "manual-warning" },
  },
  partialPrefetching: true,
  env: {
    NEXT_PUBLIC_WORKLOOP_VERSION: pkg.version,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must never be cached by the browser's HTTP cache, or updates stall.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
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
