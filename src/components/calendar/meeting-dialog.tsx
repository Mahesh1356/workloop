"use client";

import { useState } from "react";
import { Video } from "lucide-react";
import { toast } from "sonner";
import { copyText } from "@/components/integrations/copy-field";
import { PendingButton } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { personName } from "@/components/items/pickers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/client/action-toast";
import { useMe, usePeople } from "@/lib/client/hooks";
import { CALENDAR_NAME, PROVIDER_NAME, isCalendarProvider, peopleIn, type Meeting } from "@/lib/shared/meetings";
import { useCancelMeeting, useMeeting } from "./hooks";

function when(m: Meeting) {
  const a = new Date(m.starts_at);
  const b = new Date(m.ends_at);
  const t: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  return `${a.toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", ...t })} – ${b.toLocaleTimeString(undefined, t)}`;
}

/** One meeting: when, who is in it, and for the people in it the join link. */
export function MeetingDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useMeeting(id);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {q.data ? (
          <Details key={q.data.id} m={q.data} onClose={onClose} />
        ) : (
          <DialogHeader>
            <DialogTitle>{q.error ? "Meeting not found" : "Meeting"}</DialogTitle>
            <DialogDescription asChild>
              {q.error ? (
                <p>{errorText(q.error, "It may have been removed.")}</p>
              ) : (
                <div>
                  <Skeleton className="h-24 w-full" />
                </div>
              )}
            </DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Details({ m, onClose }: { m: Meeting; onClose: () => void }) {
  const { data: me } = useMe();
  const { data: people } = usePeople();
  const cancel = useCancelMeeting();
  const [sure, setSure] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const over = Date.parse(m.ends_at) < openedAt;
  const mine = m.organizer_id === me?.user.user_id;
  const run = () =>
    cancel.mutate(m.id, {
      onSuccess: (r) => {
        if (r.provider_cancelled) toast.success("Meeting cancelled", { description: "Everyone invited was told." });
        else
          toast.warning("Cancelled in Workloop only", {
            description: `Your account isn't connected any more, so also delete it in ${isCalendarProvider(m.provider) ? CALENDAR_NAME[m.provider] : "Zoom and your calendar"}.`,
          });
        onClose();
      },
      onError: (e) => toast.error("Couldn't cancel the meeting", { description: errorText(e) }),
    });
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 break-words">{m.title ?? "Meeting"}</DialogTitle>
        <DialogDescription>
          {when(m)}
          <br />
          {PROVIDER_NAME[m.provider]}
        </DialogDescription>
      </DialogHeader>
      {m.cancelled_at ? (
        <Badge variant="danger" className="w-fit">
          Cancelled
        </Badge>
      ) : null}
      {!m.in_it ? <p className="text-xs text-muted-foreground">Only the people in this meeting see its title and details.</p> : null}
      {m.description ? <p className="max-h-40 overflow-y-auto text-ui break-words whitespace-pre-line">{m.description}</p> : null}
      <section>
        <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">In this meeting</h3>
        <ul className="max-h-60 space-y-2 overflow-y-auto">
          {peopleIn(m).map((id) => {
            const p = personName(people, id);
            return (
              <li key={id} className="flex items-center gap-2 text-ui">
                <UserAvatar user={p} size="sm" />
                <span className="truncate">{p?.display_name ?? "Someone who left"}</span>
                {id === m.organizer_id ? <span className="ml-auto text-xs text-muted-foreground">Organizer</span> : null}
              </li>
            );
          })}
        </ul>
      </section>
      {m.cancelled_at || over ? null : (
        <DialogFooter>
          {mine ? (
            sure ? (
              <PendingButton variant="destructive" pending={cancel.isPending} onClick={run}>
                Yes, cancel it for everyone
              </PendingButton>
            ) : (
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setSure(true)}>
                Cancel meeting
              </Button>
            )
          ) : null}
          {m.join_url && !sure ? (
            <>
              <Button variant="outline" onClick={() => copyText(m.join_url!, "Link copied")}>
                Copy link
              </Button>
              <Button asChild>
                <a href={m.join_url} target="_blank" rel="noreferrer">
                  <Video /> Join
                </a>
              </Button>
            </>
          ) : null}
          {sure ? (
            <Button variant="outline" onClick={() => setSure(false)}>
              Keep it
            </Button>
          ) : null}
        </DialogFooter>
      )}
    </>
  );
}
