"use client";

import { useMutation } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProjectIcon } from "@/components/common/item-meta";
import { useProjects } from "@/lib/client/hooks";
import { post } from "@/lib/client/api";
import { useInvalidateProject } from "../hooks";

export type CopyKind = "labels" | "statuses" | "types" | "priorities" | "fields";

const NOUN: Record<CopyKind, [one: string, many: string]> = {
  labels: ["label", "labels"],
  statuses: ["status", "statuses"],
  types: ["ticket type", "ticket types"],
  priorities: ["priority", "priorities"],
  fields: ["custom field", "custom fields"],
};

/**
 * "Copy from project": adds the other project's items that this one doesn't have yet,
 * matched by name. Nothing here is changed or removed, so tickets are untouched.
 */
export function CopyFromProject({ projectKey, kind }: { projectKey: string; kind: CopyKind }) {
  const { data: projects } = useProjects();
  const invalidate = useInvalidateProject();
  const [one, many] = NOUN[kind];
  const others = (projects ?? []).filter((x) => x.key !== projectKey && !x.archived_at);
  const copy = useMutation({
    mutationFn: (from: string) => post<{ copied: number }>(`/projects/${projectKey}/${kind}/copy`, { from }),
    meta: {
      toast: {
        loading: `Copying ${many}…`,
        success: (r: { copied: number }) => (r.copied ? `Copied ${r.copied} ${r.copied === 1 ? one : many}` : `This project already has all of those ${many}`),
        error: `Couldn't copy the ${many}`,
      },
    },
    onSettled: () => invalidate(projectKey),
  });
  if (!others.length) return null;
  return (
    <Select value="" onValueChange={(v) => v && copy.mutate(v)} disabled={copy.isPending}>
      <SelectTrigger size="sm" className="w-auto gap-1.5" aria-label={`Copy ${many} from another project`}>
        <Copy className="size-3.5" /> <SelectValue placeholder="Copy from project" />
      </SelectTrigger>
      <SelectContent align="end">
        {others.map((x) => (
          <SelectItem key={x.key} value={x.key}><ProjectIcon project={x} className="size-4 text-[8px]" /> {x.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
