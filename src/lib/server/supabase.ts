import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import type { Database } from "@/lib/db/types";
import { env } from "./env";

export type Db = SupabaseClient<Database>;

export type CookieToSet = { name: string; value: string; options?: Record<string, unknown> };

/**
 * A Supabase client that acts as the signed-in person (their JWT from the
 * httpOnly session cookie), so every query passes through row level security.
 * Cookies that Supabase refreshes are collected in `pending` and written onto
 * the response by the route wrapper.
 */
export function createUserClient(req: NextRequest, pending: CookieToSet[]): Db {
  return createServerClient<Database>(env.supabaseUrl!, env.supabaseKey!, {
    cookies: {
      getAll() {
        return req.cookies.getAll().map((c) => ({ name: c.name, value: c.value }));
      },
      setAll(cookies) {
        for (const c of cookies) pending.push(c);
      },
    },
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
    auth: { flowType: "pkce" },
  });
}

/** Anonymous client (no session): used for sign-in only. */
export function createAnonClient(): Db {
  return createClient<Database>(env.supabaseUrl!, env.supabaseKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Service client: skips RLS. Only for first-run setup, accepting invites,
 * public doc links (after token check), migrations and notifications.
 */
export function createServiceClient(): Db {
  return createClient<Database>(env.supabaseUrl!, env.supabaseSecretKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
