/**
 * The Workloop team's collector accepts exactly this list and drops anything else, so a new
 * event only counts once the maintainers have added it to the collector too.
 */
/**
 * The catalog: every event and metric a Workloop install may report, and nothing else.
 *
 * This file is the single source of truth. The collector drops anything not listed here,
 * and `npm run catalog` turns it into supabase/catalog.sql so the database knows the
 * same list. Adding an event means adding one entry here — no new table or column.
 *
 * Nothing in here can carry text, names, emails or ids: every "detail" is one value
 * from a fixed list (or a version number such as 0.3.8).
 */

/** Who did it. `server` is the install itself (scheduler, errors, snapshots). */
export const SOURCES = ["web", "mobile", "ai", "automation", "server"] as const;
export type Source = (typeof SOURCES)[number];

const PEOPLE = ["web", "mobile"] as const satisfies readonly Source[];
const PEOPLE_AI = ["web", "mobile", "ai"] as const satisfies readonly Source[];
const ANYONE = ["web", "mobile", "ai", "automation"] as const satisfies readonly Source[];
const SERVER = ["server"] as const satisfies readonly Source[];
const AUTOMATION = ["automation"] as const satisfies readonly Source[];

/** Ranges used instead of exact numbers. */
export const BUCKETS = {
  duration: ["lt_1d", "1_3d", "3_7d", "1_4w", "gt_4w"],
  load: ["lt_1s", "1_2s", "2_4s", "gt_4s"],
  percent: ["0", "1_25", "26_50", "51_75", "76_100"],
  sprint: ["lt_50", "50_80", "gt_80"],
  size: ["0", "1", "2_5", "6_20", "21_50", "51_200", "201_1k", "1k_10k", "10k_100k", "gt_100k"],
  storage: ["lt_100mb", "100mb_1gb", "1_10gb", "10_100gb", "gt_100gb"],
  per_project: ["0", "1_3", "4_6", "7_10", "gt_10"],
  age: ["lt_1m", "1_3m", "3_6m", "6_12m", "gt_1y"],
} as const;

/** Fixed lists for "detail" values. */
export const LISTS = {
  ai_app: ["claude", "chatgpt", "cursor", "copilot", "other_app", "personal_token"],
  creator: ["web", "mobile", "ai", "automation", "unknown"],
  mcp_tool: [
    "add_comment",
    "api_reference",
    "api_request",
    "create_doc",
    "create_ticket",
    "delete_doc",
    "delete_ticket",
    "get_doc",
    "get_ticket",
    "list_doc_spaces",
    "list_docs",
    "list_projects",
    "list_sprints",
    "list_tickets",
    "my_work",
    "query",
    "search",
    "update_doc",
    "update_ticket",
    "whoami",
    "other",
  ],
  /** Every page of the web and phone apps, so "most used pages" needs no URL or id. */
  page: [
    "dashboard",
    "person_dashboard",
    "my_work",
    "inbox",
    "search",
    "projects",
    "project_overview",
    "board",
    "list",
    "timeline",
    "workload",
    "backlog",
    "sprints",
    "milestones",
    "project_settings",
    "project_integrations",
    "ticket",
    "docs_home",
    "doc_space",
    "doc",
    "forms",
    "form",
    "onboarding",
    "settings_about",
    "settings_activity",
    "settings_ai",
    "settings_chat_apps",
    "settings_email",
    "settings_media",
    "settings_notifications",
    "settings_people",
    "settings_privacy",
    "settings_profile",
    "settings_roles",
    "settings_security",
    "settings_teams",
    "settings_updates",
    "portal",
    "other",
  ],
  shortcut: ["search", "new_ticket", "toggle_sidebar", "show_shortcuts", "close_panel", "save_form"],
  onboarding_step: ["company", "project", "invite"],
  integration: ["slack", "teams", "discord", "google_chat", "github", "bitbucket", "intercom", "email", "webhook", "push"],
  ticket_origin: ["form", "portal", "github", "bitbucket", "intercom", "email"],
  project_part: ["statuses", "types", "labels", "priorities", "fields"],
  browser: ["chrome", "safari", "firefox", "edge", "other"],
  os: ["macos", "windows", "linux", "ios", "android", "other"],
  screen: ["phone", "tablet", "desktop"],
  theme: ["light", "dark", "system"],
  language: ["en", "es", "pt", "fr", "de", "it", "nl", "hi", "ja", "zh", "ko", "ar", "ru", "other"],
} as const;

export type DetailKind = "none" | "dimension" | "bucket" | "version";

/** optional: the detail may also be left empty (e.g. a ticket made by a person has no origin). */
type Detail = { kind: "dimension" | "bucket"; values: readonly string[]; optional?: boolean };

export type EventDef = {
  key: string;
  category: string;
  description: string;
  sources: readonly Source[];
  detail?: Detail;
};

export type MetricDef = {
  key: string;
  category: string;
  description: string;
  /** number: a plain count. bucket: the detail is the range, value is 1. flag: value is 0 or 1. */
  kind: "number" | "bucket" | "flag";
  detailKind: DetailKind;
  details: readonly string[];
};

const dim = (values: readonly string[], optional = false): Detail => ({ kind: "dimension", values, ...(optional ? { optional } : {}) });
const bucket = (values: readonly string[]): Detail => ({ kind: "bucket", values });

function group(category: string, sources: readonly Source[], items: [key: string, description: string, detail?: Detail][]): EventDef[] {
  return items.map(([key, description, detail]) => ({ key, category, description, sources, ...(detail ? { detail } : {}) }));
}

const PAGE_LOAD_PAGES = ["board", "list", "timeline", "ticket", "docs", "dashboard", "forms", "my_work", "other"] as const;

export const EVENTS: readonly EventDef[] = [
  ...group("views", PEOPLE, [
    ["page_viewed", "A page was opened (detail: which page)", dim(LISTS.page)],
    ["ticket_opened", "A ticket was opened (as a page or in the side panel)"],
    ["capacity_opened", "Sprint capacity opened"],
    ["burndown_opened", "Sprint burndown opened"],
    ["form_summary_opened", "Form summary opened"],
    ["command_menu_opened", "Search and commands menu opened"],
    ["keyboard_shortcut_used", "A keyboard shortcut was used", dim(LISTS.shortcut)],
  ]),
  ...group("tickets", ANYONE, [
    ["ticket_created", "Ticket created (detail: where an automation ticket came from)", dim(LISTS.ticket_origin, true)],
    ["ticket_completed", "Ticket moved to a Done status (source: who finished it, detail: who created it)", dim(LISTS.creator)],
    ["ticket_completion_time", "Time from creation to Done", bucket(BUCKETS.duration)],
    ["ticket_updated", "Ticket fields changed"],
    ["ticket_status_changed", "Ticket status changed"],
    ["ticket_reopened", "Ticket moved out of Done"],
    ["ticket_assigned", "Ticket assigned to someone"],
    ["ticket_moved_project", "Ticket moved to another project"],
    ["tickets_bulk_edited", "Several tickets edited at once"],
    ["ticket_deleted", "Ticket deleted"],
    ["ticket_restored", "Ticket restored from trash"],
    ["comment_added", "Comment added"],
    ["mention_used", "Someone was @mentioned"],
    ["ticket_linked", "Two tickets linked"],
    ["ticket_watched", "Someone started watching a ticket"],
    ["work_time_logged", "Work time logged"],
  ]),
  ...group("tickets", PEOPLE, [
    ["saved_view_created", "Saved view created"],
    ["filters_used", "Ticket filters applied"],
    ["tickets_exported", "Tickets exported"],
  ]),
  ...group("projects", PEOPLE_AI, [
    ["project_created", "Project created"],
    ["project_duplicated", "Project duplicated"],
    ["project_archived", "Project archived"],
    ["project_customised", "Project setup changed", dim(LISTS.project_part)],
  ]),
  ...group("planning", PEOPLE_AI, [
    ["sprint_created", "Sprint created"],
    ["sprint_started", "Sprint started"],
    ["sprint_completed", "Sprint completed"],
    ["sprint_completion_rate", "Share of planned tickets done when a sprint closed", bucket(BUCKETS.sprint)],
    ["backlog_moved_to_sprint", "Tickets moved from backlog into a sprint"],
    ["milestone_created", "Milestone created"],
    ["time_off_added", "Time off added"],
  ]),
  ...group("docs", PEOPLE_AI, [
    ["doc_created", "Doc created"],
    ["doc_saved", "Doc saved"],
    ["doc_live_session", "Live co-editing session started"],
    ["doc_version_restored", "Older doc version restored"],
    ["doc_shared_publicly", "Doc shared with a public link"],
    ["doc_space_created", "Doc space created"],
    ["doc_moved", "Doc moved"],
    ["docs_exported", "Doc exported"],
  ]),
  ...group("forms", PEOPLE_AI, [
    ["form_created", "Form created"],
    ["form_published", "Form published"],
    ["form_sent", "Form sent to people"],
    ["form_response_to_ticket", "Form response turned into a ticket"],
  ]),
  ...group("forms", AUTOMATION, [["form_response_received", "Form response received"]]),
  ...group("dashboards", PEOPLE_AI, [
    ["dashboard_created", "Dashboard created"],
    ["widget_added", "Dashboard widget added"],
    ["dashboard_shared", "Dashboard shared"],
    ["analytics_query_run", "Analytics query run"],
    ["analytics_exported", "Analytics exported"],
    ["wql_query_run", "WQL query run"],
    ["wql_error", "WQL query failed"],
  ]),
  ...group("search", PEOPLE_AI, [
    ["search_used", "Search used"],
    ["search_no_results", "Search found nothing"],
  ]),
  ...group("files", PEOPLE_AI, [
    ["file_uploaded", "File uploaded"],
    ["media_linked", "Media linked to a ticket or doc"],
  ]),
  ...group("people", PEOPLE, [
    ["invite_sent", "Invite sent"],
    ["invite_accepted", "Invite accepted"],
    ["team_created", "Team created"],
    ["role_created", "Custom role created"],
    ["space_created", "Space created"],
    ["sign_in", "Someone signed in"],
    ["update_installed", "Workloop update installed"],
    ["update_skipped", "Workloop update skipped"],
    ["oauth_app_connected", "An app was connected with Sign in with Workloop"],
    ["onboarding_step_completed", "Onboarding step finished", dim(LISTS.onboarding_step)],
    ["onboarding_skipped", "Onboarding skipped", dim(LISTS.onboarding_step)],
  ]),
  ...group("notifications", PEOPLE, [
    ["notification_read", "Notification read"],
    ["push_opened", "Push notification opened"],
    ["email_link_opened", "Someone came in from a link in an email"],
  ]),
  ...group("delivery", SERVER, [
    ["slack_message_sent", "Slack message sent"],
    ["teams_message_sent", "Microsoft Teams message sent"],
    ["webhook_delivered", "Webhook delivered"],
    ["email_sent", "Email sent"],
    ["push_sent", "Push notification sent"],
    ["notification_delivery_failed", "A notification could not be delivered"],
  ]),
  ...group("integrations", AUTOMATION, [
    ["github_event_received", "GitHub event received"],
    ["bitbucket_event_received", "Bitbucket event received"],
    ["intercom_linked", "Intercom conversation linked"],
  ]),
  ...group(
    "ai",
    ["ai"],
    [
      ["ai_request", "Request through the AI connection, by app", dim(LISTS.ai_app)],
      ["ai_read", "AI request that only read data"],
      ["ai_write", "AI request that changed data"],
      ["mcp_tool_used", "AI tool used", dim(LISTS.mcp_tool)],
    ],
  ),
  ...group("health", SERVER, [
    ["server_error", "Server error (5xx); the number only"],
    ["api_response_time", "How fast API calls answered", bucket(BUCKETS.load)],
  ]),
  ...group("health", PEOPLE, [
    ["error_screen_shown", "The app's error page was shown"],
    ["edit_conflict_shown", "Two people edited the same thing"],
    ["mobile_crash", "The mobile app crashed"],
    ...PAGE_LOAD_PAGES.map((page): [string, string, Detail] => [
      `page_load_${page}`,
      `How fast the ${page.replace("_", " ")} page loaded`,
      bucket(BUCKETS.load),
    ]),
  ]),
  ...group("engagement", PEOPLE, [
    ["active_minutes_5", "A 5-minute block with the app open and in front of the user (detail: the page)", dim(LISTS.page, true)],
  ]),
  ...group("environment", PEOPLE, [
    ["env_browser", "Browser family, once per session", dim(LISTS.browser)],
    ["env_os", "Operating system family, once per session", dim(LISTS.os)],
    ["env_screen", "Screen class, once per session", dim(LISTS.screen)],
    ["env_theme", "Light or dark theme, once per session", dim(LISTS.theme)],
    ["env_language", "Browser or phone language, once per session", dim(LISTS.language)],
  ]),
];

const num = (key: string, category: string, description: string, details: readonly string[] = []): MetricDef => ({
  key,
  category,
  description,
  kind: "number",
  detailKind: details.length ? "dimension" : "none",
  details,
});
const range = (key: string, category: string, description: string, values: readonly string[]): MetricDef => ({
  key,
  category,
  description,
  kind: "bucket",
  detailKind: "bucket",
  details: values,
});
const flag = (key: string, category: string, description: string): MetricDef => ({ key, category, description, kind: "flag", detailKind: "none", details: [] });

const ACTIVE_SOURCES = ["web", "mobile", "ai"] as const;

/** The once-a-day snapshot of the install. */
export const METRICS: readonly MetricDef[] = [
  num("members", "size", "Active (not deactivated) members"),
  range("install_age", "size", "How long ago the workspace was set up (so installs that existed before statistics are not counted as new)", BUCKETS.age),
  num("active_users_1d", "activity", "People active that day, by source", ACTIVE_SOURCES),
  num("active_users_7d", "activity", "People active in the last 7 days, by source", ACTIVE_SOURCES),
  num("active_users_30d", "activity", "People active in the last 30 days, by source", ACTIVE_SOURCES),
  range("projects_total", "size", "Projects", BUCKETS.size),
  range("doc_spaces_total", "size", "Doc spaces", BUCKETS.size),
  range("docs_total", "size", "Docs", BUCKETS.size),
  range("forms_total", "size", "Forms", BUCKETS.size),
  range("dashboards_total", "size", "Dashboards", BUCKETS.size),
  range("tickets_total", "size", "Tickets", BUCKETS.size),
  range("files_total", "size", "Files", BUCKETS.size),
  range("storage_used", "size", "Storage used by files", BUCKETS.storage),
  range("sprints_active", "workflow", "Sprints running now", BUCKETS.size),
  range("overdue_tickets", "workflow", "Open tickets past their due date", BUCKETS.size),
  range("backlog_size", "workflow", "Tickets in backlogs", BUCKETS.size),
  range("statuses_per_project", "workflow", "Average statuses per project", BUCKETS.per_project),
  range("custom_fields_per_project", "workflow", "Average custom fields per project", BUCKETS.per_project),
  num("integration_enabled", "setup", "Integrations switched on (value 1 each)", LISTS.integration),
  num("ai_apps_connected", "setup", "AI apps connected, by app", LISTS.ai_app),
  flag("ai_connected", "setup", "Any AI app or token connected"),
  flag("email_configured", "setup", "Email sending set up"),
  flag("push_configured", "setup", "Push notifications set up"),
  flag("portal_enabled", "setup", "Public portal switched on"),
  range("mfa_users", "setup", "Share of members with two-step sign-in", BUCKETS.percent),
  range("email_notifications_on", "setup", "Share of members with email notifications on", BUCKETS.percent),
  range("push_notifications_on", "setup", "Share of members with push notifications on", BUCKETS.percent),
  {
    key: "mobile_app_version",
    category: "versions",
    description: "Mobile app versions in use (value: people on it, last 30 days)",
    kind: "number",
    detailKind: "version",
    details: [],
  },
];

export const DEPLOYMENTS = ["vercel", "docker", "other"] as const;

export const SCHEMA_VERSION = 1;

/** A version string: 0.3.8, 1.2.0-beta.1 */
export const VERSION_RE = /^[0-9][0-9A-Za-z.+-]{0,31}$/;

export function detailKind(def: EventDef): DetailKind {
  return def.detail?.kind ?? "none";
}

/** The detail values the database accepts for an event ("" included when the detail is optional). */
export function allowedDetails(def: EventDef): string[] {
  if (!def.detail) return [];
  return def.detail.optional ? ["", ...def.detail.values] : [...def.detail.values];
}

export const EVENT_MAP: ReadonlyMap<string, EventDef> = new Map(EVENTS.map((e) => [e.key, e]));
export const METRIC_MAP: ReadonlyMap<string, MetricDef> = new Map(METRICS.map((m) => [m.key, m]));
