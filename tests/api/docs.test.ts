/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { admin, createRoleSet, createUser, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;
let r: Roles;
let viewer: TestUser; // workspace member, viewer in the private space
let wsSpace: string; // workspace-visible, created by member
let privSpace: string; // private, created by member
let guestSpace: string; // private, guest added
const timings: Record<string, string | null> = {};
const realtimeClients: SupabaseClient[] = [];

const FIELD = "default";
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** A browser-like editor session: a Y.Doc loaded from GET /docs/:id, edits, and /save calls. */
async function session(api: Roles["member"]["api"], docId: string) {
  const res = await api.get(`/docs/${docId}`);
  expect(res.status).toBe(200);
  const ydoc = new Y.Doc();
  let serverSV: Uint8Array = new Uint8Array([0]);
  if (res.body.ydoc_state) {
    const s = unb64(res.body.ydoc_state);
    Y.applyUpdate(ydoc, s);
    serverSV = Y.encodeStateVectorFromUpdate(s);
  }
  return {
    ydoc,
    addParagraph(text: string) {
      const p = new Y.XmlElement("paragraph");
      p.insert(0, [new Y.XmlText(text)]);
      ydoc.getXmlFragment(FIELD).push([p]);
    },
    content() {
      const texts = ydoc.getXmlFragment(FIELD).toArray().map((el) => (el as Y.XmlElement).toArray().map((t) => (t as Y.XmlText).toString()).join(""));
      return { type: "doc", content: texts.map(para) };
    },
    async save(title?: string) {
      const update = Y.encodeStateAsUpdate(ydoc, serverSV);
      const out = await api.post(`/docs/${docId}/save`, { update: b64(update), state_vector: b64(Y.encodeStateVector(ydoc)), content: this.content(), title });
      if (out.status === 200) {
        serverSV = unb64(out.body.state_vector);
        if (out.body.missing) Y.applyUpdate(ydoc, unb64(out.body.missing));
      }
      return out;
    },
  };
}

beforeAll(async () => {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
  await admin.from("rate_limit_hits").delete().like("key", "public_doc:%");
  r = await createRoleSet();
  await admin.from("rate_limit_hits").delete().like("key", "signin:%"); // 5 sign-ins per IP per 15 minutes
  viewer = await createUser("member", "viewer");
});

afterAll(async () => {
  for (const c of realtimeClients) await c.removeAllChannels();
  console.log("Server-Timing", timings);
});

describe("docs: spaces", () => {
  it("lets a member create workspace and private spaces; the creator is admin", async () => {
    const a = await r.member.api.post("/spaces", { name: "Engineering handbook", icon: "book-open", description: "How we work" });
    expect(a.status).toBe(201);
    wsSpace = a.body.space.id;
    expect(a.body.space.visibility).toBe("workspace");
    const b = await r.member.api.post("/spaces", { name: "Leadership", visibility: "private" });
    expect(b.status).toBe(201);
    privSpace = b.body.space.id;
    const d = await r.member.api.get(`/spaces/${privSpace}`);
    expect(d.status).toBe(200);
    expect(d.body.my_role).toBe("admin");
    expect(d.body.members.map((m: any) => m.user_id)).toContain(r.member.id);
  });

  it("refuses guests (403), signed-out callers (401) and bad input (400)", async () => {
    expect((await r.guest.api.post("/spaces", { name: "Nope" })).status).toBe(403);
    expect((await r.anon.post("/spaces", { name: "Nope" })).status).toBe(401);
    expect((await r.member.api.post("/spaces", { name: "" })).status).toBe(400);
    expect((await r.member.api.post("/spaces", { name: "x", icon: "<script>" })).status).toBe(400);
  });

  it("hides a private space from other members; workspace admins still see it", async () => {
    const list = await r.member2.api.get("/spaces");
    expect(list.body.spaces.map((s: any) => s.id)).not.toContain(privSpace);
    expect(list.body.spaces.map((s: any) => s.id)).toContain(wsSpace);
    expect((await r.member2.api.get(`/spaces/${privSpace}`)).status).toBe(404);
    expect((await r.admin.api.get(`/spaces/${privSpace}`)).body.my_role).toBe("admin");
  });

  it("lets only space admins change settings and members", async () => {
    const d = await r.member.api.get(`/spaces/${wsSpace}`);
    expect((await r.member2.api.patch(`/spaces/${wsSpace}`, { name: "Hijack", version: d.body.space.version })).status).toBe(403);
    const ok = await r.member.api.patch(`/spaces/${wsSpace}`, { description: "Specs and runbooks", version: d.body.space.version });
    expect(ok.status).toBe(200);
    const stale = await r.member.api.patch(`/spaces/${wsSpace}`, { description: "x", version: d.body.space.version });
    expect(stale.status).toBe(409);

    const add = await r.member.api.post(`/spaces/${privSpace}/members`, { user_id: viewer.id, role: "viewer" });
    expect(add.status).toBe(201);
    expect((await r.member.api.post(`/spaces/${privSpace}/members`, { user_id: viewer.id })).status).toBe(409);
    expect((await viewer.api.post(`/spaces/${privSpace}/members`, { user_id: r.member2.id })).status).toBe(403);

    // last admin can't leave
    const me = (await r.member.api.get(`/spaces/${privSpace}`)).body.members.find((m: any) => m.user_id === r.member.id);
    expect((await r.member.api.del(`/spaces/${privSpace}/members/${me.id}`)).status).toBe(409);
  });

  it("guest added to one space sees only that space", async () => {
    const g = await r.member.api.post("/spaces", { name: "Client portal docs", visibility: "private" });
    guestSpace = g.body.space.id;
    expect((await r.member.api.post(`/spaces/${guestSpace}/members`, { user_id: r.guest.id, role: "member" })).status).toBe(201);
    const list = await r.guest.api.get("/spaces");
    expect(list.body.spaces.map((s: any) => s.id)).toEqual([guestSpace]);
    expect((await r.guest.api.get(`/spaces/${wsSpace}`)).status).toBe(404);
    const doc = await r.guest.api.post("/docs", { space_id: guestSpace, title: "Guest notes" });
    expect(doc.status).toBe(201);
    expect((await r.guest.api.post("/docs", { space_id: wsSpace, title: "Nope" })).status).toBe(404);
  });

  it("archives, trashes and restores a space", async () => {
    const s = (await r.member.api.post("/spaces", { name: "Old stuff" })).body.space.id;
    expect((await r.member.api.post(`/spaces/${s}/archive`, { archived: true })).status).toBe(200);
    expect((await r.member.api.get("/spaces")).body.spaces.map((x: any) => x.id)).not.toContain(s);
    const ov = await r.member.api.get("/spaces?view=overview");
    expect(ov.body.spaces.find((x: any) => x.id === s).archived_at).toBeTruthy();
    expect((await r.member2.api.del(`/spaces/${s}`)).status).toBe(403);
    expect((await r.member.api.del(`/spaces/${s}`)).status).toBe(200);
    expect((await r.member.api.post(`/spaces/${s}/restore`)).status).toBe(200);
  });
});

describe("docs: pages and tree", () => {
  let a: string, b: string, c: string;

  it("creates pages in order and nests sub-pages", async () => {
    a = (await r.member.api.post("/docs", { space_id: wsSpace, title: "Onboarding" })).body.doc.id;
    b = (await r.member2.api.post("/docs", { space_id: wsSpace, title: "Runbooks", icon: "📕" })).body.doc.id;
    const cRes = await r.member.api.post("/docs", { space_id: wsSpace, parent_id: a, title: "First week" });
    expect(cRes.status).toBe(201);
    c = cRes.body.doc.id;
    const t = await r.member.api.get(`/spaces/${wsSpace}`);
    timings["GET /spaces/[id]"] = t.headers.get("server-timing");
    const roots = t.body.docs.filter((d: any) => !d.parent_id).map((d: any) => d.id);
    expect(roots).toEqual([a, b]);
    expect(t.body.docs.find((d: any) => d.id === c).parent_id).toBe(a);
  });

  it("moves within the tree, re-parents, and refuses cycles", async () => {
    const m1 = await r.member.api.post(`/docs/${c}/move`, { parent_id: null, after_id: a, before_id: b });
    expect(m1.status).toBe(200);
    let t = (await r.member.api.get(`/spaces/${wsSpace}`)).body.docs.filter((d: any) => !d.parent_id).map((d: any) => d.id);
    expect(t).toEqual([a, c, b]);
    expect((await r.member.api.post(`/docs/${a}/move`, { parent_id: c })).status).toBe(200);
    expect((await r.member.api.post(`/docs/${c}/move`, { parent_id: a })).status).toBe(400); // into own child
    expect((await r.member.api.post(`/docs/${c}/move`, { parent_id: c })).status).toBe(400);
    t = (await r.member.api.get(`/spaces/${wsSpace}`)).body.docs.filter((d: any) => !d.parent_id).map((d: any) => d.id);
    expect(t).toEqual([c, b]);
  });

  it("renames, and trashes / restores a page with its sub-pages", async () => {
    expect((await r.member.api.patch(`/docs/${c}`, { title: "Welcome", icon: "👋" })).body.doc.title).toBe("Welcome");
    expect((await r.member.api.del(`/docs/${c}`)).body.trashed).toBe(2); // c and its child a
    let t = await r.member.api.get(`/spaces/${wsSpace}`);
    expect(t.body.docs.map((d: any) => d.id)).not.toContain(a);
    expect(t.body.trash.map((d: any) => d.id)).toContain(c);
    expect((await r.member.api.post(`/docs/${c}/restore`)).body.restored).toBe(2);
    t = await r.member.api.get(`/spaces/${wsSpace}`);
    expect(t.body.docs.map((d: any) => d.id)).toEqual(expect.arrayContaining([a, c]));
  });

  it("lists recent pages", async () => {
    const rec = await r.member.api.get("/docs?recent=1");
    expect(rec.status).toBe(200);
    expect(rec.body.docs.length).toBeGreaterThan(0);
    expect(rec.body.docs[0].space.name).toBeTruthy();
  });
});

describe("docs: live save, versions and restore", () => {
  let doc: string;

  it("save merges two different Yjs updates and keeps both edits", async () => {
    doc = (await r.member.api.post("/docs", { space_id: wsSpace, title: "Spec: billing" })).body.doc.id;
    const s1 = await session(r.member.api, doc);
    const s2 = await session(r.member2.api, doc);
    s1.addParagraph("Edit from member one");
    s2.addParagraph("Edit from member two");
    const a = await s1.save("Spec: billing v2");
    timings["POST /docs/[id]/save"] = a.headers.get("server-timing");
    expect(a.status).toBe(200);
    expect(a.body.snapshot).toBe("new");
    const b = await s2.save();
    expect(b.status).toBe(200);
    expect(b.body.merged_from_server).toBe(true); // s2 hadn't seen s1's edit
    expect(b.body.missing).toBeTruthy();

    const g = await r.member.api.get(`/docs/${doc}`);
    timings["GET /docs/[id]"] = g.headers.get("server-timing");
    const text = JSON.stringify(g.body.doc.content);
    expect(text).toContain("Edit from member one");
    expect(text).toContain("Edit from member two");
    expect(g.body.doc.title).toBe("Spec: billing v2");
    const y = new Y.Doc();
    Y.applyUpdate(y, unb64(g.body.ydoc_state));
    const yText = JSON.stringify(y.getXmlFragment(FIELD).toJSON());
    expect(yText).toContain("Edit from member one");
    expect(yText).toContain("Edit from member two");
    // s2 got the missing edit back
    expect(JSON.stringify(s2.content())).toContain("Edit from member one");
  });

  it("rejects bad updates", async () => {
    const bad = await r.member.api.post(`/docs/${doc}/save`, { update: b64(new Uint8Array([9, 9, 9, 9])), content: { type: "doc", content: [] } });
    expect(bad.status).toBe(400);
  });

  it("keeps one snapshot per person per 5 minutes, names versions and restores without losing history", async () => {
    const s1 = await session(r.member.api, doc);
    s1.addParagraph("Second edit by member one");
    const again = await s1.save();
    expect(again.body.snapshot).toBe("updated"); // same person within 5 minutes
    let list = (await r.member.api.get(`/docs/${doc}/versions`)).body.versions;
    expect(list.length).toBe(2); // one per person
    // Name the current state, then change the page.
    const named = await r.member.api.post(`/docs/${doc}/versions`, { name: "Spec approved" });
    expect(named.status).toBe(201);
    const approvedId = named.body.version.id;
    s1.addParagraph("Scope creep");
    await s1.save();
    expect(JSON.stringify((await r.member.api.get(`/docs/${doc}`)).body.doc.content)).toContain("Scope creep");

    const preview = await r.member.api.get(`/docs/${doc}/versions/${approvedId}`);
    expect(JSON.stringify(preview.body.version.content)).not.toContain("Scope creep");

    const res = await r.member2.api.post(`/docs/${doc}/versions/${approvedId}/restore`);
    expect(res.status).toBe(200);
    expect(res.body.update).toBeTruthy();
    const after = await r.member.api.get(`/docs/${doc}`);
    expect(JSON.stringify(after.body.doc.content)).not.toContain("Scope creep");
    expect(JSON.stringify(after.body.doc.content)).toContain("Second edit by member one");
    // live copy merges the restore update
    Y.applyUpdate(s1.ydoc, unb64(res.body.update));
    expect(JSON.stringify(s1.content())).not.toContain("Scope creep");

    list = (await r.member.api.get(`/docs/${doc}/versions`)).body.versions;
    expect(list.length).toBe(4);
    expect(list[0].restored_from).toBe(approvedId);
    expect((await r.member.api.patch(`/docs/${doc}/versions/${list[0].id}`, { name: "Rolled back" })).body.version.name).toBe("Rolled back");
  });

  it("notifies newly @mentioned people once", async () => {
    const s = await session(r.member.api, doc);
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "mention", attrs: { id: r.member2.id, label: "m2", kind: "user" } }] }] };
    const update = Y.encodeStateAsUpdate(s.ydoc);
    const first = await r.member.api.post(`/docs/${doc}/save`, { update: b64(update), content });
    expect(first.body.notified).toBe(1);
    const second = await r.member.api.post(`/docs/${doc}/save`, { update: b64(update), content });
    expect(second.body.notified).toBe(0);
  });
});

describe("docs: roles", () => {
  let pdoc: string;
  it("viewer can read but not edit", async () => {
    pdoc = (await r.member.api.post("/docs", { space_id: privSpace, title: "Plans" })).body.doc.id;
    const g = await viewer.api.get(`/docs/${pdoc}`);
    expect(g.status).toBe(200);
    expect(g.body.my_role).toBe("viewer");
    const s = await session(viewer.api, pdoc);
    s.addParagraph("viewer edit");
    expect((await s.save()).status).toBe(403);
    expect((await viewer.api.patch(`/docs/${pdoc}`, { title: "x" })).status).toBe(403);
    expect((await viewer.api.post("/docs", { space_id: privSpace, title: "x" })).status).toBe(403);
    expect((await viewer.api.del(`/docs/${pdoc}`)).status).toBe(403);
    expect((await viewer.api.post(`/docs/${pdoc}/live-token`)).status).toBe(403);
    expect((await viewer.api.post(`/docs/${pdoc}/versions`, { name: "x" })).status).toBe(403);
  });
  it("others can't see private pages", async () => {
    expect((await r.member2.api.get(`/docs/${pdoc}`)).status).toBe(404);
    expect((await r.guest.api.get(`/docs/${pdoc}`)).status).toBe(404);
    expect((await r.anon.get(`/docs/${pdoc}`)).status).toBe(401);
  });
});

describe("docs: ticket links", () => {
  it("links a ticket by key both ways and unlinks it", async () => {
    const key = uniqueKey("D");
    expect((await r.member.api.post("/projects", { name: "Docs links", key })).status).toBe(201);
    const item = (await r.member.api.post(`/projects/${key}/items`, { title: "Build billing" })).body.item;
    const doc = (await r.member.api.post("/docs", { space_id: wsSpace, title: "Billing design" })).body.doc.id;
    const l = await r.member.api.post(`/docs/${doc}/links`, { key: `${key.toLowerCase()}-1` });
    expect(l.status).toBe(201);
    expect(l.body.link.key).toBe(`${key}-1`);
    expect((await r.member.api.post(`/docs/${doc}/links`, { work_item_id: item.id })).status).toBe(409);
    expect((await r.member.api.get(`/docs/${doc}`)).body.links[0].key).toBe(`${key}-1`);
    const back = await r.member.api.get(`/docs?work_item_id=${item.id}`);
    expect(back.body.docs.map((d: any) => d.id)).toContain(doc);
    expect((await r.member.api.post(`/docs/${doc}/links`, { key: "ZZZZZ-999" })).status).toBe(404);
    expect((await r.member.api.del(`/docs/${doc}/links?work_item_id=${item.id}`)).status).toBe(200);
    expect((await r.member.api.get(`/docs/${doc}`)).body.links).toEqual([]);
  });
});

describe("docs: public links", () => {
  let doc: string;
  let url: string;
  const token = () => url.split("/share/")[1]!;

  beforeAll(async () => {
    doc = (await r.member.api.post("/docs", { space_id: wsSpace, title: "Public changelog" })).body.doc.id;
    const s = await session(r.member.api, doc);
    s.addParagraph("Hello <script>alert(1)</script> world");
    await s.save();
  });

  it("only space admins can publish", async () => {
    expect((await r.member2.api.post(`/docs/${doc}/public`, {})).status).toBe(403); // member role in a workspace space
    const res = await r.member.api.post(`/docs/${doc}/public`, {});
    expect(res.status).toBe(200);
    url = res.body.url;
    expect(url).toMatch(/\/share\/[A-Za-z0-9_-]{43}$/);
    const g = await r.member.api.get(`/docs/${doc}`);
    expect(g.body.public.enabled).toBe(true);
    expect(JSON.stringify(g.body)).not.toContain(token());
  });

  it("works signed out, sanitized, rate limited and noindex", async () => {
    const res = await makeApi().get(`/public/docs/${token()}`);
    timings["GET /public/docs/[token]"] = res.headers.get("server-timing");
    expect(res.status).toBe(200);
    expect(res.body.title).toBe("Public changelog");
    expect(res.body.html).toContain("Hello");
    expect(res.body.html).not.toContain("<script");
    expect(res.headers.get("x-ratelimit-limit")).toBe("60");
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    const page = await fetch(url.replace(/^https?:\/\/[^/]+/, "http://localhost:3000"));
    expect(page.status).toBe(200);
  });

  it("returns 404 for a wrong token, after revoke and after expiry", async () => {
    expect((await r.anon.get(`/public/docs/${"x".repeat(43)}`)).status).toBe(404);
    expect((await r.member.api.del(`/docs/${doc}/public`)).status).toBe(200);
    expect((await r.anon.get(`/public/docs/${token()}`)).status).toBe(404);

    const again = await r.member.api.post(`/docs/${doc}/public`, { expires_at: new Date(Date.now() + 60_000).toISOString() });
    url = again.body.url;
    expect((await r.anon.get(`/public/docs/${token()}`)).status).toBe(200);
    await admin.from("docs").update({ public_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", doc);
    expect((await r.anon.get(`/public/docs/${token()}`)).status).toBe(404);
    expect((await r.member.api.post(`/docs/${doc}/public`, { expires_at: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
  });

  it("stops working when the page is trashed", async () => {
    url = (await r.member.api.post(`/docs/${doc}/public`, {})).body.url;
    expect((await r.anon.get(`/public/docs/${token()}`)).status).toBe(200);
    await r.member.api.del(`/docs/${doc}`);
    expect((await r.anon.get(`/public/docs/${token()}`)).status).toBe(404);
  });
});

describe("docs: live token and Realtime", () => {
  let docA: string;
  let docB: string;
  let tokA: any;

  beforeAll(async () => {
    docA = (await r.member.api.post("/docs", { space_id: wsSpace, title: "Live A" })).body.doc.id;
    docB = (await r.member.api.post("/docs", { space_id: wsSpace, title: "Live B" })).body.doc.id;
    tokA = (await r.member.api.post(`/docs/${docA}/live-token`)).body;
  });

  it("issues a 5-minute token to editors", async () => {
    expect(tokA.token).toBeTruthy();
    expect(new Date(tokA.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(5 * 60_000 + 1000);
    expect(tokA.publishableKey).toBeTruthy();
    expect(tokA.supabaseUrl).toBeTruthy();
  });

  it("the doc token can't read any table", async () => {
    for (const table of ["docs", "work_items", "profiles", "spaces", "doc_versions"]) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*`, { headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${tokA.token}` } });
      if (res.status === 200) expect(await res.json()).toEqual([]);
      else expect([401, 403]).toContain(res.status);
    }
    const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/doc_detail`, {
      method: "POST",
      headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${tokA.token}`, "content-type": "application/json" },
      body: JSON.stringify({ p_doc: docA }),
    });
    if (rpc.status === 200) expect(await rpc.json()).toBeNull();
    else expect([401, 403, 404]).toContain(rpc.status);
  });

  async function join(token: string, docId: string) {
    const c = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    realtimeClients.push(c);
    await c.realtime.setAuth(token);
    const got: any[] = [];
    const ch: RealtimeChannel = c.channel(`doc:${docId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on("broadcast", { event: "update" }, (m) => got.push(m.payload));
    const status = await new Promise<string>((res) => {
      const t = setTimeout(() => res("TIMED_OUT"), 10_000);
      ch.subscribe((s) => {
        if (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
          clearTimeout(t);
          res(s);
        }
      });
    });
    return { c, ch, got, status };
  }

  it("two editors exchange Yjs updates on the private channel doc:<id>", async () => {
    const tok2 = (await r.member2.api.post(`/docs/${docA}/live-token`)).body;
    const a = await join(tokA.token, docA);
    const b = await join(tok2.token, docA);
    expect(a.status).toBe("SUBSCRIBED");
    expect(b.status).toBe("SUBSCRIBED");
    const y = new Y.Doc();
    y.getXmlFragment(FIELD).push([new Y.XmlElement("paragraph")]);
    const sent = await a.ch.send({ type: "broadcast", event: "update", payload: { u: b64(Y.encodeStateAsUpdate(y)) } });
    expect(sent).toBe("ok");
    for (let i = 0; i < 30 && b.got.length === 0; i++) await new Promise((res) => setTimeout(res, 100));
    expect(b.got.length).toBe(1);
    const y2 = new Y.Doc();
    Y.applyUpdate(y2, unb64(b.got[0].u));
    expect(y2.getXmlFragment(FIELD).length).toBe(1);
  });

  it("a token for doc B cannot join doc A", async () => {
    const tokB = (await r.member.api.post(`/docs/${docB}/live-token`)).body;
    const x = await join(tokB.token, docA);
    expect(x.status).toBe("CHANNEL_ERROR");
  });

  it("someone removed from a space can't renew or rejoin with an old token", async () => {
    const sp = (await r.member.api.post("/spaces", { name: "Short lived", visibility: "private" })).body.space.id;
    const doc = (await r.member.api.post("/docs", { space_id: sp, title: "Secret plan" })).body.doc.id;
    const m = (await r.member.api.post(`/spaces/${sp}/members`, { user_id: r.member2.id, role: "member" })).body.member;
    const old = (await r.member2.api.post(`/docs/${doc}/live-token`)).body;
    expect(old.token).toBeTruthy();
    expect((await r.member.api.del(`/spaces/${sp}/members/${m.id}`)).status).toBe(200);
    expect((await r.member2.api.post(`/docs/${doc}/live-token`)).status).toBe(404);
    const x = await join(old.token, doc);
    expect(x.status).toBe("CHANNEL_ERROR");
  });
});

describe("doc mentions link tickets", () => {
  it("lists a doc on the ticket when the doc mentions it, and drops it when the mention is removed", async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    const owner = await createUser("owner", "mention-owner");
    const rr = { owner };
    const p = await rr.owner.api.post("/projects", { key: uniqueKey("M"), name: "Mention links" });
    const key = p.body.project.key;
    const item = (await rr.owner.api.post(`/projects/${key}/items`, { title: "Linked by mention" })).body.item;
    const space = (await rr.owner.api.post("/spaces", { name: "Mentions" })).body.space;
    const doc = (await rr.owner.api.post("/docs", { space_id: space.id, title: "Spec" })).body.doc;
    const withMention = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "See " }, { type: "mention", attrs: { id: item.id, kind: "item", label: `${key}-${item.number}` } }] }] };
    await admin.from("docs").update({ content: withMention }).eq("id", doc.id);
    const detail = await rr.owner.api.get(`/projects/${key}/items/${item.number}`);
    expect(detail.body.docs.map((d: any) => d.id)).toContain(doc.id);
    await admin.from("docs").update({ content: { type: "doc", content: [{ type: "paragraph" }] } }).eq("id", doc.id);
    const after = await rr.owner.api.get(`/projects/${key}/items/${item.number}`);
    expect(after.body.docs.map((d: any) => d.id)).not.toContain(doc.id);
  });
});
