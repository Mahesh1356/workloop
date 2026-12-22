/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { BASE_URL, PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";

export const cpu = (h: Headers) => Number(/cpu;dur=([\d.]+)/.exec(h.get("server-timing") ?? "")?.[1] ?? NaN);

export async function resetLimits() {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
  await admin.from("rate_limit_hits").delete().like("key", "upload:%");
}

export async function createProject(u: TestUser, key: string, visibility: "workspace" | "private" = "workspace") {
  const viaApi = await u.api.post("/projects", { key, name: `Project ${key}`, visibility, method: "kanban" });
  if (viaApi.status === 201 || viaApi.status === 200) return (viaApi.body.project ?? viaApi.body) as { id: string; key: string };
  const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const s = await sb.auth.signInWithPassword({ email: u.email, password: u.password });
  if (s.error) throw s.error;
  const r = await sb.rpc("create_project", { p: { key, name: `Project ${key}`, visibility, method: "kanban" } });
  if (r.error) throw r.error;
  return r.data as { id: string; key: string };
}

export async function createItem(u: TestUser, key: string, title: string) {
  const r = await u.api.post(`/projects/${key}/items`, { title });
  expect(r.status).toBe(201);
  return r.body.item as { id: string; key: string; number: number };
}

/** A tiny valid PNG (1x1). */
export const PNG_1x1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export async function putBytes(u: TestUser, id: string, bytes: Buffer, part: "file" | "thumb" = "file") {
  const res = await fetch(`${BASE_URL}/api/v1/uploads/${id}${part === "thumb" ? "?part=thumb" : ""}`, {
    method: "PUT",
    headers: { cookie: u.api.cookie, "content-type": "application/octet-stream" },
    body: new Uint8Array(bytes),
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, headers: res.headers };
}

/** Full small-file flow through our API. Returns the UploadedFile plus timings. */
export async function uploadSmall(
  u: TestUser,
  target: { workItemId?: string; docId?: string },
  opts: { name?: string; mime?: string; kind?: "file" | "image"; bytes?: Buffer; thumb?: Buffer } = {},
) {
  const bytes = opts.bytes ?? randomBytes(2048);
  const start = await u.api.post("/uploads", {
    fileName: opts.name ?? "notes.pdf",
    size: bytes.length,
    mime: opts.mime ?? "application/pdf",
    kind: opts.kind ?? "file",
    hasThumb: !!opts.thumb,
    ...target,
  });
  expect(start.status, JSON.stringify(start.body)).toBe(200);
  expect(start.body.mode).toBe("api");
  const put = await putBytes(u, start.body.id, bytes);
  expect(put.status, JSON.stringify(put.body)).toBe(200);
  if (opts.thumb) {
    const t = await putBytes(u, start.body.id, opts.thumb, "thumb");
    expect(t.status, JSON.stringify(t.body)).toBe(200);
  }
  const done = await u.api.post(`/uploads/${start.body.id}/complete`);
  expect(done.status, JSON.stringify(done.body)).toBe(200);
  return { file: done.body.file as any, start, put, done };
}

export async function objectExists(path: string) {
  const { data } = await admin.storage.from("workloop").exists(path);
  return !!data;
}
