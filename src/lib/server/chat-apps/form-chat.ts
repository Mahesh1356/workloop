import "server-only";
import { createServiceClient } from "@/lib/server/supabase";
import { dbAs } from "@/lib/server/mcp-auth";
import { appUrl } from "@/lib/server/app-url";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { FORM_COLS, storeResponse, type FormRow } from "@/app/api/v1/forms/_lib/forms";
import { checkAnswers, formFields, type Answers, type FormField } from "@/lib/shared/forms";
import { ChatError, personByEmail, ticketUrl, type Person } from "./act-as";

/** Slack Block Kit / Teams Adaptive Card payloads are built here and sent as JSON; only the shape we emit matters. */
type SlackBlock = Record<string, unknown>;
type TeamsCardElement = Record<string, unknown>;
export type SlackAnswerValues = Record<string, { v?: { value?: string; selected_option?: { value: string } | null; selected_options?: { value: string }[]; selected_date?: string | null } }>;

/**
 * Filling Workloop forms from Slack and Microsoft Teams: which forms fit in a chat
 * window, the Slack modal and Teams card for a form, reading the answers back, and
 * saving them as the right person.
 *
 * Choice answers travel as the option's position ("0", "1", …), never its text, so
 * options with commas or long labels come back exactly.
 */

export type ChatSource = "slack" | "teams";

/** Chat windows hold up to 20 questions and no file uploads; bigger forms get an "Open in browser" button. */
export const CHAT_MAX_QUESTIONS = 20;

export function fitsChat(fields: FormField[]): { ok: true } | { ok: false; reason: string } {
  if (fields.some((f) => f.type === "file")) return { ok: false, reason: "This form asks for files, so it opens in the browser." };
  if (fields.length > CHAT_MAX_QUESTIONS) return { ok: false, reason: `This form has more than ${CHAT_MAX_QUESTIONS} questions, so it opens in the browser.` };
  if (fields.some((f) => f.type === "dropdown" && f.options.length > 100)) return { ok: false, reason: "A question has more than 100 choices, so the form opens in the browser." };
  return { ok: true };
}

export async function formLinkUrl(slug: string) {
  return new URL(`/f/${slug}`, (await appUrl()) ?? "http://localhost:3000").toString();
}

/** A form that can take responses (service read; who may fill it is checked separately). */
export async function loadOpenForm(id: string): Promise<FormRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ChatError("That form link doesn't look right.");
  const { data } = await createServiceClient().from("forms").select(FORM_COLS).eq("id", id).is("deleted_at", null).maybeSingle();
  const form = data as unknown as FormRow | null;
  if (!form) throw new ChatError("This form was deleted or turned off.");
  if (!form.accepting) throw new ChatError(`"${form.title}" isn't taking responses right now.`);
  return form;
}

export type Filler = { person: Person | null; name: string };

/**
 * Who is filling: the Workloop person with the chat account's email, who must be allowed
 * to fill the form (row level security decides, as on the web). Someone without a
 * Workloop account can only fill public forms, and is saved as an outside sender.
 */
export async function fillerFor(form: FormRow, email: string | null | undefined, chatName: string): Promise<Filler> {
  let person: Person | null = null;
  try {
    person = await personByEmail(email);
  } catch (e) {
    if (!(e instanceof ChatError)) throw e;
    if (form.access !== "public") {
      throw new ChatError(`Only people with a Workloop account can fill "${form.title}". ${e.message}`);
    }
    return { person: null, name: chatName };
  }
  if (form.access !== "public") {
    const db = await dbAs(person.user_id);
    const { data } = await db.from("forms").select("id").eq("id", form.id).is("deleted_at", null).maybeSingle();
    if (!data) throw new ChatError(`You don't have access to "${form.title}". Ask the person who shared it.`);
  }
  return { person, name: person.display_name };
}

/** Forms a Workloop person can fill right now, newest first (for /workloop form and "@Workloop form"). */
export type ListedForm = { id: string; title: string; slug: string; description: string; fields: FormField[] };
export async function fillableForms(person: Person, search = ""): Promise<ListedForm[]> {
  const db = await dbAs(person.user_id);
  let q = db.from("forms").select("id,title,slug,description,fields").is("deleted_at", null).eq("accepting", true).order("updated_at", { ascending: false }).limit(25);
  const s = search.trim().replace(/[%_,()]/g, " ").trim();
  if (s) q = q.ilike("title", `%${s}%`);
  const { data } = await q;
  return (data ?? []) as unknown as ListedForm[];
}

export type SavedChat = { number: number; ticket: { key: string; title: string | null; status: string | null; url: string; private: boolean } | null };

/**
 * Check and save one chat response. Throws ChatFieldErrors (question id → message) when
 * answers need another look, so the window or card can show them next to each question.
 */
export class ChatFieldErrors extends Error {
  constructor(readonly errors: Record<string, string>) {
    super("Some answers need another look");
  }
}

export async function saveChatResponse(
  form: FormRow,
  raw: Record<string, unknown>,
  filler: Filler,
  source: ChatSource,
  meta: { userId: string; channel?: string | null; team?: string | null },
): Promise<SavedChat> {
  const fields = formFields.parse(form.fields);
  if (!fitsChat(fields).ok) throw new ChatError("This form opens in the browser.");
  const checked = checkAnswers(fields, raw);
  if (!checked.ok) throw new ChatFieldErrors(checked.errors);
  const svc = createServiceClient();
  try {
    await checkRateLimit(svc, "form_submit", `${form.id}:${source}:${filler.person?.user_id ?? meta.userId}`);
  } catch (e) {
    if (e instanceof ApiError && e.code === "rate_limited") throw new ChatError("You've sent a lot of responses in a short time. Please wait a few minutes and try again.");
    throw e;
  }
  let stored;
  try {
    stored = await storeResponse(svc, form, checked.answers as Answers, {
      userId: filler.person?.user_id ?? null,
      source,
      meta: { user_id: meta.userId.slice(0, 100), name: filler.name.slice(0, 100), channel: meta.channel?.slice(0, 100) ?? null, team: meta.team?.slice(0, 100) ?? null },
    });
  } catch (e) {
    if (e instanceof ApiError) throw new ChatError(e.message);
    throw e;
  }
  if (!stored.ticket) return { number: stored.number, ticket: null };
  return { number: stored.number, ticket: await ticketFacts(stored.ticket.id) };
}

/** Key, title and status of a new ticket for the chat reply. Private-project tickets show only their key, because the whole channel sees the reply. */
async function ticketFacts(id: string): Promise<SavedChat["ticket"]> {
  const { data } = await createServiceClient()
    .from("work_items")
    .select("number,title,status:statuses(name),project:projects(key,visibility)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const p = data.project as unknown as { key: string; visibility: string }; // PostgREST embed: typed as array, actually one row
  const key = `${p.key}-${data.number}`;
  const priv = p.visibility !== "workspace";
  return { key, title: priv ? null : data.title, status: priv ? null : ((data.status as unknown as { name: string } | null)?.name ?? null), url: await ticketUrl(p.key, data.number), private: priv };
}

/* ------------------------------------------------------------------ answers from chat values */

const ratingLabel = (n: number, max: number) => `${"★".repeat(n)}${"☆".repeat(max - n)}  ${n}`;
const byIndex = (f: FormField, v: unknown) => {
  const i = Number(v);
  return Number.isInteger(i) && i >= 0 && i < f.options.length ? f.options[i] : "__invalid__";
};

/** Slack modal state → raw answers (checked with checkAnswers afterwards). */
export function answersFromSlack(fields: FormField[], values: SlackAnswerValues): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const el = values?.[f.id]?.v;
    if (!el) continue;
    switch (f.type) {
      case "short_text":
      case "long_text":
        out[f.id] = el.value ?? "";
        break;
      case "dropdown":
        out[f.id] = el.selected_option ? byIndex(f, el.selected_option.value) : null;
        break;
      case "checkbox":
        out[f.id] = (el.selected_options ?? []).map((o) => byIndex(f, o.value));
        break;
      case "date":
        out[f.id] = el.selected_date ?? null;
        break;
      case "rating":
        out[f.id] = el.selected_option ? Number(el.selected_option.value) : null;
        break;
    }
  }
  return out;
}

/** Teams card data → raw answers. Inputs are named q_<question id>; multi-select answers are comma-joined positions. */
export function answersFromTeams(fields: FormField[], data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = data?.[`q_${f.id}`];
    if (v === undefined || v === null || v === "") continue;
    switch (f.type) {
      case "dropdown":
        out[f.id] = byIndex(f, v);
        break;
      case "checkbox":
        out[f.id] = String(v).split(",").filter(Boolean).map((x) => byIndex(f, x));
        break;
      case "rating":
        out[f.id] = Number(v);
        break;
      default:
        out[f.id] = String(v);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Slack */

export const SLACK_FORM = { fill: "workloop_fill_form", modal: "workloop_form_modal" } as const;

const plain = (text: string, max = 150) => ({ type: "plain_text", text: text.length > max ? `${text.slice(0, max - 1)}…` : text || " " });

/** The message posted to a channel: the form's name and description, a Fill form button and a browser link. */
export function slackFormMessage(form: Pick<FormRow, "id" | "title" | "description" | "fields">, link: string, intro?: string | null) {
  const fields = formFields.parse(form.fields);
  const fit = fitsChat(fields);
  const text = [intro?.trim() ? `${intro.trim().slice(0, 500)}\n` : "", `*${esc(form.title)}*`, form.description ? `\n${esc(form.description.slice(0, 500))}` : ""].join("");
  return {
    text: `${form.title}: fill the form in Workloop`,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text } },
      {
        type: "actions",
        block_id: "workloop_form",
        elements: [
          ...(fit.ok ? [{ type: "button", action_id: SLACK_FORM.fill, text: plain("Fill form"), style: "primary", value: form.id }] : []),
          { type: "button", action_id: "workloop_open_form", text: plain("Open in browser"), url: link },
        ],
      },
      { type: "context", elements: [{ type: "mrkdwn", text: fit.ok ? `${fields.length} ${fields.length === 1 ? "question" : "questions"} · answers go to Workloop` : esc(fit.reason) }] },
    ],
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The Slack window for one form. Each question is an input block whose id is the question's id. */
export function slackFormModal(form: Pick<FormRow, "title" | "description" | "fields">, meta: Record<string, unknown>) {
  const fields = formFields.parse(form.fields);
  const blocks: SlackBlock[] = [];
  if (form.description) blocks.push({ type: "section", text: { type: "mrkdwn", text: esc(form.description.slice(0, 2900)) } });
  for (const f of fields) {
    const base = { type: "input", block_id: f.id, optional: !f.required, label: plain(f.label, 2000), ...(f.help ? { hint: plain(f.help, 2000) } : {}) };
    switch (f.type) {
      case "short_text":
        blocks.push({ ...base, element: { type: "plain_text_input", action_id: "v", max_length: 300 } });
        break;
      case "long_text":
        blocks.push({ ...base, element: { type: "plain_text_input", action_id: "v", multiline: true, max_length: 3000 } });
        break;
      case "dropdown":
        blocks.push({ ...base, element: { type: "static_select", action_id: "v", placeholder: plain("Choose"), options: f.options.map((o, i) => ({ text: plain(o, 75), value: String(i) })) } });
        break;
      case "checkbox":
        blocks.push({
          ...base,
          element:
            f.options.length <= 10
              ? { type: "checkboxes", action_id: "v", options: f.options.map((o, i) => ({ text: plain(o, 75), value: String(i) })) }
              : { type: "multi_static_select", action_id: "v", placeholder: plain("Choose any"), options: f.options.map((o, i) => ({ text: plain(o, 75), value: String(i) })) },
        });
        break;
      case "date":
        blocks.push({ ...base, element: { type: "datepicker", action_id: "v", placeholder: plain("Pick a date") } });
        break;
      case "rating":
        blocks.push({
          ...base,
          element: { type: "static_select", action_id: "v", placeholder: plain("Rate"), options: Array.from({ length: f.max }, (_, i) => ({ text: plain(ratingLabel(i + 1, f.max)), value: String(i + 1) })) },
        });
        break;
    }
  }
  return {
    type: "modal",
    callback_id: SLACK_FORM.modal,
    title: plain(form.title, 24),
    submit: plain("Send"),
    close: plain("Cancel"),
    private_metadata: JSON.stringify(meta).slice(0, 3000),
    blocks,
  };
}

/** One line for the thread: who sent it and the ticket it became. */
export function slackSentText(form: Pick<FormRow, "title">, slackUserId: string, saved: SavedChat) {
  const who = `<@${slackUserId}> sent response #${saved.number} to *${esc(form.title)}*`;
  if (!saved.ticket) return `${who}.`;
  const t = saved.ticket;
  if (t.private) return `${who}. Ticket <${t.url}|${t.key}> (private project).`;
  return `${who}. Ticket <${t.url}|${esc(t.key)} ${esc(t.title ?? "")}>${t.status ? ` · Status: ${esc(t.status)}` : ""}`;
}

/* ------------------------------------------------------------------ Teams */

/** The card posted to a channel: name, description, Fill form (opens a dialog) and Open in browser. */
export function teamsFormMessageCard(form: Pick<FormRow, "id" | "title" | "description" | "fields">, link: string, intro?: string | null) {
  const fields = formFields.parse(form.fields);
  const fit = fitsChat(fields);
  return {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    type: "AdaptiveCard",
    version: "1.4",
    body: [
      ...(intro?.trim() ? [{ type: "TextBlock", text: intro.trim().slice(0, 500), wrap: true }] : []),
      { type: "TextBlock", text: form.title, weight: "Bolder", size: "Medium", wrap: true },
      ...(form.description ? [{ type: "TextBlock", text: form.description.slice(0, 500), wrap: true, isSubtle: true }] : []),
      { type: "TextBlock", text: fit.ok ? `${fields.length} ${fields.length === 1 ? "question" : "questions"} · answers go to Workloop` : fit.reason, size: "Small", isSubtle: true, wrap: true },
    ],
    actions: [
      ...(fit.ok ? [{ type: "Action.Submit", title: "Fill form", data: { msteams: { type: "task/fetch" }, wl: "fill_form", form: form.id } }] : []),
      { type: "Action.OpenUrl", title: "Open in browser", url: link },
    ],
  };
}

/** The dialog card for one form, with answers and messages kept when something needs another look. */
export function teamsFormCard(form: Pick<FormRow, "id" | "title" | "description" | "fields">, opts: { values?: Record<string, unknown>; errors?: Record<string, string> } = {}) {
  const fields = formFields.parse(form.fields);
  const body: TeamsCardElement[] = [];
  if (form.description) body.push({ type: "TextBlock", text: form.description.slice(0, 2000), wrap: true, isSubtle: true });
  if (opts.errors && Object.keys(opts.errors).length) body.push({ type: "TextBlock", text: "Some answers need another look.", color: "Attention", wrap: true });
  for (const f of fields) {
    const id = `q_${f.id}`;
    const value = opts.values?.[id];
    const common = { id, label: f.label, isRequired: f.required, errorMessage: f.required ? "This question is required" : undefined, ...(value !== undefined && value !== null ? { value: String(value) } : {}) };
    switch (f.type) {
      case "short_text":
        body.push({ type: "Input.Text", ...common, maxLength: 300, placeholder: f.help || "Your answer" });
        break;
      case "long_text":
        body.push({ type: "Input.Text", ...common, isMultiline: true, maxLength: 10000, placeholder: f.help || "Your answer" });
        break;
      case "dropdown":
        body.push({ type: "Input.ChoiceSet", ...common, style: "compact", placeholder: "Choose", choices: f.options.map((o, i) => ({ title: o, value: String(i) })) });
        break;
      case "checkbox":
        body.push({ type: "Input.ChoiceSet", ...common, style: "expanded", isMultiSelect: true, choices: f.options.map((o, i) => ({ title: o, value: String(i) })) });
        break;
      case "date":
        body.push({ type: "Input.Date", ...common });
        break;
      case "rating":
        body.push({ type: "Input.ChoiceSet", ...common, style: "compact", placeholder: "Rate", choices: Array.from({ length: f.max }, (_, i) => ({ title: ratingLabel(i + 1, f.max), value: String(i + 1) })) });
        break;
    }
    if (f.help && (f.type === "dropdown" || f.type === "checkbox" || f.type === "date" || f.type === "rating")) body.push({ type: "TextBlock", text: f.help, size: "Small", isSubtle: true, wrap: true, spacing: "None" });
    const err = opts.errors?.[f.id];
    if (err) body.push({ type: "TextBlock", text: err, color: "Attention", size: "Small", wrap: true, spacing: "None" });
  }
  return {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    type: "AdaptiveCard",
    version: "1.4",
    body,
    actions: [{ type: "Action.Submit", title: "Send", data: { wl: "submit_form", form: form.id } }],
  };
}

export function teamsSentText(form: Pick<FormRow, "title">, name: string, saved: SavedChat) {
  const who = `${name} sent response #${saved.number} to **${form.title}**`;
  if (!saved.ticket) return `${who}.`;
  const t = saved.ticket;
  if (t.private) return `${who}. Ticket [${t.key}](${t.url}) (private project).`;
  return `${who}. Ticket [${t.key} ${t.title ?? ""}](${t.url})${t.status ? ` · Status: ${t.status}` : ""}`;
}

/** What the person sees right after sending, in the window or dialog. */
export function sentNote(saved: SavedChat) {
  if (!saved.ticket) return `Sent. Your response is #${saved.number}.`;
  return saved.ticket.private ? `Sent. Your request is ticket ${saved.ticket.key}.` : `Sent. Your request is ticket ${saved.ticket.key}${saved.ticket.status ? ` (${saved.ticket.status})` : ""}.`;
}

/** Remember a Teams conversation the bot is in, so "Send to Teams" can post there. */
export async function rememberTeamsConversation(c: { id: string; kind: string; name: string; serviceUrl: string; tenantId: string | null } | null) {
  if (!c) return;
  const svc = createServiceClient();
  const { data } = await svc.from("chat_conversations").select("name").eq("provider", "teams").eq("conversation_id", c.id).maybeSingle();
  // Keep a better name: message activities often carry no channel name, installs do.
  const keep = data?.name && /^(Teams channel|Group chat)$/.test(c.name) ? data.name : c.name;
  await svc.from("chat_conversations").upsert(
    { provider: "teams", conversation_id: c.id, name: keep, kind: c.kind, service_url: c.serviceUrl, tenant_id: c.tenantId, last_seen_at: new Date().toISOString() },
    { onConflict: "provider,conversation_id" },
  );
}

/** The private list that `/workloop form` shows: one row per form with Fill (or Open in browser). */
export async function slackFormList(forms: ListedForm[], search: string) {
  if (!forms.length) {
    return { response_type: "ephemeral", text: search ? `No form you can fill matches "${search}".` : "There are no forms for you to fill right now." };
  }
  const blocks: SlackBlock[] = [{ type: "section", text: { type: "mrkdwn", text: search ? `*Forms matching "${esc(search)}"*` : "*Forms you can fill*" } }];
  for (const f of forms.slice(0, 10)) {
    const fit = fitsChat(formFields.parse(f.fields));
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `*${esc(f.title)}*${f.description ? `\n${esc(f.description.slice(0, 150))}` : ""}` },
      accessory: fit.ok
        ? { type: "button", action_id: SLACK_FORM.fill, text: plain("Fill"), value: f.id }
        : { type: "button", action_id: "workloop_open_form", text: plain("Open in browser"), url: await formLinkUrl(f.slug) },
    });
  }
  if (forms.length > 10) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: "Showing 10. Add a name to narrow it, like `/workloop form bug`." }] });
  return { response_type: "ephemeral", text: "Forms you can fill", blocks };
}

/** The card "@Workloop form" answers with: one row per form with Fill (opens the dialog) or Open in browser. */
export async function teamsFormListCard(forms: ListedForm[], search: string) {
  const body: TeamsCardElement[] = [{ type: "TextBlock", text: search ? `Forms matching "${search}"` : "Forms you can fill", weight: "Bolder", wrap: true }];
  if (!forms.length) body.push({ type: "TextBlock", text: search ? "No form you can fill matches that name." : "There are no forms for you to fill right now.", wrap: true });
  for (const f of forms.slice(0, 10)) {
    const fit = fitsChat(formFields.parse(f.fields));
    body.push({
      type: "ColumnSet",
      separator: true,
      columns: [
        { type: "Column", width: "stretch", items: [{ type: "TextBlock", text: f.title, weight: "Bolder", wrap: true }, ...(f.description ? [{ type: "TextBlock", text: f.description.slice(0, 150), isSubtle: true, size: "Small", wrap: true, spacing: "None" }] : [])] },
        {
          type: "Column",
          width: "auto",
          verticalContentAlignment: "Center",
          items: [
            {
              type: "ActionSet",
              actions: [fit.ok ? { type: "Action.Submit", title: "Fill", data: { msteams: { type: "task/fetch" }, wl: "fill_form", form: f.id } } : { type: "Action.OpenUrl", title: "Open in browser", url: await formLinkUrl(f.slug) }],
            },
          ],
        },
      ],
    });
  }
  if (forms.length > 10) body.push({ type: "TextBlock", text: "Showing 10. Add a name to narrow it, like form bug.", isSubtle: true, size: "Small", wrap: true });
  return { $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body };
}
