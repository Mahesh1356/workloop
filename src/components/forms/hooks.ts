"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, get, post } from "@/lib/client/api";
import type { Form, FormResponse, FormSource_, FormSummary, FormSummaryRow } from "./types";
import { invalidateKeys } from "@/lib/client/hooks";

export const formKeys = {
  all: ["forms"] as const,
  one: (id: string) => ["forms", id] as const,
  responses: (id: string, page: number, tickets: string) => ["forms", id, "responses", page, tickets] as const,
  summary: (id: string) => ["forms", id, "summary"] as const,
  source: (itemId: string) => ["item-form-source", itemId] as const,
  projectForms: (key: string) => ["project-forms", key] as const,
  save: (id: string) => ["form-save", id] as const,
};

export function useForms() {
  return useQuery({ queryKey: formKeys.all, queryFn: ({ signal }) => get<{ managed: FormSummaryRow[]; shared: FormSummaryRow[] }>("/forms", signal) });
}

export function useForm(id: string) {
  return useQuery({ queryKey: formKeys.one(id), queryFn: ({ signal }) => get<{ form: Form }>(`/forms/${id}`, signal).then((r) => r.form) });
}

export const PAGE_SIZE = 25;
export function useResponses(id: string, page: number, tickets: "all" | "with" | "without" = "all") {
  return useQuery({
    queryKey: formKeys.responses(id, page, tickets),
    queryFn: ({ signal }) =>
      get<{ responses: FormResponse[]; total: number }>(`/forms/${id}/responses?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}&tickets=${tickets}`, signal),
    placeholderData: keepPreviousData,
  });
}

export function useFormSummary(id: string, enabled = true) {
  return useQuery({ queryKey: formKeys.summary(id), queryFn: ({ signal }) => get<FormSummary>(`/forms/${id}/summary`, signal), enabled });
}

/** Save part of a form; the cache takes the saved form so the next save sends the right version. */
export function useSaveForm(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: formKeys.save(id),
    // One save at a time per form, each with the newest version this browser has, so two
    // quick changes (a setting, then another) don't collide with each other.
    scope: { id: `form-save-${id}` },
    mutationFn: ({ version, ...changes }: Partial<Form> & { version: number }) => {
      const latest = Math.max(version, qc.getQueryData<Form>(formKeys.one(id))?.version ?? 0);
      return api<{ form: Form }>(`/forms/${id}`, { method: "PATCH", body: { version: latest, ...changes }, quiet: true }).then((r) => r.form);
    },
    onSuccess: (form) => {
      qc.setQueryData(formKeys.one(id), form);
      qc.invalidateQueries({ queryKey: formKeys.all, exact: true });
    },
  });
}

/** Publish: the first time the link starts working; after that the saved changes go live. */
export function usePublishForm(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: number) => post<{ form: Form }>(`/forms/${id}/publish`, { version }).then((r) => r.form),
    onSuccess: (form) => {
      qc.setQueryData(formKeys.one(id), form);
      qc.invalidateQueries({ queryKey: formKeys.all, exact: true });
    },
  });
}

/** Throw away the unpublished changes. */
export function useDiscardFormDraft(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: number) => del<{ form: Form }>(`/forms/${id}/draft`, { version }).then((r) => r.form),
    onSuccess: (form) => qc.setQueryData(formKeys.one(id), form),
  });
}

export function useCreateForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title?: string) => post<{ form: Form }>("/forms", title ? { title } : {}).then((r) => r.form),
    onSuccess: (form) => {
      qc.setQueryData(formKeys.one(form.id), form);
      qc.invalidateQueries({ queryKey: formKeys.all });
    },
  });
}

export function useTrashForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/forms/${id}`),
    onSettled: () => invalidateKeys(qc, formKeys.all),
  });
}

export function useRestoreForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post(`/forms/${id}`, { restore: true }),
    onSettled: () => invalidateKeys(qc, formKeys.all),
  });
}

export function useResponseTicket(formId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rid, project_id, status_id }: { rid: string; project_id?: string; status_id?: string | null }) =>
      post<{ item: { key: string; number: number; project_key: string } }>(`/forms/${formId}/responses/${rid}/ticket`, { project_id, status_id }).then((r) => r.item),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["forms", formId] });
    },
  });
}

export function useDeleteResponse(formId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rid: string) => del(`/forms/${formId}/responses/${rid}`),
    onSettled: () => invalidateKeys(qc, ["forms", formId]),
  });
}

export function useItemFormSource(itemId: string, enabled: boolean) {
  return useQuery({
    queryKey: formKeys.source(itemId),
    queryFn: ({ signal }) => get<{ source: FormSource_ | null }>(`/items/${itemId}/form-source`, signal).then((r) => r.source),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useProjectForms(key: string | undefined) {
  return useQuery({
    queryKey: formKeys.projectForms(key ?? ""),
    queryFn: ({ signal }) => get<{ forms: { id: string; title: string; tickets: number }[] }>(`/projects/${key}/forms`, signal).then((r) => r.forms),
    enabled: !!key,
    staleTime: 60_000,
  });
}

export function formLink(slug: string) {
  return typeof window !== "undefined" ? `${window.location.origin}/f/${slug}` : `/f/${slug}`;
}
