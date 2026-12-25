/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, createRoleSet, createUser, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { createItem, createProject, objectExists, PNG_1x1, resetLimits, uploadSmall } from "./files-helpers";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;

describe("media library API", () => {
  let r: Roles;
  let outsider: TestUser;
  let project: { id: string; key: string };
  let other: { id: string; key: string };
  let a: { id: string };
  let b: { id: string };
  let c: { id: string };
  let fileM: any;
  let fileM2: any;
  let fileImg: any;

  beforeAll(async () => {
    await resetLimits();
    r = await createRoleSet();
    await resetLimits();
    outsider = await createUser("guest", "outsider");
    project = await createProject(r.owner, uniqueKey("M"));
    other = await createProject(r.owner, uniqueKey("N"), "private");
    await admin.from("project_members").insert([
      { project_id: project.id, user_id: r.guest.id, role: "viewer" },
      { project_id: other.id, user_id: r.member.id, role: "member" },
    ]);
    a = await createItem(r.member, project.key, "Ticket A");
    b = await createItem(r.member, project.key, "Ticket B");
    c = await createItem(r.member, other.key, "Private ticket C");
    fileM = (await uploadSmall(r.member, { workItemId: a.id }, { name: "member-report.pdf" })).file;
    fileM2 = (await uploadSmall(r.member, { workItemId: a.id }, { name: "member-sheet.xlsx", mime: "application/vnd.ms-excel" })).file;
    fileImg = (await uploadSmall(r.member2, { workItemId: b.id }, { name: "screen.png", mime: "image/png", kind: "image", bytes: PNG_1x1, thumb: PNG_1x1 })).file;
  });

  it("admins see everyone's files with where they are used; members see their own", async () => {
    const all = await r.admin.api.get(`/media?scope=all&project_id=${project.id}`);
    expect(all.status).toBe(200);
    const ids = all.body.items.map((i: any) => i.id);
    expect(ids).toEqual(expect.arrayContaining([fileM.id, fileM2.id, fileImg.id]));
    expect(all.body.total).toBe(3);
    expect(all.body.total_bytes).toBe(fileM.size + fileM2.size + fileImg.size);
    const row = all.body.items.find((i: any) => i.id === fileImg.id);
    expect(row.kind).toBe("image");
    expect(row.has_thumb).toBe(true);
    expect(row.uploader_name).toContain("member2");
    expect(row.used_in[0]).toMatchObject({ type: "ticket", via: "parent", key: `${project.key}-${2}`, title: "Ticket B" });

    const mine = await r.member.api.get("/media?scope=mine");
    expect(mine.status).toBe(200);
    const mineIds = mine.body.items.map((i: any) => i.id);
    expect(mineIds).toContain(fileM.id);
    expect(mineIds).not.toContain(fileImg.id);
    expect(mine.body.items.every((i: any) => i.uploaded_by === r.member.id)).toBe(true);

    expect((await r.member.api.get("/media?scope=all")).status).toBe(403);
    expect((await r.guest.api.get("/media?scope=all")).status).toBe(403);
    expect((await makeApi().get("/media")).status).toBe(401);
  });

  it("says which space a doc is in, so a file's source is clear", async () => {
    const space = (await r.member.api.post("/spaces", { name: "Media space" })).body.space;
    const page = (await r.member.api.post("/docs", { space_id: space.id })).body.doc;
    const named = (await r.member.api.post("/docs", { space_id: space.id, title: "Release notes" })).body.doc;
    const onPage = (await uploadSmall(r.member, { docId: page.id }, { name: "phone-shot.png", mime: "image/png", kind: "image", bytes: PNG_1x1 })).file;
    const link = await r.member.api.post(`/media/${onPage.id}/links`, { docId: named.id });
    expect(link.status, JSON.stringify(link.body)).toBe(201);

    const detail = await r.member.api.get(`/media/${onPage.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.file.used_in).toEqual([
      expect.objectContaining({ type: "doc", via: "parent", id: page.id, space_id: space.id, space_name: "Media space", title: "Untitled" }),
      expect.objectContaining({ type: "doc", via: "link", id: named.id, space_name: "Media space", title: "Release notes" }),
    ]);
  });

  it("filters by type, size and sorts by size", async () => {
    const imgs = await r.owner.api.get(`/media?scope=all&kind=image&project_id=${project.id}`);
    expect(imgs.body.items.map((i: any) => i.id)).toEqual([fileImg.id]);
    const big = await r.owner.api.get(`/media?scope=all&min_size=1000&project_id=${project.id}&sort=size&dir=asc`);
    const sizes = big.body.items.map((i: any) => i.size);
    expect(sizes).toEqual([...sizes].sort((x, y) => x - y));
    expect(big.body.items.find((i: any) => i.id === fileImg.id)).toBeUndefined();
    const q = await r.owner.api.get(`/media?scope=all&q=member-sheet&project_id=${project.id}`);
    expect(q.body.items.map((i: any) => i.id)).toEqual([fileM2.id]);
  });

  it("links a file to another ticket; the ticket lists it; unlinking keeps the file", async () => {
    const link = await r.member.api.post(`/media/${fileM.id}/links`, { workItemId: b.id });
    expect(link.status, JSON.stringify(link.body)).toBe(201);
    const again = await r.member.api.post(`/media/${fileM.id}/links`, { workItemId: b.id });
    expect(again.status).toBe(409);
    const self = await r.member.api.post(`/media/${fileM.id}/links`, { workItemId: a.id });
    expect(self.status).toBe(403);
    // the guest (viewer) can't link
    expect((await r.guest.api.post(`/media/${fileM.id}/links`, { workItemId: b.id })).status).toBe(403);

    const list = await r.guest.api.get(`/files?workItemId=${b.id}`);
    expect(list.status).toBe(200);
    expect(list.body.linked.map((f: any) => f.id)).toContain(fileM.id);
    // linked to a private ticket: people there can view the file through the link
    const l2 = await r.member.api.post(`/media/${fileImg.id}/links`, { workItemId: c.id });
    expect(l2.status, JSON.stringify(l2.body)).toBe(201);

    const detail = await r.admin.api.get(`/media/${fileM.id}`);
    expect(detail.body.file.used_in.map((u: any) => u.via)).toEqual(["parent", "link"]);

    const un = await r.member.api.del(`/media/${fileM.id}/links/${link.body.link.id}`);
    expect(un.status).toBe(200);
    const after = await r.member.api.get(`/files?workItemId=${b.id}`);
    expect(after.body.linked.map((f: any) => f.id)).not.toContain(fileM.id);
    expect((await r.member.api.get(`/files/${fileM.id}`)).status).toBe(302);
  });

  it("bulk edits notes (only files you may change)", async () => {
    const res = await r.member.api.patch("/media", { ids: [fileM.id, fileM2.id, fileImg.id], note: "Q4 report" });
    expect(res.status).toBe(200);
    expect(res.body.updated.sort()).toEqual([fileM.id, fileM2.id].sort());
    expect(res.body.skipped).toEqual([fileImg.id]);
  });

  it("deletes with a note: tombstone stays, Storage object goes, history records it", async () => {
    const row = await admin.from("attachments").select("file_path").eq("id", fileM.id).single();
    expect(await objectExists(row.data!.file_path)).toBe(true);
    // someone else's file: refused
    expect((await r.member.api.del(`/files/${fileImg.id}`, { note: "nope" })).status).toBe(403);
    const d = await r.member.api.del(`/files/${fileM.id}`, { note: "Old invoice, replaced by v2" });
    expect(d.status).toBe(200);
    expect(d.body.deleted).toEqual([fileM.id]);
    const t = await admin.from("attachments").select("deleted_at,note,size,deleted_by").eq("id", fileM.id).single();
    expect(t.data!.deleted_at).toBeTruthy();
    expect(t.data!.note).toBe("Old invoice, replaced by v2");
    expect(Number(t.data!.size)).toBe(fileM.size);
    expect(t.data!.deleted_by).toBe(r.member.id);
    expect(await objectExists(row.data!.file_path)).toBe(false);
    const act = await admin.from("activity_log").select("action,after").eq("entity_id", fileM.id).eq("action", "trash");
    expect(act.data?.[0]?.after).toMatchObject({ file_name: "member-report.pdf", note: "Old invoice, replaced by v2" });
    // the attached event was logged once, when the upload finished
    const ins = await admin.from("activity_log").select("id").eq("entity_id", fileM.id).eq("action", "insert");
    expect(ins.data?.length).toBe(1);
    // removed files show in the "deleted" view, not in the default one
    const active = await r.admin.api.get(`/media?scope=all&project_id=${project.id}`);
    expect(active.body.items.map((i: any) => i.id)).not.toContain(fileM.id);
    const removed = await r.admin.api.get(`/media?scope=all&status=deleted&project_id=${project.id}`);
    expect(removed.body.items.map((i: any) => i.id)).toContain(fileM.id);
  });

  it("bulk delete by an admin removes many files at once", async () => {
    const x = (await uploadSmall(r.member, { workItemId: a.id }, { name: "x.pdf" })).file;
    const y = (await uploadSmall(r.member2, { workItemId: b.id }, { name: "y.pdf" })).file;
    // members can't delete other people's files in bulk
    const m = await r.member.api.del("/media", { ids: [y.id] });
    expect(m.status).toBe(200);
    expect(m.body.deleted).toEqual([]);
    const res = await r.admin.api.del("/media", { ids: [x.id, y.id, fileImg.id] });
    expect(res.status).toBe(200);
    expect(res.body.deleted.sort()).toEqual([x.id, y.id, fileImg.id].sort());
    expect(res.body.freed_bytes).toBe(x.size + y.size + fileImg.size);
    const rows = await admin.from("attachments").select("id,file_path,deleted_at").in("id", [x.id, y.id]);
    for (const row of rows.data ?? []) {
      expect(row.deleted_at).toBeTruthy();
      expect(await objectExists(row.file_path)).toBe(false);
    }
    expect((await r.admin.api.del("/media", { ids: [] })).status).toBe(400);
  });

  it("unused filter finds files whose tickets are gone", async () => {
    const z = (await uploadSmall(r.member, { workItemId: c.id }, { name: "orphan.pdf" })).file;
    await admin.from("work_items").update({ deleted_at: new Date().toISOString() }).eq("id", c.id);
    const res = await r.admin.api.get("/media?scope=all&unused=1");
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: any) => i.id)).toContain(z.id);
    const used = await r.admin.api.get(`/media?scope=all&unused=1&project_id=${project.id}`);
    expect(used.body.items.map((i: any) => i.id)).not.toContain(fileM2.id);
  });

  it("storage stats are admin-only", async () => {
    const s = await r.admin.api.get("/admin/storage");
    expect(s.status).toBe(200);
    expect(s.body.database_bytes).toBeGreaterThan(0);
    expect(s.body.storage_bytes).toBeGreaterThan(0);
    expect(s.body.tables.length).toBeGreaterThan(3);
    expect(s.body.limits.database_bytes).toBe(500 * 1024 * 1024);
    expect((await r.owner.api.get("/admin/storage")).status).toBe(200);
    for (const u of [r.member, r.guest, outsider]) expect((await u.api.get("/admin/storage")).status).toBe(403);
    expect((await makeApi().get("/admin/storage")).status).toBe(401);
  });
});
