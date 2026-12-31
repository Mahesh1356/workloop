"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { trackUsage } from "@/lib/client/usage";

/**
 * Global "create" dialogs (ticket, project, docs space), opened from the sidebar,
 * the command menu or the C shortcut. Each dialog lives in its feature folder and
 * receives { open, onOpenChange, defaults }.
 */
export type CreateKind = "item" | "project" | "space";
export type CreateDialogProps = { open: boolean; onOpenChange: (v: boolean) => void; defaults?: Record<string, unknown> };

const CreateItemDialog = dynamic(() => import("@/components/items/create-item-dialog").then((m) => m.CreateItemDialog), { ssr: false });
const CreateProjectDialog = dynamic(() => import("@/components/projects/create-project-dialog").then((m) => m.CreateProjectDialog), { ssr: false });
const CreateSpaceDialog = dynamic(() => import("@/components/docs/create-space-dialog").then((m) => m.CreateSpaceDialog), { ssr: false });

const Ctx = createContext<{ open: (k: CreateKind, defaults?: Record<string, unknown>) => void } | null>(null);

export function useCreateDialogs() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCreateDialogs outside provider");
  return c;
}

export function CreateDialogsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ kind: CreateKind; defaults?: Record<string, unknown> } | null>(null);
  const open = (kind: CreateKind, defaults?: Record<string, unknown>) => setState({ kind, defaults });
  const onOpenChange = (v: boolean) => !v && setState(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (e.key === "c" && !state) {
        e.preventDefault();
        trackUsage("keyboard_shortcut_used", "new_ticket");
        const m = window.location.pathname.match(/^\/p\/([A-Z0-9]+)/);
        setState({ kind: "item", defaults: m ? { projectKey: m[1] } : undefined });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);

  return (
    <Ctx.Provider value={{ open }}>
      {children}
      {state?.kind === "item" ? <CreateItemDialog open onOpenChange={onOpenChange} defaults={state.defaults} /> : null}
      {state?.kind === "project" ? <CreateProjectDialog open onOpenChange={onOpenChange} defaults={state.defaults} /> : null}
      {state?.kind === "space" ? <CreateSpaceDialog open onOpenChange={onOpenChange} defaults={state.defaults} /> : null}
    </Ctx.Provider>
  );
}
