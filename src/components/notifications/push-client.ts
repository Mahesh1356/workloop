"use client";

/**
 * Browser push on this device. The permission prompt is shown only from
 * enablePush(), which the settings page calls on a button click.
 */
import { del, post } from "@/lib/client/api";

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
}

export function pushPermission(): NotificationPermission | "unsupported" {
  return pushSupported() ? Notification.permission : "unsupported";
}

/**
 * The service worker that handles pushes: in production the app's own /sw.js
 * (which loads /sw-push.js) when there is one, otherwise /sw-push.js on its
 * own. Development always uses /sw-push.js, which caches nothing, so the dev
 * server's code is never served stale.
 */
async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  let script = "/sw-push.js";
  if (process.env.NODE_ENV === "production") {
    try {
      const r = await fetch("/sw.js", { method: "HEAD", cache: "no-store" });
      if (r.ok && (r.headers.get("content-type") ?? "").includes("javascript")) script = "/sw.js";
    } catch {
      /* offline: use the push worker */
    }
  }
  await navigator.serviceWorker.register(script, { scope: "/" });
  return navigator.serviceWorker.ready;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export class PushPermissionError extends Error {}

/** Ask for permission, subscribe this browser and register it with the server. */
export async function enablePush(publicKey: string): Promise<PushSubscription> {
  if (!pushSupported()) throw new PushPermissionError("This browser doesn't support notifications");
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") {
    throw new PushPermissionError(
      perm === "denied" ? "Notifications are blocked for this site. Allow them in your browser's site settings, then try again." : "Permission wasn't granted",
    );
  }
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  const wanted = keyBytes(publicKey);
  if (sub) {
    // A subscription made with another server key can't receive our pushes.
    const have = sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (!have || have.length !== wanted.length || have.some((b, i) => b !== wanted[i])) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await post("/push/subscriptions", { endpoint: json.endpoint, keys: json.keys });
  return sub;
}

/** Stop pushes to this browser. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});
  await del("/push/subscriptions", { endpoint });
}
