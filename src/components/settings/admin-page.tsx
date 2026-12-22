"use client";

import type { ReactNode } from "react";
import { isAdmin, useMe } from "@/lib/client/hooks";
import { AdminOnly } from "./settings-nav";

/** Render children only for owners and admins. */
export function AdminGate({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  if (!me) return null;
  if (!isAdmin(me)) return <AdminOnly />;
  return <>{children}</>;
}
