"use client";

import { siteOrigin } from "@/lib/client/site-url";
import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRight, BarChart3, Copy, FileSearch, Sparkles, Workflow, X } from "lucide-react";
import Link from "@/components/app/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

/**
 * "Ask AI" (1.0.0): a button on every page that opens the person's own Claude or ChatGPT in
 * a new tab with a ready prompt. Their AI works in Workloop through the AI connection (MCP),
 * as them, so there is no AI key or chat inside Workloop.
 */

type App = "claude" | "chatgpt";
const APPS: { id: App; name: string; url: (q: string) => string }[] = [
  { id: "claude", name: "Claude", url: (q) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
  { id: "chatgpt", name: "ChatGPT", url: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
];
const APP_KEY = "workloop:ask-ai-app";
const HIDE_KEY = "workloop:ask-ai-hidden";

/** Where the person is, so the prompt can name the project or ticket. */
export function pageContext(pathname: string): { project?: string; ticket?: string; where: string } {
  const m = /^\/p\/([A-Za-z][A-Za-z0-9]{1,9})(?:\/([^/]+))?(?:\/([^/]+))?/.exec(pathname);
  if (m) {
    const project = m[1]!.toUpperCase();
    if (m[2] === "items" && m[3] && /^\d+$/.test(m[3])) return { project, ticket: `${project}-${m[3]}`, where: `ticket ${project}-${m[3]}` };
    if (m[2] === "automations") return { project, where: `the automations of project ${project}` };
    return { project, where: `project ${project}` };
  }
  if (pathname.startsWith("/dashboard")) return { where: "my dashboards" };
  if (pathname.startsWith("/search")) return { where: "advanced search (WQL)" };
  if (pathname.startsWith("/my-work") || pathname === "/") return { where: "my work" };
  return { where: "Workloop" };
}

/** The prompt sent to the AI app. */
export function buildPrompt(ask: string, ctx: { where: string }, site: string): string {
  return [
    `Use the Workloop connector (my Workloop at ${site}) for this. I'm looking at ${ctx.where}.`,
    "Save any flow you make switched off so I can review it first, and check WQL queries before using them.",
    "",
    ask.trim(),
  ].join("\n");
}

const QUICK: { label: string; icon: typeof Workflow; text: (c: ReturnType<typeof pageContext>) => string }[] = [
  { label: "Build a flow", icon: Workflow, text: (c) => `Build an automation flow${c.project ? ` in project ${c.project}` : ""} that ` },
  { label: "Add a chart", icon: BarChart3, text: () => "Add a chart to my dashboard that shows " },
  { label: "Write a WQL query", icon: FileSearch, text: () => "Write a WQL query that finds " },
  {
    label: "Sum up",
    icon: Sparkles,
    text: (c) => (c.ticket ? `Sum up ${c.ticket}: what it needs, who is on it and what's blocking it.` : c.project ? `Sum up where project ${c.project} stands: open work, overdue tickets and what's blocked.` : "Sum up my open work and what's due this week."),
  },
];

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
function useStored(key: string, fallback: string) {
  return useSyncExternalStore(subscribe, () => localStorage.getItem(key) ?? fallback, () => fallback);
}
function store(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

export function AskAiButton() {
  const pathname = usePathname();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const app = useStored(APP_KEY, "claude") as App;
  const hidden = useStored(HIDE_KEY, "") === "1";
  const ctx = pageContext(pathname);
  if (hidden || me?.user.workspace_role === "guest") return null;
  const site = siteOrigin();
  const prompt = buildPrompt(text, ctx, site);
  const ready = text.trim().length > 2;

  const go = (id: App) => {
    const a = APPS.find((x) => x.id === id)!;
    store(APP_KEY, id);
    window.open(a.url(prompt), "_blank", "noopener,noreferrer");
    setOpen(false);
    setText("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          className={cn("fixed right-4 bottom-4 z-40 h-10 gap-1.5 rounded-full px-4 shadow-lg md:right-6 md:bottom-6", open && "ring-2 ring-ring/40")}
          aria-label="Ask AI"
          data-testid="ask-ai"
        >
          <Sparkles /> Ask AI
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} className="w-[min(26rem,calc(100vw-2rem))] p-0">
        <div className="flex items-start gap-2 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Ask your AI</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Opens Claude or ChatGPT in a new tab. It works in Workloop as you, through the AI connection.</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Hide the Ask AI button"
            title="Hide this button (bring it back in Settings › Profile)"
            onClick={() => {
              store(HIDE_KEY, "1");
              setOpen(false);
              toast("Ask AI is hidden", { description: "Bring it back in Settings › Profile › AI connection.", action: { label: "Undo", onClick: () => store(HIDE_KEY, null) } });
            }}
          >
            <X />
          </Button>
        </div>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <Button key={q.label} type="button" variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setText(q.text(ctx))}>
                <q.icon className="size-3.5" /> {q.label}
              </Button>
            ))}
          </div>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`What should your AI do? It knows you're on ${ctx.where}.`}
            rows={4}
            className="resize-none text-sm"
            autoFocus
            aria-label="What should your AI do?"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && ready) go(app);
            }}
          />
          <div className="flex items-center gap-2">
            {(app === "chatgpt" ? [...APPS].reverse() : APPS).map((a, i) => (
              <Button key={a.id} size="sm" variant={i === 0 ? "default" : "outline"} disabled={!ready} onClick={() => go(a.id)}>
                Open in {a.name} <ArrowUpRight />
              </Button>
            ))}
            <Button
              size="icon"
              variant="ghost"
              className="ml-auto size-8"
              disabled={!ready}
              aria-label="Copy the prompt"
              title="Copy the prompt, to paste into another AI app"
              onClick={() => {
                void navigator.clipboard.writeText(prompt).then(() => toast.success("Prompt copied"), () => toast.error("Couldn't copy"));
              }}
            >
              <Copy />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            First time? Connect Claude or ChatGPT to Workloop in{" "}
            <Link href="/settings/profile#ai-connection" className="text-primary hover:underline" onClick={() => setOpen(false)}>
              Settings › Profile
            </Link>
            .
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Settings › Profile: bring the Ask AI button back after hiding it. */
/** Whether this person hid the floating Ask AI button. */
export function useAskAiHidden(): boolean {
  return useStored(HIDE_KEY, "") === "1";
}

export function AskAiToggle() {
  const hidden = useAskAiHidden();
  if (!hidden) return null;
  return (
    <Button size="sm" variant="outline" onClick={() => store(HIDE_KEY, null)}>
      <Sparkles /> Show the Ask AI button again
    </Button>
  );
}
