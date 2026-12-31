import { NextResponse } from "next/server";
import { track } from "@/lib/server/usage/track";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { checkRateLimit, hashKey } from "@/lib/api/rate-limit";
import { checkUpload, safeFileName, storageContentType } from "@/lib/shared/file-rules";
import { FORM_FILE_MAX_BYTES, FORM_FILES_PER_FIELD, HONEYPOT, checkAnswers, formFields, type FileAnswer } from "@/lib/shared/forms";
import { BUCKET } from "@/app/api/v1/uploads/_lib/files";
import { slugParams, storeResponse } from "@/app/api/v1/forms/_lib/forms";
import { publicHeaders } from "@/app/api/v1/public/docs/_lib/public";
import { findFillableForm } from "../../_lib/fill";

const jsonBody = z.object({ answers: z.record(z.string(), z.unknown()), [HONEYPOT]: z.string().max(500).optional() });

const thanks = (message: string, extra: Record<string, unknown> = {}) =>
  publicHeaders(NextResponse.json({ ok: true, thank_you: message, ...extra }, { status: 201 }));

/**
 * Send a response. JSON ({ answers }) or multipart (answers as JSON in "answers",
 * files as "file:<question id>"). Public forms need no sign-in; a hidden trap field
 * and a per-sender limit keep bots and floods out. When the form makes tickets,
 * the ticket is created right away and the response links to it.
 */
export const POST = route({ usage: "form_response_received", usageSource: "automation", auth: "optional", params: slugParams }, async ({ req, db, service, params, user, ip }) => {
  const svc = service();
  const form = await findFillableForm(db, svc, params.slug, user, ",ticket_enabled,ticket_project_id,ticket_status_id,ticket_type_id,ticket_map");
  if (!form.accepting) throw new ApiError("conflict", "This form isn't taking responses right now.");

  // Read the body: JSON, or multipart when there are files.
  let raw: Record<string, unknown> = {};
  let trap = "";
  const files = new Map<string, File[]>();
  const type = req.headers.get("content-type") ?? "";
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > FORM_FILE_MAX_BYTES + 512 * 1024) throw new ApiError("payload_too_large", "Files can add up to 4 MB per response. Please send smaller files.");
  if (type.startsWith("multipart/form-data")) {
    let fd: FormData;
    try {
      fd = await req.formData();
    } catch {
      throw badRequest("Couldn't read the form");
    }
    try {
      raw = JSON.parse(String(fd.get("answers") ?? "{}"));
    } catch {
      throw badRequest("Couldn't read the answers");
    }
    trap = String(fd.get(HONEYPOT) ?? "");
    for (const [k, v] of fd.entries()) {
      if (k.startsWith("file:") && typeof v !== "string") files.set(k.slice(5), [...(files.get(k.slice(5)) ?? []), v]);
    }
  } else {
    let json: unknown;
    try {
      json = await req.json();
    } catch {
      throw badRequest("Body must be JSON");
    }
    const p = jsonBody.safeParse(json);
    if (!p.success) throw badRequest("Invalid answers");
    raw = p.data.answers;
    trap = p.data[HONEYPOT] ?? "";
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw badRequest("Invalid answers");

  const thankYou = form.thank_you || "Thanks! Your response was sent.";
  // Spam trap: bots fill every field. Look successful, keep nothing.
  if (trap.trim()) return thanks(thankYou);

  // One sender (person, or address for public visitors) can send 10 responses per 10 minutes per form.
  await checkRateLimit(db, "form_submit", `${form.id}:${user?.id ?? ip}`);

  const fields = formFields.parse(form.fields);
  // File questions: check the files, then count them as answered.
  let total = 0;
  const fileErrors: Record<string, string> = {};
  for (const f of fields.filter((x) => x.type === "file")) {
    const list = files.get(f.id) ?? [];
    if (list.length > FORM_FILES_PER_FIELD) fileErrors[f.id] = `Add up to ${FORM_FILES_PER_FIELD} files`;
    for (const file of list) {
      total += file.size;
      const msg = checkUpload({ fileName: file.name, size: file.size, mime: file.type, kind: "file" });
      if (msg) fileErrors[f.id] = msg;
    }
    raw[f.id] = list.length ? list.map((x) => ({ name: x.name })) : null;
  }
  if (total > FORM_FILE_MAX_BYTES) throw new ApiError("payload_too_large", "Files can add up to 4 MB per response. Please send smaller files.");
  const checked = checkAnswers(fields, raw);
  const errors = { ...(checked.ok ? {} : checked.errors), ...fileErrors };
  if (Object.keys(errors).length) throw badRequest("Some answers need another look", errors);
  const answers = (checked as { answers: Record<string, unknown> }).answers;

  // Upload files under forms/<form>/<random>/ before saving the response.
  const folder = crypto.randomUUID();
  const uploaded: string[] = [];
  try {
    for (const f of fields.filter((x) => x.type === "file")) {
      const list = files.get(f.id) ?? [];
      if (!list.length) continue;
      const out: FileAnswer[] = [];
      for (const file of list) {
        const path = `forms/${form.id}/${folder}/${crypto.randomUUID().slice(0, 8)}-${safeFileName(file.name)}`;
        const up = await svc.storage.from(BUCKET).upload(path, file, { contentType: storageContentType(file.type || "application/octet-stream"), upsert: false });
        if (up.error) throw new ApiError("internal", "Couldn't save your file. Please try again.");
        uploaded.push(path);
        out.push({ name: file.name.slice(0, 200), size: file.size, mime: file.type || "application/octet-stream", path });
      }
      answers[f.id] = out;
    }
  } catch (e) {
    if (uploaded.length) await svc.storage.from(BUCKET).remove(uploaded);
    throw e;
  }

  let stored;
  try {
    stored = await storeResponse(svc, { ...form, fields, ticket_map: (form.ticket_map ?? {}) as never, ticket_enabled: !!form.ticket_enabled, ticket_project_id: form.ticket_project_id ?? null, ticket_status_id: form.ticket_status_id ?? null, ticket_type_id: form.ticket_type_id ?? null }, answers as never, {
      userId: user?.id ?? null,
      source: "web",
      ipHash: user ? null : hashKey(ip),
    });
  } catch (e) {
    if (uploaded.length) await svc.storage.from(BUCKET).remove(uploaded);
    throw e;
  }
  // Usage statistics (WL-55): a ticket made by the form counts as an automation ticket.
  if (stored.ticket) track({ event: "ticket_created", source: "automation", detail: "form" });
  // Signed-in senders who can see the project get the ticket's key.
  let ticket: { key: string } | null = null;
  if (stored.ticket && user) {
    const seen = await db.from("work_item_list").select("key").eq("id", stored.ticket.id).maybeSingle();
    if (seen.data) ticket = { key: seen.data.key as string };
  }
  const response = stored;
  return thanks(thankYou, { number: response.number, ...(ticket ? { ticket } : {}) });
});
