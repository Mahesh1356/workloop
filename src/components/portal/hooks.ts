"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiClientError, get } from "@/lib/client/api";
import type { PortalData, PortalList } from "./types";

export function usePortalList() {
  return useQuery({ queryKey: ["portal"], queryFn: ({ signal }) => get<PortalList>("/portal", signal), staleTime: 60_000 });
}

export function usePortal(key: string) {
  return useQuery({
    queryKey: ["portal", key],
    queryFn: ({ signal }) => get<PortalData>(`/portal/${encodeURIComponent(key)}`, signal),
    retry: (n, e) => n < 2 && !(e instanceof ApiClientError && e.status === 404),
  });
}
