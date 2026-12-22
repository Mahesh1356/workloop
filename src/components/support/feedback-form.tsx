"use client";

import { useState } from "react";
import { ExternalLink, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { APP_VERSION } from "./version";
import { SUPPORT_EMAIL, featureRequestUrl, supportMailto } from "@/lib/shared/config";

/**
 * Feature suggestion form. Nothing is sent by our server: it opens a
 * prefilled GitHub issue (or an email) in the person's own browser.
 */
export function FeedbackForm({ onSent, compact }: { onSent?: () => void; compact?: boolean }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const ok = title.trim().length >= 3;
  const meta = `Workloop ${APP_VERSION}`;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        window.open(featureRequestUrl(title, description, meta), "_blank", "noopener,noreferrer");
        onSent?.();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="fb-title">Your idea in a few words</Label>
        <Input id="fb-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Recurring tickets" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fb-desc">What would it help you do?</Label>
        <Textarea id="fb-desc" rows={compact ? 4 : 5} value={description} maxLength={4000} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the problem and how you work around it today." />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        This opens a prefilled issue on GitHub in a new tab, where you can review it before posting. Workloop itself sends nothing.
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {ok ? (
          <Button type="button" variant="outline" asChild>
            <a href={supportMailto(`Feature suggestion: ${title.trim()}`, `${description.trim()}\n\n${meta}`)} onClick={() => onSent?.()}>
              <Mail /> Email instead
            </a>
          </Button>
        ) : (
          <Button type="button" variant="outline" disabled><Mail /> Email instead</Button>
        )}
        <Button type="submit" disabled={!ok}><ExternalLink /> Suggest on GitHub</Button>
      </div>
      <span className="sr-only">Support email: {SUPPORT_EMAIL}</span>
    </form>
  );
}
