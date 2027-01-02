"use client";

import Link from "@/components/app/link";
import { NavOutlet, useNavPath } from "@/components/app/shell/nav-pending";
import type { CSSProperties, ReactNode } from "react";
import { Activity, BarChart3, Bell, Bot, CircleUser, Download, Images, Info, KeyRound, Mail, MessagesSquare, Settings2, ShieldCheck, Users, UsersRound, Workflow } from "lucide-react";
import { useMe } from "@/lib/client/hooks";
import { can } from "./roles-hooks";
import { cn } from "@/lib/utils";
import { useActiveTabInView } from "@/lib/client/use-active-tab-in-view";

/** `perm`: the workspace permission that shows the item (see src/lib/shared/permissions.ts). */
type NavItem = { href: string; label: string; icon: typeof Settings2; perm?: string; group: "workspace" | "account"; tint: string };

export const SETTINGS_NAV: NavItem[] = [
  { href: "/settings", label: "General", icon: Settings2, perm: "settings.manage", group: "workspace", tint: "var(--tone-blue)" },
  { href: "/settings/people", label: "People", icon: Users, perm: "people.manage", group: "workspace", tint: "var(--tone-violet)" },
  { href: "/settings/roles", label: "Roles", icon: KeyRound, perm: "people.manage", group: "workspace", tint: "var(--tone-yellow)" },
  { href: "/settings/teams", label: "Teams", icon: UsersRound, perm: "teams.manage", group: "workspace", tint: "var(--tone-cyan)" },
  { href: "/settings/security", label: "Security", icon: ShieldCheck, perm: "settings.manage", group: "workspace", tint: "var(--tone-green)" },
  { href: "/settings/activity", label: "Activity", icon: Activity, perm: "activity.view", group: "workspace", tint: "var(--tone-orange)" },
  { href: "/settings/media", label: "Media library", icon: Images, perm: "media.manage", group: "workspace", tint: "var(--tone-pink)" },
  { href: "/settings/ai", label: "AI connection", icon: Bot, perm: "ai.manage", group: "workspace", tint: "var(--tone-violet)" },
  { href: "/settings/automations", label: "Automations", icon: Workflow, perm: "settings.manage", group: "workspace", tint: "var(--tone-green)" },
  { href: "/settings/chat-apps", label: "Chat apps", icon: MessagesSquare, perm: "settings.manage", group: "workspace", tint: "var(--tone-blue)" },
  { href: "/settings/email", label: "Email", icon: Mail, perm: "settings.manage", group: "workspace", tint: "var(--tone-cyan)" },
  { href: "/settings/updates", label: "Updates", icon: Download, perm: "settings.manage", group: "workspace", tint: "var(--tone-green)" },
  { href: "/settings/privacy", label: "Privacy", icon: BarChart3, perm: "settings.manage", group: "workspace", tint: "var(--tone-orange)" },
  { href: "/settings/profile", label: "Profile", icon: CircleUser, group: "account", tint: "var(--tone-blue)" },
  { href: "/settings/notifications", label: "Notifications", icon: Bell, group: "account", tint: "var(--tone-yellow)" },
  { href: "/settings/about", label: "About", icon: Info, group: "account", tint: "var(--tone-cyan)" },
];

function isActive(pathname: string, href: string) {
  return href === "/settings" ? pathname === "/settings" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Settings frame: a left nav on desktop, a scrollable tab row on phones. */
export function SettingsFrame({ children }: { children: ReactNode }) {
  const pathname = useNavPath();
  const tabRow = useActiveTabInView<HTMLUListElement>(pathname);
  const { data: me } = useMe();
  const items = SETTINGS_NAV.filter((i) => !i.perm || can(me, i.perm));
  const groups = [
    { id: "workspace", label: "Workspace", items: items.filter((i) => i.group === "workspace") },
    { id: "account", label: "My account", items: items.filter((i) => i.group === "account") },
  ].filter((g) => g.items.length);

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* The menu stays put while the page scrolls; it scrolls by itself only if it is taller than the screen. */}
      <nav aria-label="Settings" className="hidden w-56 shrink-0 overflow-y-auto overscroll-contain px-3 py-5 lg:sticky lg:top-12 lg:block lg:max-h-[calc(100svh-4.25rem)] lg:self-start">
        {groups.map((g, gi) => (
          <div key={g.id} className={cn("pb-4", gi > 0 && "border-t pt-4")}>
            <p className="mb-1.5 px-2 text-2xs font-bold tracking-wider text-foreground uppercase">{g.label}</p>
            <ul className="grid gap-0.5">
              {g.items.map((i) => {
                const active = isActive(pathname, i.href);
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-8 items-center gap-2 rounded-md px-2 text-ui font-normal text-foreground/70 transition-colors hover:bg-accent hover:text-foreground [&>svg]:text-muted-foreground",
                        active && "bg-accent font-medium text-foreground [&>svg]:text-foreground",
                      )}
                    >
                      <i.icon className="size-4" /> {i.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <nav aria-label="Settings" className="shrink-0 border-b lg:hidden">
        <ul ref={tabRow} className="flex gap-1 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((i) => {
            const active = isActive(pathname, i.href);
            return (
              <li key={i.href} className="shrink-0">
                <Link
                  href={i.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-10 items-center gap-1.5 px-2 text-ui whitespace-nowrap text-muted-foreground",
                    active && "text-foreground after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary",
                  )}
                >
                  <i.icon className="size-4" /> {i.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col lg:border-l" data-testid="settings-body">
        <NavOutlet scope="settings">{children}</NavOutlet>
      </div>
    </div>
  );
}

/** Page wrapper inside settings: title, description, optional actions. */
export function SettingsPage({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const pathname = useNavPath();
  // The page's own icon and colour, the same as its item in the settings menu.
  const item = SETTINGS_NAV.filter((i) => isActive(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  const Icon = item?.icon;
  return (
    <div className={"w-full px-4 py-6 md:px-6 md:py-8"}>
      <div className="mb-6 flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span className="wl-tile flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ ["--tint" as string]: item.tint }} data-testid="settings-page-icon">
              <Icon className="size-5" aria-hidden />
            </span>
          ) : null}
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight md:text-lg">{title}</h1>
            {description ? <p className="mt-0.5 text-ui text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="space-y-6">{children}</div>
    </div>
  );
}

/** A bordered card section with a header and optional footer. */
type Tone = "green" | "yellow" | "red" | "blue" | "violet" | "cyan" | "pink" | "orange";
const toneStyle = (tone?: Tone) => (tone ? ({ "--tint": `var(--tone-${tone})` } as CSSProperties) : undefined);

/** A small status pill for a section header ("On", "Read-only", "Off"). No tone = grey. */
export function StatusPill({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded-md border px-1.5 text-2xs font-medium", tone ? "tint" : "bg-muted text-muted-foreground")} style={toneStyle(tone)}>
      {children}
    </span>
  );
}

/** One setting: an icon square, its name and what it does, and the control on the right. Used on every settings page. */
export function SettingRow({ icon, tone, title, description, control, htmlFor, className }: {
  icon: ReactNode; tone?: Tone; title: ReactNode; description?: ReactNode; control?: ReactNode; htmlFor?: string; className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3 py-4", className)}>
      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4", tone ? "tint border" : "bg-muted text-muted-foreground")} style={toneStyle(tone)}>{icon}</span>
      <div className="min-w-0 flex-1">
        {htmlFor ? <label htmlFor={htmlFor} className="block text-ui font-medium">{title}</label> : <p className="text-ui font-medium">{title}</p>}
        {description ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
      </div>
      {control ? <div className="flex shrink-0 items-center gap-2 pt-0.5">{control}</div> : null}
    </div>
  );
}

export function Section({ id, title, description, children, footer, badge, className, icon, tone }: { id?: string; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; badge?: ReactNode; className?: string; /** A coloured icon tile before the title. */ icon?: ReactNode; tone?: Tone }) {
  return (
    <section id={id} className={cn("scroll-mt-20 rounded-xl border bg-card", className)}>
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3 md:px-5">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? <span className="wl-tile mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4" style={toneStyle(tone ?? "blue")}>{icon}</span> : null}
          <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">{title}{badge}</h2>
          {description ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
          </div>
        </div>
      </header>
      <div className="px-4 md:px-5">{children}</div>
      {footer ? <footer className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-muted/30 px-4 py-3 md:px-5">{footer}</footer> : null}
    </section>
  );
}

/** Shown to non-admins who open an admin-only settings page. */
export function AdminOnly() {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <ShieldCheck className="mx-auto mb-3 size-8 text-muted-foreground" />
      <h1 className="text-base font-semibold">Admins only</h1>
      <p className="mt-1 text-sm text-muted-foreground">Ask a workspace owner or admin if you need something changed here.</p>
    </div>
  );
}
