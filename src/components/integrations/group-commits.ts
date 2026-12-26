import type { GitRef } from "./types";

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Commits grouped by the day they were made (in the viewer's time zone), newest first. */
export function groupCommitsByDay(commits: GitRef[], now = new Date()): [string, GitRef[]][] {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups = new Map<string, GitRef[]>();
  for (const c of [...commits].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const d = new Date(c.created_at);
    const k = dayKey(d);
    const label =
      k === today
        ? "Today"
        : k === yesterday
          ? "Yesterday"
          : [
              d.toLocaleDateString("en-GB", { weekday: "short" }),
              d.getDate(),
              d.toLocaleDateString("en-GB", { month: "short" }),
              ...(d.getFullYear() !== now.getFullYear() ? [d.getFullYear()] : []),
            ].join(" ");
    const list = groups.get(label);
    if (list) list.push(c);
    else groups.set(label, [c]);
  }
  return [...groups];
}
