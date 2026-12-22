/**
 * Notification preferences (profiles.notification_prefs), shared by the push
 * dispatcher (server) and the live toast / sound (browser). Pure functions only.
 * Missing keys mean "on", so a new person gets everything.
 */
export const NOTIFICATION_KINDS = ["assigned", "mentioned", "commented", "watched_changed"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationPrefs = {
  sounds: boolean;
  kinds: Record<NotificationKind, boolean>;
};

export const KIND_LABELS: Record<NotificationKind, { label: string; hint: string }> = {
  assigned: { label: "Assigned to me", hint: "Someone assigns a ticket to you" },
  mentioned: { label: "Mentions", hint: "Someone @mentions you in a ticket, comment or doc" },
  commented: { label: "Comments", hint: "New comments on tickets you watch" },
  watched_changed: { label: "Watched changes", hint: "Status changes on tickets you watch" },
};

export function normalizePrefs(raw: unknown): NotificationPrefs {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const k = o.kinds && typeof o.kinds === "object" ? (o.kinds as Record<string, unknown>) : {};
  const kinds = Object.fromEntries(NOTIFICATION_KINDS.map((x) => [x, k[x] !== false])) as Record<NotificationKind, boolean>;
  return { sounds: o.sounds !== false, kinds };
}

/** Should this person get a push / live toast for this kind? Unknown kinds follow "on". */
export function wantsKind(prefs: unknown, kind: string): boolean {
  const p = normalizePrefs(prefs);
  return (NOTIFICATION_KINDS as readonly string[]).includes(kind) ? p.kinds[kind as NotificationKind] : true;
}

/** Verb phrase for a notification ("assigned you"). */
export function notificationVerb(kind: string): string {
  switch (kind) {
    case "assigned":
      return "assigned you";
    case "mentioned":
      return "mentioned you in";
    case "commented":
      return "commented on";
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
  return "/inbox";
}

/** Headline for a toast or push: "Asha assigned you" (or a neutral fallback). */
export function notificationHeadline(kind: string, actorName?: string | null): string {
  const verb = notificationVerb(kind);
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
