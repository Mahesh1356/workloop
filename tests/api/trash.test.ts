/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, makeApi, uniqueKey } from "../helpers/users";

const CRON = process.env.CRON_SECRET ?? "local-cron-secret-for-tests-only";
const BUCKET = "workloop";

describe("trash purge", () => {
  let r: { owner: Awaited<ReturnType<typeof createUser>> };
  beforeAll(async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    r = { owner: await createUser("owner", "trash-owner") };
  });

  it("refuses calls without the cron secret", async () => {
    const anon = makeApi();
    expect((await anon.get("/cron/purge-trash")).status).toBe(401);
    const res = await fetch(`${process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000"}/api/v1/cron/purge-trash`, { headers: { authorization: "Bearer wrong" } });
    expect(res.status).toBe(401);
  });

  it("deletes tickets 30 days after trashing, with their stored files, and keeps newer trash", async () => {
    const p = await r.owner.api.post("/projects", { key: uniqueKey("T"), name: "Trash test" });
    expect(p.status).toBe(201);
    const key = p.body.project.key;
    const old = (await r.owner.api.post(`/projects/${key}/items`, { title: "Old trash" })).body.item;
    const fresh = (await r.owner.api.post(`/projects/${key}/items`, { title: "New trash" })).body.item;
    const path = `test/${old.id}/note.txt`;
    expect((await admin.storage.from(BUCKET).upload(path, new Blob(["hello"]), { contentType: "text/plain" })).error).toBeNull();
    expect((await admin.from("attachments").insert({ work_item_id: old.id, file_path: path, file_name: "note.txt", size: 5, mime: "text/plain" })).error).toBeNull();

    const longAgo = new Date(Date.now() - 31 * 864e5).toISOString();
    await admin.from("work_items").update({ deleted_at: longAgo }).eq("id", old.id);
    await admin.from("work_items").update({ deleted_at: new Date().toISOString() }).eq("id", fresh.id);

    const res = await fetch(`${process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000"}/api/v1/cron/purge-trash`, { headers: { authorization: `Bearer ${CRON}` } });
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.purged.items).toBeGreaterThanOrEqual(1);

    expect((await admin.from("work_items").select("id").eq("id", old.id)).data).toHaveLength(0);
    expect((await admin.from("work_items").select("id").eq("id", fresh.id)).data).toHaveLength(1);
    expect((await admin.from("attachments").select("id").eq("file_path", path)).data).toHaveLength(0);
    const listed = await admin.storage.from(BUCKET).list(`test/${old.id}`);
    expect(listed.data ?? []).toHaveLength(0);
  });

  it("deletes forms 30 days after trashing, with their responses and files; newer ones and made tickets stay", async () => {
    const p = await r.owner.api.post("/projects", { key: uniqueKey("T"), name: "Trashed forms" });
    expect(p.status).toBe(201);
    const project = p.body.project;
    const make = async (daysAgo: number) => {
      const form = (await r.owner.api.post("/forms", { title: `Trashed ${daysAgo} days ago` })).body.form;
      const path = `forms/${form.id}/up/note.txt`;
      expect((await admin.storage.from(BUCKET).upload(path, new Blob(["hello"]), { contentType: "text/plain" })).error).toBeNull();
      const answers = { q1title: "Hi", q2pick: ["Web"], q3stars: 4, q4file: [{ name: "note.txt", size: 5, mime: "text/plain", path }] };
      const res = await admin.from("form_responses").insert({ form_id: form.id, number: 1, answers }).select("id").single();
      expect(res.error).toBeNull();
      const item = (await r.owner.api.post(`/projects/${project.key}/items`, { title: "From a form" })).body.item;
      expect((await admin.from("work_items").update({ form_id: form.id, form_response_id: res.data!.id }).eq("id", item.id)).error).toBeNull();
      expect((await admin.from("forms").update({ deleted_at: new Date(Date.now() - daysAgo * 864e5).toISOString() }).eq("id", form.id)).error).toBeNull();
      return { id: form.id as string, item: item.id as string };
    };
    const old = await make(31);
    const fresh = await make(29);

    const res = await fetch(`${process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000"}/api/v1/cron/purge-trash`, { headers: { authorization: `Bearer ${CRON}` } });
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.purged.forms).toBeGreaterThanOrEqual(1);
    expect(body.purged.files).toBeGreaterThanOrEqual(1);

    for (const [f, left] of [[old, 0], [fresh, 1]] as const) {
      expect((await admin.from("forms").select("id").eq("id", f.id)).data).toHaveLength(left);
      expect((await admin.from("form_responses").select("id").eq("form_id", f.id)).data).toHaveLength(left);
      expect((await admin.storage.from(BUCKET).list(`forms/${f.id}/up`)).data ?? []).toHaveLength(left);
      expect((await admin.from("work_items").select("id,deleted_at").eq("id", f.item).single()).data).toMatchObject({ deleted_at: null });
    }
  });
});
