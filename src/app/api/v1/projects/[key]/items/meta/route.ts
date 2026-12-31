import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { keyParam, resolveProject } from "../../../../items/_lib/items";

/**
 * Everything ticket screens need to show and edit a project's tickets: statuses,
 * types, labels, components, sprints, milestones, custom fields and the caller's role.
 * Eight small queries in parallel; the browser caches the result.
 */
export const GET = route({ params: keyParam }, async ({ db, params }) => {
  const project = await resolveProject(db, params.key);
  const pid = project.id;
  const [role, statuses, types, labels, components, sprints, milestones, fields] = await Promise.all([
    db.rpc("my_project_role", { p_project: pid }),
    db.from("statuses").select("id,name,category,color,position,wip_limit").eq("project_id", pid).order("position"),
    db.from("work_item_types").select("id,name,icon,color,level,position,hidden").eq("project_id", pid).order("position"),
    db.from("labels").select("id,name,color").eq("project_id", pid).order("name"),
    db.from("project_components").select("id,name,description,lead_id,default_assignee_id").eq("project_id", pid).order("name"),
    db.from("sprints").select("id,name,state,start_at,end_at,goal").eq("project_id", pid).order("created_at", { ascending: false }).limit(100),
    db.from("milestones").select("id,name,state,target_date").eq("project_id", pid).is("deleted_at", null).order("target_date", { nullsFirst: false }),
    db.from("custom_fields").select("id,name,kind,options,position").eq("project_id", pid).order("position"),
  ]);
  for (const r of [role, statuses, types, labels, components, sprints, milestones, fields]) if (r.error) throw fromDbError(r.error);
  return {
    project: { ...project, my_role: role.data },
    statuses: statuses.data,
    types: types.data,
    labels: labels.data,
    components: components.data,
    sprints: sprints.data,
    milestones: milestones.data,
    custom_fields: fields.data,
  };
});
