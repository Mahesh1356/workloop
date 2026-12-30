import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  buildPayload,
  flushTelemetry,
  retryDelayMs,
  shouldSend,
  telemetryKillSwitch,
  validateCollectorPayload,
} from "@/lib/server/telemetry";

const ID = "123e4567-e89b-12d3-a456-426614174000";

describe("telemetry payload (WL-55)", () => {
  it("is allowlist-only: text, names and emails never survive", () => {
    const payload = buildPayload({
      installationId: ID,
      day: "2026-12-29",
      version: "0.3.7",
      deployment: "vercel",
      memberCount: 60,
      features: {
        tickets_created: 45,
        board_views: 120,
        widgets_created: 6,
        errors: 3,
        error_message: "db exploded for person@example.com",
        // Hostile/accidental extras must be dropped:
        ticket_title: "Secret launch plan",
        email: "person@example.com",
        display_name: "A Person",
        prompt: "summarise my docs",
      } as never,
    });
    const json = JSON.stringify(payload);
    expect(json).not.toContain("Secret");
    expect(json).not.toContain("example.com");
    expect(json).not.toContain("A Person");
    expect(json).not.toContain("summarise");
    expect(json).not.toContain("exploded");
    expect(payload.features.tickets_created).toBe(45);
    expect(payload.features.widgets_created).toBe(6);
    expect(payload.features.errors).toBe(3);
    expect(payload.features.mcp_requests).toBe(0);
    expect(Object.keys(payload).sort()).toEqual(["day", "deployment", "features", "installation_id", "member_count", "version"]);
  });

  it("coerces counts to non-negative integers", () => {
    const p = buildPayload({ installationId: ID, day: "2026-12-29", version: "1.0.0", deployment: "docker", memberCount: -3, features: { tickets_created: 2.9, sprints_created: "x" as never } });
    expect(p.member_count).toBe(0);
    expect(p.features.tickets_created).toBe(2);
    expect(p.features.sprints_created).toBe(0);
  });

  it("collector validation drops extras and refuses malformed payloads", () => {
    const ok = validateCollectorPayload({ installation_id: ID, day: "2026-12-29", version: "0.3.7", deployment: "vercel", member_count: 5, features: { tickets_created: 1, widgets_created: 2, errors: 4, title: "nope" }, email: "a@b.c" });
    expect(ok?.features.tickets_created).toBe(1);
    expect(ok?.features.widgets_created).toBe(2);
    expect(ok?.features.errors).toBe(4);
    expect(JSON.stringify(ok)).not.toContain("nope");
    expect(validateCollectorPayload({ installation_id: "not-a-uuid", day: "2026-12-29", version: "1" })).toBeNull();
    expect(validateCollectorPayload(null)).toBeNull();
    expect(validateCollectorPayload("text")).toBeNull();
  });
});

describe("telemetry send gating", () => {
  const base = { enabled: true, killSwitch: false, installationId: ID, lastSentDay: null, nextAttemptAt: null, attempts: 0 };
  it("kill switch wins over the setting", () => {
    expect(telemetryKillSwitch({ WORKLOOP_TELEMETRY_DISABLED: "1" })).toBe(true);
    expect(telemetryKillSwitch({})).toBe(false);
    expect(shouldSend({ ...base, killSwitch: true }, "2026-12-30")).toBe(false);
  });
  it("nothing sends when off, already sent today, or backing off", () => {
    expect(shouldSend({ ...base, enabled: false }, "2026-12-30")).toBe(false);
    expect(shouldSend({ ...base, lastSentDay: "2026-12-30" }, "2026-12-30")).toBe(false);
    expect(shouldSend({ ...base, nextAttemptAt: "2999-01-01T00:00:00Z" }, "2026-12-30")).toBe(false);
    expect(shouldSend(base, "2026-12-30")).toBe(true);
  });
  it("backoff grows then caps at a day", () => {
    expect(retryDelayMs(1)).toBeLessThan(retryDelayMs(2));
    expect(retryDelayMs(9)).toBe(24 * 60 * 60_000);
  });

  it("flushTelemetry sends nothing when disabled or kill-switched", async () => {
    const fetchFn = vi.fn();
    const db = {
      from: () => ({
        select: () => ({ eq: () => ({ single: async () => ({ data: { telemetry_enabled: false, telemetry_install_id: ID, telemetry_last_sent_day: null, telemetry_next_attempt_at: null, telemetry_attempts: 0, version: 1 } }) }) }),
      }),
    } as never;
    expect(await flushTelemetry({ db, fetchFn: fetchFn as never, env: {} })).toBe("skipped");
    expect(await flushTelemetry({ db, fetchFn: fetchFn as never, env: { WORKLOOP_TELEMETRY_DISABLED: "1" } })).toBe("skipped");
    expect(fetchFn).not.toHaveBeenCalled();
  });
});


describe("telemetry default", () => {
  it("migration defaults telemetry_enabled to true (admin can turn off)", () => {
    const sql = readFileSync("supabase/migrations/20261230100000_telemetry.sql", "utf8");
    expect(sql).toContain("telemetry_enabled boolean not null default true");
  });
});
