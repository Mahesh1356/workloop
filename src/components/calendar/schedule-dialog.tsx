"use client";

import { useState, type FormEvent } from "react";
import { UsersRound } from "lucide-react";
import { toast } from "sonner";
import { PendingButton } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { Picker, PropButton, personName } from "@/components/items/pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/client/action-toast";
import { ApiClientError } from "@/lib/client/api";
import { useMe, usePeople } from "@/lib/client/hooks";
import { PROVIDER_NAME, type MeetingProvider } from "@/lib/shared/meetings";
import { useCalendarState, useCreateMeeting } from "./hooks";

const LENGTHS = [
  [15, "15 minutes"],
  [30, "30 minutes"],
  [45, "45 minutes"],
  [60, "1 hour"],
  [90, "1.5 hours"],
  [120, "2 hours"],
] as const;
const pad = (n: number) => String(n).padStart(2, "0");

/** The next half hour, as the date and time inputs want it. */
function nextSlot() {
  const d = new Date(Math.ceil((Date.now() + 60_000) / 1_800_000) * 1_800_000);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

type Props = { open: boolean; onOpenChange: (o: boolean) => void; onReconnect: () => void };

/** New Google Meet, Microsoft Teams or Zoom meeting with people from the workspace. */
export function ScheduleDialog({ open, onOpenChange, onReconnect }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">{open ? <ScheduleForm onDone={() => onOpenChange(false)} onReconnect={onReconnect} /> : null}</DialogContent>
    </Dialog>
  );
}

function ScheduleForm({ onDone, onReconnect }: { onDone: () => void; onReconnect: () => void }) {
  const { data: me } = useMe();
  const { data: people } = usePeople();
  const { data: providers } = useCalendarState();
  const usable = (providers ?? []).filter((p) => p.available && p.connected && !p.connected.expired);
  const create = useCreateMeeting();
  // One id per form, so pressing Schedule again after a network error can't make a second meeting.
  const [id] = useState(() => crypto.randomUUID());
  const [slot] = useState(nextSlot);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(slot.date);
  const [start, setStart] = useState(slot.time);
  const [minutes, setMinutes] = useState("30");
  const [picked, setPicked] = useState<MeetingProvider | null>(null);
  const [who, setWho] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const provider = picked ?? usable[0]?.provider ?? null;
  // Zoom sends no invitations: a connected Google or Outlook calendar does it for the meeting.
  const inviter = usable.some((p) => p.provider !== "zoom");
  const others = (people ?? []).filter((p) => p.workspace_role !== "guest" && p.user_id !== me?.user.user_id);
  const ready = !!title.trim() && !!date && !!start && !!provider && who.length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || create.isPending) return;
    const from = new Date(`${date}T${start}`);
    try {
      await create.mutateAsync({
        id,
        title: title.trim(),
        description: description.trim() || null,
        starts_at: from.toISOString(),
        ends_at: new Date(from.getTime() + Number(minutes) * 60_000).toISOString(),
        provider,
        attendee_ids: who,
      });
      const count = who.length === 1 ? "1 person was" : `${who.length} people were`;
      toast.success("Meeting scheduled", { description: provider === "zoom" && !inviter ? `${count} told in Workloop.` : `${count} invited.` });
      onDone();
    } catch (err) {
      toast.error("Couldn't schedule the meeting", { description: errorText(err) });
      if (err instanceof ApiClientError && (err.details as { reconnect?: boolean } | undefined)?.reconnect) onReconnect();
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>New meeting</DialogTitle>
        <DialogDescription>Everyone you pick is notified in Workloop and gets an invitation from your calendar.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="meeting-title">Title</Label>
        <Input id="meeting-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Design review" maxLength={200} autoFocus />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="col-span-2 grid gap-2 sm:col-span-1">
          <Label htmlFor="meeting-date">Date</Label>
          <Input id="meeting-date" type="date" value={date} min={slot.date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="meeting-start">Starts</Label>
          <Input id="meeting-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="meeting-length">Length</Label>
          <Select value={minutes} onValueChange={setMinutes}>
            <SelectTrigger id="meeting-length" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LENGTHS.map(([m, l]) => (
                <SelectItem key={m} value={String(m)}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-medium">People</span>
        <Picker
          multiple
          placeholder="Invite…"
          value={who}
          onChange={(v) => setWho(v as string[])}
          options={others.map((p) => ({ value: p.user_id, label: p.display_name, keywords: [p.email], icon: <UserAvatar user={p} size="xs" /> }))}
          trigger={
            <PropButton
              className="border"
              aria-label="People"
              icon={<UsersRound className="size-4 text-muted-foreground" />}
              label={who.length ? who.map((x) => personName(people, x)?.display_name ?? "Someone").join(", ") : "Pick who to invite"}
              muted={!who.length}
            />
          }
        />
      </div>
      {usable.length > 1 ? (
        <div className="grid gap-2">
          <Label htmlFor="meeting-provider">Where</Label>
          <Select value={provider ?? undefined} onValueChange={(v) => setPicked(v as MeetingProvider)}>
            <SelectTrigger id="meeting-provider" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {usable.map((p) => (
                <SelectItem key={p.provider} value={p.provider}>
                  {PROVIDER_NAME[p.provider]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : provider ? (
        <p className="text-xs text-muted-foreground">On {PROVIDER_NAME[provider]}</p>
      ) : null}
      {provider === "zoom" && !inviter ? (
        <p className="text-xs text-muted-foreground">
          Zoom doesn&apos;t email invitations. People are told in Workloop; connect Google or Microsoft too, to also send them an invitation.
        </p>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="meeting-description">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea id="meeting-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} className="min-h-16" />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <PendingButton type="submit" pending={create.isPending} disabled={!ready}>
          Schedule
        </PendingButton>
      </DialogFooter>
    </form>
  );
}
