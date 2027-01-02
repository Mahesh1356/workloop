"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { ApiClientError, api, del, get, patch, post } from "@/lib/client/api";
import type { Provider, Connection, ConnectionsResponse, CreatedConnection, GitRef } from "./types";

export const ik = {
  connections: (key: string) => ["github-connections", key] as const,
  refs: (itemId: string) => ["git-refs", itemId] as const,
  portal: (key: string) => ["portal-settings", key] as const,
};

export function useConnections(projectKey: string, enabled = true) {
  return useQuery({
    queryKey: ik.connections(projectKey),
    queryFn: ({ signal }) => get<ConnectionsResponse>(`/integrations/github/projects/${projectKey}/connections`, signal),
    enabled,
    refetchInterval: 30_000,
    retry: (n, e) => n < 2 && !(e instanceof ApiClientError && [403, 404].includes(e.status)),
  });
}

export function useCreateConnection(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { name?: string | null; move_to_done_on_merge?: boolean; done_on_fixes_commit?: boolean; provider?: Provider }) =>
      post<CreatedConnection>(`/integrations/github/projects/${projectKey}/connections`, b),
    onSuccess: () => {
      toast.success("Repository connection created");
      return qc.invalidateQueries({ queryKey: ik.connections(projectKey) });
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't create the connection")),
  });
}

export function useUpdateConnection(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ c, patch: p }: { c: Connection; patch: Partial<Pick<Connection, "name" | "move_to_done_on_merge" | "done_on_fixes_commit">> }) =>
      patch<{ connection: Connection }>(`/integrations/github/connections/${c.id}`, { version: c.version, ...p }),
    onSettled: () => qc.invalidateQueries({ queryKey: ik.connections(projectKey) }),
    onSuccess: () => toast.success("Connection saved"),
    onError: (e: Error & { code?: string }) =>
      toast.error(e.code === "version_conflict" ? "This connection changed meanwhile. Try again." : errorText(e, "Couldn't save the connection")),
  });
}

export function useDeleteConnection(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/integrations/github/connections/${id}`),
    onSuccess: () => {
      toast.success("Connection removed");
      return qc.invalidateQueries({ queryKey: ik.connections(projectKey) });
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't remove the connection")),
  });
}

export function useRotateSecret() {
  return useMutation({
    mutationFn: (id: string) => post<{ secret: string }>(`/integrations/github/connections/${id}/secret`),
    meta: { busy: "Making a new secret…" },
    onSuccess: () => toast.success("New secret generated"),
    onError: (e: Error) => toast.error(errorText(e, "Couldn't generate a new secret")),
  });
}

export function useGitRefs(itemId: string) {
  return useQuery({
    queryKey: ik.refs(itemId),
    queryFn: ({ signal }) => get<{ refs: GitRef[] }>(`/integrations/github/items/${itemId}`, signal).then((r) => r.refs),
    staleTime: 30_000,
  });
}

export function useUnlinkRef(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/integrations/github/refs/${id}`),
    onSuccess: () => {
      toast.success("Unlinked from GitHub");
      return qc.invalidateQueries({ queryKey: ik.refs(itemId) });
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't unlink")),
  });
}

export function usePortalSettings(projectKey: string, enabled = true) {
  return useQuery({
    queryKey: ik.portal(projectKey),
    queryFn: ({ signal }) => get<{ enabled: boolean; portal_path: string }>(`/portal/${projectKey}/settings`, signal),
    enabled,
  });
}

export function useSetPortal(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api_put(`/portal/${projectKey}/settings`, { enabled }),
    onSuccess: (d) => {
      qc.setQueryData(ik.portal(projectKey), d);
      toast.success(d.enabled ? "Client portal is on" : "Client portal is off");
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't change the client portal")),
  });
}

function api_put(path: string, body: unknown) {
  return api<{ enabled: boolean; portal_path: string }>(path, { method: "PUT", body });
}
