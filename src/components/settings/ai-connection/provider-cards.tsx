"use client";

import { useState } from "react";
import { Check, Code2, MessagesSquare, Plug, Terminal, User, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { AI_KIND_LABEL, AI_PROVIDERS, AI_SCOPE_LABEL, OTHER_AI_PROVIDER, type AiKind, type AiProvider, type AiSurface } from "@/lib/shared/ai-apps";
import { type Brand } from "@/components/integrations/brand-logo";
import { AppCard, AppPanel, PanelSection, type CardStatus } from "@/components/integrations/app-cards";
import { ACCENT, TONE } from "@/lib/shared/tones";
import { CopyField, serverUrl } from "./shared";
import { AI_APPS, ONE_CLICK_LABEL, SetupGuide, useOneClick } from "./setup-guide";
import type { AiAppId } from "./setup-guide";
import { ConnectedAppsList, brandForApp, useConnectedApps } from "./connected-apps";

/** The logo for one app with setup steps. */
export const brandOfApp = (app: AiAppId): Brand => AI_APPS.find((a) => a.id === app)!.brand;
/** A maker's logo: that of its first app. */
export const providerBrand = (p: AiProvider): Brand => brandOfApp(p.surfaces[0].app);

export const KIND_ICON: Record<AiKind, LucideIcon> = { chat: MessagesSquare, coding: Terminal, editor: Code2, any: Plug };
export const KIND_TINT: Record<AiKind, string> = { chat: ACCENT.blue, coding: ACCENT.violet, editor: ACCENT.teal, any: TONE.neutral };

/** A small coloured label for what kind of app it is: chat app, coding agent… */
export function AiKindChip({ kind }: { kind: AiKind }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className="tint inline-flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-2xs font-medium" style={{ "--tint": KIND_TINT[kind] } as React.CSSProperties}>
      <Icon className="size-3" aria-hidden />
      {AI_KIND_LABEL[kind]}
    </span>
  );
}

/** How many of your connections each app has, from the apps that signed in. */
export function useAiCounts() {
  const apps = useConnectedApps();
  const brands = (apps.data?.apps ?? []).map((a) => brandForApp(a.app_name));
  const count = (app: AiAppId) => (app === "other" ? 0 : brands.filter((b) => b === brandOfApp(app)).length);
  return { count, loading: apps.isLoading };
}

/**
 * A maker's ways to connect, as small tags on its card (a check on the ones you
 * connected). What each one is, and its steps, are in the side panel.
 */
export function AiSurfaceTags({ provider, count, loading }: { provider: AiProvider; count: (app: AiAppId) => number; loading?: boolean }) {
  return (
    <>
      {provider.surfaces.map((s) => (
        <Badge key={s.app} variant="outline" className="h-5 gap-1 px-1.5 text-2xs font-normal" data-testid={`ai-tag-${s.app}`}>
          {!loading && count(s.app) ? <Check className="size-3 text-success" aria-label="connected" /> : null}
          {s.name}
        </Badge>
      ))}
    </>
  );
}

/** One way to connect, inside a maker's side panel: your connections when you have some, otherwise its steps. */
export function AiSurfaceBody({ surface, n, blocked, token }: { surface: AiSurface; n: number; blocked?: React.ReactNode; token?: string | null }) {
  const brand = brandOfApp(surface.app);
  const KindIcon = KIND_ICON[surface.kind];
  const facts = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><KindIcon className="size-3.5" aria-hidden />{AI_KIND_LABEL[surface.kind]}</span>
      <span className="inline-flex items-center gap-1.5" title="Each person connects their own, and it works as them"><User className="size-3.5" aria-hidden />{AI_SCOPE_LABEL[surface.scope]}</span>
      <span>{surface.where}</span>
    </div>
  );
  const guide = <SetupGuide app={surface.app} token={token} only />;
  if (n) {
    return (
      <div className="min-w-0 space-y-4">
        {facts}
        <PanelSection title="Your connections">
          <p className="text-xs text-muted-foreground">These are yours and work in every project. Remove one and it stops at once.</p>
          <ConnectedAppsList brand={brand} />
        </PanelSection>
        <details className="rounded-xl border px-3 py-2">
          <summary className="cursor-pointer text-ui font-medium select-none">Connect {surface.name} on another device</summary>
          <div className="min-w-0">{guide}</div>
        </details>
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-4">
      {facts}
      <PanelSection title={surface.app === "other" ? "Connect another app to Workloop" : `Connect ${surface.name} to Workloop`}>
        {blocked ?? (
          surface.app === "other" ? null : (
            <p className="-mt-1.5 text-xs leading-relaxed text-muted-foreground">{surface.name} asks you to sign in with Workloop in your browser, and you choose what it may do. No token needed.</p>
          )
        )}
        <div className="min-w-0">{guide}</div>
      </PanelSection>
    </div>
  );
}

/**
 * The inside of a maker's side panel. A maker with one app shows it straight
 * away; Claude, with its chat apps and Claude Code, gets a tab for each,
 * opening on the one you connected (or the first).
 */
export function AiProviderBody({ provider, count, blocked, token }: { provider: AiProvider; count: (app: AiAppId) => number; blocked?: React.ReactNode; token?: string | null }) {
  const first = provider.surfaces.find((s) => count(s.app))?.app ?? provider.surfaces[0].app;
  const [tab, setTab] = useState<string>(first);
  if (provider.surfaces.length === 1) {
    const s = provider.surfaces[0];
    return <AiSurfaceBody surface={s} n={count(s.app)} blocked={blocked} token={token} />;
  }
  return (
    <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <TabsList className="grid h-auto w-full gap-1 p-1" style={{ gridTemplateColumns: `repeat(${provider.surfaces.length}, minmax(0, 1fr))` }}>
        {provider.surfaces.map((s) => {
          const n = count(s.app);
          return (
            <TabsTrigger key={s.app} value={s.app} className="h-auto flex-col items-start gap-0.5 px-3 py-2 text-left" data-testid={`ai-surface-${s.app}`}>
              <span className="text-ui font-medium">{s.name}</span>
              <span className={cn("text-2xs", n ? "font-medium text-success" : "text-muted-foreground")}>{n ? "Connected" : AI_KIND_LABEL[s.kind]}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
      {provider.surfaces.map((s) => (
        <TabsContent key={s.app} value={s.app} className="mt-4 min-w-0">
          <AiSurfaceBody surface={s} n={count(s.app)} blocked={blocked} token={token} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** A maker's status for its card: connected if you connected any of its apps. */
export function providerStatus(p: AiProvider, count: (app: AiAppId) => number): { n: number; status: CardStatus } {
  const n = p.surfaces.reduce((t, s) => t + count(s.app), 0);
  return { n, status: n ? { label: "Connected", tone: "on" } : { label: "Not connected", tone: "off" } };
}

/** The button on a maker's card: Manage once connected; Connect where there are steps to read; otherwise the one-press shortcut. */
export function providerShortcut(p: AiProvider, connected: boolean, open: () => void, go: (app: AiAppId) => Promise<void>) {
  const t = (k: string) => `${k}-${p.id}`;
  if (connected) return <Button size="sm" variant="outline" onClick={open} data-testid={t("manage")}>Manage</Button>;
  const s = p.surfaces[0];
  if (p.surfaces.length > 1 || s.app === "claude" || s.app === "chatgpt") {
    return <Button size="sm" variant="outline" onClick={open} data-testid={t("connect")}>Connect</Button>;
  }
  if (s.app === "other") return <Button size="sm" variant="outline" onClick={open}>Steps</Button>;
  return (
    <Button size="sm" variant="outline" onClick={() => { void go(s.app); if (s.app === "antigravity") open(); }}>
      {ONE_CLICK_LABEL[s.app]}
    </Button>
  );
}

/**
 * One card per AI maker with its apps inside; a click opens the setup in a side panel.
 * Used in Settings › AI connection and in Profile, where a token you just made fills in the steps.
 */
export function AiAppCards({ off = false, token, plain = false }: { off?: boolean; token?: string | null; plain?: boolean }) {
  const { count, loading } = useAiCounts();
  const go = useOneClick();
  const [open, setOpen] = useState<string | null>(null);
  const providers = [...AI_PROVIDERS, OTHER_AI_PROVIDER];
  const statusOf = (p: AiProvider): CardStatus => {
    if (off) return { label: "Off in this workspace", tone: "muted" };
    if (p.id === "other") return { label: "Any MCP app", tone: "off" };
    const { n, status } = providerStatus(p, count);
    return n ? { label: "Connected by you", tone: "on" } : status;
  };
  const current = providers.find((p) => p.id === open);
  return (
    <div className={plain ? "pb-4" : "py-4"}>
      <div className="mb-4 space-y-1.5">
        <Label>Server address</Label>
        <CopyField value={serverUrl()} label="server address" />
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {providers.map((p) => {
          const st = statusOf(p);
          return (
            <AppCard
              key={p.id}
              brand={providerBrand(p)}
              name={p.name}
              status={st}
              text={p.text}
              testId={`ai-app-${p.id}`}
              loading={loading}
              onOpen={() => setOpen(p.id)}
              badges={<AiSurfaceTags provider={p} count={count} loading={loading} />}
              action={off ? null : providerShortcut(p, st.tone === "on", () => setOpen(p.id), go)}
            />
          );
        })}
      </ul>
      <AppPanel
        open={!!current}
        onClose={() => setOpen(null)}
        brand={current ? providerBrand(current) : undefined}
        name={current?.name ?? ""}
        status={current ? statusOf(current) : { label: "", tone: "off" }}
        text={current?.text ?? ""}
        testId="ai-app-panel"
      >
        {current ? (
          <AiProviderBody
            key={current.id}
            provider={current}
            count={count}
            token={token}
            blocked={off ? <p className="rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">The AI connection is off. Turn on <b>Allow the AI connection</b> above first; until then these steps won&apos;t work.</p> : undefined}
          />
        ) : null}
      </AppPanel>
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Profile: my tokens
 * ------------------------------------------------------------------------- */

