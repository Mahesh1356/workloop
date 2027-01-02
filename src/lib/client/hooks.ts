"use client";

import { useQuery, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { get } from "./api";
import type { Me, PersonLite, ProjectSummary, SpaceSummary } from "./types";
import { setSiteUrl, siteOrigin } from "./site-url";

export const qk = {
  me: ["me"] as const,
  projects: ["projects"] as const,
  project: (key: string) => ["project", key] as const,
  spaces: ["spaces"] as const,
  people: ["people"] as const,
};

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: ({ signal }) =>
      get<Me>("/me", signal).then((me) => {
        setSiteUrl(me.site_url);
        return me;
      }),
    staleTime: 60_000,
  });
}

/**
 * The address to put in links people copy or share (ticket and doc links, form links, webhook and
 * AI connection addresses): the workspace's site address, such as a custom domain, or else the
 * address this page is open on.
 */
export function useSiteUrl(): string {
  const { data } = useMe();
  if (data?.site_url) return data.site_url.replace(/\/+$/, "");
  return siteOrigin();
}

export function useProjects() {
  return useQuery({
    queryKey: qk.projects,
    queryFn: ({ signal }) => get<{ projects: ProjectSummary[] }>("/projects", signal).then((r) => r.projects),
  });
}

export function useSpaces() {
  return useQuery({
    queryKey: qk.spaces,
    queryFn: ({ signal }) => get<{ spaces: SpaceSummary[] }>("/spaces", signal).then((r) => r.spaces),
  });
}

export function usePeople() {
  return useQuery({
    queryKey: qk.people,
    queryFn: ({ signal }) => get<{ people: PersonLite[] }>("/people", signal).then((r) => r.people),
    staleTime: 5 * 60_000,
  });
}

export function isAdmin(me: Me | undefined) {
  return me?.user.workspace_role === "owner" || me?.user.workspace_role === "admin";
}

/** Stable address for a stored file or avatar (the API checks access, then redirects). */
export function fileUrl(id: string, thumb = false) {
  return `/api/v1/files/${id}${thumb ? "?thumb=1" : ""}`;
}
export function avatarUrl(path: string | null | undefined) {
  return path ? `/api/v1/files/avatar?path=${encodeURIComponent(path)}` : undefined;
}

/** Invalidate several query keys at once (WL-92: one helper instead of repeating
 *  qc.invalidateQueries({ queryKey }) in every feature's mutation hooks). */
export function invalidateKeys(qc: QueryClient, ...keys: QueryKey[]) {
  return Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
}
