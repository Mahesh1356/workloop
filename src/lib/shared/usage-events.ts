/**
 * Usage events the apps report themselves (WL-55): what only the screen knows, such as a
 * view being opened or how fast a page loaded. Everything else is counted on the server.
 * Names and details must exist in src/lib/server/usage/catalog.ts; the server checks.
 */
export const CLIENT_USAGE_EVENTS = [
  "page_viewed",
  "ticket_opened",
  "capacity_opened",
  "burndown_opened",
  "form_summary_opened",
  "command_menu_opened",
  "keyboard_shortcut_used",
  "filters_used",
  "onboarding_step_completed",
  "onboarding_skipped",
  "push_opened",
  "email_link_opened",
  "error_screen_shown",
  "edit_conflict_shown",
  "mobile_crash",
  "active_minutes_5",
  "env_browser",
  "env_os",
  "env_screen",
  "env_theme",
  "env_language",
  "page_load_board",
  "page_load_list",
  "page_load_timeline",
  "page_load_ticket",
  "page_load_docs",
  "page_load_dashboard",
  "page_load_forms",
  "page_load_my_work",
  "page_load_other",
] as const;

export type ClientUsageEvent = (typeof CLIENT_USAGE_EVENTS)[number];

export type ClientUsageEntry = { event: ClientUsageEvent; detail?: string; count?: number };
