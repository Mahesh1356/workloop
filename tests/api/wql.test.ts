import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

/**
 * WL-31: WQL. Queries run with the person's own access, names are looked up per query,
 * and mistakes come back as 400 with the place of the wrong word.
 */
describe("WQL", () => {
  let lead: TestUser, dev: TestUser, outsider: TestUser;
  let P: Fixture;
  const keys = (body: { items: { key: string }[] }) => body.items.map((i) => i.key).sort();

  beforeAll(async () => {
    lead = await user("owner", "wql-lead");
    dev = await user("member", "wql-dev");
    outsider = await user("member", "wql-outsider");
    P = await makeProject(lead.id, [{ user_id: lead.id, role: "admin" }, { user_id: dev.id, role: "member" }], "WQ");

    const crash = await admin.from("labels").insert({ project_id: P.id, name: "crash" }).select("id").single();
    const a = await addItem(P, lead.id, { title: "Sign in button does nothing", assignee_id: dev.id, priority: "urgent", status_id: P.statuses.progress });
    const b = await addItem(P, lead.id, { title: "Dark mode colours", priority: "low", due_date: "2026-12-31" });
    await addItem(P, lead.id, { title: "Export to CSV", assignee_id: dev.id, priority: "high", status_id: P.statuses.done });
    await admin.from("work_item_labels").insert({ work_item_id: a.id, label_id: crash.data!.id });
    await admin.from("comments").insert({ work_item_id: b.id, author_id: lead.id, body: {}, body_text: "Customers keep asking for this" });
    // Assignees watch their own tickets automatically (1 and 3); dev also watches 2 by hand.
    await admin.from("watchers").insert({ work_item_id: b.id, user_id: dev.id });
  });

  // ORDER BY goes after the brackets, so it has its own argument.
  const run = (who: TestUser, q: string, order = "") =>
    who.api.get(`/wql?q=${encodeURIComponent(`project = ${P.key} AND (${q})${order ? ` ${order}` : ""}`)}`);

  it("finds tickets by status, person, priority, labels, text, comments and watchers", async () => {
    const k = (n: number) => `${P.key}-${n}`;
    expect(keys((await run(dev, `status = "In progress"`)).body)).toEqual([k(1)]);
    expect(keys((await run(dev, "assignee = me() AND priority >= High")).body)).toEqual([k(1), k(3)]);
    expect(keys((await run(dev, "labels in (crash)")).body)).toEqual([k(1)]);
    expect(keys((await run(dev, "labels is empty")).body)).toEqual([k(2), k(3)]);
    expect(keys((await run(dev, 'text ~ "sign"')).body)).toEqual([k(1)]);
    expect(keys((await run(dev, 'comment ~ "customers"')).body)).toEqual([k(2)]);
    expect(keys((await run(dev, "watcher = me()")).body)).toEqual([k(1), k(2), k(3)]);
    expect(keys((await run(dev, "watcher = me() AND assignee is empty")).body)).toEqual([k(2)]);
    expect(keys((await run(dev, "due = 2026-12-31")).body)).toEqual([k(2)]);
    expect(keys((await run(dev, `NOT statusCategory = Done AND key >= ${k(2)}`)).body)).toEqual([k(2)]);
  });

  it("sorts with ORDER BY", async () => {
    const r = await run(dev, "priority != None", "ORDER BY priority DESC");
    expect(r.body.items.map((i: { key: string }) => i.key)).toEqual([`${P.key}-1`, `${P.key}-3`, `${P.key}-2`]);
  });

  it("people outside a private project find nothing in it", async () => {
    const r = await run(outsider, "assignee is not empty OR assignee is empty");
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(0);
  });

  it("explains mistakes and points at the wrong word", async () => {
    const r = await dev.api.get(`/wql?q=${encodeURIComponent("statuz = Done")}`);
    expect(r.status).toBe(400);
    expect(r.body.error.message).toContain("Did you mean status");
    expect(r.body.error.details).toMatchObject({ field: "wql", start: 0, end: 6 });
  });

  it("the project ticket list takes a wql filter, tickets only", async () => {
    const ok = await dev.api.get(`/projects/${P.key}/items?wql=${encodeURIComponent("priority in (Low, High) ORDER BY key DESC")}`);
    expect(ok.status).toBe(200);
    expect(ok.body.items.map((i: { key: string }) => i.key)).toEqual([`${P.key}-3`, `${P.key}-2`]);
    const bad = await dev.api.get(`/projects/${P.key}/items?wql=${encodeURIComponent("kind = doc")}`);
    expect(bad.status).toBe(400);
  });

  it("kind = doc and kind = form search docs and forms", async () => {
    const docs = await dev.api.get(`/wql?q=${encodeURIComponent("kind = doc AND title ~ zzz-nothing")}`);
    expect(docs.status).toBe(200);
    expect(docs.body).toMatchObject({ kind: "doc", total: 0 });
    const forms = await dev.api.get(`/wql?q=${encodeURIComponent("kind = form AND state = draft")}`);
    expect(forms.status).toBe(200);
    expect(forms.body.kind).toBe("form");
  });
});
