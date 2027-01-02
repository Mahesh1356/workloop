"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, KeyRound, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ButtonSpinner } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { del, get, post } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { Section, StatusPill } from "../settings-nav";
import { CopyField } from "./shared";
import type { Access, Token } from "./shared";
import { AiAppCards } from "./provider-cards";
import { AskAiToggle, useAskAiHidden } from "@/components/ai/ask-ai";

export const tk = ["profile", "tokens"] as const;

export function AiTokensSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: tk, queryFn: ({ signal }) => get<{ tokens: Token[]; access: Access }>("/profile/tokens", signal) });
  const [open, setOpen] = useState(false);
  const askAiHidden = useAskAiHidden();
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const revoke = useMutation({
    mutationFn: (id: string) => del(`/profile/tokens/${id}`),
    onMutate: (id) => setRevoking(id),
    onSuccess: () => { toast.success("Token revoked. Apps using it stop working now."); void qc.invalidateQueries({ queryKey: tk }); },
    onError: (e) => toast.error(errorText(e, "Couldn't revoke the token")),
    onSettled: () => setRevoking(null),
  });
  const access = q.data?.access;
  const active = (q.data?.tokens ?? []).filter((t) => !t.revoked_at && (!t.expires_at || Date.parse(t.expires_at) > now));

  return (
    <Section
      icon={<Bot />}
      tone="violet"
      title="AI connection"
      badge={access ? <StatusPill tone={!access.allowed ? "red" : access.read_only ? "blue" : "green"}>{!access.allowed ? "Off for you" : access.read_only ? "Read-only" : "On"}</StatusPill> : null}
      id="ai-connection"
      description="Code editors such as Claude Code, Cursor and Antigravity connect with a token. Claude and ChatGPT sign in with Workloop instead (see Connected apps). Tokens also work with the REST API (/api/v1) for scripts, n8n, Make or Zapier. Tokens are personal: don't share them."
      footer={
        // No footer strip when there's nothing to put in it (as before the Ask AI button existed).
        !access?.allowed && !askAiHidden ? null : <span className="flex flex-wrap items-center gap-2">
          {access?.allowed ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus /> New token
            </Button>
          ) : null}
          <AskAiToggle />
        </span>
      }
    >
      {q.isPending ? (
        <Skeleton className="my-4 h-20 rounded-lg" />
      ) : !access?.allowed ? (
        <p className="py-4 text-ui text-muted-foreground">
          {access?.enabled ? "A workspace admin has turned the AI connection off for you." : "A workspace admin hasn't turned on the AI connection yet. Ask them to switch it on in Settings › AI connection."}
        </p>
      ) : (
        <>
          {secret ? (
            <div className="my-4 space-y-2 rounded-lg border border-foreground/15 bg-muted/40 p-3">
              <p className="text-ui font-medium">Copy your new token now. You won&apos;t see it again.</p>
              <CopyField value={secret} label="token" />
            </div>
          ) : null}
          <ul className="divide-y">
            {active.map((t) => (
              <li key={t.id} className={cn("flex items-center gap-3 py-3", revoking === t.id && "opacity-60")}>
                <KeyRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-ui font-medium">
                    {t.name}
                    {(t.scopes ?? ["read"]).map((s) => (
                      <Badge key={s} variant="outline" className="h-4 px-1.5 text-3xs font-normal capitalize">{s}</Badge>
                    ))}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <code>{t.prefix}…</code> · made {relativeTime(t.created_at)} · {t.last_used_at ? `used ${relativeTime(t.last_used_at)}` : "never used"}
                    {t.expires_at ? ` · expires ${new Date(t.expires_at).toLocaleDateString()}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={revoking === t.id} onClick={() => revoke.mutate(t.id)} aria-label={`Revoke ${t.name}`}>
                  {revoking === t.id ? <ButtonSpinner /> : <Trash2 />} Revoke
                </Button>
              </li>
            ))}
            {!active.length ? <li className="py-4 text-ui text-muted-foreground">No tokens yet.</li> : null}
          </ul>
          <div className="border-t">
            <h3 className="pt-4 pb-3 text-ui font-medium">Connect an AI app</h3>
            <AiAppCards token={secret} plain />
          </div>
        </>
      )}
      <NewTokenDialog open={open} onOpenChange={setOpen} onMade={(s) => { setSecret(s); void qc.invalidateQueries({ queryKey: tk }); }} />
    </Section>
  );
}

export function NewTokenDialog({ open, onOpenChange, onMade }: { open: boolean; onOpenChange: (o: boolean) => void; onMade: (secret: string) => void }) {
  const [name, setName] = useState("Claude");
  const [expiry, setExpiry] = useState("90");
  const [write, setWrite] = useState(false);
  const [remove, setRemove] = useState(false);
  const make = useMutation({
    mutationFn: () =>
      post<{ secret: string }>("/profile/tokens", {
        name,
        expires_in_days: Number(expiry),
        scopes: ["read", ...(write ? ["write"] : []), ...(remove ? ["delete"] : [])],
      }),
    onSuccess: (r) => { toast.success("Token made. Copy it now."); onMade(r.secret); onOpenChange(false); },
    onError: (e) => toast.error(errorText(e, "Couldn't make the token")),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New access token</DialogTitle>
          <DialogDescription>Name it after the app that will use it, so you know which one to revoke later.</DialogDescription>
        </DialogHeader>
        <form id="token-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="token-name">Name</Label>
            <Input id="token-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Claude Desktop on my laptop" autoFocus />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">What the AI may do</legend>
            <label className="flex items-start gap-2.5 text-ui">
              <Checkbox checked disabled className="mt-0.5" aria-label="Read" />
              <span><span className="font-medium">Read</span><span className="block text-xs text-muted-foreground">See projects, tickets, docs and people you can see.</span></span>
            </label>
            <label className="flex items-start gap-2.5 text-ui">
              <Checkbox checked={write} onCheckedChange={(v) => { setWrite(v === true); if (v !== true) setRemove(false); }} className="mt-0.5" aria-label="Write" />
              <span><span className="font-medium">Write</span><span className="block text-xs text-muted-foreground">Create and change tickets, docs, sprints, labels, comments and anything else you can change.</span></span>
            </label>
            <label className="flex items-start gap-2.5 text-ui">
              <Checkbox checked={remove} disabled={!write} onCheckedChange={(v) => setRemove(v === true)} className="mt-0.5" aria-label="Delete" />
              <span><span className="font-medium">Delete</span><span className="block text-xs text-muted-foreground">Move things to the trash and remove people, labels or fields you are allowed to remove.</span></span>
            </label>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="token-expiry">Expires</Label>
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id="token-expiry"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">In 30 days</SelectItem>
                <SelectItem value="90">In 90 days</SelectItem>
                <SelectItem value="365">In a year</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="token-form" disabled={!name.trim() || make.isPending}>{make.isPending ? <ButtonSpinner /> : <KeyRound />} Make token</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ----------------------------------------------------------------------------
 * Workspace settings: admin switches
 * ------------------------------------------------------------------------- */

