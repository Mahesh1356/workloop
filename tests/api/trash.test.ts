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
});
