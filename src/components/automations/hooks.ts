"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, patch, post } from "@/lib/client/api";
import { invalidateKeys } from "@/lib/client/hooks";
import type { FlowGraph, NodeType } from "@/lib/shared/automations/graph";

export type Flow = {
  id: string;
  project_id: string;
  name: string;
  description: string;
  enabled: boolean;
  trigger_kind: string;
  graph: FlowGraph;
  draft_graph: FlowGraph | null;
  draft_by: string | null;
  draft_at: string | null;
  made_by_ai: boolean;
  template_key: string | null;
  webhook_token_prefix: string | null;
  health: "ok" | "loop" | "error";
  health_detail: { chain?: string[]; message?: string; at?: string } | null;
  last_run_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

export type RunRow = {
  id: string;
  rule_id: string;
  project_id: string;
  item_id: string | null;
  status: "queued" | "running" | "waiting" | "done" | "failed" | "skipped" | "cancelled" | "blocked";
  current_node: string | null;
  wait_kind: string | null;
  wait_until: string | null;
  attempts: number;
  error: string | null;
  source: string;
  started_by: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  item?: { number: number; title: string } | null;
};

export type RunStep = { id?: string; node_id: string; node_type: string; status: "done" | "skipped" | "failed" | "waiting"; summary: string; error: string | null; ms: number; created_at?: string };

export type FlowList = {
  flows: Flow[];
  run_counts: { rule_id: string; runs: number; failed: number; waiting: number }[];
  can_manage: boolean;
  paused: boolean;
  workspace_enabled: boolean;
  ai_can_enable: boolean;
  max_flows: number;
};

export const automationKeys = {
  list: (key: string) => ["automations", key.toUpperCase()] as const,
  one: (id: string) => ["automation", id] as const,
  runs: (id: string) => ["automation", id, "runs"] as const,
  run: (id: string) => ["automation-run", id] as const,
  templates: ["automation-templates"] as const,
  item: (itemId: string) => ["item-automations", itemId] as const,
  approvals: ["my-approvals"] as const,
};

export function useFlows(key: string) {
  return useQuery({ queryKey: automationKeys.list(key), queryFn: ({ signal }) => get<FlowList>(`/projects/${encodeURIComponent(key)}/automations`, signal), refetchInterval: 15_000 });
}

/** One flow. Polls every 5 seconds so changes made by someone else (or their AI) show up live. */
export function useFlow(id: string) {
  return useQuery({
    queryKey: automationKeys.one(id),
    queryFn: ({ signal }) => get<{ flow: Flow; runs: RunRow[]; project: { id: string; key: string; name: string; lead_id: string | null; automations_paused: boolean }; can_manage: boolean }>(`/automations/${id}`, signal),
    refetchInterval: 5_000,
  });
}

export function useRuns(id: string) {
  return useQuery({ queryKey: automationKeys.runs(id), queryFn: ({ signal }) => get<{ runs: RunRow[]; has_more: boolean }>(`/automations/${id}/runs?limit=50`, signal), refetchInterval: 10_000 });
}

export function useRun(runId: string | null) {
  return useQuery({
    queryKey: automationKeys.run(runId ?? ""),
    queryFn: ({ signal }) => get<{ run: RunRow & { graph: FlowGraph }; steps: RunStep[]; approvals: { id: string; node_id: string; question: string; status: string; note: string | null }[] }>(`/automations/runs/${runId}`, signal),
    enabled: !!runId,
  });
}

export type TemplateList = {
  built_in: { key: string; name: string; description: string; category: string; trigger: string | null; chain: NodeType[] }[];
  saved: { id: string; name: string; description: string; steps: number; created_at: string; created_by: string | null; trigger: string | null; chain: NodeType[] }[];
};
export function useTemplates(enabled = true) {
  return useQuery({ queryKey: automationKeys.templates, queryFn: ({ signal }) => get<TemplateList>("/automations/templates", signal), enabled, staleTime: 60_000 });
}

export function useCreateFlow(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { name: string; description?: string; graph: FlowGraph }) => post<{ flow: Flow; webhook_token: string | null }>(`/projects/${encodeURIComponent(key)}/automations`, b),
    onSuccess: () => invalidateKeys(qc, automationKeys.list(key)),
    meta: { toast: { loading: "Creating the flow…", error: "Couldn't create the flow" } },
  });
}

/** A template built for this project, to load into a flow that's already open. Saves nothing. */
export function useTemplateGraph(key: string) {
  return useMutation({
    mutationFn: (b: { template: string }) => post<{ name: string; description: string | null; graph: FlowGraph }>(`/projects/${encodeURIComponent(key)}/automations/template-graph`, b),
    meta: { toast: { error: "Couldn't load the template" } },
  });
}

export function useUseTemplate(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { template: string; name?: string }) => post<{ flow: Flow; webhook_token: string | null }>(`/projects/${encodeURIComponent(key)}/automations/from-template`, b),
    onSuccess: () => invalidateKeys(qc, automationKeys.list(key)),
    meta: { toast: { error: "Couldn't copy the template" } },
  });
}

export function useSaveFlow(id: string, key?: string) {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: `flow-save-${id}` },
    mutationFn: (b: { version: number; name?: string; description?: string; graph?: FlowGraph; enabled?: boolean }) =>
      patch<{ flow: Flow; draft: boolean; webhook_token: string | null }>(`/automations/${id}`, b),
    onSuccess: (r) => {
      qc.setQueryData(automationKeys.one(id), (old: unknown) => (old ? { ...(old as object), flow: r.flow } : old));
      if (key) void invalidateKeys(qc, automationKeys.list(key));
    },
  });
}

export function useDraftAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { action: "use" | "discard"; version: number }) => post<{ flow: Flow }>(`/automations/${id}/draft`, b),
    onSuccess: () => invalidateKeys(qc, automationKeys.one(id)),
    meta: { toast: { loading: (v: { action: string }) => (v.action === "use" ? "Switching to the new version…" : "Discarding the draft…"), success: (_d: unknown, v: { action: string }) => (v.action === "use" ? "Using the new version" : "Draft discarded"), error: "Couldn't change the draft" } },
  });
}

export function useDeleteFlow(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/automations/${id}`),
    onSuccess: () => invalidateKeys(qc, automationKeys.list(key)),
    meta: { toast: { loading: "Deleting the flow…", success: "Flow deleted", error: "Couldn't delete the flow" } },
  });
}

export function useDryRun(id: string) {
  return useMutation({
    mutationFn: (b: { item?: string; graph?: FlowGraph }) => post<{ run_id: string; ticket: { id: string; key: string } | null; status: string; steps: RunStep[]; error: string | null }>(`/automations/${id}/dry-run`, b),
  });
}

export function useRunAction(flowId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { runId: string; action: "retry" | "cancel" }) => post(`/automations/runs/${b.runId}`, { action: b.action }),
    onSuccess: (_d, v) => invalidateKeys(qc, automationKeys.runs(flowId), automationKeys.run(v.runId), automationKeys.one(flowId)),
    meta: { toast: { loading: (v: { action: string }) => (v.action === "retry" ? "Retrying the run…" : "Cancelling the run…"), success: (_d: unknown, v: { action: string }) => (v.action === "retry" ? "Retrying" : "Run cancelled"), error: "Couldn't change the run" } },
  });
}

export function usePauseProject(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) => patch<{ paused: boolean }>(`/projects/${encodeURIComponent(key)}/automations/settings`, { paused }),
    onSuccess: () => invalidateKeys(qc, automationKeys.list(key)),
    meta: { toast: { loading: (v: boolean) => (v ? "Pausing every flow…" : "Starting flows again…"), success: (d: { paused: boolean }) => (d.paused ? "All flows paused" : "Flows running again"), error: "Couldn't change it" } },
  });
}

export function useNewHookAddress(id: string) {
  return useMutation({ mutationFn: () => post<{ token: string; url: string }>(`/automations/${id}/webhook`, {}), meta: { toast: { loading: "Making a new webhook address…", error: "Couldn't make a new address" } } });
}

export function useSaveAsTemplate(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { name?: string; description?: string }) => post(`/automations/${id}/template`, b),
    onSuccess: () => invalidateKeys(qc, automationKeys.templates),
    meta: { toast: { loading: "Saving as a template…", success: "Saved as a template", error: "Couldn't save the template" } },
  });
}

// ------------------------------------------------------------------ ticket side

export type ItemAutomations = {
  manual: { id: string; name: string; description: string }[];
  approvals: { id: string; question: string; assignee_id: string | null; status: string; expires_at: string | null; created_at: string; rule: { id: string; name: string } | null; assignee: { user_id: string; display_name: string; avatar_path: string | null } | null }[];
  runs: { id: string; rule_id: string; status: string; source: string; error: string | null; created_at: string; finished_at: string | null; rule: { name: string } | null }[];
};

export function useItemAutomations(itemId: string | undefined) {
  return useQuery({
    queryKey: automationKeys.item(itemId ?? ""),
    queryFn: ({ signal }) => get<ItemAutomations>(`/items/${itemId}/automations`, signal),
    enabled: !!itemId,
    staleTime: 15_000,
  });
}

export function useRunManual(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (flowId: string) => post<{ run_id: string; status: string; steps: RunStep[]; error: string | null }>(`/items/${itemId}/automations`, { flow_id: flowId }),
    onSettled: () => invalidateKeys(qc, automationKeys.item(itemId), ["items"], ["item"]),
  });
}

export function useAnswerApproval(itemId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { id: string; decision: "approved" | "rejected"; note?: string }) => post<{ status: string; run_status: string }>(`/automations/approvals/${b.id}`, { decision: b.decision, note: b.note }),
    onSettled: () => invalidateKeys(qc, automationKeys.approvals, ...(itemId ? [automationKeys.item(itemId), ["items"], ["item"]] : [])),
    meta: { toast: { success: (_d: unknown, v: { decision: string }) => (v.decision === "approved" ? "Approved" : "Rejected"), error: "Couldn't send your answer" } },
  });
}

export function useMyApprovals() {
  return useQuery({
    queryKey: automationKeys.approvals,
    queryFn: ({ signal }) =>
      get<{ approvals: { id: string; question: string; created_at: string; expires_at: string | null; item_id: string | null; rule: { id: string; name: string } | null; item: { number: number; title: string; project: { key: string } | null } | null }[] }>("/automations/approvals", signal),
    refetchInterval: 60_000,
  });
}
