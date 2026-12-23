// @vitest-environment happy-dom
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient } from "@tanstack/react-query";

const calls: { kind: string; msg?: unknown; opts?: any }[] = [];
vi.mock("sonner", () => {
  const toast = Object.assign((msg: unknown, opts?: any) => calls.push({ kind: "default", msg, opts }), {
    loading: (msg: unknown, opts?: any) => calls.push({ kind: "loading", msg, opts }),
    success: (msg: unknown, opts?: any) => calls.push({ kind: "success", msg, opts }),
    error: (msg: unknown, opts?: any) => calls.push({ kind: "error", msg, opts }),
    dismiss: (id?: unknown) => calls.push({ kind: "dismiss", msg: id }),
  });
  return { toast };
});

import { ApiClientError } from "@/lib/client/api";
import { errorReason, errorText, mutationToastCache, startActionToast, tryToast, withToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps, usePendingSet } from "@/components/common/pending";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  calls.length = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("errorReason / errorText", () => {
  it("uses the server message, with friendly text for common cases", () => {
    expect(errorReason(new ApiClientError(400, "invalid", "Name is required"))).toBe("Name is required");
    expect(errorReason(new ApiClientError(409, "version_conflict", "conflict"))).toMatch(/someone else changed this/);
    expect(errorReason(new ApiClientError(0, "offline", "x"))).toBe("you're offline");
    expect(errorReason(new Error("boom"))).toBe("boom");
    expect(errorReason(null)).toBe("Something went wrong");
  });
  it("adds the prefix", () => {
    expect(errorText(new Error("Name is required"), "Couldn't save")).toBe("Couldn't save: Name is required");
    expect(errorText(new Error("bad thing"))).toBe("Bad thing");
    expect(errorText(new Error("Couldn't save"), "Couldn't save")).toBe("Couldn't save");
  });
});

describe("startActionToast", () => {
  it("shows the loading toast only after a delay, then updates the same toast", () => {
    const t = startActionToast("Saving…");
    expect(calls).toHaveLength(0);
    vi.advanceTimersByTime(500);
    expect(calls[0]).toMatchObject({ kind: "loading", msg: "Saving…" });
    t.success("Saved");
    expect(calls[1]).toMatchObject({ kind: "success", msg: "Saved", opts: { id: calls[0]!.opts.id } });
  });
  it("skips the loading toast for fast actions", () => {
    const t = startActionToast("Saving…");
    t.success("Saved");
    vi.advanceTimersByTime(1000);
    expect(calls.map((c) => c.kind)).toEqual(["success"]);
  });
  it("ignores aborted requests", () => {
    const t = startActionToast("Saving…");
    t.error(new DOMException("cancelled", "AbortError"));
    expect(calls).toHaveLength(0);
  });
});

describe("withToast / tryToast", () => {
  it("toasts success and returns the result", async () => {
    await expect(withToast(Promise.resolve(3), { success: (n) => `Got ${n}` })).resolves.toBe(3);
    expect(calls).toEqual([expect.objectContaining({ kind: "success", msg: "Got 3" })]);
  });
  it("toasts the error with the prefix and re-throws", async () => {
    await expect(withToast(Promise.reject(new Error("nope")), { error: "Couldn't delete" })).rejects.toThrow("nope");
    expect(calls).toEqual([expect.objectContaining({ kind: "error", msg: "Couldn't delete: nope" })]);
  });
  it("tryToast resolves undefined on failure", async () => {
    await expect(tryToast(() => Promise.reject(new Error("x")))).resolves.toBeUndefined();
    expect(calls[0]!.kind).toBe("error");
  });
});

describe("mutationToastCache", () => {
  it("toasts a mutation's meta.toast success and error", async () => {
    vi.useRealTimers();
    const qc = new QueryClient({ mutationCache: mutationToastCache() });
    const ok = qc.getMutationCache().build(qc, {
      mutationFn: async (v: { name: string }) => v.name,
      meta: { toast: { success: (d: string) => `Created ${d}` } },
    });
    await ok.execute({ name: "Alpha" });
    expect(calls.at(-1)).toMatchObject({ kind: "success", msg: "Created Alpha" });

    const bad = qc.getMutationCache().build(qc, {
      mutationFn: async () => {
        throw new ApiClientError(403, "forbidden", "Only admins can do that");
      },
      retry: false,
      meta: { toast: { error: "Couldn't save" } },
    });
    await bad.execute(undefined).catch(() => {});
    expect(calls.at(-1)).toMatchObject({ kind: "error", msg: "Couldn't save: Only admins can do that" });
  });
  it("leaves mutations without meta.toast alone", async () => {
    vi.useRealTimers();
    const qc = new QueryClient({ mutationCache: mutationToastCache() });
    await qc.getMutationCache().build(qc, { mutationFn: async () => 1 }).execute(undefined);
    expect(calls).toHaveLength(0);
  });
});

describe("pending UI helpers", () => {
  it("PendingButton disables itself, marks aria-busy and keeps its label as the accessible name", () => {
    const html = renderToStaticMarkup(h(PendingButton, { pending: true }, "Save"));
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Save");
    expect(html).not.toContain('aria-label="Loading"');
    expect(renderToStaticMarkup(h(PendingButton, { pending: false }, "Save"))).not.toContain("aria-busy");
  });
  it("PendingDot renders only when shown and adds no text", () => {
    expect(renderToStaticMarkup(h(PendingDot, { show: false }))).toBe("");
    const dot = renderToStaticMarkup(h(PendingDot, { show: true }));
    expect(dot).toContain("svg");
    expect(dot.replace(/<[^>]+>/g, "")).toBe("");
  });
  it("pendingProps / pendingClass", () => {
    expect(pendingProps(true)).toEqual({ "aria-busy": true, "data-pending": "" });
    expect(pendingProps(false)).toEqual({});
    expect(pendingClass(true)).toContain("opacity-60");
    expect(pendingClass(false)).not.toContain("opacity-60");
  });
  it("usePendingSet tracks running actions by key", async () => {
    vi.useRealTimers();
    let api: ReturnType<typeof usePendingSet<string>> | null = null;
    function Probe() {
      api = usePendingSet<string>();
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(h(Probe)));
    let resolve!: () => void;
    let p!: Promise<void>;
    await act(async () => {
      p = api!.run("a", () => new Promise<void>((r) => (resolve = r)));
    });
    expect(api!.has("a")).toBe(true);
    expect(api!.has("b")).toBe(false);
    await act(async () => {
      resolve();
      await p;
    });
    expect(api!.has("a")).toBe(false);
    await act(async () => root.unmount());
  });
});
