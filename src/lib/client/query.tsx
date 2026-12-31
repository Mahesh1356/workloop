"use client";

import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { get, set, del, createStore } from "idb-keyval";
import { useState, type ReactNode } from "react";
import { ApiClientError } from "./api";
import { mutationToastCache } from "./action-toast";

// Change to drop every browser's saved data once (v2: saved /me answers with no workspace).
const BUSTER = "workloop-v2";

/** Never save a /me answer without its workspace: the app shell can't start from it. */
function isBrokenMe(key: readonly unknown[], data: unknown): boolean {
  return key[0] === "me" && key.length === 1 && (data as { workspace?: unknown } | undefined)?.workspace == null;
}

function makeClient() {
  return new QueryClient({
    // Mutations with `meta.toast` get one toast that updates in place (loading → success/error).
    mutationCache: mutationToastCache(),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        gcTime: 1000 * 60 * 60 * 24 * 7,
        refetchOnWindowFocus: true,
        networkMode: "offlineFirst",
        retry: (count, err) => {
          if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) return false;
          return count < 2;
        },
      },
      mutations: { networkMode: "online" },
    },
  });
}

/**
 * Fetched data is kept in IndexedDB, so pages show cached data at once (and
 * offline), then refresh in the background.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  const [persister] = useState(() => {
    if (typeof window === "undefined" || typeof indexedDB === "undefined") return undefined;
    const store = createStore("workloop-cache", "queries");
    return createAsyncStoragePersister({
      storage: {
        getItem: (k) => get(k, store),
        setItem: (k, v) => set(k, v, store),
        removeItem: (k) => del(k, store),
      },
      throttleTime: 1500,
    });
  });
  // Server render (no IndexedDB): still provide the client so hooks work during prerender.
  if (!persister) return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        buster: BUSTER,
        maxAge: 1000 * 60 * 60 * 24 * 7,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === "success" && q.meta?.persist !== false && !isBrokenMe(q.queryKey, q.state.data),
        },
      }}
      // Cached data shows at once after a reload, then everything on screen refreshes.
      // cancelRefetch: false leaves requests that are already running alone (no aborted fetches).
      onSuccess={() => void client.invalidateQueries(undefined, { cancelRefetch: false })}
    >
      {children}
    </PersistQueryClientProvider>
  );
}

export async function clearCache() {
  // Also drop pages and files the service worker cached for this person.
  if (typeof navigator !== "undefined") navigator.serviceWorker?.controller?.postMessage({ type: "workloop:clear" });
  const store = createStore("workloop-cache", "queries");
  const { clear } = await import("idb-keyval");
  await clear(store);
}

export { onlineManager };
