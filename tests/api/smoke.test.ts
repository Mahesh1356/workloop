import { describe, expect, it } from "vitest";
import { createUser, makeApi } from "../helpers/users";

describe("auth basics", () => {
  it("rejects signed-out calls", async () => {
    const r = await makeApi().get("/me");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("unauthorized");
  });
  it("returns me for a signed-in member, with a Server-Timing header", async () => {
    const u = await createUser("member");
    const r = await u.api.get("/me");
    expect(r.status).toBe(200);
    expect(r.body.user.workspace_role).toBe("member");
    expect(r.headers.get("server-timing")).toMatch(/cpu;dur=/);
  });
  it("blocks cross-site writes", async () => {
    const u = await createUser("member");
    const res = await fetch("http://localhost:3000/api/v1/auth/sign-out", { method: "POST", headers: { origin: "https://evil.example", cookie: u.api.cookie, "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(403);
  });
});
