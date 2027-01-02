import "server-only";
import { after, connection, NextResponse, type NextRequest } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z, type ZodType } from "zod";
import { createUserClient, createServiceClient, type CookieToSet, type Db } from "@/lib/server/supabase";
import { McpAuthError, mcpAuthFor, refusal as mcpRefusal, resolvePat, PAT_PREFIX, type McpAuth } from "@/lib/server/mcp-auth";
import { tokenMayCall } from "@/lib/server/token-routes";
import { bearerToken, createBearerClient, looksLikeAppToken } from "@/lib/server/app-auth";
import { env, missingEnv } from "@/lib/server/env";
import { ApiError, fromDbError, forbidden, unauthorized } from "./errors";
import { checkRateLimit, clientIp, type LimitName } from "./rate-limit";
import { readJsonBody } from "./body";
import type { Database } from "@/lib/db/types";
import { markActive, scheduleUsageFlush, track, type UsageEvent } from "@/lib/server/usage/track";
import { requestSource, type PersonSource } from "@/lib/server/usage/source";
import { loadBucket } from "@/lib/server/usage/buckets";

export type WorkspaceRole = Database["public"]["Enums"]["workspace_role"];

export type SessionUser = {
  id: string;
  email: string;
  role: WorkspaceRole;
  displayName: string;
  aal: "aal1" | "aal2";
  hasMfa: boolean;
  /** Signed in with a one-time sign-in link (only the phone app's editor handoff makes those). */
  viaLink?: boolean;
};

export type Ctx<P, Q, B> = {
  req: NextRequest;
  db: Db;
  user: SessionUser;
  params: P;
  query: Q;
  body: B;
  ip: string;
  /** Service client; use only where the spec allows (setup, invites, public docs, notifications). */
  service: () => Db;
  setCookie: (c: CookieToSet) => void;
  /** Set when the call came from the phone app with its access token (see src/lib/server/app-auth.ts). */
  appSession: AppSession | null;
  /** Who made the request, for usage statistics: web, mobile or ai. */
  source: PersonSource;
  /** Count a usage event (WL-55) from this request's source; kept only if the request succeeds. */
  track: (event: string, detail?: string, count?: number) => void;
};

/** The phone a bearer-token call came from. */
export type AppSession = { id: string; device_name: string; platform: string };

export type PublicCtx<P, Q, B> = Omit<Ctx<P, Q, B>, "user"> & { user: SessionUser | null };

type Auth = "user" | "member" | "admin" | "owner" | "public" | "optional";

type Opts<P, Q, B> = {
  auth?: Auth;
  params?: ZodType<P>;
  query?: ZodType<Q>;
  body?: ZodType<B>;
  /** Extra rate limit bucket for this route (the general API limit always applies to signed-in calls). */
  limit?: LimitName;
  /** Allow a signed-in session that has not completed a required two-step check (MFA enrollment routes). */
  allowAal1?: boolean;
  /** Max JSON body size in bytes (default 1 MB). */
  maxBody?: number;
  /** A workspace permission the caller's role must hold (see src/lib/shared/permissions.ts). */
  perm?: string;
  /** Usage event(s) counted when the request succeeds: "event" or "event:detail" (WL-55, see src/lib/server/usage/catalog.ts). */
  usage?: string | string[];
  /** Count the declared usage events as this source instead of the caller's (webhooks, public forms). */
  usageSource?: "automation";
};

type Handler<P, Q, B, A extends Auth> = (
  ctx: A extends "public" | "optional" ? PublicCtx<P, Q, B> : Ctx<P, Q, B>,
) => Promise<Response | unknown>;

const WRITE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Every API route goes through here: setup check, Origin check on writes,
 * session + role check, zod validation, rate limits, consistent errors and a
 * Server-Timing header with the CPU time the handler used.
 */
export function route<P = Record<string, never>, Q = Record<string, never>, B = undefined, A extends Auth = "user">(
  opts: Opts<P, Q, B> & { auth?: A },
  handler: Handler<P, Q, B, A>,
) {
  const fn = async (req: NextRequest, context: { params: Promise<Record<string, string | string[]>> }) => {
    // API responses are always per request: never prerender them at build time.
    await connection();
    const cpu0 = process.cpuUsage();
    const t0 = performance.now();
    const pending: CookieToSet[] = [];
    const usage: UsageEvent[] = [];
    let source: PersonSource = "web";
    let activeUser: string | null = null;
    let res: Response;
    try {
      const missing = missingEnv();
      if (missing.length) throw new ApiError("setup_required", "Workloop is not configured yet", { missing });

      // Requests made inside /api/mcp already carry a checked access token (see mcp-auth.ts).
      let mcp: McpAuth | undefined = mcpAuthFor(req);
      const auth: Auth = opts.auth ?? "user";
      // The phone app sends its access token instead of cookies. Public routes
      // (sign-in, refresh, server info) ignore it, so an expired token never gets in their way.
      let bearer = !mcp && auth !== "public" ? bearerToken(req) : null;
      if (bearer && bearer.startsWith(PAT_PREFIX)) {
        // Personal access tokens also work over plain REST (scripts, n8n, Make, Zapier), with the
        // same permissions, switches and routes as the AI connection.
        if (!tokenMayCall(req.nextUrl.pathname, req.method)) throw forbidden("Personal access tokens can't use this action. Sign in to Workloop to do it.");
        try {
          mcp = await resolvePat(req.headers.get("authorization"));
        } catch (e) {
          if (e instanceof McpAuthError) throw e.status === 401 ? unauthorized(e.message) : e.status === 403 ? forbidden(e.message) : new ApiError("setup_required", e.message);
          throw e;
        }
        bearer = null;
      }
      if (bearer && bearer.startsWith("wl_oat_")) {
        throw unauthorized("Tokens from AI apps that signed in with Workloop only work with the AI connection (/api/mcp).");
      }
      if (bearer && !looksLikeAppToken(bearer)) throw unauthorized("This access token is not valid. Sign in again.");
      // Cookie calls must come from our own pages. Token calls carry no cookies, so they can't be forged cross-site.
      if (WRITE.has(req.method) && !mcp && !bearer) checkOrigin(req);
      const refused = mcp ? mcpRefusal(mcp, req.method) : null;
      if (refused) throw forbidden(refused);

      source = requestSource(req, { viaAi: !!mcp, appToken: !!bearer });
      const ip = clientIp(req);
      const db = mcp ? mcp.db : bearer ? createBearerClient(bearer) : createUserClient(req, pending);

      let user: SessionUser | null = null;
      let appSession: AppSession | null = null;
      if (auth !== "public") {
        user = mcp ? mcp.user : await loadUser(db);
        if (bearer && !user) throw unauthorized("Your sign-in has expired. Refresh the token or sign in again.");
        if (bearer && user) {
          const { data } = await db.rpc("app_session_check");
          const phone = (data as (AppSession & { has_mfa: boolean | null }) | null) ?? null;
          if (!phone) throw unauthorized("This phone was signed out. Sign in again.");
          appSession = { id: phone.id, device_name: phone.device_name, platform: phone.platform };
          // A token carries no list of two-step factors, so take it from the database.
          if (phone.has_mfa !== null) user.hasMfa = phone.has_mfa;
          else {
            const { data: f } = await db.auth.mfa.listFactors();
            user.hasMfa = (f?.totp ?? []).some((x) => x.status === "verified");
          }
        }
        if (!user && auth !== "optional") throw unauthorized();
        if (user?.viaLink && !mcp && !bearer) {
          // The phone app's editor: a WebView signed in with a one-time link from the app
          // (auth/app/web-session). It ends when the phone is signed out, and counts as
          // two-step checked when the phone's own sign-in was.
          const { data } = await db.rpc("app_web_session_state");
          const st = data as { live: boolean; aal2: boolean } | null;
          if (!st?.live) throw unauthorized("You were signed out on your phone. Open the page again from the app.");
          if (st.aal2) user.aal = "aal2";
        }
        if (user && !opts.allowAal1 && user.aal !== "aal2") {
          const needs = user.hasMfa || (await workspaceRequiresMfa(db));
          if (needs) throw new ApiError("mfa_required", "Two-step sign-in required", { enrolled: user.hasMfa });
        }
        if (user) {
          activeUser = user.id;
          if (auth === "member" && user.role === "guest") throw forbidden();
          if (auth === "admin" && !(user.role === "owner" || user.role === "admin")) throw forbidden("Admins only");
          if (auth === "owner" && user.role !== "owner") throw forbidden("Only the workspace owner can do this");
          if (opts.perm) {
            const { data: perms } = await db.rpc("my_permissions");
            if (!(perms ?? []).includes(opts.perm)) throw forbidden("Your role doesn't allow this");
          }
          // General limit on writes (reads stay one query each to keep the free plan light).
          if (WRITE.has(req.method)) await checkRateLimit(db, "api", user.id);
        }
      }
      if (opts.limit) await checkRateLimit(db, opts.limit, opts.limit === "signin" ? ip : (user?.id ?? ip));

      const rawParams = await context.params;
      const params = opts.params ? parse(opts.params, rawParams, "params") : (rawParams as P);
      const query = opts.query
        ? parse(opts.query, Object.fromEntries(req.nextUrl.searchParams.entries()), "query")
        : ({} as Q);
      let body = undefined as B;
      if (opts.body) {
        const json = await readJsonBody(req, opts.maxBody ?? 1_000_000);
        body = parse(opts.body, json, "body");
      }

      const ctx = {
        req,
        db,
        user,
        params,
        query,
        body,
        ip,
        service: createServiceClient,
        setCookie: (c: CookieToSet) => pending.push(c),
        appSession,
        source,
        track: (event: string, detail?: string, count?: number) => usage.push({ event, source, detail, count }),
      };
      const out = await (handler as (c: typeof ctx) => Promise<unknown>)(ctx);
      res = out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      unstable_rethrow(e); // let Next.js handle its own control-flow errors
      res = errorResponse(e);
    }
    for (const c of pending) {
      const r = res as NextResponse;
      if (typeof r.cookies?.set === "function") r.cookies.set(c.name, c.value, c.options);
      else res.headers.append("Set-Cookie", `${c.name}=${c.value}; Path=/; HttpOnly; SameSite=Lax`);
    }
    if (WRITE.has(req.method) && res.status < 400) {
      schedulePush(req);
      scheduleNotifications();
      scheduleAutomations();
    }
    countUsage({
      req,
      res,
      source,
      activeUser,
      events: usage,
      declared: opts.usage,
      declaredSource: opts.usageSource,
      viaAi: source === "ai",
      ms: performance.now() - t0,
    });
    const cpu = process.cpuUsage(cpu0);
    res.headers.set(
      "Server-Timing",
      `cpu;dur=${((cpu.user + cpu.system) / 1000).toFixed(2)}, total;dur=${(performance.now() - t0).toFixed(1)}`,
    );
    if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "private, no-store");
    return res;
  };
  // Described for the AI connection's api_reference tool (who may call it, and its inputs).
  return Object.assign(fn, { wl: { auth: opts.auth ?? "user", body: opts.body, query: opts.query, params: opts.params } satisfies RouteMeta });
}

export type RouteMeta = { auth: Auth; body?: ZodType; query?: ZodType; params?: ZodType };

/**
 * Usage statistics (WL-55): only counts, kept in memory and written in batches. The route's
 * declared events and the handler's ctx.track() events count only when the request worked.
 */
function countUsage(r: {
  req: NextRequest;
  res: Response;
  source: PersonSource;
  activeUser: string | null;
  events: UsageEvent[];
  declared?: string | string[];
  declaredSource?: "automation";
  viaAi: boolean;
  ms: number;
}) {
  if (missingEnv().length) return; // not set up yet: nothing to count into
  try {
    const out: UsageEvent[] = [{ event: "api_response_time", source: "server", detail: loadBucket(r.ms) }];
    if (r.res.status >= 500) out.push({ event: "server_error", source: "server" });
    if (r.res.status < 400) {
      for (const spec of [r.declared ?? []].flat()) {
        const [event = "", detail] = spec.split(":");
        out.push({ event, detail, source: r.declaredSource ?? r.source });
      }
      out.push(...r.events);
      if (r.viaAi) out.push({ event: WRITE.has(r.req.method) ? "ai_write" : "ai_read", source: "ai" });
    }
    track(out);
    if (r.activeUser && r.res.status < 400) markActive(r.activeUser, r.source);
    scheduleUsageFlush();
  } catch (e) {
    console.error("[usage] counting failed:", e);
  }
}

/** After a successful write, send browser pushes for new notifications (keys come from WORKLOOP_SECRET). */
function schedulePush(req: NextRequest) {
  if (!env.workloopSecret && !(process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)) return;
  if (/\/api\/v1\/(auth|push|notifications)\//.test(req.nextUrl.pathname)) return;
  try {
    after(() => import("@/lib/server/push").then((m) => m.dispatchPendingPush()));
  } catch {
    /* outside a request scope (tests): skip */
  }
}

/** After a successful write, send chat and webhook notifications the change queued (cheap when nothing is due). */
function scheduleNotifications() {
  try {
    after(() =>
      import("@/lib/server/notify/send")
        .then((m) => m.flushNotifications())
        .catch((e) => console.error("[notify] flush failed:", e)),
    );
  } catch {
    /* outside a request scope (tests): skip */
  }
}

/** After a successful write, match the events it queued against flows and run what's due (WL-32). */
function scheduleAutomations() {
  try {
    after(() =>
      import("@/lib/server/automations/engine")
        .then((m) => m.flushAutomations())
        .catch((e) => console.error("[automations] flush failed:", e)),
    );
  } catch {
    /* outside a request scope (tests): skip */
  }
}

function parse<T>(schema: ZodType<T>, value: unknown, where: string): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new ApiError("bad_request", `Invalid ${where}`, z.flattenError(r.error as z.ZodError).fieldErrors);
  }
  return r.data;
}

export function errorResponse(e: unknown): Response {
  let err: ApiError;
  if (e instanceof ApiError) err = e;
  else if (e && typeof e === "object" && "code" in e && "message" in e) err = fromDbError(e as { code: string; message: string });
  else {
    console.error("[workloop] unhandled", e);
    err = new ApiError("internal", "Something went wrong");
  }
  if (err.status >= 500 && err.code !== "setup_required") {
    const id = crypto.randomUUID().slice(0, 8);
    console.error(`[workloop] error ${id}`, e);
    return NextResponse.json({ error: { code: err.code, message: `${err.message} (error id ${id})`, errorId: id } }, { status: err.status });
  }
  return NextResponse.json(
    { error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } },
    { status: err.status },
  );
}

/** CSRF protection on top of SameSite cookies: writes must come from our own origin. */
function checkOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) {
    // Non-browser clients (tests, curl) send no Origin; browsers always do on cross-site writes.
    if (req.headers.get("sec-fetch-site") === "cross-site") throw forbidden("Cross-site request blocked");
    return;
  }
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let ok = false;
  try {
    const o = new URL(origin);
    ok = o.host === host || (!!env.appUrl && o.host === new URL(withProto(env.appUrl)).host);
  } catch {
    ok = false;
  }
  if (!ok) throw forbidden("Cross-site request blocked");
}

function withProto(u: string) {
  return u.startsWith("http") ? u : `https://${u}`;
}

/** Read and verify the session; load the person's profile through RLS. */
export async function loadUser(db: Db): Promise<SessionUser | null> {
  const { data: claimsData, error } = await db.auth.getClaims();
  if (error || !claimsData?.claims?.sub) return null;
  const claims = claimsData.claims as { sub: string; email?: string; aal?: string; amr?: { method?: string }[] };
  // The profile and the two-step check go out together, and both are read through the database
  // (never from the session cookie's user object, which isn't verified on the server).
  const [{ data: profile }, mfa] = await Promise.all([
    db.from("profiles").select("user_id,email,display_name,workspace_role,deactivated_at").eq("user_id", claims.sub).maybeSingle(),
    db.rpc("my_mfa_enabled"),
  ]);
  if (!profile || profile.deactivated_at) return null;
  const hasMfa = mfa.data === true;
  return {
    id: profile.user_id,
    email: profile.email,
    role: profile.workspace_role,
    displayName: profile.display_name,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
    hasMfa,
    viaLink: (claims.amr ?? []).some((a) => a.method === "otp" || a.method === "magiclink"),
  };
}

let mfaCache: { at: number; value: boolean } | null = null;
async function workspaceRequiresMfa(db: Db): Promise<boolean> {
  if (mfaCache && Date.now() - mfaCache.at < 30_000) return mfaCache.value;
  const { data } = await db.from("workspace_settings").select("require_mfa").eq("id", 1).maybeSingle();
  const value = !!data?.require_mfa;
  mfaCache = { at: Date.now(), value };
  return value;
}
export function clearMfaCache() {
  mfaCache = null;
}

/** Throw the right ApiError when a Supabase call returned an error. */
export function must<T>(r: { data: T | null; error: { code?: string; message?: string } | null }, notFoundMsg?: string): T {
  if (r.error) throw fromDbError(r.error);
  if (r.data === null || r.data === undefined) throw new ApiError("not_found", notFoundMsg ?? "Not found");
  return r.data;
}
