"use client";

import { usePageTitle } from "@/components/app/shell/page-title";
import { useProject } from "@/components/projects/hooks";
import { useEffect } from "react";
import { OctagonAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ItemDetailSkeleton } from "@/components/app/skeletons";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ApiClientError } from "@/lib/client/api";
import { useItem, useProjectMeta, useUpdateItem, usePendingItem } from "../hooks";
import { DocsSection, LinksSection, SubtasksSection } from "../relations";
import { FileAttachments } from "@/components/files/file-attachments";
import { FromFormBlock } from "@/components/forms/form-source";
import { IntercomSection } from "@/components/integrations/intercom-section";
import type { ItemDetail, ItemPatch, ProjectMeta } from "../types";
import { fxRef } from "@/components/feedback/celebrate";
import { DetailHeader, TitleEditor, TrashBanner } from "./header";
import { DescriptionEditor, PropertiesPanel } from "./panels";
import { ItemApprovals } from "@/components/automations/item-automations";
import { Timeline } from "./timeline";
import { trackUsage } from "@/lib/client/usage";

export type Props = {
  projectKey: string;
  number: number;
  mode: "sheet" | "page";
  onClose?: () => void;
  /** Open another ticket (sheet navigation). */
  onOpen: (key: string, number: number) => void;
  /** Called by the "Attach" button; wire to the upload helper when it exists. */
  onAttach?: () => void;
};

/** Ticket detail used by both the side sheet and the full page. */
export function ItemDetailView({ projectKey, number, mode, onClose, onOpen, onAttach }: Props) {
  const q = useItem(projectKey, number);
  const meta = useProjectMeta(projectKey);
  const detail = q.data;
  const projectName = useProject(projectKey).data?.project?.name;
  // WL-48: the tab names the ticket while it's open, as a page or in the side panel.
  usePageTitle(detail ? [`${detail.item.key} ${detail.item.title}`, projectName] : null);

  if (q.isLoading || (!detail && !q.error))
    return (
      <ItemDetailSkeleton
        mode={mode}
        closeButton={
          onClose ? (
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
              <X />
            </Button>
          ) : null
        }
      />
    );
  if (!detail) {
    const nf = q.error instanceof ApiClientError && (q.error.status === 404 || q.error.status === 403);
    return (
      <div className="flex h-full flex-col">
        {onClose ? (
          <div className="flex justify-end p-2">
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
              <X />
            </Button>
          </div>
        ) : null}
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <OctagonAlert />
            </EmptyMedia>
            <EmptyTitle>{nf ? "Ticket not found" : "Couldn't load this ticket"}</EmptyTitle>
            <EmptyDescription>{nf ? `${projectKey}-${number} doesn't exist, or you don't have access to it.` : (q.error as Error)?.message}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }
  return <Loaded detail={detail} meta={meta.data} mode={mode} onClose={onClose} onOpen={onOpen} onAttach={onAttach} />;
}

export function Loaded({ detail, meta, mode, onClose, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined } & Omit<Props, "projectKey" | "number">) {
  const { item } = detail;
  // Usage statistics (WL-55): one count per ticket opened, as a page or in the side panel.
  useEffect(() => trackUsage("ticket_opened"), [item.id]);
  const role = meta?.project.my_role ?? detail.project.my_role;
  const canEdit = (role === "admin" || role === "member") && !item.deleted_at;
  const update = useUpdateItem();
  const set = (patch: ItemPatch) => update.mutate({ item, patch });
  const pendingFields = usePendingItem(item.id);

  const props = <PropertiesPanel detail={detail} meta={meta} canEdit={canEdit} set={set} onOpen={onOpen} />;

  return (
    <div className="flex h-full min-h-0 flex-col @container">
      <DetailHeader detail={detail} meta={meta} mode={mode} onClose={onClose} onOpen={onOpen} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {item.deleted_at ? <TrashBanner detail={detail} canRestore={role === "admin"} /> : null}
        <div className="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5 px-4 py-5 @lg:px-6 @3xl:px-8">
            <div ref={fxRef(item.id)} className="rounded-md">
              <TitleEditor value={item.title} disabled={!canEdit} onSave={(title) => set({ title })} pending={pendingFields.has("title")} />
            </div>
            <DescriptionEditor
              key={item.id}
              detail={detail}
              disabled={!canEdit}
              onSave={(description) => update.mutateAsync({ item, patch: { description }, errorLabel: "Couldn't save your description edits" })}
              onOpen={onOpen}
            />
            <div className="@3xl:hidden">
              <div className="rounded-xl border bg-muted/20 p-2">{props}</div>
            </div>
            <ItemApprovals itemId={item.id} />
            <FromFormBlock itemId={item.id} formId={item.form_id} />
            <LinksSection detail={detail} canEdit={canEdit} onOpen={onOpen} />
            <FileAttachments target={{ workItemId: item.id }} canEdit={canEdit} />
            <SubtasksSection detail={detail} meta={meta} canEdit={canEdit} onOpen={onOpen} />
            <DocsSection docs={detail.docs} />
            <IntercomSection itemId={item.id} canEdit={canEdit} />
            <Timeline detail={detail} meta={meta} canModerate={role === "admin"} canComment={!!role && !item.deleted_at} onOpen={onOpen} />
          </div>
          <aside className="hidden border-l bg-muted/15 @3xl:block">
            <div className="sticky top-0 p-3">{props}</div>
          </aside>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ header */
