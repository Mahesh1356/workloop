"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  BookOpen, ChevronRight, ChevronsUpDown, CircleUser, FolderKanban, Inbox, LayoutDashboard, LogOut, Monitor, Moon,
  Plus, Search, Settings, Sun, Target, ListTodo, Rows3, Kanban, Zap, Flag, Images, Lightbulb, Gauge,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { UserAvatar } from "@/components/common/user-avatar";
import { DynamicIcon, ProjectIcon } from "@/components/common/item-meta";
import { isAdmin, useMe, useProjects, useSpaces } from "@/lib/client/hooks";
import { post } from "@/lib/client/api";
import { clearCache } from "@/lib/client/query";
import { useCommandMenu } from "./command-menu";
import { useCreateDialogs } from "./create-dialogs";

const PROJECT_VIEWS = [
  { slug: "", label: "Overview", icon: LayoutDashboard },
  { slug: "board", label: "Board", icon: Kanban },
  { slug: "list", label: "List", icon: Rows3 },
  { slug: "backlog", label: "Backlog", icon: ListTodo },
  { slug: "sprints", label: "Sprints", icon: Zap, scrumOnly: true },
  { slug: "milestones", label: "Milestones", icon: Flag },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { data: me } = useMe();
  const { data: projects, isLoading } = useProjects();
  const { data: spaces } = useSpaces();
  const { setOpenMobile } = useSidebar();
  const cmd = useCommandMenu();
  const create = useCreateDialogs();
  const close = () => setOpenMobile(false);
  const active = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="data-[state=open]:bg-sidebar-accent">
              <Link href="/my-work" onClick={close}>
                <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <WorkloopMark className="size-4" />
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-semibold">{me?.workspace.name ?? "Workloop"}</span>
                  <span className="truncate text-xs text-muted-foreground">Workspace</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={() => cmd.setOpen(true)} tooltip="Search" className="text-muted-foreground">
              <Search />
              <span>Search</span>
              <Kbd className="ml-auto group-data-[collapsible=icon]:hidden">⌘K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={active("/my-work")} tooltip="My work">
                  <Link href="/my-work" onClick={close}><Target /><span>My work</span></Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {me && me.user.workspace_role !== "guest" ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={active("/dashboard")} tooltip="Dashboard">
                    <Link href="/dashboard" onClick={close}><Gauge /><span>Dashboard</span></Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={active("/inbox")} tooltip="Inbox">
                  <Link href="/inbox" onClick={close}><Inbox /><span>Inbox</span></Link>
                </SidebarMenuButton>
                {me?.unreadNotifications ? <SidebarMenuBadge className="bg-primary/10 text-primary">{me.unreadNotifications > 99 ? "99+" : me.unreadNotifications}</SidebarMenuBadge> : null}
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel asChild>
            <Link href="/projects" onClick={close}>Projects</Link>
          </SidebarGroupLabel>
          {me && me.user.workspace_role !== "guest" ? (
            <SidebarGroupAction title="New project" onClick={() => create.open("project")}>
              <Plus /><span className="sr-only">New project</span>
            </SidebarGroupAction>
          ) : null}
          <SidebarGroupContent>
            <SidebarMenu>
              {isLoading ? Array.from({ length: 3 }).map((_, i) => <SidebarMenuItem key={i}><SidebarMenuSkeleton showIcon /></SidebarMenuItem>) : null}
              {(projects ?? []).filter((p) => !p.archived_at).map((p) => {
                const base = `/p/${p.key}`;
                const open = pathname === base || pathname.startsWith(base + "/");
                return (
                  <Collapsible key={p.id} asChild defaultOpen={open} className="group/collapsible">
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton tooltip={p.name} isActive={open && pathname === base}>
                          <ProjectIcon project={p} />
                          <span className="truncate">{p.name}</span>
                          <ChevronRight className="ml-auto transition-[transform,opacity] duration-200 group-data-[state=open]/collapsible:rotate-90 md:opacity-0 md:group-hover/menu-item:opacity-100 md:group-data-[state=open]/collapsible:opacity-100" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {PROJECT_VIEWS.filter((v) => !(v.scrumOnly && p.method === "kanban")).map((v) => {
                            const href = v.slug ? `${base}/${v.slug}` : base;
                            return (
                              <SidebarMenuSubItem key={v.slug}>
                                <SidebarMenuSubButton asChild isActive={pathname === href}>
                                  <Link href={href} onClick={close}><v.icon /><span>{v.label}</span></Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            );
                          })}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                );
              })}
              {projects && projects.length === 0 ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className="text-muted-foreground">
                    <Link href="/projects" onClick={close}><FolderKanban /><span>No projects yet</span></Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel asChild>
            <Link href="/docs" onClick={close}>Docs</Link>
          </SidebarGroupLabel>
          {me && me.user.workspace_role !== "guest" ? (
            <SidebarGroupAction title="New space" onClick={() => create.open("space")}>
              <Plus /><span className="sr-only">New space</span>
            </SidebarGroupAction>
          ) : null}
          <SidebarGroupContent>
            <SidebarMenu>
              {(spaces ?? []).map((s) => (
                <SidebarMenuItem key={s.id}>
                  <SidebarMenuButton asChild isActive={active(`/docs/${s.id}`)} tooltip={s.name}>
                    <Link href={`/docs/${s.id}`} onClick={close}>
                      {s.icon ? <DynamicIcon name={s.icon} /> : <BookOpen />}
                      <span className="truncate">{s.name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              {spaces && spaces.length === 0 ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className="text-muted-foreground">
                    <Link href="/docs" onClick={close}><BookOpen /><span>No spaces yet</span></Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {isAdmin(me) ? (
          <SidebarGroup className="mt-auto">
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={active("/settings/media")} tooltip="Media library">
                    <Link href="/settings/media" onClick={close}><Images /><span>Media library</span></Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={active("/settings")} tooltip="Settings">
              <Link href="/settings" onClick={close}><Settings /><span>Settings</span></Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <UserMenu />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const { theme, setTheme } = useTheme();
  const { isMobile } = useSidebar();
  const signOut = async () => {
    try {
      await post("/auth/sign-out");
    } finally {
      await clearCache().catch(() => {});
      window.location.href = "/sign-in";
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
          <UserAvatar user={me?.user} size="md" className="rounded-lg" />
          <span className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">{me?.user.display_name ?? "…"}</span>
            <span className="truncate text-xs text-muted-foreground">{me?.user.email}</span>
          </span>
          <ChevronsUpDown className="ml-auto size-4" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={isMobile ? "bottom" : "right"} align="end" className="min-w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium">{me?.user.display_name}</div>
          <div className="text-xs text-muted-foreground capitalize">{me?.user.workspace_role}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings/profile"><CircleUser /> Profile and security</Link>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {theme === "dark" ? <Moon /> : theme === "light" ? <Sun /> : <Monitor />} Theme
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="light"><Sun /> Light</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark"><Moon /> Dark</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system"><Monitor /> System</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onSelect={() => window.dispatchEvent(new CustomEvent("workloop:shortcuts"))}>
          <span className="w-4 text-center text-xs">?</span> Keyboard shortcuts
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => window.dispatchEvent(new CustomEvent("workloop:suggest"))}>
          <Lightbulb /> Suggest a feature
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut} variant="destructive">
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WorkloopMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <path d="M6 13a6 6 0 1 0 6-6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="7" r="1.8" fill="currentColor" />
    </svg>
  );
}
