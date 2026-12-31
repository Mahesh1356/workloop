import { beforeAll, describe, expect, it, vi } from "vitest";

// Usage statistics (WL-55) must never break the app: these cover the guard rails around
// the catalog, the buffer, the send rules and the AI connection counting.
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
const serviceClient = vi.hoisted(() => ({ impl: (): unknown => ({}) }));
vi.mock("@/lib/server/supabase", () => ({ createServiceClient: () => serviceClient.impl() }));

import { EVENTS, LISTS, METRICS, SOURCES, allowedDetails } from "@/lib/server/usage/catalog";
import { sprintBucket } from "@/lib/server/usage/buckets";
import { isAllowed, UsageBuffer } from "@/lib/server/usage/track";
import { appVersion, deploymentKind, sendingBlocked, sendUsageStats } from "@/lib/server/usage/report";
import { SIGNATURE_HEADER, TIME_HEADER, signReport } from "@/lib/server/usage/signing";
import { aiAppOf, countAiRequest } from "@/lib/server/usage/ai";
import type { Db } from "@/lib/server/supabase";

beforeAll(() => {
  process.env.WORKLOOP_SECRET = "test-secret-that-is-at-least-32-characters-long";
});

describe("usage statistics: the catalog itself", () => {
  it("has unique keys that fit the database's rules", () => {
    const keys = [...EVENTS.map((e) => e.key), ...METRICS.map((m) => m.key)];
    expect(new Set(EVENTS.map((e) => e.key)).size).toBe(EVENTS.length);
    expect(new Set(METRICS.map((m) => m.key)).size).toBe(METRICS.length);
    for (const k of keys) expect(k, k).toMatch(/^[a-z][a-z0-9_]{0,62}$/);
  });

  it("only uses known sources, and details short enough for the counters table", () => {
    for (const e of EVENTS) {
      expect(e.sources.length, e.key).toBeGreaterThan(0);
      for (const s of e.sources) expect(SOURCES, e.key).toContain(s);
      for (const d of allowedDetails(e)) expect(d.length, `${e.key}:${d}`).toBeLessThanOrEqual(40);
    }
    for (const list of Object.values(LISTS)) for (const v of list) expect(v, v).toMatch(/^[a-z0-9_]{1,40}$/);
  });
});

describe("usage statistics: what may be counted", () => {
  it("refuses a wrong source, an unknown detail, or a detail where none is expected", () => {
    expect(isAllowed({ event: "page_viewed", source: "web", detail: "board" })).toBe(true);
    expect(isAllowed({ event: "page_viewed", source: "web", detail: "/p/WL/board" })).toBe(false);
    expect(isAllowed({ event: "page_viewed", source: "automation", detail: "board" })).toBe(false);
    expect(isAllowed({ event: "ticket_created", source: "web" })).toBe(true);
    expect(isAllowed({ event: "ticket_created", source: "web", detail: "form" })).toBe(true);
    expect(isAllowed({ event: "ticket_updated", source: "web", detail: "anything" })).toBe(false);
    expect(isAllowed({ event: "no_such_event", source: "web" })).toBe(false);
  });

  it("caps the buffer, so a flood of events can't use up memory", () => {
    const b = new UsageBuffer(() => 0);
    const pages = LISTS.page;
    for (let i = 0; i < 10_000; i++) b.add([{ event: "page_viewed", source: (["web", "mobile"] as const)[i % 2], detail: pages[i % pages.length] }]);
    expect(b.take().events.length).toBeLessThanOrEqual(500);

    b.add([{ event: "page_viewed", source: "web", detail: "board", count: 5_000_000 }]);
    b.add([{ event: "page_viewed", source: "web", detail: "board", count: 5_000_000 }]);
    expect(b.take().events[0]?.count).toBe(1_000_000);

    b.add([
      { event: "page_viewed", source: "web", detail: "board", count: 0 },
      { event: "page_viewed", source: "web", detail: "board", count: -3 },
    ]);
    expect(b.take().events).toEqual([]);
  });
});

describe("usage statistics: environment", () => {
  it("names the hosting from a fixed list", () => {
    expect(deploymentKind({ VERCEL: "1" })).toBe("vercel");
    expect(deploymentKind({ VERCEL_ENV: "production" })).toBe("vercel");
    expect(deploymentKind({ WORKLOOP_DEPLOYMENT: "docker" })).toBe("docker");
    expect(deploymentKind({})).toBe("other");
  });

  it("never sends a version that isn't a version", () => {
    const old = process.env.NEXT_PUBLIC_WORKLOOP_VERSION;
    process.env.NEXT_PUBLIC_WORKLOOP_VERSION = "1.2.0-beta.1";
    expect(appVersion()).toBe("1.2.0-beta.1");
    process.env.NEXT_PUBLIC_WORKLOOP_VERSION = "<script>";
    expect(appVersion()).toBe("0.0.0");
    process.env.NEXT_PUBLIC_WORKLOOP_VERSION = old;
  });

  it("puts sprint completion in ranges", () => {
    expect([10, 50, 79, 80, 81, 150].map(sprintBucket)).toEqual(["lt_50", "50_80", "50_80", "50_80", "gt_80", "gt_80"]);
  });
});

describe("usage statistics: signing", () => {
  it("uses the header names the collector reads", () => {
    expect(TIME_HEADER).toBe("x-workloop-time");
    expect(SIGNATURE_HEADER).toBe("x-workloop-signature");
  });

  it("gives a different signature when the body or the time changes", () => {
    const t = "2026-12-30T08:00:00.000Z";
    const base = signReport("k", t, '{"a":1}');
    expect(signReport("k", t, '{"a":2}')).not.toBe(base);
    expect(signReport("k", "2026-12-30T08:00:01.000Z", '{"a":1}')).not.toBe(base);
    expect(signReport("other", t, '{"a":1}')).not.toBe(base);
  });
});

describe("usage statistics: when nothing is sent", () => {
  const settings = (over: Record<string, unknown>) =>
    ({
      rpc: vi.fn(async () => ({ data: null, error: null })),
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                usage_stats_enabled: true,
                usage_stats_last_sent: null,
                usage_stats_next_try_at: null,
                usage_stats_attempts: 0,
                usage_stats_key: null,
                ...over,
              },
              error: null,
            }),
          }),
        }),
      }),
    }) as unknown as Db;

  it("sends nothing while an admin has statistics off", async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    expect(await sendUsageStats({ db: settings({ usage_stats_enabled: false }), fetchFn })).toBe("off");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("sends at most once a day, and waits after a failure", async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const now = new Date("2026-12-30T08:00:00Z");
    expect(await sendUsageStats({ db: settings({ usage_stats_last_sent: "2026-12-30" }), fetchFn, now })).toBe("skipped");
    expect(await sendUsageStats({ db: settings({ usage_stats_next_try_at: "2026-12-30T09:00:00Z" }), fetchFn, now })).toBe("skipped");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("does nothing without WORKLOOP_SECRET", async () => {
    const secret = process.env.WORKLOOP_SECRET;
    delete process.env.WORKLOOP_SECRET;
    const fetchFn = vi.fn() as unknown as typeof fetch;
    expect(await sendUsageStats({ db: settings({}), fetchFn })).toBe("skipped");
    expect(fetchFn).not.toHaveBeenCalled();
    process.env.WORKLOOP_SECRET = secret;
  });

  it("never throws when the settings can't be read", async () => {
    const broken = {
      from: () => {
        throw new Error("database down");
      },
    } as unknown as Db;
    expect(await sendUsageStats({ db: broken, fetchFn: vi.fn() as unknown as typeof fetch })).toBe("skipped");
  });
});

describe("usage statistics: the AI connection", () => {
  it("names personal tokens without a lookup, and connected apps from a fixed list", async () => {
    let lookups = 0;
    serviceClient.impl = () => ({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => (lookups++, { data: { app_name: "Claude Desktop" }, error: null }) }) }),
      }),
    });
    expect(await aiAppOf({ via: "token", tokenId: "t1" } as never)).toBe("personal_token");
    expect(await aiAppOf({ via: "oauth", tokenId: "g1" } as never)).toBe("claude");
    expect(await aiAppOf({ via: "oauth", tokenId: "g1" } as never)).toBe("claude");
    expect(lookups).toBe(1); // cached
  });

  it("never throws, even when the database does", async () => {
    serviceClient.impl = () => {
      throw new Error("database down");
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(countAiRequest({ via: "oauth", tokenId: "g2", user: { id: "u1" } } as never, ["create_ticket"])).resolves.toBeUndefined();
    spy.mockRestore();
  });
});

describe("usage statistics: test builds and DO_NOT_TRACK never send", () => {
  it("blocks sending for CI test builds and when the host sets DO_NOT_TRACK", () => {
    const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
    expect(sendingBlocked(env({ WORKLOOP_E2E: "1" }))).toBe(true);
    expect(sendingBlocked(env({ DO_NOT_TRACK: "1" }))).toBe(true);
    expect(sendingBlocked(env({ DO_NOT_TRACK: "true" }))).toBe(true);
    expect(sendingBlocked(env({ DO_NOT_TRACK: "0" }))).toBe(false);
    expect(sendingBlocked(env({}))).toBe(false);
  });
});

describe("usage statistics: where reports go", () => {
  it("always uses the Workloop collector in production", async () => {
    const { collectorUrls } = await import("@/lib/server/usage/report");
    expect(collectorUrls({ NODE_ENV: "production", WORKLOOP_USAGE_COLLECTOR_URL: "http://localhost:8787/workloop" })).toEqual({
      report: "https://telemetry.seozial.com/workloop/v1/report",
      register: "https://telemetry.seozial.com/workloop/v1/register",
    });
  });

  it("lets development point at a collector on this machine only", async () => {
    const { collectorUrls } = await import("@/lib/server/usage/report");
    expect(collectorUrls({ NODE_ENV: "development", WORKLOOP_USAGE_COLLECTOR_URL: "http://localhost:8787/workloop/" }).report).toBe(
      "http://localhost:8787/workloop/v1/report",
    );
    expect(collectorUrls({ NODE_ENV: "development", WORKLOOP_USAGE_COLLECTOR_URL: "https://evil.example/collect" }).report).toBe(
      "https://telemetry.seozial.com/workloop/v1/report",
    );
    expect(collectorUrls({ NODE_ENV: "development" }).register).toBe("https://telemetry.seozial.com/workloop/v1/register");
  });
});
