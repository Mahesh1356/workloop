// @vitest-environment happy-dom
/* eslint-disable @typescript-eslint/no-explicit-any */
// WL-88: direct component tests for the high-risk views split in WL-83..86
// (ai-connection, timeline, custom dashboard). Item detail is covered by
// items-ui.test.ts. Same harness as that file: real components, mocked fetch.
import { describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, back: vi.fn() }),
  usePathname: () => "/p/WL/timeline",
  useSearchParams: () => new URLSearchParams(""),
  useParams: () => ({ key: "WL" }),
}));

const S = (id: string, name: string, category: string, position: number) => ({ id, name, category, color: null, position, wip_limit: null });
const meta = {
  project: { id: "p1", key: "WL", name: "Workloop", icon: null, color: null, method: "scrum", estimate_type: "points", point_scale: [1, 2, 3], visibility: "workspace", archived_at: null, my_role: "member" },
  statuses: [S("s1", "To do", "todo", 0), S("s2", "In progress", "in_progress", 1), S("s3", "Done", "done", 2)],
  types: [{ id: "t1", name: "Task", icon: "square-check", color: "#3b82f6", level: "standard", position: 0, hidden: false }],
  labels: [], sprints: [], milestones: [], custom_fields: [],
};
const row = (n: number, extra: any = {}) => ({
  id: `i${n}`, project_id: "p1", project_key: "WL", number: n, key: `WL-${n}`, title: `Ticket number ${n}`, type_id: "t1", status_id: "s1", status_category: "todo",
  priority: "high", assignee_id: "u1", reporter_id: "u1", parent_id: null, sprint_id: null, milestone_id: null, story_points: 3,
  start_date: "2026-12-21", due_date: "2026-12-31", rank: `a${n}`, is_blocked: false, pr_url: null, completed_at: null, version: 1,
  created_at: "2026-12-20T10:00:00Z", updated_at: "2026-12-21T10:00:00Z", deleted_at: null, label_ids: [], children: 0, children_done: 0, ...extra,
});
const person = { user_id: "u1", display_name: "Olivia Park", email: "o@x.dev", avatar_path: null };

globalThis.fetch = vi.fn(async (url: any) => {
  const u = String(url);
  let body: any = {};
  if (u.includes("/items/meta")) body = meta;
  else if (u.includes("/links")) body = { links: [] };
  else if (u.includes("/views")) body = { views: [] };
  else if (u.includes("/projects/WL/items")) body = { items: [row(1), row(2, { start_date: null, due_date: null })], total: 2 };
  else if (u.includes("/profile/apps")) body = { apps: [] };
  else if (u.includes("/dashboards")) body = {
    dashboards: [{ id: "d1", name: "My dashboard", mine: true, filter: { range: { preset: "90d" }, where: [] }, widgets: [], shares: null, owner: person }],
    shared: [], current_id: "d1",
  };
  else if (u.includes("/analytics/options")) body = { projects: [], teams: [], people: [], types: [], statuses: [], labels: [], sprints: [], milestones: [], fields: [] };
  else if (u.includes("/filters")) body = { filters: [] };
  else if (u.includes("/people")) body = { people: [person] };
  else if (u.includes("/me")) body = { user: { user_id: "u1", display_name: "Olivia Park", workspace_role: "admin", permissions: [] }, workspace: {}, unreadNotifications: 0 };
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

describe("timeline view (WL-84)", () => {
  it("renders dated tickets as bars and undated ones aside", async () => {
    const { TimelineView } = await import("@/components/items/timeline-view");
    const div = await mount(h(TimelineView, { projectKey: "WL" }));
    expect(div.textContent).toContain("Ticket number 1");
    expect(div.textContent).toContain("WL-1");
  });

  it("span() normalises start/due and rejects dateless tickets", async () => {
    const { span, toDay } = await import("@/components/items/timeline/model");
    expect(span({ start_date: "2026-12-21", due_date: "2026-12-31" })).toEqual([toDay("2026-12-21"), toDay("2026-12-31")]);
    expect(span({ start_date: "2026-12-31", due_date: "2026-12-21" })).toEqual([toDay("2026-12-21"), toDay("2026-12-31")]);
    expect(span({ start_date: null, due_date: "2026-12-31" })).toEqual([toDay("2026-12-31"), toDay("2026-12-31")]);
    expect(span({ start_date: null, due_date: null })).toBeNull();
  });

  it("buildGroups() groups by status with a no-dates bucket", async () => {
    const { buildGroups } = await import("@/components/items/timeline/grouping");
    const people = new Map([[person.user_id, person]]);
    const groups = buildGroups([row(1), row(2, { start_date: null, due_date: null })] as any, "status", meta as any, people as any);
    const labels = groups.map((g) => g.label);
    expect(labels).toContain("To do");
    expect(groups.flatMap((g) => g.items.map((i) => i.key))).toContain("WL-1");
  });
});

describe("ai connection (WL-83)", () => {
  it("renders the setup guide for an app", async () => {
    const { SetupGuide } = await import("@/components/settings/ai-connection");
    const div = await mount(h(SetupGuide, { token: null, app: "claude" }));
    expect(div.textContent).toContain("Claude");
  });

  it("renders provider cards with connection status", async () => {
    const { AiAppCards } = await import("@/components/settings/ai-connection");
    const div = await mount(h(AiAppCards));
    expect(div.textContent).toContain("Claude");
    expect(div.textContent).toContain("Not connected");
  });

  it("providerStatus() counts connected surfaces", async () => {
    const { providerStatus, brandForApp } = await import("@/components/settings/ai-connection");
    const p: any = { id: "x", surfaces: [{ app: "claude" }, { app: "codex" }] };
    expect(providerStatus(p, () => 0)).toEqual({ n: 0, status: { label: "Not connected", tone: "off" } });
    expect(providerStatus(p, (a) => (a === "claude" ? 2 : 0)).n).toBe(2);
    expect(brandForApp("Claude")).toBeTruthy();
  });
});

describe("custom dashboard (WL-85)", () => {
  it("renders the dashboard with its name and customise control", async () => {
    const { CustomDashboard } = await import("@/components/dashboard/custom-dashboard");
    const div = await mount(h(CustomDashboard));
    expect(div.textContent).toContain("My dashboard");
    expect(div.textContent).toContain("Customise");
  });

  it("renders an empty widget grid and the add-widget control", async () => {
    const { WidgetGrid, AddWidget } = await import("@/components/dashboard/custom-dashboard");
    const { EMPTY_FILTER } = await import("@/lib/shared/analytics-filter");
    const dash = { filter: EMPTY_FILTER, widgets: [] };
    const div = await mount(h("div", null,
      h(AddWidget, { dash, onAdd: () => {} }),
      h(WidgetGrid, { dash, editing: false, onWidgets: () => {}, onEdit: () => {}, canEdit: true, emptyText: "No widgets yet" }),
    ));
    expect(div.textContent).toContain("Add widget");
    expect(div.textContent).toContain("No widgets yet");
  });
});
