"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { del, get, patch, post, qs } from "@/lib/client/api";
import { invalidateKeys } from "@/lib/client/hooks";
import type { Enum } from "@/lib/client/types";
import { itemKeys } from "@/components/items/hooks/queries";
import type { Component } from "@/components/items/types";

/** A component with its ticket counts, as the Components page lists it. */
export type ComponentRow = Component & { project_id: string; version: number; total: number; done: number };
export type ComponentInput = { name: string; description: string | null; lead_id: string | null; default_assignee_id: string | null };

const componentsKey = (key: string) => ["project-components", key] as const;
const base = (key: string) => `/projects/${encodeURIComponent(key)}/components`;

/** The page itself, ticket pickers and filters (project meta), lists and boards all show components. */
const refresh = (qc: QueryClient, key: string) => invalidateKeys(qc, componentsKey(key), itemKeys.meta(key), itemKeys.project(key), ["planning"]);

export function useComponents(key: string) {
  return useQuery({
    queryKey: componentsKey(key),
    queryFn: ({ signal }) => get<{ my_role: Enum<"project_role">; items: ComponentRow[] }>(base(key), signal),
  });
}

export function useSaveComponent(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version, ...b }: ComponentInput & { id?: string; version?: number }) => (id ? patch(`${base(key)}/${id}`, { version, ...b }) : post(base(key), b)),
    onSettled: () => refresh(qc, key),
  });
}

export function useDeleteComponent(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, moveTo }: { id: string; moveTo: string | null }) => del<{ ok: true; moved: number }>(`${base(key)}/${id}${qs({ move_to: moveTo ?? undefined })}`),
    onSettled: () => refresh(qc, key),
  });
}
