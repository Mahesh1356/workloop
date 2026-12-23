"use client";

import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/client/api";
import type { Me } from "@/lib/client/types";
import type { PermissionInfo, Role, RoleScope } from "@/lib/shared/permissions";

export type RolesResponse = {
  roles: Role[];
  usage: Record<string, { people: number; members: number; invites: number }> | null;
  catalog: { workspace: PermissionInfo[]; project: PermissionInfo[]; allowed: { workspace: Record<string, string[]>; project: Record<string, string[]> } };
};

export const rolesKey = ["roles"] as const;

/** All workspace and project roles with the permission catalog. */
export function useRoles() {
  return useQuery({ queryKey: rolesKey, queryFn: ({ signal }) => get<RolesResponse>("/roles", signal), staleTime: 60_000 });
}

export function rolesOf(data: RolesResponse | undefined, scope: RoleScope): Role[] {
  return (data?.roles ?? []).filter((r) => r.scope === scope);
}

/** Does the signed-in person's workspace role hold this permission? */
export function can(me: Me | undefined, perm: string): boolean {
  return !!me?.permissions?.includes(perm);
}
