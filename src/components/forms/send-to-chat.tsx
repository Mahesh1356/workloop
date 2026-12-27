"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Hash, Lock, MessagesSquare, Send } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PickerCheck, PickerTrigger } from "@/components/ui/picker-trigger";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { PendingButton } from "@/components/common/pending-button";
import { BrandIcon } from "@/components/integrations/brand-icons";
import { get, post } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import type { Form } from "./types";

type Provider = "slack" | "teams";
type Target = { id: string; name: string; private: boolean };
const NAME: Record<Provider, string> = { slack: "Slack", teams: "Microsoft Teams" };

/** "Send to Slack" and "Send to Teams" buttons for the Sharing tab. */
export function SendToChat({ form }: { form: Form }) {
  const [open, setOpen] = useState<Provider | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setOpen("slack")} disabled={!form.accepting || !form.published_at}>
          <BrandIcon brand="slack" /> Send to Slack
        </Button>
        <Button variant="outline" onClick={() => setOpen("teams")} disabled={!form.accepting || !form.published_at}>
          <BrandIcon brand="teams" /> Send to Teams
        </Button>
      </div>
      {open ? <SendDialog form={form} provider={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** Channel kind at a glance: a lock for private ones, a chat bubble for Teams chats, # otherwise. */
function ChannelIcon({ provider, target }: { provider: Provider; target: Target }) {
  const Icon = provider === "teams" && target.private ? MessagesSquare : target.private ? Lock : Hash;
  return <Icon className="size-4 text-muted-foreground" />;
}

function SendDialog({ form, provider, onClose }: { form: Form; provider: Provider; onClose: () => void }) {
  const [channel, setChannel] = useState<Target | null>(null);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState("");
  const targets = useQuery({
    queryKey: ["forms", form.id, "send-targets", provider],
    queryFn: ({ signal }) => get<{ connected: boolean; targets: Target[] }>(`/forms/${form.id}/send-targets?provider=${provider}`, signal),
  });
  const send = useMutation({
    mutationFn: () => post<{ sent: boolean; url: string | null }>(`/forms/${form.id}/send`, { provider, channel: channel!.id, message: message.trim() || null }),
    onSuccess: () => {
      toast.success(`Sent "${form.title}" to ${channel!.name}`);
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't send the form")),
  });
  const list = targets.data?.targets ?? [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="send-to-chat">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BrandIcon brand={provider} /> Send to {NAME[provider]}
          </DialogTitle>
          <DialogDescription>
            Workloop posts &quot;{form.title}&quot; with a <b>Fill form</b> button. People fill it right in {provider === "slack" ? "Slack" : "Teams"}, and Workloop replies under the post with the ticket it made.
          </DialogDescription>
        </DialogHeader>
        {targets.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-32" />
          </div>
        ) : targets.isError ? (
          <p className="rounded-lg border px-3 py-2 text-sm text-destructive">{errorText(targets.error, `Couldn't load ${NAME[provider]} channels`)}</p>
        ) : !targets.data?.connected ? (
          <p className="rounded-lg border px-3 py-3 text-sm text-muted-foreground">
            {NAME[provider]} isn&apos;t connected yet. A workspace admin can connect it in <b>Settings › Chat apps</b>.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Channel</Label>
              <Popover open={picking} onOpenChange={setPicking}>
                <PopoverTrigger asChild>
                  <PickerTrigger aria-expanded={picking} aria-label="Channel" placeholder={!channel}>
                    {channel ? (
                      <>
                        <ChannelIcon provider={provider} target={channel} />
                        <span className="truncate">{channel.name}</span>
                      </>
                    ) : (
                      "Pick a channel"
                    )}
                  </PickerTrigger>
                </PopoverTrigger>
                <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                  <Command data-testid="send-targets">
                    <CommandInput placeholder={provider === "slack" ? "Search channels" : "Search channels and chats"} />
                    <CommandList className="max-h-60">
                      <CommandEmpty>
                        {list.length
                          ? "No channel with that name."
                          : provider === "teams"
                            ? "Workloop isn't in any Teams channel yet. Add the Workloop app to a team, or mention @Workloop in a channel, then try again."
                            : "No channels found."}
                      </CommandEmpty>
                      {list.map((t) => (
                        <CommandItem key={t.id} value={`${t.name} ${t.id}`} onSelect={() => { setChannel(t); setPicking(false); }} className="gap-2">
                          <ChannelIcon provider={provider} target={t} />
                          <span className="truncate">{t.name}</span>
                          <PickerCheck on={channel?.id === t.id} />
                        </CommandItem>
                      ))}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {provider === "slack" ? <p className="text-xs text-muted-foreground">Private channels show here once the Workloop app is added to them.</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="send-message">Message (optional)</Label>
              <Textarea id="send-message" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Found a bug? Tell us here." />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <PendingButton disabled={!channel} pending={send.isPending} onClick={() => send.mutate()}>
            <Send /> Send{channel ? ` to ${channel.private && provider === "slack" ? "" : provider === "slack" ? "#" : ""}${channel.name}` : ""}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
