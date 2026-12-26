// @vitest-environment happy-dom
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, back: vi.fn() }),
  usePathname: () => "/p/WL/list",
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({ key: "WL" }),
}));

const S = (id: string, name: string, category: string, position: number) => ({ id, name, category, color: null, position, wip_limit: null });
const meta = {
  project: { id: "p1", key: "WL", name: "Workloop", icon: null, color: null, method: "scrum", estimate_type: "points", point_scale: [1, 2, 3], visibility: "workspace", archived_at: null, my_role: "member" },
  statuses: [S("s1", "To do", "todo", 0), S("s2", "In progress", "in_progress", 1), S("s3", "Done", "done", 2)],
  types: [{ id: "t1", name: "Task", icon: "square-check", color: "#3b82f6", level: "standard", position: 0, hidden: false }],
  labels: [{ id: "l1", name: "frontend", color: "#ef4444" }],
  sprints: [], milestones: [], custom_fields: [],
};
const row = (n: number) => ({
  id: `i${n}`, project_id: "p1", project_key: "WL", number: n, key: `WL-${n}`, title: `Ticket number ${n}`, type_id: "t1", status_id: "s1", status_category: "todo",
  priority: "high", assignee_id: "u1", reporter_id: "u1", parent_id: null, sprint_id: null, milestone_id: null, story_points: 3, start_date: null, due_date: "2026-12-31",
  rank: `a${n}`, is_blocked: n === 2, pr_url: null, completed_at: null, version: 1, created_at: "2026-12-20T10:00:00Z", updated_at: "2026-12-21T10:00:00Z", deleted_at: null, label_ids: ["l1"], children: 1, children_done: 0,
});
const person = { user_id: "u1", display_name: "Olivia Park", email: "o@x.dev", avatar_path: null };
const detail = {
  item: { ...row(1), description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello description" }] }] } },
  project: meta.project, parent: null, subtasks: [row(3)], links: [], watchers: [person], watching: true, attachments: [], docs: [],
  comments: [{ id: "c1", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "First comment" }] }] }, author_id: "u1", edited_at: null, version: 1, created_at: "2026-12-21T11:00:00Z", author: person }],
  activity: [
    { id: "a1", actor_id: "u1", action: "insert", entity_type: "work_items", entity_id: "i1", summary: null, before: null, after: {}, created_at: "2026-12-20T10:00:00Z" },
    { id: "a2", actor_id: "u1", action: "update", entity_type: "work_items", entity_id: "i1", summary: "status_id", before: { status_id: "s1" }, after: { status_id: "s2" }, created_at: "2026-12-21T09:00:00Z" },
  ],
  activity_has_more: false, custom_values: {},
};

globalThis.fetch = vi.fn(async (url: any) => {
  const u = String(url);
  let body: any = {};
  if (u.includes("/items/meta")) body = meta;
  else if (u.includes("/work-time")) body = { minutes: 0, started_at: null, done_at: null, in_progress: false, time_zone: "UTC", estimate_hours: null };
  else if (u.includes("/projects/WL/items/1")) body = detail;
  else if (u.includes("/projects/WL/items")) body = { items: [row(1), row(2)], total: 2 };
  else if (u.includes("/my-work")) body = { items: [row(1)] };
  else if (u.includes("/notifications")) body = { notifications: [], has_more: false, unread: 0 };
  else if (u.includes("/people")) body = { people: [person] };
  else if (u.includes("/views")) body = { views: [] };
  else if (u.includes("/me")) body = { user: { user_id: "u1", display_name: "Olivia Park", workspace_role: "member" }, workspace: {}, unreadNotifications: 0 };
  else if (u.includes("/projects")) body = { projects: [{ ...meta.project }] };
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}) as any;

async function mount(el: any) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  const root = createRoot(div);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { TooltipProvider } = await import("@/components/ui/tooltip");
  const { CreateDialogsProvider } = await import("@/components/app/shell/create-dialogs");
  const { ItemSheetProvider } = await import("@/components/items/item-sheet");
  const { TopbarProvider } = await import("@/components/app/shell/topbar-context");
  await act(async () => {
    root.render(h(QueryClientProvider, { client: qc }, h(TopbarProvider, null, h(TooltipProvider, null, h(CreateDialogsProvider, null, h(ItemSheetProvider, null, el))))));
  });
  for (let i = 0; i < 30; i++) await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return div;
}

describe("ticket UI smoke", () => {
  it("renders the list view with rows", async () => {
    const { ItemListView } = await import("@/components/items/list-view");
    const div = await mount(h(ItemListView, { projectKey: "WL" }));
    expect(div.textContent).toContain("Ticket number 1");
    expect(div.textContent).toContain("WL-2");
    expect(div.textContent).toContain("Blocked");
    expect(div.textContent).toContain("To do");
  });
  it("renders the ticket detail", async () => {
    const { ItemDetailView } = await import("@/components/items/item-detail");
    const div = await mount(h(ItemDetailView, { projectKey: "WL", number: 1, mode: "page", onOpen: () => {} }));
    const t = div.textContent ?? "";
    expect(t).toContain("Hello description");
    expect(t).toContain("First comment");
    expect(t).toContain("changed status from");
    expect(t).toContain("Ticket number 3");
    expect(t).toContain("Properties");
  });
  it("renders my work and inbox pages", async () => {
    const MyWork = (await import("@/app/(app)/my-work/page")).default;
    const div = await mount(h(MyWork));
    expect(div.textContent).toContain("Notifications");
    const Inbox = (await import("@/app/(app)/inbox/page")).default;
    const d2 = await mount(h(Inbox));
    expect(d2.textContent).toContain("Inbox");
  });
  it("renders the create dialog", async () => {
    const { CreateItemDialog } = await import("@/components/items/create-item-dialog");
    await mount(h(CreateItemDialog, { open: true, onOpenChange: () => {}, defaults: { projectKey: "WL" } }));
    expect(document.body.textContent).toContain("Create ticket");
    expect(document.body.textContent).toContain("To do");
  });
});
