"use client";

import { useState } from "react";
import { Video } from "lucide-react";
import { copyText } from "@/components/integrations/copy-field";
import { UserAvatar } from "@/components/common/user-avatar";
import { personName } from "@/components/items/pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/client/action-toast";
import { usePeople } from "@/lib/client/hooks";
import { VIDEO_NAME, itemLabel, peopleIn, type CalendarItem } from "@/lib/shared/meetings";
import { useCalendarItem } from "./hooks";

export function when(i: Pick<CalendarItem, "starts_at" | "ends_at" | "all_day">) {
  const t: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  const d: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" };
  if (i.all_day) {
    // Whole days are stored as midnight UTC; show those dates, with the last day inclusive.
    const a = new Date(i.starts_at);
    const b = new Date(Date.parse(i.ends_at) - 86_400_000);
    const first = new Date(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
    const lastDay = new Date(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
    return first.getTime() === lastDay.getTime()
      ? `${first.toLocaleDateString(undefined, d)}, all day`
      : `${first.toLocaleDateString(undefined, d)} – ${lastDay.toLocaleDateString(undefined, d)}`;
  }
  const a = new Date(i.starts_at);
  const b = new Date(i.ends_at);
  const sameDay = a.toDateString() === b.toDateString();
  return `${a.toLocaleString(undefined, { ...d, ...t })} – ${sameDay ? b.toLocaleTimeString(undefined, t) : b.toLocaleString(undefined, { ...d, ...t })}`;
}

/** A meeting or out-of-office block from someone's calendar: details and Join for the people in it, "Meeting" for everyone else. */
export function EventDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useCalendarItem(id);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {q.data ? (
          <Details key={q.data.id} i={q.data} />
        ) : (
          <DialogHeader>
            <DialogTitle>{q.error ? "Not on the calendar any more" : "Meeting"}</DialogTitle>
            <DialogDescription asChild>
              {q.error ? (
                <p>{errorText(q.error, "It may have been moved or cancelled.")}</p>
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

function Details({ i }: { i: CalendarItem }) {
  const { data: people } = usePeople();
  const ooo = i.kind === "out_of_office";
  const owner = personName(people, i.attendee_ids[0])?.display_name ?? "Someone";
  const [openedAt] = useState(() => Date.now());
  const over = Date.parse(i.ends_at) < openedAt;
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 break-words">{ooo ? (i.title ? `${i.title} (out of office)` : `${owner} is out of office`) : itemLabel(i)}</DialogTitle>
        <DialogDescription>
          {when(i)}
          {i.video ? (
            <>
              <br />
              {VIDEO_NAME[i.video]}
            </>
          ) : null}
        </DialogDescription>
      </DialogHeader>
      {!i.in_it && !ooo ? <p className="text-xs text-muted-foreground">Only the people in this meeting see its title and details.</p> : null}
      {i.description ? <p className="max-h-40 overflow-y-auto text-ui break-words whitespace-pre-line">{i.description}</p> : null}
      {!ooo ? (
        <section>
          <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">In this meeting</h3>
          <ul className="max-h-60 space-y-2 overflow-y-auto">
            {peopleIn(i).map((pid) => {
              const p = personName(people, pid);
              return (
                <li key={pid} className="flex items-center gap-2 text-ui">
                  <UserAvatar user={p} size="sm" />
                  <span className="truncate">{p?.display_name ?? "Someone who left"}</span>
                  {pid === i.organizer_id ? <span className="ml-auto text-xs text-muted-foreground">Organizer</span> : null}
                </li>
              );
            })}
          </ul>
          {i.external_guests ? (
            <p className="mt-2 text-xs text-muted-foreground">
              And {i.external_guests === 1 ? "1 guest" : `${i.external_guests} guests`} from outside the workspace.
            </p>
          ) : null}
        </section>
      ) : null}
      {i.join_url && !over ? (
        <DialogFooter>
          <Button variant="outline" onClick={() => copyText(i.join_url!, "Link copied")}>
            Copy link
          </Button>
          <Button asChild>
            <a href={i.join_url} target="_blank" rel="noreferrer">
              <Video /> Join
            </a>
          </Button>
        </DialogFooter>
      ) : null}
    </>
  );
}
