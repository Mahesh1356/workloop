"use client";

import { useAccountSync } from "@/lib/client/account-sync";
import { needsRecoveryCodes, RecoveryCodesGate } from "@/components/auth/recovery-codes-gate";
import { Fragment, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "@/components/app/link";
import { Plus, WifiOff } from "lucide-react";
import { PageTitleProvider } from "./page-title";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/client/hooks";
import { ApiClientError } from "@/lib/client/api";
import { useOnline } from "@/lib/client/use-online";
import { useUsageTracking } from "@/lib/client/usage";
import { AppSidebar, WorkloopMark } from "./app-sidebar";
import { CommandMenuProvider } from "./command-menu";
import { CreateDialogsProvider, useCreateDialogs } from "./create-dialogs";
import { TopbarProvider, useTopbar } from "./topbar-context";
import { UpdateBanner } from "@/components/settings/update-banner";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { ItemSheetProvider } from "@/components/items/item-sheet";
import { NotificationsLive } from "@/components/notifications/live";
import { NotificationsBell } from "@/components/notifications/bell";
import { ThemeToggle } from "./theme-toggle";
import { InboxPanel } from "@/components/notifications/inbox-panel";
import { AppFrameSkeleton } from "@/components/app/skeletons";
import { NavOutlet, NavPendingProvider, usePendingPath } from "./nav-pending";
import { AskAiButton } from "@/components/ai/ask-ai";
import { ActivityBar } from "./activity-bar";

/**
 * Loading frame for the first load (also the static fallback the server sends): the menu, top bar
 * and page as shimmering placeholders. With a message (the app couldn't load), the logo and the message.
 */
export function AppShellLoading({ message }: { message?: string | null }) {
  if (!message) return <AppFrameSkeleton />;
  return (
    <div className="flex min-h-svh items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <WorkloopMark className="size-7" />
        </span>
        {/* No spinner next to the mark: the ring would read as a second loader. */}
        <p className="text-sm" role="alert">{message}</p>
      </div>
    </div>
  );
}

/** Signed-in layout: auth gate, sidebar, top bar, global dialogs. Rendered in the browser. */
const noopSubscribe = () => () => {};
/** False while hydrating (matches the server), true from the next render on. */
function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const hydrated = useHydrated();
  useAccountSync(me.data?.user.user_id);
  // Anonymous usage statistics (WL-55): off when an admin turned them off.
  useUsageTracking(pathname, me.data?.workspace?.usage_stats_enabled === true);

  // The main panel scrolls by itself (not the window), so start each page at the top.
  useEffect(() => {
    document.querySelector("[data-scroll-root]")?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    const err = me.error;
    if (err instanceof ApiClientError) {
      const next = encodeURIComponent(pathname);
      if (err.code === "setup_required") router.replace("/setup");
      else if (err.code === "mfa_required") router.replace(`/sign-in/two-step?next=${next}`);
      else if (err.status === 401) router.replace(`/sign-in?next=${next}`);
    }
  }, [me.error, pathname, router]);

  useEffect(() => {
    const onAuth = (e: Event) => {
      const code = (e as CustomEvent).detail;
      const next = encodeURIComponent(window.location.pathname);
      router.replace(code === "mfa_required" ? `/sign-in/two-step?next=${next}` : `/sign-in?next=${next}`);
    };
    window.addEventListener("workloop:auth", onAuth);
    return () => window.removeEventListener("workloop:auth", onAuth);
  }, [router]);

  useEffect(() => {
    // Clients who can only see portal projects get the simple portal instead of the full app.
    if (me.data?.user.workspace_role !== "guest") return;
    let cancelled = false;
    fetch("/api/v1/portal", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (!cancelled && p?.portal_only) router.replace("/portal");
      })
      .catch(() => {}); // portal-only check is best-effort; on failure the full app shell stays, which still works
    return () => {
      cancelled = true;
    };
  }, [me.data?.user.workspace_role, router]);

  useEffect(() => {
    if (me.data && me.isFetchedAfterMount && me.data.workspace && !me.data.workspace.onboarded && (me.data.user.workspace_role === "owner" || me.data.user.workspace_role === "admin") && pathname !== "/onboarding") {
      router.replace("/onboarding");
    }
  }, [me.data, me.isFetchedAfterMount, pathname, router]);

  // The server always sends the loading frame. The saved session can be restored from the
  // browser before React hydrates, so wait one render before showing the app (WL-38: React
  // otherwise throws the server HTML away with error #418).
  if (!me.data || !hydrated) {
    const msg = me.error && !(me.error instanceof ApiClientError && me.error.status === 401) ? me.error.message : null;
    return <AppShellLoading message={msg} />;
  }
  // Saving recovery codes is required (WL-74); only checked against a fresh answer from the server.
  if (me.isFetchedAfterMount && needsRecoveryCodes(me.data)) return <RecoveryCodesGate />;

  return (
    <TopbarProvider>
      <TabTitle workspace={me.data.workspace?.name ?? "Workloop"}>
      <NavPendingProvider>
      <CreateDialogsProvider>
        <CommandMenuProvider>
          <ItemSheetProvider>
          <NotificationsLive>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="h-svh min-w-0 overflow-x-clip overflow-y-auto overscroll-contain md:h-[calc(100svh-1.25rem)]" data-scroll-root>
              <Topbar />
              <UpdateBanner />
              <div className="flex min-h-0 flex-1 flex-col">
                <NavOutlet scope="app">{children}</NavOutlet>
              </div>
            </SidebarInset>
            <AskAiButton />
            <ActivityBar />
          </SidebarProvider>
          </NotificationsLive>
          </ItemSheetProvider>
          <ShortcutsDialog />
        </CommandMenuProvider>
      </CreateDialogsProvider>
      </NavPendingProvider>
      </TabTitle>
    </TopbarProvider>
  );
}

/** The browser tab title from the page's breadcrumb (WL-48). */
function TabTitle({ workspace, children }: { workspace: string; children: ReactNode }) {
  const { crumbs } = useTopbar();
  return <PageTitleProvider crumbs={crumbs} workspace={workspace}>{children}</PageTitleProvider>;
}

function Topbar() {
  const { crumbs, actions } = useTopbar();
  // While a click is switching pages, the old page's name would be wrong: shimmer it instead.
  const switching = !!usePendingPath();
  const online = useOnline();
  const create = useCreateDialogs();
  const { data: me } = useMe();
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/60 md:px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap gap-1 text-ui sm:gap-1.5">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            // Phones show the parent and the current page; wider screens show the whole trail.
            const onPhone = i >= crumbs.length - 2;
            return (
              <Fragment key={i}>
                {i > 0 ? <BreadcrumbSeparator className={last ? undefined : "hidden md:block"} /> : null}
                <BreadcrumbItem className={cn("min-w-0", !onPhone && "hidden md:inline-flex", !last && "max-w-[40%] shrink md:max-w-none")}>
                  {c.href && !last ? (
                    <BreadcrumbLink asChild><Link href={c.href} className="truncate">{c.label}</Link></BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage className="truncate font-medium">
                      {switching ? <><span className="skeleton inline-block h-3.5 w-20 rounded align-middle" aria-hidden="true" /><span className="sr-only">Loading</span></> : c.label}
                    </BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
      {!online ? (
        <Badge variant="warning" className="gap-1">
          <WifiOff className="size-3" /> <span className="hidden sm:inline">Offline</span>
        </Badge>
      ) : null}
      {actions}
      <ThemeToggle />
      <NotificationsBell />
      <InboxPanel />
      {me?.user.workspace_role !== "guest" ? (
        <Button size="sm" className="h-8 gap-1.5" aria-label="New ticket" onClick={() => {
          const m = window.location.pathname.match(/^\/p\/([A-Z0-9]+)/);
          create.open("item", m ? { projectKey: m[1] } : undefined);
        }}>
          <Plus className="size-4" /> <span className="hidden sm:inline">New ticket</span>
        </Button>
      ) : null}
    </header>
  );
}
