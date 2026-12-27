import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  a = await user("member", "layout-a");
  b = await user("member", "layout-b");
});

describe("my own layout: project tabs and overview", () => {
  it("starts standard, saves each part on its own, and is mine only", async () => {
    expect((await a.api.get("/me/layout")).body).toEqual({ project_tabs: null, project_overview: null, my_work: null });

    const tabs = await a.api.patch("/me/layout", { project_tabs: ["board", "", "list"] });
    expect(tabs.status).toBe(200);
    const overview = [{ id: "s", kind: "ov_stats", size: "xl" }, { id: "c", kind: "cycle_time", size: "m" }];
    const ov = await a.api.patch("/me/layout", { project_overview: overview });
    expect(ov.body).toEqual({ project_tabs: ["board", "", "list"], project_overview: overview, my_work: null });

    // Someone else still has the standard layout.
    expect((await b.api.get("/me/layout")).body).toEqual({ project_tabs: null, project_overview: null, my_work: null });

    // Reset one part.
    expect((await a.api.patch("/me/layout", { project_tabs: null })).body.project_tabs).toBeNull();
    expect((await a.api.get("/me/layout")).body.project_overview).toEqual(overview);
  });

  it("refuses widgets that don't belong, and overview cards on a dashboard", async () => {
    expect((await a.api.patch("/me/layout", { project_overview: [{ id: "h", kind: "health", size: "xl" }] })).status).toBe(400);
    expect((await a.api.patch("/me/layout", { project_overview: [{ id: "s", kind: "ov_stats", size: "s" }] })).status).toBe(400);
    expect((await a.api.patch("/me/layout", {})).status).toBe(400);
    const list = await a.api.get("/dashboards");
    const dash = list.body.dashboards[0];
    const put = await a.api.patch(`/dashboards/${dash.id}`, { version: dash.version, widgets: [{ id: "s", kind: "ov_stats", size: "xl" }] });
    expect(put.status).toBe(400);
  });
});
