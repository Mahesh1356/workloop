"use client";

import { siteOrigin } from "@/lib/client/site-url";
import { useEffect, useRef, useState } from "react";
import Link from "@/components/app/link";
import { ChevronRight, Copy, Eye, EyeOff, Link as LinkIcon, Maximize2, MoreHorizontal, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProjectIcon } from "@/components/common/item-meta";
import { cn } from "@/lib/utils";
import { useRestoreItem, useTrashItem, useWatch } from "../hooks";
import { FormBadge } from "@/components/forms/form-source";
import { RunAutomationMenu } from "@/components/automations/item-automations";
import type { ItemDetail, ProjectMeta } from "../types";
import type { Props } from "./main";

export function DetailHeader({ detail, meta, mode, onClose, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined; mode: "sheet" | "page"; onClose?: () => void; onOpen: Props["onOpen"] }) {
  const { item, parent, project } = detail;
  const watch = useWatch(item.project_key, item.number, item.id);
  const trash = useTrashItem();
  const url = `${siteOrigin()}/p/${item.project_key}/items/${item.number}`;
  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${what} copied`),
      () => toast.error("Couldn't copy"),
    );
  };
  const role = meta?.project.my_role ?? project.my_role;
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b px-3 @lg:px-4">
      <nav className="flex min-w-0 flex-1 items-center gap-1 text-ui text-muted-foreground">
        <Link href={`/p/${project.key}`} className="flex shrink-0 items-center gap-1.5 rounded px-1 py-0.5 hover:bg-accent hover:text-foreground">
          <ProjectIcon project={project} className="size-4 text-[8px]" />
          <span className="hidden @md:inline">{project.name}</span>
        </Link>
        <ChevronRight className="size-3.5 shrink-0 opacity-50" />
        {parent ? (
          <>
            <button type="button" onClick={() => onOpen(item.project_key, parent.number)} className="hidden max-w-40 truncate rounded px-1 py-0.5 hover:bg-accent hover:text-foreground @md:inline">
              {parent.key}
            </button>
            <ChevronRight className="hidden size-3.5 shrink-0 opacity-50 @md:block" />
          </>
        ) : null}
        <button type="button" className="shrink-0 rounded px-1 py-0.5 font-medium text-foreground tabular-nums hover:bg-accent" onClick={() => copy(item.key, "Key")} title="Copy key">
          {item.key}
        </button>
        {item.form_id ? <FormBadge className="ml-1" /> : null}
      </nav>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" onClick={() => copy(url, "Link")} aria-label="Copy link">
            <LinkIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy link</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <PendingButton variant="ghost" size="icon-sm" pending={watch.isPending} onClick={() => watch.mutate(!detail.watching)} aria-label={detail.watching ? "Stop watching" : "Watch"} aria-pressed={detail.watching}>
            {detail.watching ? <Eye className="text-success" /> : <EyeOff />}
          </PendingButton>
        </TooltipTrigger>
        <TooltipContent>{detail.watching ? "Watching: you get updates" : "Watch for updates"}</TooltipContent>
      </Tooltip>
      {mode === "sheet" ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href={`/p/${item.project_key}/items/${item.number}`} aria-label="Open full page">
                <Maximize2 />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Open full page</TooltipContent>
        </Tooltip>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={() => copy(item.key, "Key")}>
            <Copy /> Copy key
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(`${item.key} ${item.title}`, "Key and title")}>
            <Copy /> Copy key and title
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(url, "Link")}>
            <LinkIcon /> Copy link
          </DropdownMenuItem>
          <RunAutomationMenu itemId={item.id} canEdit={(role === "admin" || role === "member") && !item.deleted_at} />
          {(role === "admin" || role === "member") && !item.deleted_at ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  const t = startActionToast("Moving to Trash…");
                  trash.mutate(
                    { id: item.id, projectKey: item.project_key },
                    {
                      onSuccess: () => {
                        t.success(`${item.key} moved to Trash`);
                        onClose?.();
                      },
                      onError: (e) => t.error(e, "Couldn't move to Trash"),
                    },
                  );
                }}
              >
                <Trash2 /> Move to Trash
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {onClose ? (
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
          <X />
        </Button>
      ) : null}
    </div>
  );
}

export function TrashBanner({ detail, canRestore }: { detail: ItemDetail; canRestore: boolean }) {
  const restore = useRestoreItem();
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-sm text-destructive @lg:px-6">
      <Trash2 className="size-4" />
      <span className="flex-1">This ticket is in Trash. It will be deleted for good 30 days after it was trashed.</span>
      {canRestore ? (
        <PendingButton
          size="xs"
          variant="outline"
          pending={restore.isPending}
          onClick={() => {
            const t = startActionToast("Restoring…");
            restore.mutate(
              { id: detail.item.id, projectKey: detail.item.project_key },
              { onSuccess: () => t.success(`${detail.item.key} restored`), onError: (e) => t.error(e, "Couldn't restore") },
            );
          }}
        >
          <Undo2 /> Restore
        </PendingButton>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ title and description */

export function TitleEditor({ value, disabled, onSave, pending }: { value: string; disabled: boolean; onSave: (t: string) => void; pending?: boolean }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const shown = editing ? draft : value;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [shown]);
  const commit = () => {
    setEditing(false);
    const t = draft.trim();
    if (t && t !== value) onSave(t);
    else setDraft(value);
  };
  return (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      readOnly={disabled}
      maxLength={500}
      aria-label="Title"
      onFocus={() => {
        setDraft(value);
        setEditing(true);
      }}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        }
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
      {...pendingProps(pending)}
      className={cn(
        "-mx-1.5 block w-[calc(100%+0.75rem)] resize-none overflow-hidden rounded-md border-0 bg-transparent px-1.5 py-1 text-xl font-semibold tracking-tight outline-none hover:bg-accent/40 focus:bg-accent/40 @lg:text-2xl",
        pendingClass(pending),
      )}
    />
  );
}

