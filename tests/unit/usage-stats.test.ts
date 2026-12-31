import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { EVENT_MAP, LISTS } from "@/lib/server/usage/catalog";
import { ageBucket, aiAppFromName, durationBucket, loadBucket, percentBucket, sizeBucket, storageBucket } from "@/lib/server/usage/buckets";
import { isAllowed, UsageBuffer } from "@/lib/server/usage/track";
import { daysToSend, installationId, retryDelayMs, shouldSend, snapshotMetrics, type UsageSnapshot } from "@/lib/server/usage/report";
import { mobileVersion, requestSource } from "@/lib/server/usage/source";
import { statusChangeEvents } from "@/lib/server/usage/tickets";
import { pageOf } from "@/lib/client/usage";
import { CLIENT_USAGE_EVENTS } from "@/lib/shared/usage-events";

describe("usage statistics: catalog wiring", () => {
  it("only lets the apps report events from the catalog that people can make", () => {
    for (const e of CLIENT_USAGE_EVENTS) {
      const def = EVENT_MAP.get(e);
      expect(def, e).toBeDefined();
      expect(def?.sources, e).toContain("web");
    }
  });

  it("every route's declared usage event is in the catalog", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk(path.resolve(__dirname, "../../src/app/api"));
    const found: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      const automation = /usageSource: "automation"/.test(src);
      for (const m of src.matchAll(/usage: "([a-z_]+)(?::([a-z_]+))?"/g)) {
        found.push(m[1]!);
        expect(isAllowed({ event: m[1]!, detail: m[2], source: automation ? "automation" : "web" }), `${f}: ${m[0]}`).toBe(true);
      }
    }
    expect(found.length).toBeGreaterThan(40);
  });

  it("maps every app path to a page from the fixed list, never the path itself", () => {
    const pages = new Set<string>(LISTS.page);
    const paths = [
      ["/dashboard", "dashboard"],
      ["/dashboard/people/abc", "person_dashboard"],
      ["/my-work", "my_work"],
      ["/p/WL", "project_overview"],
      ["/p/WL/board", "board"],
      ["/p/WL/list?status=open", "list"],
      ["/p/WL/items/12", "ticket"],
      ["/p/WL/settings", "project_settings"],
      ["/docs", "docs_home"],
      ["/docs/space-1", "doc_space"],
      ["/docs/space-1/doc-9", "doc"],
      ["/forms/f1", "form"],
      ["/settings/chat-apps", "settings_chat_apps"],
      ["/settings/privacy", "settings_privacy"],
      ["/something/new", "other"],
    ];
    for (const [p, page] of paths) {
      expect(pageOf(p!)).toBe(page);
      expect(pages.has(pageOf(p!))).toBe(true);
    }
  });
});

describe("usage statistics: buckets", () => {
  it("turns numbers into the catalog's ranges", () => {
    expect([0, 1, 4, 20, 21, 200, 201, 5000, 200_000].map(sizeBucket)).toEqual(["0", "1", "2_5", "6_20", "21_50", "51_200", "201_1k", "1k_10k", "gt_100k"]);
    expect(storageBucket(5 * 1024 * 1024 * 1024)).toBe("1_10gb");
    expect([0, 25, 26, 100].map(percentBucket)).toEqual(["0", "1_25", "26_50", "76_100"]);
    expect([400, 1500, 3000, 9000].map(loadBucket)).toEqual(["lt_1s", "1_2s", "2_4s", "gt_4s"]);
    expect(durationBucket(2 * 86_400_000)).toBe("1_3d");
  });

  it("names AI apps from a fixed list, never by their own name", () => {
    expect(aiAppFromName("Claude")).toBe("claude");
    expect(aiAppFromName("ChatGPT")).toBe("chatgpt");
    expect(aiAppFromName("Cursor")).toBe("cursor");
    expect(aiAppFromName("Visual Studio Code")).toBe("copilot");
    expect(aiAppFromName("Acme Corp internal bot")).toBe("other_app");
  });
});

describe("usage statistics: who made a request", () => {
  const req = (ua: string) => new Request("https://w.example/api/v1/me", { headers: { "user-agent": ua } });
  it("tells web, mobile and AI apart", () => {
    expect(requestSource(req("Mozilla/5.0"))).toBe("web");
    expect(requestSource(req("WorkloopMobile/0.1.0"))).toBe("mobile");
    expect(requestSource(req("Mozilla/5.0"), { appToken: true })).toBe("mobile");
    expect(requestSource(req("WorkloopMobile/0.1.0"), { viaAi: true })).toBe("ai");
    expect(mobileVersion("WorkloopMobile/0.1.0")).toBe("0.1.0");
    expect(mobileVersion("Mozilla/5.0")).toBeNull();
  });
});

describe("usage statistics: buffer", () => {
  it("adds up counts, drops anything outside the catalog, and empties when taken", () => {
    const b = new UsageBuffer(() => 0);
    b.add([
      { event: "ticket_created", source: "ai" },
      { event: "ticket_created", source: "ai", count: 2 },
      { event: "ticket_title_secret", source: "web" },
      { event: "ai_request", source: "ai", detail: "my-bot" },
      { event: "page_viewed", source: "web", detail: "board" },
    ]);
    const { events } = b.take();
    expect(events).toEqual([
      { source: "ai", event: "ticket_created", detail: "", count: 3 },
      { source: "web", event: "page_viewed", detail: "board", count: 1 },
    ]);
    expect(b.take().events).toEqual([]);
  });

  it("marks a person active once a day per source, and is due after 30 seconds", () => {
    let now = Date.parse("2026-12-30T10:00:00Z");
    const b = new UsageBuffer(() => now);
    b.markActive("u1", "web");
    b.markActive("u1", "web");
    b.markActive("u1", "mobile");
    expect(b.due()).toBe(false);
    now += 30_000;
    expect(b.due()).toBe(true);
    expect(b.take().active).toEqual([
      { user_id: "u1", source: "web" },
      { user_id: "u1", source: "mobile" },
    ]);
    b.markActive("u1", "web");
    expect(b.take().active).toEqual([]);
    now += 86_400_000;
    b.markActive("u1", "web");
    expect(b.take().active).toHaveLength(1);
  });

  it("puts counts back after a failed write, so nothing is lost", () => {
    const b = new UsageBuffer(() => 0);
    b.add([{ event: "comment_added", source: "web", count: 2 }]);
    b.markActive("u1", "web");
    const taken = b.take();
    b.restore(taken);
    b.add([{ event: "comment_added", source: "web" }]);
    const again = b.take();
    expect(again.events).toEqual([{ source: "web", event: "comment_added", detail: "", count: 3 }]);
    expect(again.active).toEqual([{ user_id: "u1", source: "web" }]);
  });
});

describe("usage statistics: tickets", () => {
  const created = "2026-12-28T10:00:00Z";
  const now = Date.parse("2026-12-30T12:00:00Z");
  it("counts a move into Done as completed, with who created it and how long it took", () => {
    expect(statusChangeEvents({ category: "in_progress", createdAt: created, createdVia: "ai" }, "done", now)).toEqual([
      { event: "ticket_status_changed" },
      { event: "ticket_completed", detail: "ai" },
      { event: "ticket_completion_time", detail: "1_3d" },
    ]);
  });
  it("counts reopening, and nothing when the group does not change", () => {
    expect(statusChangeEvents({ category: "done", createdAt: created, createdVia: null }, "todo", now)).toEqual([
      { event: "ticket_status_changed" },
      { event: "ticket_reopened" },
    ]);
    expect(statusChangeEvents({ category: "todo", createdAt: created, createdVia: "web" }, "todo", now)).toEqual([]);
    expect(statusChangeEvents({ category: "todo", createdAt: created, createdVia: null }, "done", now)[1]).toEqual({
      event: "ticket_completed",
      detail: "unknown",
    });
  });
});

describe("usage statistics: daily report", () => {
  it("makes a stable install id from the secret that does not reveal it", () => {
    const a = installationId("x".repeat(40));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(installationId("x".repeat(40))).toBe(a);
    expect(installationId("y".repeat(40))).not.toBe(a);
    // Same secret, other Supabase project (a staging copy): a different install.
    const prod = installationId("x".repeat(40), "https://prod.supabase.co");
    expect(installationId("x".repeat(40), "https://PROD.supabase.co/")).toBe(prod);
    expect(installationId("x".repeat(40), "https://staging.supabase.co")).not.toBe(prod);
    expect(a).not.toContain("xxxx");
  });

  it("sends once a day, waits after failures, and stays quiet when off", () => {
    const now = new Date("2026-12-30T08:00:00Z");
    const on = { enabled: true, lastSent: null, nextTryAt: null, attempts: 0 };
    expect(shouldSend(on, "2026-12-30", now)).toBe(true);
    expect(shouldSend({ ...on, lastSent: "2026-12-30" }, "2026-12-30", now)).toBe(false);
    expect(shouldSend({ ...on, nextTryAt: "2026-12-30T09:00:00Z" }, "2026-12-30", now)).toBe(false);
    expect(shouldSend({ ...on, enabled: false }, "2026-12-30", now)).toBe(false);
    expect([1, 2, 3, 4, 9].map(retryDelayMs)).toEqual([15 * 60_000, 60 * 60_000, 4 * 60 * 60_000, 86_400_000, 86_400_000]);
  });

  it("sends every unsent day oldest first, plus yesterday, but nothing older than 7 days", () => {
    const now = new Date("2026-12-30T08:00:00Z");
    expect(daysToSend([], now)).toEqual(["2026-12-29"]);
    expect(daysToSend(["2026-12-27", "2026-12-20", "2026-12-23", "2026-12-30"], now)).toEqual(["2026-12-23", "2026-12-27", "2026-12-29"]);
  });

  it("never sends a day that went out already (a run on day T sent every day before T)", () => {
    const now = new Date("2026-12-30T08:00:00Z");
    expect(daysToSend(["2026-12-27", "2026-12-29"], now, "2026-12-28")).toEqual(["2026-12-29"]);
    expect(daysToSend(["2026-12-29"], now, "2026-12-30")).toEqual([]);
  });

  it("turns the snapshot into metrics: exact people counts, ranges for sizes, no names", () => {
    const snap: UsageSnapshot = {
      members: 42,
      active: [{ source: "web", d1: 10, d7: 20, d30: 30 }],
      projects: 3,
      doc_spaces: 1,
      docs: 250,
      forms: 0,
      dashboards: 2,
      tickets: 1200,
      files: 40,
      storage_bytes: 50 * 1024 * 1024,
      sprints_active: 1,
      overdue: 7,
      backlog: 60,
      statuses_per_project: 5.3,
      fields_per_project: 0,
      chat_apps: ["slack"],
      channel_kinds: ["webhook", "discord"],
      git_providers: ["github"],
      email_configured: true,
      push_configured: false,
      portal_enabled: false,
      ai_app_names: ["Claude", "Claude", "Acme secret bot"],
      personal_tokens: 2,
      mfa_pct: 40,
      email_on_pct: 90,
      push_on_pct: 0,
      mobile_versions: [{ version: "0.1.0", people: 4 }],
    };
    const m = snapshotMetrics(snap);
    const get = (metric: string, detail = "") => m.find((x) => x.metric === metric && x.detail === detail)?.value;
    expect(get("members")).toBe(42);
    expect(get("active_users_30d", "web")).toBe(30);
    expect(get("tickets_total", "1k_10k")).toBe(1);
    expect(get("statuses_per_project", "4_6")).toBe(1);
    expect(get("integration_enabled", "slack")).toBe(1);
    expect(get("integration_enabled", "discord")).toBe(1);
    expect(get("integration_enabled", "email")).toBe(1);
    expect(get("ai_apps_connected", "claude")).toBe(2);
    expect(get("ai_apps_connected", "other_app")).toBe(1);
    expect(get("ai_apps_connected", "personal_token")).toBe(2);
    expect(get("ai_connected")).toBe(1);
    expect(get("mobile_app_version", "0.1.0")).toBe(4);
    expect(JSON.stringify(m)).not.toMatch(/Acme|secret/);
  });
});

describe("usage statistics: install age", () => {
  it("puts the workspace's set-up date in a range", () => {
    expect(ageBucket("2026-12-20T10:00:00Z", "2026-12-30")).toBe("lt_1m");
    expect(ageBucket("2026-10-01T10:00:00Z", "2026-12-30")).toBe("1_3m");
    expect(ageBucket("2026-08-01T10:00:00Z", "2026-12-30")).toBe("3_6m");
    expect(ageBucket("2026-03-01T10:00:00Z", "2026-12-30")).toBe("6_12m");
    expect(ageBucket("2025-06-01T10:00:00Z", "2026-12-30")).toBe("gt_1y");
    expect(ageBucket("not a date", "2026-12-30")).toBe("lt_1m");
  });
});
