import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { signReport, signedHeaders } from "@/lib/server/usage/signing";
import { sendUsageStats, USAGE_REGISTER_URL, USAGE_REPORT_URL, type UsageSnapshot } from "@/lib/server/usage/report";
import type { Db } from "@/lib/server/supabase";

beforeAll(() => {
  process.env.WORKLOOP_SECRET = "test-secret-that-is-at-least-32-characters-long";
});

const SNAPSHOT: UsageSnapshot = {
  members: 3,
  active: [],
  projects: 1,
  doc_spaces: 0,
  docs: 0,
  forms: 0,
  dashboards: 0,
  tickets: 4,
  files: 0,
  storage_bytes: 0,
  sprints_active: 0,
  overdue: 0,
  backlog: 0,
  statuses_per_project: 4,
  fields_per_project: 0,
  chat_apps: [],
  channel_kinds: [],
  git_providers: [],
  email_configured: false,
  push_configured: false,
  portal_enabled: false,
  ai_app_names: [],
  personal_tokens: 0,
  mfa_pct: 0,
  email_on_pct: 0,
  push_on_pct: 0,
  mobile_versions: [],
};

/** A tiny stand-in for the Supabase client: just what the sender calls. */
function fakeDb(storedKey: string | null = null, { lastSent = null as string | null, days = ["2026-12-29"] } = {}) {
  const state = {
    key: storedKey,
    deleted: [] as string[],
    deletedBefore: [] as string[],
    tracked: [] as unknown[],
    settings: [] as Record<string, unknown>[],
  };
  const ok = (data: unknown) => Promise.resolve({ data, error: null });
  const db = {
    rpc: (name: string, args?: { p_events?: unknown[] }) => {
      if (name === "usage_track") state.tracked.push(...(args?.p_events ?? []));
      return ok(name === "usage_snapshot" ? SNAPSHOT : null);
    },
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === "workspace_settings"
            ? {
                maybeSingle: () => ok({ created_at: "2026-03-01T10:00:00Z" }),
                single: () =>
                  ok({
                    usage_stats_enabled: true,
                    usage_stats_last_sent: lastSent,
                    usage_stats_next_try_at: null,
                    usage_stats_attempts: 0,
                    usage_stats_key: state.key,
                  }),
              }
            : ok([{ source: "web", event: "page_viewed", detail: "board", count: 5 }]),
        lt: (_c: string, before: string) =>
          ok(days.filter((d) => d < before).map((day) => ({ day, source: "web", event: "page_viewed", detail: "board", count: 3 }))),
      }),
      delete: () => ({
        eq: (_c: string, day: string) => (state.deleted.push(day), ok(null)),
        lt: (_c: string, before: string) => (state.deletedBefore.push(before), ok(null)),
      }),
      update: (v: Record<string, unknown>) => ({
        eq: () => {
          state.settings.push(v);
          if (typeof v.usage_stats_key === "string") state.key = v.usage_stats_key;
          return ok(null);
        },
      }),
    }),
  };
  return { db: db as unknown as Db, state };
}

const NOW = new Date("2026-12-30T08:00:00.000Z");
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("usage statistics: signing", () => {
  it("matches the collector's fixed example", () => {
    expect(signReport("k", "2026-12-30T08:00:00.000Z", '{"a":1}')).toBe("ec0d5334dd1c11c394a8e644db8346030a3780278d63ff90bf6dd1d6e8d315d0");
  });

  it("sends the time and signature headers", () => {
    const h = signedHeaders("k", '{"a":1}', NOW);
    expect(h["x-workloop-time"]).toBe("2026-12-30T08:00:00.000Z");
    expect(h["x-workloop-signature"]).toBe(signReport("k", "2026-12-30T08:00:00.000Z", '{"a":1}'));
  });
});

describe("usage statistics: sending", () => {
  // CI sets WORKLOOP_E2E=1 for every job, which blocks real sending; these tests use a fake collector.
  beforeEach(() => {
    vi.stubEnv("WORKLOOP_E2E", "");
    vi.stubEnv("DO_NOT_TRACK", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  const KEY = "620r8fXtz43wJCV6rNX9lZSckFLNm6zP5gwHKQsktdw";

  it("registers once, stores the key sealed, signs the report, then clears the day", async () => {
    const { db, state } = fakeDb();
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return String(url).endsWith("/register") ? json(200, { key: KEY }) : json(200, { ok: true });
    }) as unknown as typeof fetch;

    expect(await sendUsageStats({ db, fetchFn, now: NOW })).toBe("sent");
    expect(calls.map((c) => c.url)).toEqual(["https://telemetry.seozial.com/workloop/v1/register", "https://telemetry.seozial.com/workloop/v1/report"]);
    expect([USAGE_REGISTER_URL, USAGE_REPORT_URL]).toEqual(calls.map((c) => c.url));
    expect(state.key).toMatch(/^v1\./);
    expect(state.key).not.toContain(KEY);
    const headers = calls[1]!.init.headers as Record<string, string>;
    expect(headers["x-workloop-signature"]).toBe(signReport(KEY, headers["x-workloop-time"]!, String(calls[1]!.init.body)));
    expect(state.deleted).toEqual(["2026-12-29"]);
  });

  it("registers again once when the collector refuses the signature", async () => {
    const { db, state } = fakeDb("v1.broken.key.value");
    let reports = 0;
    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith("/register")) return json(200, { key: KEY });
      return ++reports === 1 ? json(401, { code: "bad_signature" }) : json(200, { ok: true });
    }) as unknown as typeof fetch;

    expect(await sendUsageStats({ db, fetchFn, now: NOW })).toBe("sent");
    expect(reports).toBe(2);
    expect(state.deleted).toEqual(["2026-12-29"]);
  });

  it("keeps the counts and never throws when the collector is down", async () => {
    const { db, state } = fakeDb();
    const fetchFn = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    expect(await sendUsageStats({ db, fetchFn, now: NOW })).toBe("retry");
    expect(state.deleted).toEqual([]);
    expect(state.settings.at(-1)).toMatchObject({ usage_stats_attempts: 1 });
  });

  it("never sends a day again: late counts for a sent day move onto today", async () => {
    // Last run was on the 29th, so the 28th went out then. A write racing midnight left 3 more on it.
    const { db, state } = fakeDb(null, { lastSent: "2026-12-29", days: ["2026-12-28", "2026-12-29"] });
    const sentDays: string[] = [];
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/register")) return json(200, { key: KEY });
      sentDays.push(JSON.parse(String(init?.body)).day);
      return json(200, { ok: true });
    }) as unknown as typeof fetch;

    expect(await sendUsageStats({ db, fetchFn, now: NOW })).toBe("sent");
    expect(sentDays).toEqual(["2026-12-29"]);
    expect(state.tracked).toEqual([{ source: "web", event: "page_viewed", detail: "board", count: 3 }]);
    expect(state.deletedBefore).toEqual(["2026-12-29"]);
    expect(state.deleted).toEqual(["2026-12-29"]);
  });

  it("send-now on a day already sent re-sends nothing (it would replace the collector's copy)", async () => {
    const { db } = fakeDb(null, { lastSent: "2026-12-30", days: [] });
    const fetchFn = vi.fn(async () => json(200, { key: KEY })) as unknown as typeof fetch;

    expect(await sendUsageStats({ db, fetchFn, now: NOW, force: true })).toBe("sent");
    expect(vi.mocked(fetchFn).mock.calls.map((c) => String(c[0]))).not.toContain(USAGE_REPORT_URL);
  });

  it("keeps the counts when registration is refused", async () => {
    const { db, state } = fakeDb();
    const fetchFn = vi.fn(async () => json(429, { error: "too many" })) as unknown as typeof fetch;

    expect(await sendUsageStats({ db, fetchFn, now: NOW })).toBe("retry");
    expect(state.deleted).toEqual([]);
  });
});
