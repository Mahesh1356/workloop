/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "@supabase/supabase-js";
import { BASE_URL, SECRET_KEY, SUPABASE_URL } from "./env";

export const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

export type Role = "owner" | "admin" | "member" | "guest";
export type TestUser = { id: string; email: string; password: string; role: Role; api: Api };

export type ApiResult<T = any> = { status: number; body: T; headers: Headers };
export type Api = {
  get: <T = any>(path: string) => Promise<ApiResult<T>>;
  post: <T = any>(path: string, body?: unknown) => Promise<ApiResult<T>>;
  patch: <T = any>(path: string, body?: unknown) => Promise<ApiResult<T>>;
  put: <T = any>(path: string, body?: unknown) => Promise<ApiResult<T>>;
  del: <T = any>(path: string, body?: unknown) => Promise<ApiResult<T>>;
  cookie: string;
};

const run = Math.random().toString(36).slice(2, 8);

/** An API caller with a cookie jar (or anonymous when cookie is empty). */
export function makeApi(cookie = ""): Api {
  const jar = { cookie };
  const call = async (method: string, path: string, body?: unknown) => {
    const url = path.startsWith("http") ? path : `${BASE_URL}${path.startsWith("/api") ? path : `/api/v1${path}`}`;
    const res = await fetch(url, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(jar.cookie ? { cookie: jar.cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    const setCookies = res.headers.getSetCookie?.() ?? [];
    if (setCookies.length) {
      const map = new Map(jar.cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
      for (const sc of setCookies) {
        const pair = sc.split(";")[0]!;
        const name = pair.split("=")[0]!;
        if (/Max-Age=0/i.test(sc) || pair.endsWith("=")) map.delete(name);
        else map.set(name, pair);
      }
      jar.cookie = [...map.values()].join("; ");
    }
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  };
  return {
    get: (p) => call("GET", p),
    post: (p, b) => call("POST", p, b ?? {}),
    patch: (p, b) => call("PATCH", p, b ?? {}),
    put: (p, b) => call("PUT", p, b ?? {}),
    del: (p, b) => call("DELETE", p, b),
    get cookie() { return jar.cookie; },
  } as Api;
}

/** Create (or reuse) a confirmed user with a profile and workspace role, then sign in through our API. */
export async function createUser(role: Role, label: string = role): Promise<TestUser> {
  const email = `${label}-${run}-${Math.random().toString(36).slice(2, 6)}@test.workloop.dev`;
  const password = "test-password-123";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const p = await admin.from("profiles").insert({ user_id: data.user.id, email, display_name: `${label} ${run}`, workspace_role: role });
  if (p.error) throw p.error;
  const api = makeApi();
  const r = await api.post("/auth/sign-in", { email, password });
  if (r.status !== 200) throw new Error(`sign-in failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return { id: data.user.id, email, password, role, api };
}

/** One user of each workspace role. */
export async function createRoleSet() {
  const [owner, adminU, member, member2, guest] = await Promise.all([
    createUser("owner"), createUser("admin"), createUser("member"), createUser("member", "member2"), createUser("guest"),
  ]);
  return { owner, admin: adminU, member, member2, guest, anon: makeApi() };
}

export function uniqueKey(prefix = "T") {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let s = prefix;
  while (s.length < 6) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
