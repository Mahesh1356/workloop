"use client";

import { BookOpen, Bug, ExternalLink, Heart, LifeBuoy, Lightbulb, Mail, Scale, ShieldCheck, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkloopMark } from "@/components/app/shell/app-sidebar";
import { FeedbackForm } from "@/components/support/feedback-form";
import { APP_VERSION } from "@/components/support/version";
import { DOCS_URL, REPO_URL, SPONSORS_URL, SUPPORT_EMAIL, supportMailto } from "@/lib/shared/config";
import { Section, SettingsPage } from "./settings-nav";

const LINKS = [
  { href: DOCS_URL, label: "Documentation", hint: "Deploy, update and configure", icon: BookOpen, tint: "var(--tone-blue)" },
  { href: `${REPO_URL}/issues`, label: "Report a bug", hint: "Open an issue on GitHub", icon: Bug, tint: "var(--tone-red)" },
  { href: `${REPO_URL}/blob/main/SECURITY.md`, label: "Security policy", hint: "Report problems privately", icon: ShieldCheck, tint: "var(--tone-green)" },
  { href: `${REPO_URL}/blob/main/LICENSE`, label: "MIT License", hint: "Free to use, change and share", icon: Scale, tint: "var(--tone-violet)" },
];

export function AboutSettings() {
  return (
    <SettingsPage title="About Workloop" description="Open source project tracking that runs on your own Vercel and Supabase.">
      <section className="relative overflow-hidden rounded-xl border bg-card">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <WorkloopMark className="size-8" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Workloop <span className="font-mono text-sm font-normal text-muted-foreground">v{APP_VERSION}</span></h2>
            <p className="text-sm text-muted-foreground">Made by one developer, free for every team. Your data stays in your own database.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <a href={REPO_URL} target="_blank" rel="noreferrer"><Star /> Star on GitHub</a>
            </Button>
            <Button size="sm" asChild className="bg-rose-600 text-white hover:bg-rose-600/90">
              <a href={SPONSORS_URL} target="_blank" rel="noreferrer"><Heart className="fill-current" /> Sponsor</a>
            </Button>
          </div>
        </div>
        <ul className="relative grid border-t sm:grid-cols-2">
          {LINKS.map((l, i) => (
            <li key={l.href} className={`${i % 2 === 0 ? "sm:border-r" : ""} ${i < 2 ? "border-b" : i < 3 ? "border-b sm:border-b-0" : ""}`}>
              <a href={l.href} target="_blank" rel="noreferrer" className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-accent/50">
                <span className="wl-tile flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ ["--tint" as string]: l.tint }}><l.icon className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{l.label}</span>
                  <span className="block text-xs text-muted-foreground">{l.hint}</span>
                </span>
                <ExternalLink className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <Section icon={<Lightbulb />} tone="yellow" title="Suggest a feature" description="Tell us what would make Workloop better for your team.">
        <div className="py-4"><FeedbackForm /></div>
      </Section>

      <Section icon={<LifeBuoy />} tone="pink" title="Support" description="Questions about running Workloop? We read every email.">
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">Write to <span className="font-medium text-foreground">{SUPPORT_EMAIL}</span>. For security problems, please follow the security policy instead of opening a public issue.</p>
          <Button variant="outline" size="sm" asChild className="shrink-0">
            <a href={supportMailto("Workloop support", `\n\nWorkloop ${APP_VERSION}`)}><Mail /> Email support</a>
          </Button>
        </div>
      </Section>
    </SettingsPage>
  );
}
