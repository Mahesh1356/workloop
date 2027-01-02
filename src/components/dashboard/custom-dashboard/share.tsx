"use client";

import { useState } from "react";
import { Globe, Share2, Users, LayoutGrid, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdmin, useMe, usePeople } from "@/lib/client/hooks";
import { useTeams } from "@/components/settings/hooks";
import { UserAvatar } from "@/components/common/user-avatar";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { can } from "@/components/settings/roles-hooks";
import { cn } from "@/lib/utils";
import { useSetDefaultDashboard, useShareDashboard, type Dashboard } from "../hooks";

export function ShareDashboard({ dash }: { dash: Dashboard }) {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const shared = !!dash.shares && (dash.shares.everyone || dash.shares.teams.length > 0 || dash.shares.people.length > 0);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Share2 /> {shared ? "Shared" : "Share"}
      </Button>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>Share “{dash.name}”</SheetTitle>
          <SheetDescription>
            People you share with can open it and make their own copy. Only you can change it. Each person sees only the
            numbers their role allows.
          </SheetDescription>
        </SheetHeader>
        {open ? <ShareForm key={dash.id} dash={dash} canShareWide={can(me, "dashboards.share")} admin={isAdmin(me)} myId={me?.user.user_id} onDone={() => setOpen(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}

export function ShareForm({ dash, canShareWide, admin, myId, onDone }: { dash: Dashboard; canShareWide: boolean; admin: boolean; myId?: string; onDone: () => void }) {
  const share = useShareDashboard();
  const setDefault = useSetDefaultDashboard();
  const { data: teams } = useTeams();
  const { data: people } = usePeople();
  const [everyone, setEveryone] = useState(dash.shares?.everyone ?? false);
  const [teamIds, setTeamIds] = useState<string[]>(dash.shares?.teams ?? []);
  const [peopleIds, setPeopleIds] = useState<string[]>(dash.shares?.people ?? []);
  const [q, setQ] = useState("");
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const others = (people ?? []).filter((p) => p.user_id !== myId && p.workspace_role !== "guest");
  const matches = others.filter((p) => `${p.display_name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const changed =
    everyone !== (dash.shares?.everyone ?? false) ||
    JSON.stringify([...teamIds].sort()) !== JSON.stringify([...(dash.shares?.teams ?? [])].sort()) ||
    JSON.stringify([...peopleIds].sort()) !== JSON.stringify([...(dash.shares?.people ?? [])].sort());

  return (
    <div className="flex flex-col">
      <section className="space-y-2 border-b px-5 py-4">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 size-4 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <Label htmlFor="share-everyone" className="text-sm font-medium">Everyone in the workspace</Label>
            <p className="text-xs text-muted-foreground">Everyone whose role can see the dashboard.</p>
          </div>
          <Switch id="share-everyone" checked={everyone} onCheckedChange={setEveryone} disabled={!canShareWide && !everyone} />
        </div>
        {!canShareWide ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" /> Sharing with teams or everyone needs the Share dashboards permission.</p>
        ) : null}
        {admin ? (
          <div className="flex items-start gap-3 pt-2">
            <LayoutGrid className="mt-0.5 size-4 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <Label htmlFor="share-default" className="text-sm font-medium">Default for new people</Label>
              <p className="text-xs text-muted-foreground">People opening the dashboard for the first time get a copy of this one. Needs Everyone.</p>
            </div>
            <Switch
              id="share-default"
              checked={dash.is_default}
              pending={setDefault.isPending}
              disabled={!dash.shares?.everyone || setDefault.isPending}
              onCheckedChange={(v) => setDefault.mutate(v ? dash.id : null)}
            />
          </div>
        ) : null}
      </section>

      <section className="space-y-2 border-b px-5 py-4">
        <p className="flex items-center gap-2 text-sm font-medium"><Users className="size-4 text-muted-foreground" /> Teams</p>
        {!teams ? <Skeleton className="h-16 w-full" /> : !teams.length ? <p className="text-xs text-muted-foreground">No teams yet.</p> : (
          <ul className="space-y-1">
            {teams.map((t) => (
              <li key={t.id}>
                <label className={cn("flex items-center gap-2 rounded-md px-1 py-1 text-sm", canShareWide ? "hover:bg-muted/60" : "opacity-60")}>
                  <Checkbox checked={teamIds.includes(t.id)} disabled={!canShareWide && !teamIds.includes(t.id)} onCheckedChange={() => setTeamIds((l) => toggle(l, t.id))} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="text-xs text-muted-foreground">{t.members.length} {t.members.length === 1 ? "person" : "people"}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 px-5 py-4">
        <p className="text-sm font-medium">People</p>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people…" aria-label="Search people" className="h-8" />
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {matches.map((p) => (
            <li key={p.user_id}>
              <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                <Checkbox checked={peopleIds.includes(p.user_id)} onCheckedChange={() => setPeopleIds((l) => toggle(l, p.user_id))} />
                <UserAvatar user={p} size="xs" />
                <span className="min-w-0 flex-1 truncate">{p.display_name}</span>
              </label>
            </li>
          ))}
          {!people ? <li><Skeleton className="h-24 w-full" /></li> : matches.length === 0 ? <li className="px-1 py-2 text-xs text-muted-foreground">No one found.</li> : null}
        </ul>
      </section>

      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background px-5 py-3">
        <Button variant="ghost" size="sm" onClick={onDone}>Cancel</Button>
        <Button
          size="sm"
          disabled={!changed || share.isPending}
          onClick={() => share.mutate({ id: dash.id, everyone, teams: teamIds, people: peopleIds }, { onSuccess: onDone })}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ WL-21: flow widgets */

