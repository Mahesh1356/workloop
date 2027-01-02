"use client";

/**
 * One toast per action that updates in place: (loading…) → success / error.
 *
 *   withToast(post(...), { loading: "Creating…", success: "Ticket created", error: "Couldn't create ticket" })
 *   useMutation({ ..., meta: { toast: { success: "Saved", error: "Couldn't save" } } })   // see mutationToastCache
 *
 * The loading toast only appears when the action takes longer than ~400ms, so quick
 * actions show just the result (the button/row being acted on shows its own spinner).
 */
import { MutationCache, type Mutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiClientError } from "./api";

export const LOADING_DELAY_MS = 400;

/** Short, plain reason for a failed request (no stack traces, no codes). */
export function errorReason(e: unknown, fallback = "Something went wrong"): string {
  if (e instanceof ApiClientError) {
    if (e.code === "version_conflict") return "someone else changed this a moment ago. Reload and try again";
    if (e.status === 0) return "you're offline";
    if (e.status === 429) return "too many tries, wait a moment";
    return e.message || fallback;
  }
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === "string" && e) return e;
  return fallback;
}

/** "Couldn't save: <reason>" (or just the reason when no prefix is given). */
export function errorText(e: unknown, prefix?: string): string {
  const reason = errorReason(e);
  if (!prefix) return reason.charAt(0).toUpperCase() + reason.slice(1);
  // The server's message may already say the same thing as the prefix.
  if (reason.toLowerCase() === prefix.toLowerCase()) return prefix;
  return `${prefix}: ${reason}`;
}

function isAbort(e: unknown) {
  return e instanceof DOMException ? e.name === "AbortError" : (e as Error | undefined)?.name === "AbortError";
}

type ToastId = string | number;
export type ActionToastHandle = {
  id: ToastId;
  success: (message: string, opts?: { description?: string }) => void;
  error: (e: unknown, prefix?: string) => void;
  /** Show this exact error message in place of the loading toast. */
  fail: (message: string) => void;
  dismiss: () => void;
};

let seq = 0;

/** Start a toast for one action; finish it with .success()/.error()/.dismiss(). */
export function startActionToast(loading?: string, opts: { delay?: number; id?: ToastId } = {}): ActionToastHandle {
  const id = opts.id ?? `action-${++seq}`;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let shown = false;
  if (loading) {
    const delay = opts.delay ?? LOADING_DELAY_MS;
    const show = () => {
      shown = true;
      toast.loading(loading, { id });
    };
    if (delay <= 0) show();
    else timer = setTimeout(show, delay);
  }
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return {
    id,
    success: (message, o) => {
      stop();
      toast.success(message, { id, description: o?.description });
    },
    error: (e, prefix) => {
      stop();
      if (isAbort(e)) {
        if (shown) toast.dismiss(id);
        return;
      }
      toast.error(errorText(e, prefix), { id });
    },
    fail: (message) => {
      stop();
      toast.error(message, { id });
    },
    dismiss: () => {
      stop();
      if (shown) toast.dismiss(id);
    },
  };
}

export type ToastMessages<T> = {
  /** Shown only if the action is slow. */
  loading?: string;
  /** Success message; false/undefined = close quietly. */
  success?: string | false | ((result: T) => string | false | undefined);
  /** Prefix for the error ("Couldn't save" → "Couldn't save: <reason>"). Errors always toast. */
  error?: string | ((e: unknown) => string);
};

/** Run a promise with a toast that updates in place. Re-throws on error (after toasting). */
export async function withToast<T>(work: Promise<T> | (() => Promise<T>), msgs: ToastMessages<T> = {}): Promise<T> {
  const t = startActionToast(msgs.loading);
  try {
    const r = await (typeof work === "function" ? work() : work);
    const s = typeof msgs.success === "function" ? msgs.success(r) : msgs.success;
    if (s) t.success(s);
    else t.dismiss();
    return r;
  } catch (e) {
    if (typeof msgs.error === "function" && !isAbort(e)) t.fail(msgs.error(e));
    else t.error(e, typeof msgs.error === "string" ? msgs.error : undefined);
    throw e;
  }
}

/** Like withToast but never throws: resolves to undefined on failure (the error was toasted). */
export async function tryToast<T>(work: Promise<T> | (() => Promise<T>), msgs: ToastMessages<T> = {}): Promise<T | undefined> {
  try {
    return await withToast(work, msgs);
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------------ TanStack mutations */

/**
 * Put on a mutation as `meta: { toast: {...} }`. Functions get (data, variables) /
 * (error, variables). Errors always toast when `toast` meta is present.
 */
export type MutationToast = {
  loading?: string | ((vars: never) => string | undefined);
  success?: string | false | ((data: never, vars: never) => string | false | undefined);
  error?: string | ((e: unknown, vars: never) => string);
};

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      toast?: MutationToast;
      /**
       * For a mutation that shows its own success and error: a "working on it" toast shown
       * only while it's slow, then closed. Use it where the control that started it
       * disappears (a menu item), so the person still sees that something is happening.
       */
      busy?: string | ((vars: never) => string | undefined);
    } & Record<string, unknown>;
  }
}

type AnyFn = (...a: unknown[]) => string | false | undefined;
const handles = new Map<number, ActionToastHandle>();

function metaToast(m: Mutation<unknown, unknown, unknown, unknown>): MutationToast | undefined {
  return (m.options.meta as { toast?: MutationToast } | undefined)?.toast;
}

function metaBusy(m: Mutation<unknown, unknown, unknown, unknown>, vars: unknown): string | undefined {
  const b = (m.options.meta as { busy?: string | AnyFn } | undefined)?.busy;
  return (typeof b === "function" ? (b as AnyFn)(vars) : b) || undefined;
}
const busyHandles = new Map<number, ActionToastHandle>();

/** MutationCache that shows the toast described in a mutation's `meta.toast`. */
export function mutationToastCache() {
  return new MutationCache({
    onMutate: (vars, m) => {
      const mm = m as Mutation<unknown, unknown, unknown, unknown>;
      const t = metaToast(mm);
      if (!t) {
        const busy = metaBusy(mm, vars);
        if (busy) busyHandles.set(m.mutationId, startActionToast(busy));
        return;
      }
      const loading = typeof t.loading === "function" ? (t.loading as AnyFn)(vars) : t.loading;
      handles.set(m.mutationId, startActionToast(loading || undefined));
    },
    onSettled: (_d, _e, _v, _c, m) => {
      busyHandles.get(m.mutationId)?.dismiss();
      busyHandles.delete(m.mutationId);
    },
    onSuccess: (data, vars, _ctx, m) => {
      const t = metaToast(m as Mutation<unknown, unknown, unknown, unknown>);
      if (!t) return;
      const h = handles.get(m.mutationId) ?? startActionToast();
      handles.delete(m.mutationId);
      const s = typeof t.success === "function" ? (t.success as AnyFn)(data, vars) : t.success;
      if (s) h.success(s);
      else h.dismiss();
    },
    onError: (e, vars, _ctx, m) => {
      const t = metaToast(m as Mutation<unknown, unknown, unknown, unknown>);
      if (!t) return;
      const h = handles.get(m.mutationId) ?? startActionToast();
      handles.delete(m.mutationId);
      if (typeof t.error === "function" && !isAbort(e)) h.fail((t.error as AnyFn)(e, vars) || errorText(e));
      else h.error(e, typeof t.error === "string" ? t.error : undefined);
    },
  });
}
