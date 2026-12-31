"use client";

import { announceAccount, useAccountSync } from "@/lib/client/account-sync";
import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { LayoutGrid, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/common/user-avatar";
import { WorkspaceLogo, workspaceLogoUrl } from "@/components/brand/workloop-mark";
import { ApiClientError, post } from "@/lib/client/api";
import { clearCache } from "@/lib/client/query";
import { useMe } from "@/lib/client/hooks";
import { needsRecoveryCodes, RecoveryCodesGate } from "@/components/auth/recovery-codes-gate";
import { usePortalList } from "./hooks";

/** Minimal signed-in frame for the client portal: no sidebar, just the workspace and the person. */
export function PortalShell({ children }: { children: ReactNode }) {
  const me = useMe();
  useAccountSync(me.data?.user.user_id);
  const router = useRouter();
  const pathname = usePathname();
  const list = usePortalList();
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    const err = me.error;
    if (err instanceof ApiClientError) {
      const next = encodeURIComponent(pathname);
      if (err.code === "mfa_required") router.replace(`/sign-in/two-step?next=${next}`);
      else if (err.status === 401) router.replace(`/sign-in?next=${next}`);
    }
  }, [me.error, pathname, router]);

  if (!me.data) {
    return (
      <div className="flex min-h-svh items-center justify-center text-muted-foreground">
        {me.error && !(me.error instanceof ApiClientError && me.error.status === 401) ? <p className="text-sm">{me.error.message}</p> : <Spinner />}
      </div>
    );
  }

  // Saving recovery codes is required (WL-74); only checked against a fresh answer from the server.
  if (me.isFetchedAfterMount && needsRecoveryCodes(me.data)) return <RecoveryCodesGate />;

  const signOut = async () => {
    try {
      await post("/auth/sign-out");
    } finally {
      await clearCache().catch(() => {});
      announceAccount("signed-out");
      // Full reload on purpose: drops every cached query of the signed-out person.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/sign-in";
    }
  };

  return (
    <div className="flex min-h-svh flex-col bg-muted/30">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4 md:px-6">
          <Link href="/portal" className="flex min-w-0 items-center gap-2.5">
            <WorkspaceLogo src={workspaceLogoUrl(me.data.workspace.logo_path)} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">{me.data.workspace.name}</span>
              <span className="block text-xs leading-tight text-muted-foreground">Client portal</span>
            </span>
          </Link>
          <div className="ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account">
                <UserAvatar user={me.data.user} size="md" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="text-sm font-medium">{me.data.user.display_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{me.data.user.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {list.data && !list.data.portal_only ? (
                  <DropdownMenuItem asChild><Link href="/my-work"><LayoutGrid /> Open the full app</Link></DropdownMenuItem>
                ) : null}
                <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                  <DropdownMenuRadioItem value="light"><Sun /> Light</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark"><Moon /> Dark</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="system"><Monitor /> System</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={signOut}><LogOut /> Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-6 md:py-8">{children}</main>
      <footer className="py-6 text-center text-xs text-muted-foreground">Read-only view · Powered by Workloop</footer>
    </div>
  );
}
