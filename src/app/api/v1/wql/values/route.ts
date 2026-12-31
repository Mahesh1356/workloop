import { route, must } from "@/lib/api/route";

const names = (rows: { name: string }[] | null) => [...new Set((rows ?? []).map((r) => r.name))].sort((a, b) => a.localeCompare(b));

/**
 * WL-31: names for WQL suggestions across everything you can see: projects, statuses, types,
 * labels, components, sprints, milestones, doc spaces, forms, teams and custom fields (with your access).
 */
export const GET = route({}, async ({ db }) => {
  const [projects, statuses, types, labels, components, sprints, milestones, spaces, forms, teams, fields] = await Promise.all([
    db.from("projects").select("key,name").is("deleted_at", null).order("key"),
    db.from("statuses").select("name"),
    db.from("work_item_types").select("name"),
    db.from("labels").select("name"),
    db.from("project_components").select("name"),
    db.from("sprints").select("name,state").neq("state", "closed").order("created_at", { ascending: false }).limit(200),
    db.from("milestones").select("name").limit(500),
    db.from("spaces").select("name").is("deleted_at", null),
    db.from("forms").select("title").is("deleted_at", null),
    db.from("teams").select("name").is("deleted_at", null),
    db.from("custom_fields").select("name"),
  ]);
  return {
    projects: must(projects),
    statuses: names(must(statuses)),
    types: names(must(types)),
    labels: names(must(labels)),
    components: names(must(components)),
    sprints: names(must(sprints)),
    milestones: names(must(milestones)),
    spaces: names(must(spaces)),
    forms: [...new Set(must(forms).map((f) => f.title))],
    teams: names(must(teams)),
    custom_fields: names(must(fields)),
  };
});
