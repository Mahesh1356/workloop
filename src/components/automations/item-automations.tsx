"use client";

import { useState } from "react";
import { Check, Hand, Loader2, Workflow, X } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/lib/client/hooks";
import { useAnswerApproval, useItemAutomations, useRunManual } from "./hooks";

/**
 * More actions › Run automation: flows with the "Run by hand" trigger. Shown to people
 * who can edit the ticket; the server checks again.
 */
export function RunAutomationMenu({ itemId, canEdit }: { itemId: string; canEdit: boolean }) {
  const { data } = useItemAutomations(canEdit ? itemId : undefined);
  const run = useRunManual(itemId);
  if (!canEdit || !data?.manual?.length) return null;
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Workflow /> Run automation
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-56">
          {data.manual.map((f) => (
            <DropdownMenuItem
              key={f.id}
              onSelect={() => {
                const t = toast.loading(`Running ${f.name}…`);
                run.mutate(f.id, {
                  onSuccess: (r) =>
                    toast.success(
                      r.status === "done" ? `${f.name} finished` : r.status === "waiting" ? `${f.name} is waiting for an answer` : r.status === "skipped" ? `${f.name}: conditions not met` : r.status === "blocked" ? `${f.name} was stopped: it would loop` : `${f.name}: ${r.error ?? r.status}`,
                      { id: t },
                    ),
                  onError: (e) => toast.error((e as Error).message || "Couldn't run it", { id: t }),
                });
              }}
            >
              {f.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}

/** Approvals a flow is waiting for on this ticket. The person asked answers here (or from Inbox). */
export function ItemApprovals({ itemId }: { itemId: string }) {
  const { data } = useItemAutomations(itemId);
  const { data: me } = useMe();
  const answer = useAnswerApproval(itemId);
  const [note, setNote] = useState<Record<string, string>>({});
  if (!data?.approvals?.length) return null;
  return (
    <div className="space-y-2">
      {data.approvals.map((a) => {
        const mine = a.assignee_id === me?.user.user_id;
        return (
          <Alert key={a.id} variant="warning" className="block p-3">
            <div className="flex items-start gap-2">
              <Hand className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-ui">
                  <span className="font-medium">{mine ? "Waiting for your approval" : `Waiting for ${a.assignee?.display_name ?? "an approval"}`}</span>
                  {a.rule ? <span className="text-muted-foreground"> · Workloop · {a.rule.name}</span> : null}
                </div>
                <p className="text-ui">{a.question}</p>
                {mine ? (
                  <>
                    <Textarea rows={2} placeholder="Note (optional)" value={note[a.id] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [a.id]: e.target.value }))} className="bg-background text-ui" />
                    <div className="flex gap-2">
                      <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate({ id: a.id, decision: "approved", note: note[a.id] || undefined })}>
                        {answer.isPending ? <Loader2 className="animate-spin" /> : <Check />} Approve
                      </Button>
                      <Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ id: a.id, decision: "rejected", note: note[a.id] || undefined })}>
                        <X /> Reject
                      </Button>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          </Alert>
        );
      })}
    </div>
  );
}
