/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { admin, createRoleSet, createUser, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { createItem, createProject, cpu, objectExists, PNG_1x1, putBytes, resetLimits, uploadSmall } from "./files-helpers";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;

describe("files API: uploads and viewing", () => {
  let r: Roles;
  let outsider: TestUser;
  let project: { id: string; key: string };
  let item: { id: string; key: string };
  const timings = { start: [] as number[], put: [] as number[], complete: [] as number[], view: [] as number[] };

  beforeAll(async () => {
    await resetLimits();
    r = await createRoleSet();
    await resetLimits();
    outsider = await createUser("guest", "outsider");
    project = await createProject(r.owner, uniqueKey("F"));
    const pm = await admin.from("project_members").insert({ project_id: project.id, user_id: r.guest.id, role: "viewer" });
    if (pm.error) throw pm.error;
    item = await createItem(r.member, project.key, "Needs a screenshot");
  });

  it("uploads a small file through the API end to end (real bytes in Storage)", async () => {
    const bytes = randomBytes(300 * 1024);
    const { file, start, put, done } = await uploadSmall(r.member, { workItemId: item.id }, { name: "spec v2.pdf", bytes });
    timings.start.push(cpu(start.headers));
    timings.put.push(cpu(put.headers));
    timings.complete.push(cpu(done.headers));
    expect(file.url).toBe(`/api/v1/files/${file.id}`);
    expect(file.size).toBe(bytes.length);
    expect(file.fileName).toBe("spec v2.pdf");
    const row = await admin.from("attachments").select("status,file_path,uploaded_by").eq("id", file.id).single();
    expect(row.data!.status).toBe("ready");
    expect(row.data!.uploaded_by).toBe(r.member.id);
    expect(await objectExists(row.data!.file_path)).toBe(true);

    // the stored bytes are exactly what we sent
    const dl = await admin.storage.from("workloop").download(row.data!.file_path);
    expect(Buffer.from(await dl.data!.arrayBuffer()).equals(bytes)).toBe(true);
  });

  it("uploads an image with a thumbnail and serves both", async () => {
    const { file } = await uploadSmall(r.member, { workItemId: item.id }, { name: "shot.png", mime: "image/png", kind: "image", bytes: PNG_1x1, thumb: PNG_1x1 });
    expect(file.thumbUrl).toBe(`/api/v1/files/${file.id}?thumb=1`);
    const v = await r.member.api.get(`/files/${file.id}?thumb=1`);
    expect(v.status).toBe(302);
    expect(v.headers.get("location")).toContain("/storage/v1/object/sign/workloop/att/");
    expect(v.headers.get("location")).toContain("thumb.webp");
    const img = await fetch(v.headers.get("location")!);
    expect(img.status).toBe(200);
  });

  it("uses a one-time signed link for files over 4 MB", async () => {
    const bytes = randomBytes(Math.floor(4.6 * 1024 * 1024));
    const start = await r.member.api.post("/uploads", {
      fileName: "design.fig",
      size: bytes.length,
      mime: "application/octet-stream",
      workItemId: item.id,
    });
    expect(start.status, JSON.stringify(start.body)).toBe(200);
    timings.start.push(cpu(start.headers));
    expect(start.body.mode).toBe("direct");
    expect(start.body.uploadUrl).toContain("/storage/v1/object/upload/sign/workloop/");
    expect(start.body.contentType).toBe("application/octet-stream");

    // the API refuses the bytes for a big file
    const tooBig = await putBytes(r.member, start.body.id, bytes);
    expect(tooBig.status).toBe(413);

    // the browser uploads straight to Storage with the link
    const up = await fetch(start.body.uploadUrl, {
      method: "PUT",
      headers: { "content-type": start.body.contentType, "x-upsert": "false" },
      body: new Uint8Array(bytes),
    });
    expect(up.status, await up.clone().text()).toBe(200);
    const done = await r.member.api.post(`/uploads/${start.body.id}/complete`);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.file.size).toBe(bytes.length);
    const v = await r.member.api.get(`/files/${start.body.id}`);
    expect(v.status).toBe(302);
    expect(v.headers.get("location")).toContain("download=");
  });

  it("refuses to finish a direct upload whose size doesn't match, and removes the object", async () => {
    const start = await r.member.api.post("/uploads", { fileName: "big.zip", size: 5 * 1024 * 1024, mime: "application/zip", workItemId: item.id });
    expect(start.body.mode).toBe("direct");
    const up = await fetch(start.body.uploadUrl, { method: "PUT", headers: { "content-type": start.body.contentType }, body: new Uint8Array(randomBytes(6 * 1024 * 1024)) });
    expect(up.status).toBe(200);
    const done = await r.member.api.post(`/uploads/${start.body.id}/complete`);
    expect(done.status).toBe(409);
    expect(await objectExists(start.body.path)).toBe(false);
    const row = await admin.from("attachments").select("id").eq("id", start.body.id).maybeSingle();
    expect(row.data).toBeNull();
  });

  it("does not hand out upload links to people who can't edit the ticket", async () => {
    for (const u of [r.guest, outsider]) {
      const s = await u.api.post("/uploads", { fileName: "x.pdf", size: 10, mime: "application/pdf", workItemId: item.id });
      expect(s.status).toBe(403);
      const big = await u.api.post("/uploads", { fileName: "x.pdf", size: 5 * 1024 * 1024, mime: "application/pdf", workItemId: item.id });
      expect(big.status).toBe(403);
    }
    const anon = await makeApi().post("/uploads", { fileName: "x.pdf", size: 10, mime: "application/pdf", workItemId: item.id });
    expect(anon.status).toBe(401);
  });

  it("only the uploader can send bytes or finish a pending upload", async () => {
    const start = await r.member.api.post("/uploads", { fileName: "a.txt", size: 4, mime: "text/plain", workItemId: item.id });
    expect(start.status).toBe(200);
    const other = await putBytes(r.member2, start.body.id, Buffer.from("abcd"));
    expect(other.status).toBe(404);
    const fin = await r.member2.api.post(`/uploads/${start.body.id}/complete`);
    expect(fin.status).toBe(404);
    // finishing before the bytes arrived fails cleanly
    const early = await r.member.api.post(`/uploads/${start.body.id}/complete`);
    expect(early.status).toBe(400);
    // cancel
    const c = await r.member.api.del(`/uploads/${start.body.id}`);
    expect(c.status).toBe(200);
  });

  it("view redirect: allowed for project people, 404 for outsiders, 401 signed out", async () => {
    const { file } = await uploadSmall(r.member, { workItemId: item.id }, { name: "plan.pdf" });
    for (const u of [r.member, r.member2, r.owner, r.admin, r.guest]) {
      const v = await u.api.get(`/files/${file.id}`);
      expect(v.status, u.email).toBe(302);
      expect(v.headers.get("cache-control")).toContain("max-age=3000");
      timings.view.push(cpu(v.headers));
    }
    const o = await outsider.api.get(`/files/${file.id}`);
    expect([403, 404]).toContain(o.status);
    const anon = await makeApi().get(`/files/${file.id}`);
    expect(anon.status).toBe(401);
    // the outsider can't sign the object directly either
    const list = await outsider.api.get(`/files?workItemId=${item.id}`);
    expect(list.status).toBe(200);
    expect(list.body.files).toEqual([]);
  });

  it("serves risky types only as downloads", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const { file } = await uploadSmall(r.member, { workItemId: item.id }, { name: "logo.svg", mime: "image/svg+xml", bytes: svg });
    const v = await r.member.api.get(`/files/${file.id}`);
    expect(v.status).toBe(302);
    expect(v.headers.get("location")).toContain("download=");
    const obj = await fetch(v.headers.get("location")!);
    expect(obj.headers.get("content-type")).toContain("application/octet-stream");
  });

  it("rejects blocked types and sizes", async () => {
    const base = { workItemId: item.id };
    const html = await r.member.api.post("/uploads", { ...base, fileName: "page.html", size: 100, mime: "text/html" });
    expect(html.status).toBe(400);
    const sneaky = await r.member.api.post("/uploads", { ...base, fileName: "page.htm", size: 100, mime: "application/octet-stream" });
    expect(sneaky.status).toBe(400);
    const video = await r.member.api.post("/uploads", { ...base, fileName: "demo.mp4", size: 1000, mime: "video/mp4" });
    expect(video.status).toBe(400);
    expect(video.body.error.message).toMatch(/link/i);
    const bigImage = await r.member.api.post("/uploads", { ...base, fileName: "huge.webp", size: 5 * 1024 * 1024 + 1, mime: "image/webp", kind: "image" });
    expect(bigImage.status).toBe(413);
    expect(bigImage.body.error.message).toMatch(/5 MB/);
    const bigFile = await r.member.api.post("/uploads", { ...base, fileName: "dump.zip", size: 50 * 1024 * 1024 + 1, mime: "application/zip" });
    expect(bigFile.status).toBe(413);
    const noTarget = await r.member.api.post("/uploads", { fileName: "a.pdf", size: 10, mime: "application/pdf" });
    expect(noTarget.status).toBe(400);
  });

  it("lists a ticket's files and serves a placeholder for removed images", async () => {
    const { file } = await uploadSmall(r.member, { workItemId: item.id }, { name: "old.png", mime: "image/png", kind: "image", bytes: PNG_1x1 });
    const d = await r.member.api.del(`/files/${file.id}`, { note: "Login error before the fix" });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    const v = await r.member.api.get(`/files/${file.id}`);
    expect(v.status).toBe(200);
    expect(v.headers.get("content-type")).toContain("image/svg+xml");
    expect(String(v.body)).toContain("Login error before the fix");
    const list = await r.guest.api.get(`/files?workItemId=${item.id}`);
    expect(list.status).toBe(200);
    const tomb = list.body.files.find((f: any) => f.id === file.id);
    expect(tomb.deleted_at).toBeTruthy();
    expect(tomb.note).toBe("Login error before the fix");
  });

  it("avatar redirect needs a signed-in person and a pub/ path", async () => {
    expect((await makeApi().get("/files/avatar?path=pub/avatars/x/a.webp")).status).toBe(401);
    expect((await r.member.api.get("/files/avatar?path=att/x/a.webp")).status).toBe(400);
    expect((await r.member.api.get("/files/avatar?path=pub/avatars/../att/a")).status).toBe(400);
  });

  it("reports CPU time", () => {
    const fmt = (a: number[]) => (a.length ? `${Math.min(...a).toFixed(1)}–${Math.max(...a).toFixed(1)} ms` : "n/a");
    console.log(
      `[cpu] POST /uploads ${fmt(timings.start)}; PUT /uploads/:id ${fmt(timings.put)}; POST complete ${fmt(timings.complete)}; GET /files/:id (redirect) ${fmt(timings.view)}`,
    );
    expect(timings.view.every((t) => Number.isFinite(t))).toBe(true);
  });
});
