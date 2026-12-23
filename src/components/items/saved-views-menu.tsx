"use client";

import { useState } from "react";
import { Bookmark, ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { useSavedViewMutations, useSavedViews } from "./hooks";
import type { SavedView } from "./types";

/**
 * Saved views (filters, grouping and columns) shared by the List and Timeline views.
 * A view saved in one can be applied in the other; each view keeps what it understands.
 */
export function SavedViewsMenu({
  projectKey,
  viewId,
  payload,
  onApply,
}: {
  projectKey: string;
  viewId: string | null | undefined;
  payload: { filters: Record<string, unknown>; columns: unknown[]; view_type?: SavedView["view_type"] };
  onApply: (view: SavedView | null) => void;
}) {
  const { data: views } = useSavedViews(projectKey);
  const { data: me } = useMe();
  const m = useSavedViewMutations(projectKey);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const current = views?.find((v) => v.id === viewId);
  const mine = (v: SavedView) => v.owner_id === me?.user.user_id;
  const apply = (v: SavedView) => onApply(v);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 max-w-48" aria-busy={m.update.isPending || m.remove.isPending || undefined}>
            {m.update.isPending || m.remove.isPending ? <ButtonSpinner /> : <Bookmark className={cn(current && "fill-primary/20 text-primary")} />}
            <span className="truncate">{current?.name ?? "Views"}</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Saved views</DropdownMenuLabel>
          {views?.length ? (
            views.map((v) => (
              <DropdownMenuItem key={v.id} onSelect={() => apply(v)} className="gap-2">
                <Bookmark className={cn(v.id === viewId && "text-primary")} />
                <span className="truncate">{v.name}</span>
                <span className="ml-auto text-[10px] text-muted-foreground uppercase">{v.shared ? "Shared" : "Personal"}</span>
              </DropdownMenuItem>
            ))
          ) : (
            <div className="px-2 py-1.5 text-sm text-muted-foreground">No saved views yet</div>
          )}
          <DropdownMenuSeparator />
          {current && mine(current) ? (
            <DropdownMenuItem
              onSelect={() => {
                const t = startActionToast("Updating view…");
                m.update.mutate({ id: current.id, version: current.version, ...payload }, { onSuccess: () => t.success("View updated"), onError: () => t.dismiss() });
              }}
            >
              Update “{current.name}”
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() => {
              setName("");
              setShared(false);
              setSaving(true);
            }}
          >
            <Plus /> Save current view…
          </DropdownMenuItem>
          {current ? <DropdownMenuItem onSelect={() => onApply(null)}>Stop using this view</DropdownMenuItem> : null}
          {current && mine(current) ? (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                const t = startActionToast("Deleting view…");
                m.remove.mutate(current.id, { onSuccess: () => (onApply(null), t.success("View deleted")), onError: () => t.dismiss() });
              }}
            >
              <Trash2 /> Delete view
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={saving} onOpenChange={setSaving}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Save view</DialogTitle>
            <DialogDescription>Keeps the current filters, grouping and columns.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              m.create.mutate(
                { name: name.trim(), shared, ...payload },
                {
                  onSuccess: (r) => {
                    setSaving(false);
                    onApply(r.view);
                    toast.success("View saved");
                  },
                },
              );
            }}
          >
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My open bugs" maxLength={80} />
            <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
              <span>
                Share with the project
                <span className="block text-xs text-muted-foreground">Everyone in the project can use it; only you can change it.</span>
              </span>
              <Switch checked={shared} onCheckedChange={setShared} />
            </label>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setSaving(false)}>
                Cancel
              </Button>
              <PendingButton type="submit" disabled={!name.trim()} pending={m.create.isPending}>
                Save view
              </PendingButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
