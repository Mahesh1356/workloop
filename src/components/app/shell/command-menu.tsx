"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { BookOpen, CalendarDays, ClipboardList, FileText, FolderKanban, Inbox, ListFilter, Moon, Plus, Settings, Sun, Target } from "lucide-react";
import { quoteValue } from "@/lib/shared/wql/suggest";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@/components/ui/command";
import { get, qs } from "@/lib/client/api";
import { useStartNavigation } from "./nav-pending";
import { useMe, useProjects, useSpaces } from "@/lib/client/hooks";
import { ProjectIcon } from "@/components/common/item-meta";
import { inboxPanel } from "@/components/notifications/inbox-panel";
import { useCreateDialogs } from "./create-dialogs";
import { trackUsage } from "@/lib/client/usage";

type Hit = { type: "work_item" | "doc" | "project"; id: string; key: string | null; title: string; project_key: string | null; space_id: string | null };

const Ctx = createContext<{ open: boolean; setOpen: (v: boolean) => void } | null>(null);

export function useCommandMenu() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCommandMenu outside provider");
  return c;
}

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function CommandMenuProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 200);
  const router = useRouter();
  const { setTheme, resolvedTheme } = useTheme();
  const { data: me } = useMe();
  const { data: projects } = useProjects();
  const { data: spaces } = useSpaces();
  const create = useCreateDialogs();
  const search = useQuery({
    queryKey: ["search", dq],
    queryFn: ({ signal }) => get<{ results: Hit[] }>(`/search${qs({ q: dq })}`, signal).then((r) => r.results),
    enabled: open && dq.length >= 2,
    meta: { persist: false },
    staleTime: 10_000,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        trackUsage("keyboard_shortcut_used", "search");
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startNavigation = useStartNavigation();
  const go = (href: string) => {
    setOpen(false);
    setQ("");
    startNavigation(href);
    router.push(href);
  };

  return (
    <Ctx.Provider value={{ open, setOpen }}>
      <CommandOpenCounter open={open} />
      {children}
      <CommandDialog open={open} onOpenChange={setOpen} title="Search Workloop" description="Find tickets, docs and projects" shouldFilter={!dq}>
        <CommandInput placeholder="Search tickets by key or title, docs, projects…" value={q} onValueChange={setQ} />
        <CommandList>
          <CommandEmpty>{search.isFetching ? "Searching…" : "No results."}</CommandEmpty>
          {dq && search.data?.length ? (
            <CommandGroup heading="Results">
              {search.data.map((h) => (
                <CommandItem
                  key={h.type + h.id}
                  value={`${h.type}-${h.id}`}
                  onSelect={() =>
                    go(h.type === "work_item" ? `/p/${h.project_key}/items/${h.key?.split("-").pop()}` : h.type === "doc" ? `/docs/${h.space_id}/${h.id}` : `/p/${h.key}`)
                  }
                >
                  {h.type === "doc" ? <FileText /> : h.type === "project" ? <FolderKanban /> : <Target />}
                  {h.key && h.type === "work_item" ? <span className="font-mono text-xs text-muted-foreground">{h.key}</span> : null}
                  <span className="truncate">{h.title}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {dq && !search.isFetching ? (
            // Shown once results are in, so Enter still opens the best match (a ticket typed by key).
            // WL-31: full-text search (descriptions and comments too) on the Advanced search page.
            <CommandGroup heading="Search everywhere">
              {([
                ["ticket", "Tickets", `text ~ ${quoteValue(dq)} ORDER BY updated DESC`],
                ["doc", "Docs", `kind = doc AND text ~ ${quoteValue(dq)}`],
                ["form", "Forms", `kind = form AND text ~ ${quoteValue(dq)}`],
              ] as const).map(([k, label, wql]) => (
                <CommandItem key={k} value={`search-everywhere-${k} ${dq}`} onSelect={() => go(`/search?wql=${encodeURIComponent(wql)}`)}>
                  {k === "doc" ? <FileText /> : k === "form" ? <ClipboardList /> : <ListFilter />}
                  <span className="truncate">{label} with “{dq}”{k === "ticket" ? " in the title, description or comments" : ""}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {!dq ? (
            <>
              <CommandGroup heading="Create">
                <CommandItem onSelect={() => { setOpen(false); create.open("item"); }}>
                  <Plus /> New ticket <CommandShortcut>C</CommandShortcut>
                </CommandItem>
                <CommandItem onSelect={() => { setOpen(false); create.open("project"); }}>
                  <FolderKanban /> New project
                </CommandItem>
                <CommandItem onSelect={() => { setOpen(false); create.open("space"); }}>
                  <BookOpen /> New docs space
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="Go to">
                <CommandItem onSelect={() => go("/my-work")}><Target /> My work</CommandItem>
                <CommandItem onSelect={() => go("/search")}><ListFilter /> Advanced search (WQL)</CommandItem>
                {me && me.user.workspace_role !== "guest" ? <CommandItem onSelect={() => go("/calendar")}><CalendarDays /> Calendar</CommandItem> : null}
                <CommandItem onSelect={() => { setOpen(false); inboxPanel.open(); }}><Inbox /> Notifications</CommandItem>
                <CommandItem onSelect={() => go("/forms")}><ClipboardList /> Forms</CommandItem>
                <CommandItem onSelect={() => go("/settings")}><Settings /> Settings</CommandItem>
                {(projects ?? []).map((p) => (
                  <CommandItem key={p.id} value={`project ${p.key} ${p.name}`} onSelect={() => go(`/p/${p.key}/board`)}>
                    <ProjectIcon project={p} /> {p.name}
                    <span className="ml-auto font-mono text-xs text-muted-foreground">{p.key}</span>
                  </CommandItem>
                ))}
                {(spaces ?? []).map((s) => (
                  <CommandItem key={s.id} value={`space ${s.name}`} onSelect={() => go(`/docs/${s.id}`)}>
                    <BookOpen /> {s.name}
                  </CommandItem>
                ))}
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="Preferences">
                <CommandItem onSelect={() => { setTheme(resolvedTheme === "dark" ? "light" : "dark"); setOpen(false); }}>
                  {resolvedTheme === "dark" ? <Sun /> : <Moon />} Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
                </CommandItem>
              </CommandGroup>
            </>
          ) : null}
        </CommandList>
      </CommandDialog>
    </Ctx.Provider>
  );
}

/** Counts each time the search and commands menu opens (usage statistics, WL-55). */
function CommandOpenCounter({ open }: { open: boolean }) {
  useEffect(() => {
    if (open) trackUsage("command_menu_opened");
  }, [open]);
  return null;
}
