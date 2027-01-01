"use client";

import { useState } from "react";
import { LayoutTemplate, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useTemplates, useUseTemplate } from "./hooks";

/**
 * The templates gallery: ready-made flows. Picking one copies it into the project as a
 * new flow that starts switched off, and opens it on the canvas to adjust.
 */
export function TemplatesDialog({ open, onOpenChange, projectKey, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; projectKey: string; onCreated: (id: string) => void }) {
  const { data, isLoading } = useTemplates(open);
  const use = useUseTemplate(projectKey);
  const [picking, setPicking] = useState<string | null>(null);

  const pick = async (template: string) => {
    setPicking(template);
    try {
      const r = await use.mutateAsync({ template });
      onOpenChange(false);
      onCreated(r.flow.id);
    } catch {
      // The mutation's toast already says what went wrong.
    } finally {
      setPicking(null);
    }
  };

  const groups = new Map<string, NonNullable<typeof data>["built_in"]>();
  for (const t of data?.built_in ?? []) groups.set(t.category, [...(groups.get(t.category) ?? []), t]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Flow templates</DialogTitle>
          <DialogDescription>Pick one to copy it into this project. It starts switched off, so you can adjust it and try a dry run first.</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {[...groups.entries()].map(([cat, list]) => (
              <section key={cat}>
                <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{cat}</h3>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {list.map((t) => (
                    <TemplateCard key={t.key} name={t.name} description={t.description} busy={picking === t.key} disabled={!!picking} onClick={() => pick(t.key)} />
                  ))}
                </div>
              </section>
            ))}
            {data?.saved.length ? (
              <section>
                <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Saved by your team</h3>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {data.saved.map((t) => (
                    <TemplateCard key={t.id} name={t.name} description={t.description || `${t.steps} steps`} busy={picking === t.id} disabled={!!picking} onClick={() => pick(t.id)} />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateCard({ name, description, busy, disabled, onClick }: { name: string; description: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex items-start gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:border-foreground/25 hover:bg-accent/40 disabled:opacity-60"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <LayoutTemplate className="size-4" />}
      </span>
      <span className="min-w-0">
        <span className="block text-ui font-medium">{name}</span>
        <span className="mt-0.5 line-clamp-3 block text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}
