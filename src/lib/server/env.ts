import "server-only";

/**
 * Server-only configuration. Names cover both the Vercel + Supabase Marketplace
 * integration (which sets NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * SUPABASE_JWT_SECRET, ...) and Supabase's newer key names.
 * Nothing here is ever sent to the browser: the browser only talks to /api.
 */
function first(...names: string[]): string | undefined {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

/** "workloop.vercel.app" or "https://x.com/" → "https://workloop.vercel.app", "https://x.com". Invalid → undefined. */
export function normalizeAppUrl(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `${/^(localhost|127\.0\.0\.1)(:|$)/.test(v) ? "http" : "https"}://${v}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return undefined;
  }
}

export const env = {
  get supabaseUrl() {
    return first("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  },
  get supabaseKey() {
    return first(
      "SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  },
  get supabaseSecretKey() {
    return first("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  },
  /** Legacy HS256 JWT secret, used only to sign 5-minute live-doc tokens. */
  get supabaseJwtSecret() {
    return first("SUPABASE_JWT_SECRET");
  },
  get workloopSecret() {
    return first("WORKLOOP_SECRET");
  },
  /** The app's public address with its scheme and no trailing slash. Vercel's own variable has no scheme, so https is added. */
  get appUrl() {
    return normalizeAppUrl(first("APP_URL", "NEXT_PUBLIC_APP_URL", "VERCEL_PROJECT_PRODUCTION_URL"));
  },
  /** APP_URL (or NEXT_PUBLIC_APP_URL) when the host set one. */
  get explicitAppUrl() {
    return normalizeAppUrl(first("APP_URL", "NEXT_PUBLIC_APP_URL"));
  },
  /** On Vercel: the project's production domain (its shortest custom domain, else the vercel.app one). */
  get vercelProductionUrl() {
    return normalizeAppUrl(first("VERCEL_PROJECT_PRODUCTION_URL"));
  },
  get githubRepo() {
    return first("WORKLOOP_RELEASES_REPO") ?? "Mahesh1356/workloop";
  },
};

export function missingEnv(): string[] {
  const missing: string[] = [];
  if (!env.supabaseUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!env.supabaseKey) missing.push("SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY)");
  if (!env.supabaseSecretKey) missing.push("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)");
  if (!env.workloopSecret || env.workloopSecret.length < 32) missing.push("WORKLOOP_SECRET (at least 32 characters)");
  return missing;
}

/**
 * Test hooks: plain http webhooks to localhost, private network targets, and fake Slack and
 * Intercom APIs. On in `npm run dev`; in a production build only when WORKLOOP_E2E=1 (CI).
 * Never set WORKLOOP_E2E on a real site.
 */
export function testHooksOn(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.WORKLOOP_E2E === "1";
}
