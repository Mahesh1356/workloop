import "server-only";
import { API_ROUTES } from "./api-registry";

/**
 * Whether a personal access token may call this /api/v1 path over plain REST: the same
 * routes the AI connection can use (api-registry.ts), so sign-in, tokens, secrets and
 * server jobs stay out of reach.
 */
export function tokenMayCall(pathname: string, method: string): boolean {
  const parts = pathname.replace(/^\/api\/v1/, "").split("/").filter(Boolean);
  return API_ROUTES.some((r) => {
    const segs = r.path.split("/").filter(Boolean);
    if (segs.length !== parts.length) return false;
    if (!segs.every((s, i) => /^\[.+\]$/.test(s) || s === parts[i])) return false;
    return r.methods.some((m) => m.method === method);
  });
}
