import type { FormAccess, FormField, FormSource, TicketMap, Answers } from "@/lib/shared/forms";

export type FormSummaryRow = {
  id: string;
  title: string;
  description: string;
  access: FormAccess;
  /** The first of access_project_ids (kept for older clients). */
  access_project_id: string | null;
  /** access "project": members of any of these projects can fill the form. */
  access_project_ids: string[];
  slug: string;
  accepting: boolean;
  ticket_enabled: boolean;
  ticket_project_id: string | null;
  response_count: number;
  last_response_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** When it was first published; null while nobody can fill it yet. */
  published_at: string | null;
};

/** The part of a form that is drafted and published together. */
export type FormContent = { title: string; description: string; fields: FormField[] };

export type Form = FormSummaryRow & {
  /** Saved but unpublished changes to the title, description and questions. */
  draft: FormContent | null;
  fields: FormField[];
  thank_you: string;
  ticket_status_id: string | null;
  ticket_type_id: string | null;
  ticket_map: Partial<TicketMap>;
  version: number;
};

export type FormResponse = {
  id: string;
  form_id: string;
  number: number;
  answers: Answers;
  submitted_by: string | null;
  source: FormSource;
  /** Slack or Teams details: the sender's chat name (for people without a Workloop account) and the channel. */
  source_meta?: { name?: string | null; channel?: string | null } | null;
  created_at: string;
  work_item_id: string | null;
  ticket_created_by: string | null;
  ticket_created_at: string | null;
  ticket: { id: string; number: number; title: string; deleted_at: string | null; project: { key: string; name: string } | null } | null;
};

export type FieldSummary = {
  id: string;
  type: FormField["type"];
  label: string;
  answered: number;
  counts?: { value: string; count: number }[];
  average?: number | null;
  recent?: string[];
};
export type FormSummary = { total: number; tickets: number; fields: FieldSummary[] };

export type FormSource_ = {
  form_id: string;
  form_title: string;
  form_deleted: boolean;
  response_id: string | null;
  response_number: number | null;
  source: FormSource;
  submitted_at: string | null;
  submitted_by: { user_id: string; display_name: string; avatar_path: string | null } | null;
  public_visitor: boolean;
  /** Slack or Teams name of a sender without a Workloop account. */
  sender_name?: string | null;
  automatic: boolean;
  can_open: boolean;
};
