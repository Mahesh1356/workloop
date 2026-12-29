/** Curated choices for project icons and colors (lucide kebab-case names). */
export const PROJECT_ICONS = [
  "rocket", "layers", "box", "briefcase", "code", "globe", "smartphone", "palette",
  "megaphone", "chart-line", "database", "shield", "zap", "heart", "leaf", "flame",
  "compass", "cpu", "graduation-cap", "shopping-cart", "users", "wrench", "flask-conical", "sparkles",
] as const;

/** The app palette as hex (matches the --tone-* colours in globals.css). */
export const PROJECT_COLORS = [
  "#18181b", "#4c84ec", "#3fa3d9", "#2a9db0", "#22a06b", "#84b545",
  "#e8a93b", "#ec8a4b", "#e5534b", "#e0679a", "#6e5bf0", "#71717a",
] as const;

export const STATUS_COLORS = ["#c4c4ca", "#a1a1aa", "#4c84ec", "#3fa3d9", "#2a9db0", "#22a06b", "#84b545", "#e8a93b", "#ec8a4b", "#e5534b", "#e0679a", "#6e5bf0"] as const;

export const TYPE_ICONS = [
  "zap", "bookmark", "square-check", "bug", "git-branch", "flask-conical", "lightbulb", "file-text",
  "wrench", "shield", "sparkles", "target", "rocket", "message-square", "palette", "life-buoy",
] as const;

/** Icon choices for project priorities (lucide kebab-case names). */
export const PRIORITY_ICONS = [
  "octagon-alert", "siren", "flame", "triangle-alert", "circle-alert", "shield-alert", "alarm-clock", "zap",
  "chevrons-up", "chevron-up", "arrow-up", "signal-high", "signal-medium", "signal-low", "signal", "equal",
  "chevron-down", "chevrons-down", "arrow-down", "minus", "circle-dot", "flag", "star", "clock",
  "snowflake", "coffee", "bug", "circle",
] as const;

export const STATUS_CATEGORIES = ["todo", "in_progress", "done"] as const;

export const CATEGORY_META = {
  todo: { label: "To do", hint: "Work that hasn't started" },
  in_progress: { label: "In progress", hint: "Work being done" },
  done: { label: "Done", hint: "Finished work (counts as complete)" },
} as const;

export const FIELD_KINDS = [
  { value: "text", label: "Text", icon: "type" },
  { value: "number", label: "Number", icon: "hash" },
  { value: "select", label: "Select", icon: "circle-chevron-down" },
  { value: "multi_select", label: "Multi-select", icon: "list-checks" },
  { value: "date", label: "Date", icon: "calendar" },
  { value: "person", label: "Person", icon: "user" },
  { value: "url", label: "URL", icon: "link" },
  { value: "checkbox", label: "Checkbox", icon: "square-check" },
] as const;

export const ROLE_META = {
  admin: { label: "Admin", hint: "Manage settings, workflow and access" },
  member: { label: "Member", hint: "Create and edit tickets, run sprints" },
  viewer: { label: "Viewer", hint: "Read and comment only" },
} as const;

export const DEFAULT_POINT_SCALE = [1, 2, 3, 5, 8, 13];

export function parsePointScale(s: string): number[] | null {
  const parts = s.split(/[\s,]+/).filter(Boolean);
  if (!parts.length) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 1000)) return null;
  if (new Set(nums).size !== nums.length) return null;
  return [...nums].sort((a, b) => a - b);
}
