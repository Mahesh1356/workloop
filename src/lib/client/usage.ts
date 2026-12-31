"use client";

import { useEffect, useRef } from "react";
import type { ClientUsageEntry, ClientUsageEvent } from "@/lib/shared/usage-events";

/**
 * Anonymous usage statistics from the browser (WL-55): which pages people open, time in
 * the app, first page load speed, browser family. Counts wait in memory and go to our own
 * server (/api/v1/usage) once a minute or when the tab is hidden. Nothing is sent while an
 * admin has statistics off, and a failed send is simply dropped; it never shows an error.
 */

const FLUSH_MS = 60_000;
const queue = new Map<string, ClientUsageEntry>();
let enabled = false;

/** Count one event. Does nothing while statistics are off. */
export function trackUsage(event: ClientUsageEvent, detail?: string, count = 1): void {
  if (!enabled || typeof window === "undefined") return;
  const key = `${event}\u0000${detail ?? ""}`;
  const prev = queue.get(key);
  queue.set(key, { event, ...(detail ? { detail } : {}), count: Math.min((prev?.count ?? 0) + count, 500) });
}

function flush(): void {
  if (!queue.size) return;
  const events = [...queue.values()].slice(0, 100);
  queue.clear();
  void fetch("/api/v1/usage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ events }),
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => {});
}

/** Which page a path is, from the fixed list in the catalog (never the path itself, which can hold keys). */
export function pageOf(path: string): string {
  const p = path.split("?")[0]?.replace(/\/+$/, "") || "/";
  const parts = p.split("/").filter(Boolean);
  const [a, b, c, d] = parts;
  switch (a) {
    case "dashboard":
      return b === "people" ? "person_dashboard" : "dashboard";
    case "my-work":
      return "my_work";
    case "inbox":
    case "search":
    case "projects":
    case "onboarding":
    case "portal":
      return a;
    case "p": {
      if (!c) return "project_overview";
      if (c === "items" && d) return "ticket";
      const views: Record<string, string> = {
        board: "board",
        list: "list",
        timeline: "timeline",
        workload: "workload",
        backlog: "backlog",
        sprints: "sprints",
        milestones: "milestones",
        settings: "project_settings",
        integrations: "project_integrations",
      };
      return views[c] ?? "other";
    }
    case "docs":
      return !b ? "docs_home" : c ? "doc" : "doc_space";
    case "forms":
      return b ? "form" : "forms";
    case "settings": {
      const sections = [
        "about",
        "activity",
        "ai",
        "chat_apps",
        "email",
        "media",
        "notifications",
        "people",
        "privacy",
        "profile",
        "roles",
        "security",
        "teams",
        "updates",
      ];
      const s = (b ?? "").replace(/-/g, "_");
      return sections.includes(s) ? `settings_${s}` : "other";
    }
    default:
      return "other";
  }
}

const LOAD_PAGES: Record<string, ClientUsageEvent> = {
  board: "page_load_board",
  list: "page_load_list",
  timeline: "page_load_timeline",
  ticket: "page_load_ticket",
  docs_home: "page_load_docs",
  doc_space: "page_load_docs",
  doc: "page_load_docs",
  dashboard: "page_load_dashboard",
  forms: "page_load_forms",
  form: "page_load_forms",
  my_work: "page_load_my_work",
};

function loadBucket(ms: number): string {
  return ms < 1000 ? "lt_1s" : ms < 2000 ? "1_2s" : ms < 4000 ? "2_4s" : "gt_4s";
}

function environment(): [ClientUsageEvent, string][] {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "edge" : /Firefox\//.test(ua) ? "firefox" : /Chrome\//.test(ua) ? "chrome" : /Safari\//.test(ua) ? "safari" : "other";
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "ios"
    : /Android/.test(ua)
      ? "android"
      : /Mac OS X/.test(ua)
        ? "macos"
        : /Windows/.test(ua)
          ? "windows"
          : /Linux/.test(ua)
            ? "linux"
            : "other";
  const w = window.innerWidth;
  const screen = w < 640 ? "phone" : w < 1024 ? "tablet" : "desktop";
  const stored = localStorage.getItem("theme");
  const theme = stored === "light" || stored === "dark" ? stored : "system";
  const langs = ["en", "es", "pt", "fr", "de", "it", "nl", "hi", "ja", "zh", "ko", "ar", "ru"];
  const lang = (navigator.language || "").slice(0, 2).toLowerCase();
  return [
    ["env_browser", browser],
    ["env_os", os],
    ["env_screen", screen],
    ["env_theme", theme],
    ["env_language", langs.includes(lang) ? lang : "other"],
  ];
}

/**
 * Turns tracking on in the signed-in app: pages opened, 5-minute blocks of time with the
 * tab in front (per page), the first load's speed, and the browser once per session.
 */
export function useUsageTracking(pathname: string, on: boolean): void {
  const page = useRef("other");

  useEffect(() => {
    enabled = on;
    if (!on) queue.clear();
  }, [on]);

  useEffect(() => {
    page.current = pageOf(pathname);
    if (on) trackUsage("page_viewed", page.current);
  }, [on, pathname]);

  useEffect(() => {
    if (!on) return;
    if (!sessionStorage.getItem("wl-usage-env")) {
      sessionStorage.setItem("wl-usage-env", "1");
      for (const [event, detail] of environment()) trackUsage(event, detail);
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const load = LOAD_PAGES[page.current] ?? "page_load_other";
      if (nav && nav.loadEventEnd > 0) trackUsage(load, loadBucket(nav.loadEventEnd));
    }
    let minutes = 0;
    const tick = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      if (++minutes >= 5) {
        minutes = 0;
        trackUsage("active_minutes_5", page.current);
      }
    }, 60_000);
    const send = window.setInterval(flush, FLUSH_MS);
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(send);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [on]);
}
