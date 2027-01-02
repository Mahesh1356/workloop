"use client";

export class ApiClientError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/*
 * Writes in flight (anything but GET), so the app can show that it's working on an
 * action even where a button doesn't have its own spinner (see ActivityBar).
 */
let writes = 0;
const writeListeners = new Set<() => void>();
function bumpWrites(by: number) {
  writes = Math.max(0, writes + by);
  for (const l of writeListeners) l();
}
export function writesInFlight() {
  return writes;
}
export function subscribeWrites(l: () => void) {
  writeListeners.add(l);
  return () => {
    writeListeners.delete(l);
  };
}

/** Browser -> our API only. Cookies carry the session; JS never sees a Supabase key. */
export async function api<T = unknown>(path: string, opts: { method?: Method; body?: unknown; signal?: AbortSignal; /** Don't count it as an action the user is waiting on (autosave, read receipts). */ quiet?: boolean } = {}): Promise<T> {
  const counted = (opts.method ?? "GET") !== "GET" && !opts.quiet;
  if (counted) bumpWrites(1);
  try {
    return await request<T>(path, opts);
  } finally {
    if (counted) bumpWrites(-1);
  }
}

async function request<T>(path: string, opts: { method?: Method; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const url = path.startsWith("/api/") ? path : `/api/v1${path.startsWith("/") ? "" : "/"}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin",
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiClientError(0, "offline", "You're offline. Changes will wait until you reconnect.");
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json?.error ?? {};
    if (res.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("workloop:auth", { detail: err.code }));
    }
    throw new ApiClientError(res.status, err.code ?? "error", err.message ?? res.statusText, err.details);
  }
  return json as T;
}

export const get = <T>(p: string, signal?: AbortSignal) => api<T>(p, { signal });
export const post = <T>(p: string, body?: unknown) => api<T>(p, { method: "POST", body: body ?? {} });
export const patch = <T>(p: string, body: unknown) => api<T>(p, { method: "PATCH", body });
export const put = <T>(p: string, body: unknown) => api<T>(p, { method: "PUT", body });
export const del = <T>(p: string, body?: unknown) => api<T>(p, { method: "DELETE", body });

export function qs(params: Record<string, string | number | boolean | null | undefined | string[]>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length) sp.set(k, v.join(","));
    } else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
