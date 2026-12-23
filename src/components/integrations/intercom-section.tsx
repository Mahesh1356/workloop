"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessagesSquare, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/items/relations";
import { del, get } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { relativeTime } from "@/lib/shared/dates";

type Link = { id: string; conversation_id: string; title: string | null; url: string | null; created_at: string };

/** Intercom conversations linked to this ticket. Shown only when there are some. */
export function IntercomSection({ itemId, canEdit }: { itemId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const key = ["intercom-links", itemId];
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => get<{ links: Link[] }>(`/items/${itemId}/intercom`, signal) });
  const unlink = useMutation({
    mutationFn: (id: string) => del(`/items/${itemId}/intercom/${id}`),
    onSuccess: () => {
      toast.success("Conversation unlinked");
      return qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't unlink the conversation")),
  });
  const links = q.data?.links ?? [];
  if (!links.length) return null;
  return (
    <Section title="Intercom" count={links.length}>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {links.map((l) => (
          <li key={l.id} className="flex items-center gap-2.5 px-3 py-2 text-[13px]" aria-busy={unlink.isPending && unlink.variables === l.id ? true : undefined}>
            <MessagesSquare className="size-4 shrink-0 text-muted-foreground" />
            {l.url ? (
              <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate hover:underline">
                {l.title || `Conversation ${l.conversation_id}`}
              </a>
            ) : (
              <span className="min-w-0 flex-1 truncate">{l.title || `Conversation ${l.conversation_id}`}</span>
            )}
            <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(l.created_at)}</span>
            {canEdit ? (
              <Button size="icon" variant="ghost" className="size-6" aria-label="Unlink conversation" disabled={unlink.isPending} onClick={() => unlink.mutate(l.id)}>
                <X className="size-3.5" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}
