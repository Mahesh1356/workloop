import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { API_ROUTES } from "@/lib/server/api-registry";

describe("AI connection API registry", () => {
  it("is up to date with the routes", () => {
    expect(() => execFileSync("node", ["scripts/gen-api-registry.mjs", "--check"], { stdio: "pipe" })).not.toThrow();
  });
  it("leaves out sign-in, tokens and other secrets", () => {
    const paths = API_ROUTES.map((r) => r.path);
    for (const p of ["/auth/sign-in", "/profile/tokens", "/profile/apps", "/oauth/authorize", "/profile/password", "/profile/recovery-codes", "/auth/recover", "/admin/mcp", "/docs/[id]/live-token", "/setup/owner", "/cron/purge-trash", "/admin/email", "/admin/email/test", "/email/unsubscribe"]) expect(paths).not.toContain(p);
    expect(paths).toContain("/projects/[key]/items");
  });
});
