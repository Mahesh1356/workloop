-- Copy settings from another project, and duplicate a project without its tickets.
--
-- copy_project_config adds the source project's workflow statuses, ticket types, priorities
-- or custom fields that this project doesn't have yet (matched by name, case ignored).
-- It only adds, at the end of the list, and never changes or removes anything, so
-- existing tickets are untouched.
--
-- duplicate_project makes a new project with the same settings, workflow, types,
-- priorities, labels and custom fields, and optionally the same members. Tickets,
-- sprints, milestones, docs and integrations are not copied.

create or replace function public.copy_project_config(p_project uuid, p_from uuid, p_kind text) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  n int := 0;
  base int;
begin
  if p_project = p_from then raise exception 'Choose another project' using errcode = '22023'; end if;
  if not app.can_view_project(p_from) then raise exception 'project not found' using errcode = '22023'; end if;

  if p_kind = 'statuses' then
    perform app.need_project(p_project, array['project.settings'], 'changing the workflow');
    select coalesce(max(position) + 1, 0) into base from public.statuses where project_id = p_project;
    insert into public.statuses (project_id, name, category, color, wip_limit, position)
    select p_project, s.name, s.category, s.color, s.wip_limit,
           base + (row_number() over (order by s.position, s.created_at))::int - 1
    from public.statuses s
    where s.project_id = p_from
      and not exists (select 1 from public.statuses x where x.project_id = p_project and lower(x.name) = lower(s.name));

  elsif p_kind = 'types' then
    perform app.need_project(p_project, array['project.settings'], 'changing ticket types');
    select coalesce(max(position) + 1, 0) into base from public.work_item_types where project_id = p_project;
    insert into public.work_item_types (project_id, name, icon, color, level, hidden, position)
    select p_project, t.name, t.icon, t.color, t.level, t.hidden,
           base + (row_number() over (order by t.position, t.created_at))::int - 1
    from public.work_item_types t
    where t.project_id = p_from
      and not exists (select 1 from public.work_item_types x where x.project_id = p_project and lower(x.name) = lower(t.name));

  elsif p_kind = 'priorities' then
    perform app.need_project(p_project, array['project.settings'], 'changing priorities');
    select coalesce(max(position) + 1, 0) into base from public.project_priorities where project_id = p_project;
    insert into public.project_priorities (project_id, name, color, icon, level, position)
    select p_project, pp.name, pp.color, pp.icon, pp.level,
           base + (row_number() over (order by pp.position, pp.created_at))::int - 1
    from public.project_priorities pp
    where pp.project_id = p_from
      and not exists (select 1 from public.project_priorities x where x.project_id = p_project and lower(x.name) = lower(pp.name));

  elsif p_kind = 'fields' then
    perform app.need_project(p_project, array['project.settings'], 'changing custom fields');
    select coalesce(max(position) + 1, 0) into base from public.custom_fields where project_id = p_project;
    insert into public.custom_fields (project_id, name, kind, options, position)
    select p_project, f.name, f.kind, f.options,
           base + (row_number() over (order by f.position, f.created_at))::int - 1
    from public.custom_fields f
    where f.project_id = p_from
      and not exists (select 1 from public.custom_fields x where x.project_id = p_project and lower(x.name) = lower(f.name));

  else
    raise exception 'unknown kind' using errcode = '22023';
  end if;

  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.copy_project_config(uuid, uuid, text) from public, anon;
grant execute on function public.copy_project_config(uuid, uuid, text) to authenticated;

-- p: { key, name, members (boolean, default false) }. Runs as the caller: create_project
-- checks they may create projects, and they become the new project's admin.
create or replace function public.duplicate_project(p_from uuid, p jsonb) returns public.projects
language plpgsql security invoker set search_path = '' as $$
declare
  src public.projects;
  r public.projects;
begin
  select * into src from public.projects where id = p_from;
  if src.id is null or not app.can_view_project(p_from) then
    raise exception 'project not found' using errcode = '22023';
  end if;

  r := public.create_project(jsonb_build_object(
    'key', p->>'key',
    'name', p->>'name',
    'description', src.description,
    'icon', src.icon,
    'color', src.color,
    'visibility', src.visibility,
    'method', src.method,
    'estimate_type', src.estimate_type,
    'point_scale', to_jsonb(src.point_scale),
    'sprint_days', src.sprint_days
  ));

  -- The new project has no tickets yet, so its default workflow and types can be swapped
  -- for the source project's.
  delete from public.statuses where project_id = r.id;
  delete from public.work_item_types where project_id = r.id;
  insert into public.statuses (project_id, name, category, color, wip_limit, position)
    select r.id, name, category, color, wip_limit, position from public.statuses where project_id = p_from;
  insert into public.work_item_types (project_id, name, icon, color, level, hidden, position)
    select r.id, name, icon, color, level, hidden, position from public.work_item_types where project_id = p_from;
  -- Added before the save finishes, so the default priorities are not seeded on top.
  insert into public.project_priorities (project_id, name, color, icon, level, position)
    select r.id, name, color, icon, level, position from public.project_priorities where project_id = p_from;
  insert into public.labels (project_id, name, color)
    select r.id, name, color from public.labels where project_id = p_from;
  insert into public.custom_fields (project_id, name, kind, options, position)
    select r.id, name, kind, options, position from public.custom_fields where project_id = p_from;

  if coalesce((p->>'members')::boolean, false) then
    insert into public.project_members (project_id, user_id, team_id, role)
    select r.id, m.user_id, m.team_id, m.role
    from public.project_members m
    left join public.profiles pr on pr.user_id = m.user_id
    where m.project_id = p_from
      and (m.user_id is null or pr.deactivated_at is null)
      and not exists (
        select 1 from public.project_members x
        where x.project_id = r.id
          and (x.user_id = m.user_id or x.team_id = m.team_id)
      );
  end if;

  return r;
end $$;
revoke execute on function public.duplicate_project(uuid, jsonb) from public, anon;
grant execute on function public.duplicate_project(uuid, jsonb) to authenticated;

insert into public.schema_migrations (version) values ('20261227210000') on conflict do nothing;
