"use client";

/**
 * The actual micro-animations (loaded on first use by celebrate.tsx, so the
 * animation library never weighs on first paint). All quick (150–420 ms).
 */
import { animate } from "motion";

const SPRING = { type: "spring", stiffness: 520, damping: 30, mass: 0.8 } as const;
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** For table rows, animate the cells (a <tr> paints no background of its own). */
function targets(el: HTMLElement): HTMLElement[] {
  if (el.tagName === "TR") return Array.from(el.children) as HTMLElement[];
  return [el];
}

function accent(alpha: number) {
  return `color-mix(in oklab, var(--primary) ${Math.round(alpha * 100)}%, transparent)`;
}

export function enter(el: HTMLElement) {
  for (const t of targets(el)) {
    animate(t, { opacity: [0, 1], transform: el.tagName === "TR" ? ["translateY(-4px)", "translateY(0)"] : ["translateY(-6px) scale(0.98)", "translateY(0) scale(1)"] }, { duration: 0.32, ease: EASE_OUT });
  }
  pulse(el, 0.14, 0.9);
}

/** A brief highlight: a soft primary tint that fades out. */
export function pulse(el: HTMLElement, strength = 0.12, duration = 0.7) {
  if (el.tagName === "TR") {
    for (const t of targets(el)) animate(t, { backgroundColor: [accent(strength), accent(0)] }, { duration, ease: "easeOut" });
    return;
  }
  animate(el, { boxShadow: [`0 0 0 2px ${accent(strength * 2.5)}, 0 0 0 6px ${accent(strength)}`, `0 0 0 0px ${accent(0)}, 0 0 0 0px ${accent(0)}`] }, { duration, ease: "easeOut" });
}

export function settle(el: HTMLElement) {
  if (el.tagName === "TR") return pulse(el, 0.1, 0.6);
  animate(el, { transform: ["scale(0.96) translateY(3px)", "scale(1) translateY(0)"] }, SPRING);
  pulse(el, 0.1, 0.6);
}

export function exit(el: HTMLElement) {
  el.style.pointerEvents = "none";
  const ts = targets(el);
  for (const t of ts) animate(t, { opacity: 0, transform: "scale(0.97)" }, { duration: 0.22, ease: "easeIn" });
  if (el.tagName !== "TR") {
    const h = el.offsetHeight;
    el.style.overflow = "hidden";
    animate(el, { height: [`${h}px`, "0px"], paddingTop: 0, paddingBottom: 0, marginTop: 0, marginBottom: 0, borderWidth: 0 }, { duration: 0.26, delay: 0.14, ease: EASE_OUT });
  }
}

export function restore(el: HTMLElement) {
  el.style.pointerEvents = "";
  el.style.overflow = "";
  for (const t of targets(el)) {
    t.style.height = t.style.paddingTop = t.style.paddingBottom = t.style.marginTop = t.style.marginBottom = t.style.borderWidth = "";
    animate(t, { opacity: 1, transform: "scale(1)" }, { duration: 0.2 });
  }
}

/** Strike-through flourish across the title (element marked data-fx-title). */
export function strike(el: HTMLElement) {
  const title = (el.matches("[data-fx-title]") ? el : el.querySelector<HTMLElement>("[data-fx-title]")) ?? null;
  if (!title) return;
  const range = document.createRange();
  range.selectNodeContents(title);
  const first = range.getClientRects()[0];
  const box = title.getBoundingClientRect();
  const width = Math.min(box.width, first ? first.width : box.width);
  const line = document.createElement("span");
  line.setAttribute("aria-hidden", "true");
  const top = first ? first.top - box.top + first.height / 2 : box.height / 2;
  Object.assign(line.style, {
    position: "absolute",
    left: `${title.offsetLeft}px`,
    top: `${title.offsetTop + top}px`,
    width: `${width}px`,
    height: "1.5px",
    borderRadius: "1px",
    background: "var(--color-emerald-500, #10b981)",
    transformOrigin: "left center",
    pointerEvents: "none",
  } satisfies Partial<CSSStyleDeclaration>);
  const host = title.offsetParent as HTMLElement | null;
  if (!host) return;
  host.appendChild(line);
  animate(line, { transform: ["scaleX(0)", "scaleX(1)"], opacity: [1, 1, 0] }, { duration: 0.42, ease: EASE_OUT, opacity: { duration: 0.75, times: [0, 0.6, 1] } }).then(() => line.remove());
}

/** A small check-circle with a ring of sparks at a screen point. */
export function burst(x: number, y: number) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { position: "fixed", left: `${x}px`, top: `${y}px`, width: "0", height: "0", zIndex: "100", pointerEvents: "none" });
  const size = 22;
  const check = document.createElement("div");
  check.innerHTML =
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="11" fill="#10b981"/>` +
    `<path d="M7 12.5l3.2 3.2L17 9" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg>`;
  Object.assign(check.style, { position: "absolute", left: `${-size / 2}px`, top: `${-size / 2}px`, filter: "drop-shadow(0 2px 6px rgba(16,185,129,.35))" });
  layer.appendChild(check);
  const sparks: HTMLElement[] = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span");
    Object.assign(s.style, {
      position: "absolute",
      left: "-2px",
      top: "-2px",
      width: i % 2 ? "3px" : "4px",
      height: i % 2 ? "3px" : "4px",
      borderRadius: "9999px",
      background: i % 3 === 0 ? "#34d399" : i % 3 === 1 ? "#10b981" : "var(--primary)",
    });
    layer.appendChild(s);
    sparks.push(s);
  }
  document.body.appendChild(layer);
  const path = check.querySelector("path")!;
  animate(check, { transform: ["scale(0.4)", "scale(1.12)", "scale(1)"], opacity: [0, 1, 1] }, { duration: 0.32, ease: EASE_OUT });
  animate(path, { strokeDashoffset: [1, 0] }, { duration: 0.24, delay: 0.1, ease: "easeOut" });
  sparks.forEach((s, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 18 : 24;
    animate(s, { transform: ["translate(0,0) scale(1)", `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r}px) scale(0.2)`], opacity: [1, 0] }, { duration: 0.42, ease: EASE_OUT });
  });
  animate(layer, { opacity: [1, 0] }, { duration: 0.2, delay: 0.5 }).then(() => layer.remove());
}
