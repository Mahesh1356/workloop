"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  DocSkeleton,
  projectViewSkeleton,
  routeFrame,
  routeSkeleton,
  SettingsPageSkeleton,
  SpaceHomeSkeleton,
} from "@/components/app/skeletons";

/**
 * Instant page switches.
 *
 * A click on a link starts a navigation, and Next.js may have to ask the server before it can
 * show the new page (on a slow connection, or when the link wasn't prefetched yet). Instead of
 * leaving the old page on screen, we switch straight away: the menu and tabs highlight the new
 * page, and the content area shows a shimmer shaped like it. The real page replaces the shimmer
 * the moment it arrives, and then shows its own shimmer while its data loads.
 *
 * Links report the start through `startNavigation` (see `@/components/app/link`). The shared
 * frame stays put: a tab switch inside a project keeps the project header, a click in the
 * Settings menu keeps that menu, a page in a docs space keeps the page tree.
 */

/** Show the placeholder only if the switch takes longer than this, so instant switches don't flash. */
const SHOW_AFTER_MS = 60;
/** Give up on a switch that never lands (e.g. the click was cancelled), and show the old page again. */
const GIVE_UP_MS = 20_000;

type Pending = { target: string; from: string };
type Ctx = { pending: Pending | null; start: (href: string) => void };

const NavPendingContext = createContext<Ctx>({ pending: null, start: () => {} });

function pathOf(href: string): string | null {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

export function NavPendingProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [pending, setPending] = useState<Pending | null>(null);
  const [seenPath, setSeenPath] = useState(pathname);
  const timers = useRef<{ show?: number; giveUp?: number }>({});

  // The switch landed (or another one did): drop the placeholder. Done during render, not in an
  // effect, so the new page never shares a frame with the old placeholder.
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (pending) setPending(null);
  }

  const clearTimers = () => {
    window.clearTimeout(timers.current.show);
    window.clearTimeout(timers.current.giveUp);
  };

  const start = useCallback((href: string) => {
    const target = pathOf(href);
    const from = window.location.pathname;
    clearTimers();
    // Same page (only the ?query changes) or a page without a placeholder: nothing to show.
    if (!target || target === from || !routeFrame(target)) {
      setPending(null);
      return;
    }
    timers.current.show = window.setTimeout(() => {
      // Landed already? Then there is nothing to cover.
      if (window.location.pathname !== from) return;
      setPending({ target, from });
    }, SHOW_AFTER_MS);
    timers.current.giveUp = window.setTimeout(() => setPending(null), GIVE_UP_MS);
  }, []);

  useEffect(() => {
    // Back and forward buttons: let the browser's own history restore the page.
    const onPop = () => {
      clearTimers();
      setPending(null);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      clearTimers();
    };
  }, []);

  const value = useMemo(() => ({ pending, start }), [pending, start]);
  return <NavPendingContext.Provider value={value}>{children}</NavPendingContext.Provider>;
}

/** Call before a programmatic `router.push(href)` so the switch shows at once. */
export function useStartNavigation() {
  return useContext(NavPendingContext).start;
}

/** The page being switched to, while the switch is under way (null once it has landed). */
export function usePendingPath(): string | null {
  const { pending } = useContext(NavPendingContext);
  const pathname = usePathname();
  // A pending switch only counts while we're still on the page it started from.
  return pending && pending.from === pathname ? pending.target : null;
}

/** The path menus and tabs should highlight: where we're going, or where we are. */
export function useNavPath(): string {
  const pathname = usePathname();
  return usePendingPath() ?? pathname;
}

type Scope = "app" | "project" | "settings" | "space";

function placeholderFor(scope: Scope, current: string, target: string): ReactNode {
  const c = routeFrame(current);
  const t = routeFrame(target);
  const inProject = (f: typeof c) => f && (f.kind === "project" || f.kind === "item") ? f.key : null;
  const sameProject = !!inProject(c) && inProject(c) === inProject(t);
  const sameSettings = c?.kind === "settings" && t?.kind === "settings";
  const sameSpace = c?.kind === "space" && t?.kind === "space" && c.spaceId === t.spaceId;

  switch (scope) {
    case "project":
      if (!sameProject || !t) return null;
      return projectViewSkeleton(t.kind === "item" ? "items" : t.kind === "project" ? t.view : "");
    case "settings":
      return sameSettings ? <SettingsPageSkeleton /> : null;
    case "space":
      return sameSpace && t?.kind === "space" ? (t.docId ? <DocSkeleton /> : <SpaceHomeSkeleton />) : null;
    case "app":
      return sameProject || sameSettings || sameSpace ? null : routeSkeleton(target);
  }
}

/**
 * The content area of a frame. While a switch to a page inside this frame is under way, it shows
 * that page's shimmer and hides (but keeps) the old page, so a cancelled switch costs nothing.
 */
export function NavOutlet({ scope, children }: { scope: Scope; children: ReactNode }) {
  const pathname = usePathname();
  const target = usePendingPath();
  const placeholder = target ? placeholderFor(scope, pathname, target) : null;
  return (
    <>
      {placeholder ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-nav-pending={target ?? ""}>
          {placeholder}
        </div>
      ) : null}
      <div className={placeholder ? "hidden" : "contents"}>{children}</div>
    </>
  );
}
