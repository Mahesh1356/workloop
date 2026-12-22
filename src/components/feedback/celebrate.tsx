"use client";

/**
 * Micro-animations for tickets, driven by tiny signals:
 *
 *   signalItem(id, "created" | "edited" | "moved" | "done" | "deleted" | "restored")
 *     call after a write succeeds (or when a delete starts).
 *   <div ref={fxRef(id)}> / useItemFx(id)
 *     attach to the element that shows the ticket (board card, list row,
 *     detail title). Mark the title text with data-fx-title for the
 *     strike-through flourish when it is marked done.
 *
 * created: fades/slides in on mount · edited: highlight pulse · moved: settles
 * with a spring · done: check-circle burst, strike-through and a soft tick ·
 * deleted: fades and collapses. Nothing animates under prefers-reduced-motion
 * (the done tick still plays unless sounds are muted).
 */
import { useMemo, type RefCallback } from "react";
import { playSound } from "./sounds";

export type ItemFx = "created" | "edited" | "moved" | "done" | "deleted" | "restored";

type Fx = typeof import("./fx");
let fxModule: Promise<Fx> | null = null;
function loadFx(): Promise<Fx> {
  fxModule ??= import("./fx");
  return fxModule;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Signals remembered briefly so an element that mounts a moment later (after a refetch) still animates. */
const recent = new Map<string, { kind: ItemFx; at: number }>();
const elements = new Map<string, Set<HTMLElement>>();
const MOUNT_WINDOW_MS = 4000;
let lastPointer: { x: number; y: number; at: number } | null = null;
let pointerTracked = false;

function trackPointer() {
  if (pointerTracked || typeof window === "undefined") return;
  pointerTracked = true;
  const on = (e: PointerEvent) => {
    lastPointer = { x: e.clientX, y: e.clientY, at: Date.now() };
  };
  window.addEventListener("pointerup", on, { capture: true, passive: true });
}

if (typeof window !== "undefined") trackPointer();

function visible(el: HTMLElement) {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
}

function play(fx: Fx, el: HTMLElement, kind: ItemFx) {
  switch (kind) {
    case "created":
      return fx.enter(el);
    case "edited":
      return fx.pulse(el);
    case "moved":
      return fx.settle(el);
    case "done":
      fx.settle(el);
      return fx.strike(el);
    case "deleted":
      return fx.exit(el);
    case "restored":
      return fx.restore(el);
  }
}

/** Where the done burst goes: on the ticket element, or where the person just clicked. */
function burstPoint(els: HTMLElement[]): { x: number; y: number } | null {
  const el = els.find(visible);
  if (el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + Math.min(22, r.width / 2), y: r.top + Math.min(20, r.height / 2) };
  }
  if (lastPointer && Date.now() - lastPointer.at < 1500) return { x: lastPointer.x, y: lastPointer.y };
  return null;
}

export function signalItem(id: string | null | undefined, kind: ItemFx) {
  if (!id || typeof window === "undefined") return;
  trackPointer();
  if (kind === "done") playSound("done");
  recent.set(id, { kind, at: Date.now() });
  if (recent.size > 200) {
    const cutoff = Date.now() - MOUNT_WINDOW_MS;
    for (const [k, v] of recent) if (v.at < cutoff) recent.delete(k);
  }
  if (prefersReducedMotion()) return;
  const els = [...(elements.get(id) ?? [])].filter((e) => e.isConnected);
  if (!els.length && kind !== "done") return;
  void loadFx().then((fx) => {
    for (const el of els) play(fx, el, kind);
    if (kind === "done") {
      const p = burstPoint(els);
      if (p) fx.burst(p.x, p.y);
    }
  });
}

/** Animate a newly created ticket wherever it shows up next (e.g. after the list refetches). */
function onMount(id: string, el: HTMLElement) {
  const r = recent.get(id);
  if (!r || Date.now() - r.at > MOUNT_WINDOW_MS) return;
  if (r.kind !== "created" && r.kind !== "moved" && r.kind !== "done") return;
  if (prefersReducedMotion()) return;
  if (r.kind === "created") recent.set(id, { kind: "edited", at: 0 }); // animate the first appearance only
  void loadFx().then((fx) => {
    if (!el.isConnected) return;
    if (r.kind === "created") fx.enter(el);
    else fx.settle(el);
  });
}

const noop = () => {};
const refCache = new Map<string, RefCallback<HTMLElement>>();

/** A stable ref callback for a ticket element (usable inside .map()). */
export function fxRef(id: string): RefCallback<HTMLElement> {
  let cb = refCache.get(id);
  if (!cb) {
    cb = (el: HTMLElement | null) => {
      if (!el) return;
      let set = elements.get(id);
      if (!set) elements.set(id, (set = new Set()));
      set.add(el);
      onMount(id, el);
      return () => {
        const s = elements.get(id);
        if (!s) return;
        s.delete(el);
        if (!s.size) elements.delete(id);
      };
    };
    if (refCache.size > 2000) refCache.clear();
    refCache.set(id, cb);
  }
  return cb;
}

/** Hook form of fxRef for components that render one ticket. */
export function useItemFx<T extends HTMLElement = HTMLElement>(id: string | null | undefined): RefCallback<T> {
  return useMemo(() => (id ? (fxRef(id) as RefCallback<T>) : noop), [id]);
}

/** Pick the right signal after a ticket update. */
export function fxForUpdate(patch: Record<string, unknown>, opts: { doneNow?: boolean; wasDone?: boolean } = {}): ItemFx {
  if ("status_id" in patch) return opts.doneNow && !opts.wasDone ? "done" : "moved";
  return "edited";
}
