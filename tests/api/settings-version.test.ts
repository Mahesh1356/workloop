import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

// On a new deploy the update check writes to workspace_settings right after the first
// page load. That must not bump the version the onboarding form saves with.
describe("workspace settings version", () => {
  let owner: TestUser;
  beforeAll(async () => {
    owner = await user("owner");
  });

  it("isn't bumped by background writes, so the first save doesn't clash", async () => {
    const before = (await owner.api.get("/settings")).body.settings;
    const { error } = await admin
      .from("workspace_settings")
      .update({ latest_checked_at: new Date().toISOString(), latest_version: "9.9.9", trash_purged_at: new Date().toISOString() })
      .eq("id", 1);
    expect(error).toBeNull();
    const after = (await owner.api.get("/settings")).body.settings;
    expect(after.version).toBe(before.version);

    const saved = await owner.api.patch("/settings", { version: before.version, name: before.name });
    expect(saved.status).toBe(200);
    // A real change by someone else still bumps it.
    const res = await owner.api.patch("/settings", { version: saved.body.settings.version, week_start: saved.body.settings.week_start === 1 ? 0 : 1 });
    expect(res.status).toBe(200);
    expect(res.body.settings.version).toBe(saved.body.settings.version + 1);
    expect((await owner.api.patch("/settings", { version: saved.body.settings.version, name: before.name })).status).toBe(409);
    await owner.api.patch("/settings", { version: res.body.settings.version, week_start: before.week_start });
    await admin.from("workspace_settings").update({ latest_version: before.latest_version ?? null }).eq("id", 1);
  });
});
