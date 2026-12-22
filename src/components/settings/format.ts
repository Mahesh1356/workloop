import { format } from "date-fns";

/** Show today's date in a date-fns format, as a preview. */
export function formatSample(fmt: string, d = new Date()) {
  try {
    return format(d, fmt);
  } catch {
    return fmt;
  }
}

/** "3 minutes ago" style relative time (no dependency on the user's locale). */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "Just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  const mo = Math.round(d / 30);
  if (mo < 12) return `${mo} month${mo === 1 ? "" : "s"} ago`;
  const y = Math.round(mo / 12);
  return `${y} year${y === 1 ? "" : "s"} ago`;
}
