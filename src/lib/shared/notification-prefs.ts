/**
 * Notification preferences (profiles.notification_prefs), shared by the push
 * dispatcher (server) and the live toast / sound (browser). Pure functions only.
 * Missing keys mean "on", so a new person gets everything.
 */
export const NOTIFICATION_KINDS = ["assigned", "mentioned", "commented", "watched_changed", "due_soon", "approval", "automation"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationPrefs = {
  sounds: boolean;
  kinds: Record<NotificationKind, boolean>;
  /** Emails at all (the unsubscribe link turns this off). */
  email: boolean;
  /** Which kinds come by email. */
  emailKinds: Record<NotificationKind, boolean>;
  /** The Monday summary for people who see others' numbers (WL-22). */
  weekly: boolean;
  /** My own due date reminders: on or off, and how many days before the due date (0 = on the day). */
  dueReminder: { on: boolean; days: number };
};

export const KIND_LABELS: Record<NotificationKind, { label: string; hint: string }> = {
  assigned: { label: "Assigned to me", hint: "Someone assigns a ticket to you" },
  mentioned: { label: "Mentions", hint: "Someone @mentions you in a ticket, comment or doc" },
  commented: { label: "Comments", hint: "New comments on tickets you watch" },
  watched_changed: { label: "Watched changes", hint: "Title, description and status changes on tickets you watch" },
  due_soon: { label: "Due date reminders", hint: "Your tickets that are due soon" },
  approval: { label: "Approvals", hint: "A flow waits for your yes or no" },
  automation: { label: "Automations", hint: "Messages from flows, and problems with flows you look after" },
};

/** The preference key that covers a notice kind (all flow notices share "automation"). */
export function prefKindOf(kind: string): string {
  return kind.startsWith("automation_") ? "automation" : kind;
}

function kindMap(v: unknown): Record<NotificationKind, boolean> {
  const k = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(NOTIFICATION_KINDS.map((x) => [x, k[x] !== false])) as Record<NotificationKind, boolean>;
}

/**
 * Reads stored preferences (profiles.notification_prefs, "email_kinds") or ones already
 * read once (the API's answer, "emailKinds"), so reading twice changes nothing.
 */
export function normalizePrefs(raw: unknown): NotificationPrefs {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const dr = (o.due_reminder ?? o.dueReminder) as Record<string, unknown> | undefined;
  const days = typeof dr?.days === "number" && dr.days >= 0 && dr.days <= 14 ? Math.round(dr.days) : 1;
  return {
    sounds: o.sounds !== false,
    kinds: kindMap(o.kinds),
    email: o.email !== false,
    emailKinds: kindMap(o.email_kinds ?? o.emailKinds),
    weekly: o.weekly !== false,
    dueReminder: { on: dr?.on === true, days },
  };
}

/** Should this kind come by email for this person? Unknown kinds follow "on". */
export function wantsEmail(prefs: unknown, kind: string): boolean {
  const p = normalizePrefs(prefs);
  if (!p.email) return false;
  const k = prefKindOf(kind);
  return (NOTIFICATION_KINDS as readonly string[]).includes(k) ? p.emailKinds[k as NotificationKind] : true;
}

/** Should this person get a push / live toast for this kind? Unknown kinds follow "on". */
export function wantsKind(prefs: unknown, kind: string): boolean {
  const p = normalizePrefs(prefs);
  const k = prefKindOf(kind);
  return (NOTIFICATION_KINDS as readonly string[]).includes(k) ? p.kinds[k as NotificationKind] : true;
}

/** What a watched ticket's notice says changed, as stored in notifications.changes. */
export type ItemChange = "title" | "description" | "status" | "deleted" | "restored";

const CHANGE_NOUNS: Partial<Record<string, string>> = { title: "title", description: "description", status: "status" };

/** "title", "title and status", "title, description and status". */
function listOf(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/**
 * Verb phrase for what happened to a watched ticket, from its changes:
 * "changed the title of", "edited the description of", "changed the title and status of",
 * "deleted", "restored". Falls back to "updated" for old notices without changes.
 */
export function watchedVerb(changes?: readonly string[] | null): string {
  const c = changes ?? [];
  if (c.includes("deleted")) return "deleted";
  if (c.includes("restored")) return "restored";
  const nouns = c.map((x) => CHANGE_NOUNS[x]).filter((x): x is string => !!x);
  if (!nouns.length) return "updated";
  if (nouns.length === 1 && nouns[0] === "description") return "edited the description of";
  return `changed the ${listOf(nouns)} of`;
}

/** Verb phrase for a notification ("assigned you", "changed the title of"). */
export function notificationVerb(kind: string, changes?: readonly string[] | null): string {
  switch (kind) {
    case "assigned": {
      // A flow run that assigned you and changed other things says so in one notice.
      const rest = (changes ?? []).filter((c) => c !== "assigned");
      return rest.length ? `assigned you and ${watchedVerb(rest)}` : "assigned you";
    }
    case "mentioned":
      return "mentioned you in";
    case "commented":
      return "commented on";
    case "email_failing":
      return "";
    case "watched_changed":
      return watchedVerb(changes);
    case "due_soon":
      return "is due soon:";
    case "approval":
      return "asks for your approval:";
    case "automation_message":
      return "sent you a message about";
    case "automation_loop":
    case "automation_busy":
    case "automation_failed":
      return "";
    default:
      return "updated";
  }
}

export type NotificationLinkInput = {
  entity_type: string;
  entity_id: string;
  project_key?: string | null;
  item_number?: number | null;
  doc_space_id?: string | null;
};

/** In-app address for a notification's ticket or doc (falls back to the inbox). */
export function notificationUrl(n: NotificationLinkInput): string {
  if (n.entity_type === "work_item" && n.project_key && n.item_number) return `/p/${n.project_key}/items/${n.item_number}`;
  if (n.entity_type === "doc" && n.doc_space_id) return `/docs/${n.doc_space_id}/${n.entity_id}`;
  if (n.entity_type === "email") return "/settings/email";
  if (n.entity_type === "automation_rule" && n.project_key) return `/p/${n.project_key}/automations/${n.entity_id}`;
  return "/inbox";
}

/** Headline for a toast or push: "Asha assigned you" (or a neutral fallback). */
export function notificationHeadline(kind: string, actorName?: string | null, changes?: readonly string[] | null): string {
  if (kind === "email_failing") return "Email sending stopped";
  if (kind === "due_soon") return "Due soon";
  if (kind === "approval") return "Approval needed";
  if (kind === "automation_loop") return "A flow stopped a loop";
  if (kind === "automation_busy") return "A flow is very busy";
  if (kind === "automation_failed") return "A flow failed";
  if (kind === "automation_message") return actorName ? `${actorName} sent you a message` : "Message from a flow";
  const verb = notificationVerb(kind, changes);
  if (actorName) return `${actorName} ${verb}`;
  switch (kind) {
    case "assigned":
      return "You were assigned";
    case "mentioned":
      return "You were mentioned";
    case "commented":
      return "New comment";
    default:
      return "Ticket updated";
  }
}
