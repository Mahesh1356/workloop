"use client";

import { announceAccount } from "@/lib/client/account-sync";
import Link from "@/components/app/link";
import { WorkspaceLogo, workspaceLogoUrl } from "@/components/brand/workloop-mark";
import { can } from "@/components/settings/roles-hooks";
import { useTheme } from "next-themes";
import {
  BookOpen, ChevronRight, ClipboardList, ListFilter, ChevronsUpDown, CircleUser, FolderKanban, Inbox, LayoutDashboard, LogOut, Monitor, Moon,
  Plus, Search, Settings, Sun, Target, ListTodo, Rows3, GanttChart, UsersRound, Kanban, Zap, Flag, Images, Lightbulb, Gauge, Star, MoreHorizontal,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarSeparator,
  SidebarHeader, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton,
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
import { hueIconColor } from "@/lib/shared/item-color";
import { isAdmin, useMe, useProjects, useSpaces } from "@/lib/client/hooks";
import { post } from "@/lib/client/api";
import { clearCache } from "@/lib/client/query";
import { useCommandMenu } from "./command-menu";
import { useNavPath } from "./nav-pending";
import { useCreateDialogs } from "./create-dialogs";
import { useCreateForm, useForms } from "@/components/forms/hooks";
import { useRouter } from "next/navigation";
import { orderByShortcuts, targetOf, useShortcuts, useToggleStar, useTrackRecent, type ShortcutKind } from "./shortcuts";
import { cn } from "@/lib/utils";

/** How many projects, doc spaces and forms the sidebar shows before "Show more". */
const SIDEBAR_LIMIT = 5;

const PROJECT_VIEWS = [
  { slug: "", label: "Overview", icon: LayoutDashboard },
  { slug: "board", label: "Board", icon: Kanban },
  { slug: "list", label: "List", icon: Rows3 },
  { slug: "timeline", label: "Timeline", icon: GanttChart },
  { slug: "workload", label: "Workload", icon: UsersRound },
  { slug: "backlog", label: "Backlog", icon: ListTodo },
  { slug: "sprints", label: "Sprints", icon: Zap, scrumOnly: true },
  { slug: "milestones", label: "Milestones", icon: Flag },
];

export function AppSidebar() {
  // Highlight the page being opened straight away, before it has loaded.
  const pathname = useNavPath();
  const { data: me } = useMe();
  const { data: projects, isLoading } = useProjects();
  const { data: spaces } = useSpaces();
  const { setOpenMobile } = useSidebar();
  const cmd = useCommandMenu();
  const create = useCreateDialogs();
  const close = () => setOpenMobile(false);
  const active = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
  const { data: shortcuts } = useShortcuts();
  useTrackRecent(targetOf(pathname, (key) => projects?.find((p) => p.key === key)?.id));
  const liveProjects = (projects ?? []).filter((p) => !p.archived_at);
  const sortedProjects = orderByShortcuts(liveProjects, "project", (p) => p.id, shortcuts);
  const sortedSpaces = orderByShortcuts(spaces ?? [], "space", (x) => x.id, shortcuts);

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="data-[state=open]:bg-sidebar-accent">
              <Link href="/my-work" onClick={close}>
                <WorkspaceLogo src={workspaceLogoUrl(me?.workspace.logo_path)} />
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
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={active("/tickets")} tooltip="All tickets">
                  <Link href="/tickets" onClick={close}><ListFilter /><span>All tickets</span></Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {can(me, "dashboard.view") ? (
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

        <SidebarSeparator className="mx-3 w-auto" />

        <SidebarGroup>
          <SidebarGroupLabel asChild>
            <Link href="/projects" onClick={close}>Projects</Link>
          </SidebarGroupLabel>
          {can(me, "projects.create") ? (
            <SidebarGroupAction title="New project" onClick={() => create.open("project")}>
              <Plus /><span className="sr-only">New project</span>
            </SidebarGroupAction>
          ) : null}
          <SidebarGroupContent>
            <SidebarMenu>
              {isLoading ? Array.from({ length: 3 }).map((_, i) => <SidebarMenuItem key={i}><SidebarMenuSkeleton showIcon /></SidebarMenuItem>) : null}
              {sortedProjects.list.slice(0, SIDEBAR_LIMIT).map((p) => {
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
                      <StarAction kind="project" id={p.id} name={p.name} starred={sortedProjects.starred.has(p.id)} className="right-7" />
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
              <ShowMore href="/projects" hidden={liveProjects.length - SIDEBAR_LIMIT} close={close} label="projects" />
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

        <SidebarSeparator className="mx-3 w-auto" />

        <SidebarGroup>
          <SidebarGroupLabel asChild>
            <Link href="/docs" onClick={close}>Docs</Link>
          </SidebarGroupLabel>
          {can(me, "spaces.create") ? (
            <SidebarGroupAction title="New space" onClick={() => create.open("space")}>
              <Plus /><span className="sr-only">New space</span>
            </SidebarGroupAction>
          ) : null}
          <SidebarGroupContent>
            <SidebarMenu>
              {sortedSpaces.list.slice(0, SIDEBAR_LIMIT).map((s) => (
                <SidebarMenuItem key={s.id}>
                  <SidebarMenuButton asChild isActive={active(`/docs/${s.id}`)} tooltip={s.name}>
                    <Link href={`/docs/${s.id}`} onClick={close}>
                      {s.icon ? <DynamicIcon name={s.icon} color={hueIconColor(s.id)} /> : <BookOpen style={{ color: hueIconColor(s.id) }} />}
                      <span className="truncate">{s.name}</span>
                    </Link>
                  </SidebarMenuButton>
                  <StarAction kind="space" id={s.id} name={s.name} starred={sortedSpaces.starred.has(s.id)} />
                </SidebarMenuItem>
              ))}
              <ShowMore href="/docs" hidden={(spaces?.length ?? 0) - SIDEBAR_LIMIT} close={close} label="spaces" />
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

        <SidebarSeparator className="mx-3 w-auto" />

        <FormsGroup active={active} close={close} />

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

/** Forms in the sidebar, like Docs: the forms you manage (latest first), and a quick "New form". */
function FormsGroup({ active, close }: { active: (href: string) => boolean; close: () => void }) {
  const { data: me } = useMe();
  const { data } = useForms();
  const router = useRouter();
  const create = useCreateForm();
  const { data: shortcuts } = useShortcuts();
  const all = (data?.managed ?? []).filter((f) => !f.deleted_at);
  const sorted = orderByShortcuts(all, "form", (f) => f.id, shortcuts);
  const forms = sorted.list.slice(0, SIDEBAR_LIMIT);
  return (
    <SidebarGroup>
      <SidebarGroupLabel asChild>
        <Link href="/forms" onClick={close}>Forms</Link>
      </SidebarGroupLabel>
      {can(me, "forms.create") ? (
        <SidebarGroupAction title="New form" onClick={() => create.mutate(undefined, { onSuccess: (f) => { close(); router.push(`/forms/${f.id}`); } })}>
          <Plus /><span className="sr-only">New form</span>
        </SidebarGroupAction>
      ) : null}
      <SidebarGroupContent>
        <SidebarMenu>
          {forms.map((f) => (
            <SidebarMenuItem key={f.id}>
              <SidebarMenuButton asChild isActive={active(`/forms/${f.id}`)} tooltip={f.title}>
                <Link href={`/forms/${f.id}`} onClick={close}>
                  <ClipboardList style={{ color: hueIconColor(f.id) }} />
                  <span className="truncate">{f.title}</span>
                </Link>
              </SidebarMenuButton>
              {f.response_count ? <SidebarMenuBadge className={cn("text-muted-foreground tabular-nums md:group-hover/menu-item:opacity-0", sorted.starred.has(f.id) && "hidden")}>{f.response_count}</SidebarMenuBadge> : null}
              <StarAction kind="form" id={f.id} name={f.title} starred={sorted.starred.has(f.id)} />
            </SidebarMenuItem>
          ))}
          <ShowMore href="/forms" hidden={all.length - SIDEBAR_LIMIT} close={close} label="forms" />
          {data && forms.length === 0 ? (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={active("/forms")} className="text-muted-foreground" tooltip="Forms">
                <Link href="/forms" onClick={close}><ClipboardList /><span>{(data.shared.length ? "Forms shared with you" : "No forms yet")}</span></Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/** Star or unstar from the sidebar: shown on hover, and always when starred. */
function StarAction({ kind, id, name, starred, className }: { kind: ShortcutKind; id: string; name: string; starred: boolean; className?: string }) {
  const toggle = useToggleStar();
  return (
    <SidebarMenuAction
      showOnHover={!starred}
      className={cn(starred && "text-star hover:text-star", className)}
      aria-label={starred ? `Unstar ${name}` : `Star ${name}`}
      title={starred ? "Unstar" : "Star to keep it at the top"}
      aria-pressed={starred}
      onClick={() => toggle.mutate({ kind, id, starred: !starred })}
    >
      <Star className={cn(starred && "fill-current")} />
    </SidebarMenuAction>
  );
}

/** "Show N more" under a list cut at SIDEBAR_LIMIT; opens the full page. */
function ShowMore({ href, hidden, label, close }: { href: string; hidden: number; label: string; close: () => void }) {
  if (hidden <= 0) return null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild className="text-muted-foreground" tooltip={`All ${label}`}>
        <Link href={href} onClick={close}><MoreHorizontal /><span>Show {hidden} more</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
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
      announceAccount("signed-out");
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
        <DropdownMenuLabel className="text-sm font-normal text-foreground">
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

export { WorkloopMark } from "@/components/brand/workloop-mark";
