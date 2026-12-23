"use client";

/**
 * Brand marks for the chat apps Workloop connects to, shown only to say which app a setting
 * is for. Slack, Discord and Intercom publish guidelines that allow their marks to identify an
 * integration; drawings from the gilbarbara/logos set (CC0), colours unchanged.
 * Microsoft and Google require a licence to use their product logos, so Microsoft Teams and
 * Google Chat are shown with plain icons and their names only.
 */
import { Bell, MessageSquareText, MessagesSquare, Webhook } from "lucide-react";
import { cn } from "@/lib/utils";

type P = { className?: string };

export function SlackMark({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={cn("size-5 shrink-0", className)} aria-hidden="true" focusable="false">
      <path fill="#e01e5a" d="M53.841 161.32c0 14.832-11.987 26.82-26.819 26.82S.203 176.152.203 161.32c0-14.831 11.987-26.818 26.82-26.818H53.84zm13.41 0c0-14.831 11.987-26.818 26.819-26.818s26.819 11.987 26.819 26.819v67.047c0 14.832-11.987 26.82-26.82 26.82c-14.83 0-26.818-11.988-26.818-26.82z"/>
      <path fill="#36c5f0" d="M94.07 53.638c-14.832 0-26.82-11.987-26.82-26.819S79.239 0 94.07 0s26.819 11.987 26.819 26.819v26.82zm0 13.613c14.832 0 26.819 11.987 26.819 26.819s-11.987 26.819-26.82 26.819H26.82C11.987 120.889 0 108.902 0 94.069c0-14.83 11.987-26.818 26.819-26.818z"/>
      <path fill="#2eb67d" d="M201.55 94.07c0-14.832 11.987-26.82 26.818-26.82s26.82 11.988 26.82 26.82s-11.988 26.819-26.82 26.819H201.55zm-13.41 0c0 14.832-11.988 26.819-26.82 26.819c-14.831 0-26.818-11.987-26.818-26.82V26.82C134.502 11.987 146.489 0 161.32 0s26.819 11.987 26.819 26.819z"/>
      <path fill="#ecb22e" d="M161.32 201.55c14.832 0 26.82 11.987 26.82 26.818s-11.988 26.82-26.82 26.82c-14.831 0-26.818-11.988-26.818-26.82V201.55zm0-13.41c-14.831 0-26.818-11.988-26.818-26.82c0-14.831 11.987-26.818 26.819-26.818h67.25c14.832 0 26.82 11.987 26.82 26.819s-11.988 26.819-26.82 26.819z"/>
    </svg>
  );
}

export function DiscordMark({ className }: P) {
  return (
    <svg viewBox="0 0 256 199" className={cn("size-5 shrink-0", className)} aria-hidden="true" focusable="false">
      <path fill="#5865f2" d="M216.856 16.597A208.5 208.5 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046q-29.538-4.442-58.533 0c-1.832-4.4-4.55-9.933-6.846-14.046a207.8 207.8 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161 161 0 0 0 79.735 175.3a136.4 136.4 0 0 1-21.846-10.632a109 109 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a132 132 0 0 0 5.355 4.237a136 136 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848c21.142-6.58 42.646-16.637 64.815-33.213c5.316-56.288-9.08-105.09-38.056-148.36M85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2s23.236 11.804 23.015 26.2c.02 14.375-10.148 26.18-23.015 26.18m85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2c0 14.375-10.148 26.18-23.015 26.18"/>
    </svg>
  );
}

export function IntercomMark({ className }: P) {
  return (
    <svg viewBox="0 0 256 263" className={cn("size-5 shrink-0", className)} aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M221.66 144.561c0 2.342-.897 4.588-2.493 6.244c-1.597 1.656-3.763 2.586-6.021 2.586s-4.424-.93-6.021-2.586s-2.494-3.902-2.494-6.244V65.677c0-2.342.897-4.588 2.494-6.243s3.763-2.587 6.02-2.587c2.259 0 4.425.93 6.022 2.587c1.596 1.655 2.493 3.901 2.493 6.243zm-2.955 54.657c-1.126 1.168-32.792 28.533-90.846 28.533s-89.508-27.22-90.845-28.387a8.6 8.6 0 0 1-2.043-2.654a9 9 0 0 1-.533-6.637a8.8 8.8 0 0 1 1.59-2.969c1.47-1.763 3.552-2.852 5.793-3.03a8.32 8.32 0 0 1 6.17 2.082c.493.365 28.78 24.154 79.798 24.154s79.516-23.935 79.798-24.154a8.45 8.45 0 0 1 6.202-2.059c2.247.177 4.339 1.256 5.83 3.007a8.9 8.9 0 0 1 1.995 6.274c-.158 2.282-1.178 4.407-2.839 5.913zM33.988 65.678c.127-2.35 1.146-4.551 2.834-6.124s3.907-2.388 6.173-2.269a8.38 8.38 0 0 1 5.564 2.6a9 9 0 0 1 2.458 5.792v78.738c0 2.342-.897 4.588-2.494 6.244c-1.596 1.656-3.762 2.586-6.02 2.586c-2.259 0-4.424-.93-6.021-2.586s-2.494-3.902-2.494-6.244zM76.7 48.163c.128-2.35 1.146-4.551 2.834-6.124s3.908-2.388 6.174-2.268a8.38 8.38 0 0 1 5.564 2.599a9 9 0 0 1 2.458 5.793V164.92c0 2.341-.898 4.587-2.494 6.243s-3.763 2.586-6.02 2.586c-2.26 0-4.425-.93-6.022-2.586s-2.494-3.902-2.494-6.243zm42.925-4.379c0-2.342.897-4.587 2.494-6.243s3.763-2.587 6.02-2.587c2.259 0 4.425.93 6.021 2.587c1.597 1.656 2.494 3.901 2.494 6.243v126.973c0 2.342-.897 4.588-2.494 6.244c-1.596 1.656-3.762 2.586-6.02 2.586s-4.424-.93-6.021-2.586s-2.494-3.902-2.494-6.244zm42.221 4.379c0-2.342.897-4.588 2.494-6.244s3.763-2.586 6.02-2.586c2.259 0 4.425.93 6.021 2.586s2.494 3.902 2.494 6.244V164.92c0 2.341-.897 4.587-2.494 6.243c-1.596 1.656-3.762 2.586-6.02 2.586s-4.424-.93-6.021-2.586s-2.494-3.902-2.494-6.243zM223.982 0H32.018a30.8 30.8 0 0 0-12.205 2.434A31.7 31.7 0 0 0 9.44 9.533A33.1 33.1 0 0 0 2.482 20.21A34 34 0 0 0 0 32.839v197.028a34 34 0 0 0 2.482 12.628a33.1 33.1 0 0 0 6.958 10.678a31.7 31.7 0 0 0 10.373 7.098a30.8 30.8 0 0 0 12.205 2.434h191.964a30.8 30.8 0 0 0 12.188-2.427a31.7 31.7 0 0 0 10.365-7.08a33.1 33.1 0 0 0 6.963-10.652A34 34 0 0 0 256 229.94V32.84a34 34 0 0 0-2.475-12.612a33.1 33.1 0 0 0-6.94-10.67a31.75 31.75 0 0 0-10.35-7.102A30.8 30.8 0 0 0 224.053.001"/>
    </svg>
  );
}

export type BrandKey = "slack" | "teams" | "discord" | "google_chat" | "webhook" | "intercom";

/** The mark for a chat app, or a plain icon where the brand doesn't allow its logo. */
export function BrandIcon({ brand, className }: { brand: BrandKey; className?: string }) {
  switch (brand) {
    case "slack":
      return <SlackMark className={className} />;
    case "discord":
      return <DiscordMark className={className} />;
    case "intercom":
      return <IntercomMark className={cn("text-foreground", className)} />;
    case "teams":
      return <MessagesSquare className={cn("size-5 shrink-0 text-muted-foreground", className)} aria-hidden="true" />;
    case "google_chat":
      return <MessageSquareText className={cn("size-5 shrink-0 text-muted-foreground", className)} aria-hidden="true" />;
    case "webhook":
      return <Webhook className={cn("size-5 shrink-0 text-muted-foreground", className)} aria-hidden="true" />;
    default:
      return <Bell className={cn("size-5 shrink-0 text-muted-foreground", className)} aria-hidden="true" />;
  }
}
