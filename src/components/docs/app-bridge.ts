"use client";

/** Messages from the editor page to the Workloop phone app (its WebView's WorkloopApp channel). */
export type AppMessage =
  | { type: "ready" }
  | { type: "saved"; version: number; title: string }
  | { type: "openItem"; projectKey: string; number: number }
  | { type: "openDoc"; id: string }
  | { type: "error"; message: string };

type Bridge = { postMessage: (s: string) => void };

export function appBridge(): Bridge | null {
  if (typeof window === "undefined") return null;
  const b = (window as unknown as { WorkloopApp?: Bridge }).WorkloopApp;
  return b && typeof b.postMessage === "function" ? b : null;
}

export function toApp(msg: AppMessage) {
  try {
    appBridge()?.postMessage(JSON.stringify(msg));
  } catch {
    /* the app went away */
  }
}
