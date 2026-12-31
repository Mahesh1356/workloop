import "server-only";
import { z, type ZodType } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import type { Db } from "@/lib/server/supabase";
import { hexColor, iconName, keyIdParams, keyParams, resolveProject, type ProjectRole } from "./project";

type Table = "statuses" | "work_item_types" | "labels" | "custom_fields" | "project_priorities" | "project_components";

type Spec = {
  table: Table;
  label: string;
  /** Who may write (RLS agrees: labels are editable by project members, the rest by admins). */
  writeRole: ProjectRole;
  create: ZodType<Record<string, unknown>>;
  patch: ZodType<Record<string, unknown>>;
  /** Column used to order lists; tables with `position` get new rows appended at the end. */
  positioned: boolean;
  /** Optional SQL function that deletes and moves tickets: (id, target) => moved count. */
  deleteRpc?: "delete_status" | "delete_item_type" | "delete_priority" | "delete_component";
};

// The table is chosen at runtime from a union, which Supabase's per-table generics can't express; rows are validated by the zod specs below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const t = (db: Db, table: Table) => db.from(table) as any;

async function rowOf(db: Db, table: Table, projectId: string, id: string, label: string) {
  const row = must(await t(db, table).select("id").eq("id", id).eq("project_id", projectId).maybeSingle(), `${label} not found`);
  if (!row) throw notFound(`${label} not found`);
}

/** List + create handlers for /projects/[key]/<things>. */
/** Which part of a project's setup a list belongs to, for usage statistics (WL-55). */
const CUSTOMISED_PART: Record<string, string> = {
  statuses: "statuses",
  work_item_types: "types",
  labels: "labels",
  project_priorities: "priorities",
  custom_fields: "fields",
};

export function listCreate(spec: Spec) {
  const GET = route({ params: keyParams }, async ({ db, params }) => {
    const ref = await resolveProject(db, params.key);
    let q = t(db, spec.table).select("*").eq("project_id", ref.id);
    q = spec.positioned ? q.order("position").order("created_at") : q.order("name");
    return { items: must(await q) };
  });

  // Components have no usage event yet: the statistics collector has to know a new one first (see ARCHITECTURE.md).
  const usage = spec.table === "project_components" ? undefined : `project_customised:${CUSTOMISED_PART[spec.table] ?? "fields"}`;
  const POST = route({ usage, params: keyParams, body: spec.create }, async ({ db, params, body }) => {
    const ref = await resolveProject(db, params.key, spec.writeRole);
    const row: Record<string, unknown> = { ...body, project_id: ref.id };
    if (spec.positioned && row.position === undefined) {
      const last = must(await t(db, spec.table).select("position").eq("project_id", ref.id).order("position", { ascending: false }).limit(1)) as { position: number }[];
      row.position = (last[0]?.position ?? -1) + 1;
    }
    const item = must(await t(db, spec.table).insert(row).select("*").single());
    return NextResponse.json({ item }, { status: 201 });
  });
  return { GET, POST };
}

const moveQuery = z.object({ move_to: z.uuid().optional() });

/** Update + delete handlers for /projects/[key]/<things>/[id]. */
export function updateDelete(spec: Spec) {
  const PATCH = route({ params: keyIdParams, body: z.intersection(z.object({ version }), spec.patch) }, async ({ db, params, body }) => {
    const ref = await resolveProject(db, params.key, spec.writeRole);
    await rowOf(db, spec.table, ref.id, params.id, spec.label);
    const { version: v, ...rest } = body as { version: number } & Record<string, unknown>;
    if (Object.keys(rest).length === 0) throw new ApiError("bad_request", "Nothing to change");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- patch shape is the spec's zod schema, checked above
    const item = await updateVersioned(db, spec.table, params.id, v, rest as any);
    return { item };
  });

  const DELETE = route({ params: keyIdParams, query: moveQuery }, async ({ db, params, query }) => {
    const ref = await resolveProject(db, params.key, spec.writeRole);
    await rowOf(db, spec.table, ref.id, params.id, spec.label);
    if (spec.deleteRpc) {
      const args =
        spec.deleteRpc === "delete_status"
          ? { p_status: params.id, p_target: query.move_to }
          : spec.deleteRpc === "delete_priority"
            ? { p_priority: params.id, p_target: query.move_to }
            : spec.deleteRpc === "delete_component"
              ? { p_component: params.id, p_target: query.move_to }
              : { p_type: params.id, p_target: query.move_to };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rpc name/args pair is chosen at runtime (see args above)
      const moved = must(await (db.rpc as any)(spec.deleteRpc, args)) as number;
      return { ok: true, moved };
    }
    const { error } = await t(db, spec.table).delete().eq("id", params.id).eq("project_id", ref.id);
    if (error) throw error;
    return { ok: true, moved: 0 };
  });
  return { PATCH, DELETE };
}

const reorderBody = z.object({ ids: z.array(z.uuid()).min(1).max(200) });

/** POST /projects/[key]/<things>/reorder { ids } sets position = index (one SQL update). */
export function reorder(kind: "statuses" | "types" | "fields" | "priorities") {
  return route({ params: keyParams, body: reorderBody }, async ({ db, params, body }) => {
    const ref = await resolveProject(db, params.key, "admin");
    const n = must(await db.rpc("reorder_project_config", { p_kind: kind, p_project: ref.id, p_ids: body.ids }));
    return { ok: true, updated: n };
  });
}

// ---------------------------------------------------------------------------
// Schemas per config table
// ---------------------------------------------------------------------------
const name = z.string().trim().min(1, "Enter a name").max(60);
const position = z.number().int().min(0).max(10_000);

export const statusSpec: Spec = {
  table: "statuses",
  label: "Status",
  writeRole: "admin",
  positioned: true,
  deleteRpc: "delete_status",
  create: z.object({
    name,
    category: z.enum(["todo", "in_progress", "done"]).default("todo"),
    color: hexColor.nullish(),
    wip_limit: z.number().int().min(1).max(999).nullish(),
    position: position.optional(),
  }),
  patch: z
    .object({
      name: name.optional(),
      category: z.enum(["todo", "in_progress", "done"]).optional(),
      color: hexColor.nullable().optional(),
      wip_limit: z.number().int().min(1).max(999).nullable().optional(),
      position: position.optional(),
    })
    .strict(),
};

export const typeSpec: Spec = {
  table: "work_item_types",
  label: "Type",
  writeRole: "admin",
  positioned: true,
  deleteRpc: "delete_item_type",
  create: z.object({
    name,
    icon: iconName.default("square-check"),
    color: hexColor.nullish(),
    level: z.enum(["epic", "standard", "subtask"]).default("standard"),
    hidden: z.boolean().optional(),
    position: position.optional(),
  }),
  patch: z
    .object({
      name: name.optional(),
      icon: iconName.optional(),
      color: hexColor.nullable().optional(),
      level: z.enum(["epic", "standard", "subtask"]).optional(),
      hidden: z.boolean().optional(),
      position: position.optional(),
    })
    .strict(),
};

export const prioritySpec: Spec = {
  table: "project_priorities",
  label: "Priority",
  writeRole: "admin",
  positioned: true,
  deleteRpc: "delete_priority",
  create: z.object({
    name: z.string().trim().min(1, "Enter a name").max(40),
    color: hexColor.default("#a1a1aa"),
    icon: iconName.default("signal-medium"),
    /** Which standard level it counts as in sorting, filters and dashboards. Fixed after creation. */
    level: z.enum(["urgent", "high", "medium", "low", "none"]).default("medium"),
    position: position.optional(),
  }),
  patch: z
    .object({
      name: z.string().trim().min(1).max(40).optional(),
      color: hexColor.optional(),
      icon: iconName.optional(),
      position: position.optional(),
    })
    .strict(),
};

export const labelSpec: Spec = {
  table: "labels",
  label: "Label",
  writeRole: "member",
  positioned: false,
  create: z.object({ name: z.string().trim().min(1, "Enter a name").max(40), color: hexColor.default("#a1a1aa") }),
  patch: z.object({ name: z.string().trim().min(1).max(40).optional(), color: hexColor.optional() }).strict(),
};

const componentText = z.string().trim().max(1000).nullable();
export const componentSpec: Spec = {
  table: "project_components",
  label: "Component",
  writeRole: "admin",
  positioned: false,
  deleteRpc: "delete_component",
  create: z.object({ name, description: componentText.optional(), lead_id: z.uuid().nullable().optional(), default_assignee_id: z.uuid().nullable().optional() }).strict(),
  patch: z
    .object({
      name: name.optional(),
      description: componentText.optional(),
      lead_id: z.uuid().nullable().optional(),
      default_assignee_id: z.uuid().nullable().optional(),
    })
    .strict(),
};

const fieldOption = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(60),
  color: hexColor.nullish(),
});
const fieldOptions = z
  .array(fieldOption)
  .max(100)
  .refine((a) => new Set(a.map((o) => o.id)).size === a.length, "Option ids must be different");

export const fieldSpec: Spec = {
  table: "custom_fields",
  label: "Field",
  writeRole: "admin",
  positioned: true,
  create: z
    .object({
      name,
      kind: z.enum(["text", "number", "select", "multi_select", "date", "person", "url", "checkbox"]),
      options: fieldOptions.default([]),
      position: position.optional(),
    })
    .refine((f) => !(f.kind === "select" || f.kind === "multi_select") || f.options.length > 0, {
      message: "Add at least one option",
      path: ["options"],
    }),
  // The kind is fixed after creation so stored values stay valid.
  patch: z.object({ name: name.optional(), options: fieldOptions.optional(), position: position.optional() }).strict(),
};
