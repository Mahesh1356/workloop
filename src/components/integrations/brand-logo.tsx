"use client";

/**
 * Logos of the apps Workloop connects to, from public/brands (sources and
 * guidelines in public/brands/README.md). Shown unchanged next to the app's
 * name. Black marks switch to white in dark mode, as their guidelines allow.
 * Companies that ask for permission first (OpenAI, Microsoft, Google) get a
 * plain icon instead.
 */
import { Bot, Code2, Mail, MessageSquareText, MessagesSquare, Sparkles, Webhook } from "lucide-react";
import { cn } from "@/lib/utils";

export type Brand =
  | "claude"
  | "claude_code"
  | "chatgpt"
  | "codex"
  | "cursor"
  | "vscode"
  | "antigravity"
  | "github"
  | "bitbucket"
  | "slack"
  | "teams"
  | "discord"
  | "google_chat"
  | "intercom"
  | "webhook"
  | "email"
  | "resend"
  | "mailgun"
  | "postmark"
  | "mcp";

/** Brands with a logo file, and whether it's a black mark that turns white in dark mode. */
export const BRAND_FILES: Partial<Record<Brand, { file: string; mono?: boolean }>> = {
  claude: { file: "claude.svg" },
  claude_code: { file: "claude.svg" },
  github: { file: "github.svg", mono: true },
  bitbucket: { file: "bitbucket.svg" },
  slack: { file: "slack.svg" },
  discord: { file: "discord.svg" },
  intercom: { file: "intercom.svg", mono: true },
  resend: { file: "resend.svg", mono: true },
  mailgun: { file: "mailgun.svg" },
  postmark: { file: "postmark.svg" },
};

const FALLBACK: Partial<Record<Brand, typeof Bot>> = {
  chatgpt: Sparkles,
  codex: Code2,
  cursor: Code2,
  vscode: Code2,
  antigravity: Code2,
  teams: MessagesSquare,
  google_chat: MessageSquareText,
  webhook: Webhook,
  email: Mail,
  mcp: Bot,
};

/** Each app's soft colour, close to its own brand, for the tinted tile behind its logo. */
export const BRAND_TINT: Record<Brand, string> = {
  claude: "var(--tone-orange)",
  claude_code: "var(--tone-orange)",
  chatgpt: "var(--tone-green)",
  codex: "var(--tone-green)",
  cursor: "var(--tone-cyan)",
  vscode: "var(--tone-blue)",
  antigravity: "var(--tone-violet)",
  github: "var(--muted-foreground)",
  bitbucket: "var(--tone-blue)",
  slack: "var(--tone-pink)",
  teams: "var(--tone-violet)",
  discord: "var(--tone-violet)",
  google_chat: "var(--tone-green)",
  intercom: "var(--tone-blue)",
  webhook: "var(--tone-orange)",
  email: "var(--tone-cyan)",
  resend: "var(--muted-foreground)",
  mailgun: "var(--tone-red)",
  postmark: "var(--tone-yellow)",
  mcp: "var(--muted-foreground)",
};

export function BrandLogo({ brand, className, tinted }: { brand: Brand; className?: string; tinted?: boolean }) {
  const f = BRAND_FILES[brand];
  if (f) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/brands/${f.file}`} alt="" aria-hidden="true" className={cn("size-5 shrink-0 object-contain", f.mono && "dark:invert", className)} draggable={false} />
    );
  }
  const Icon = FALLBACK[brand] ?? Bot;
  return <Icon aria-hidden="true" className={cn("size-5 shrink-0", !tinted && "text-muted-foreground", className)} />;
}

/** The logo in a small square tile, as the integration cards and setup steps show it. */
export function BrandTile({ brand, className, tinted }: { brand: Brand; className?: string; tinted?: boolean }) {
  if (tinted) {
    return (
      <span className={cn("wl-tile flex size-10 shrink-0 items-center justify-center rounded-xl", className)} style={{ ["--tint" as string]: BRAND_TINT[brand] }}>
        <BrandLogo brand={brand} tinted />
      </span>
    );
  }
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border bg-background", className)}>
      <BrandLogo brand={brand} />
    </span>
  );
}
