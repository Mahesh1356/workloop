-- New colour palette (Dec 2026): softer colours matched to the app theme in globals.css.
-- 1. New projects get the new default colours for types, statuses and priorities.
-- 2. Existing rows that still have an OLD default colour move to its new match.
--    Colours people picked themselves (anything not in the old list) stay as they are.

create or replace function public.create_project(p jsonb) returns public.projects
language plpgsql security definer set search_path = '' as $$
declare
  r public.projects;
  me uuid := app.uid();
  lead uuid := coalesce(nullif(p->>'lead_id', '')::uuid, me);
begin
  if me is null or not app.is_member() then
    raise exception 'only workspace members can create projects' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where user_id = lead and deactivated_at is null) then
    raise exception 'The chosen lead is not an active person in this workspace' using errcode = '22023';
  end if;
  insert into public.projects (key, name, description, icon, color, lead_id, visibility, method, estimate_type, point_scale, sprint_days, created_by)
  values (
    upper(p->>'key'), p->>'name', nullif(p->>'description', ''), p->>'icon', p->>'color', lead,
    coalesce(p->>'visibility', 'workspace')::public.visibility,
    coalesce(p->>'method', 'scrum')::public.project_method,
    coalesce(p->>'estimate_type', 'points')::public.estimate_type,
    coalesce((select array_agg(x::int) from jsonb_array_elements_text(p->'point_scale') x), '{1,2,3,5,8,13}'),
    coalesce((p->>'sprint_days')::int, 14),
    me
  ) returning * into r;
  insert into public.project_members (project_id, user_id, role) values (r.id, me, 'admin');
  if lead <> me then
    insert into public.project_members (project_id, user_id, role) values (r.id, lead, 'admin') on conflict do nothing;
  end if;
  insert into public.work_item_types (project_id, name, icon, color, level, position) values
    (r.id, 'Epic', 'zap', '#6e5bf0', 'epic', 0),
    (r.id, 'Story', 'bookmark', '#22a06b', 'standard', 1),
    (r.id, 'Task', 'square-check', '#4c84ec', 'standard', 2),
    (r.id, 'Bug', 'bug', '#e5534b', 'standard', 3),
    (r.id, 'Sub-task', 'git-branch', '#a1a1aa', 'subtask', 4);
  if r.method = 'kanban' then
    insert into public.statuses (project_id, name, category, color, position) values
      (r.id, 'Backlog', 'todo', '#c4c4ca', 0),
      (r.id, 'To do', 'todo', '#a1a1aa', 1),
      (r.id, 'In progress', 'in_progress', '#e8a93b', 2),
      (r.id, 'In review', 'in_progress', '#6e5bf0', 3),
      (r.id, 'Done', 'done', '#22a06b', 4);
  else
    insert into public.statuses (project_id, name, category, color, position) values
      (r.id, 'To do', 'todo', '#a1a1aa', 0),
      (r.id, 'In progress', 'in_progress', '#e8a93b', 1),
      (r.id, 'In review', 'in_progress', '#6e5bf0', 2),
      (r.id, 'Done', 'done', '#22a06b', 3);
  end if;
  return r;
end $$;
revoke execute on function public.create_project(jsonb) from public, anon;
grant execute on function public.create_project(jsonb) to authenticated;

create or replace function app.seed_project_priorities(p_project uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.project_priorities (project_id, name, color, icon, level, position)
  select p_project, d.name, d.color, d.icon, d.level::public.priority, d.pos
  from (values
    ('Urgent', '#e5534b', 'chevrons-up', 'urgent', 0),
    ('High', '#ec8a4b', 'chevron-up', 'high', 1),
    ('Medium', '#e8a93b', 'equal', 'medium', 2),
    ('Low', '#4c84ec', 'chevron-down', 'low', 3),
    ('No priority', '#c4c4ca', 'minus', 'none', 4)
  ) as d(name, color, icon, level, pos)
  where not exists (select 1 from public.project_priorities pp where pp.project_id = p_project)
$$;
revoke execute on function app.seed_project_priorities(uuid) from public, anon, authenticated;

-- Old colour -> new palette colour (lower-case hex). Covers the old Tailwind defaults.
create temporary table palette_map (old text primary key, new text not null) on commit drop;
insert into palette_map values
  ('#18181b', '#18181b'), ('#3b82f6', '#4c84ec'), ('#0ea5e9', '#3fa3d9'), ('#14b8a6', '#2a9db0'),
  ('#22c55e', '#22a06b'), ('#84cc16', '#84b545'), ('#eab308', '#e8a93b'), ('#f59e0b', '#e8a93b'),
  ('#f97316', '#ec8a4b'), ('#ef4444', '#e5534b'), ('#ec4899', '#e0679a'), ('#8b5cf6', '#6e5bf0'),
  ('#a855f7', '#6e5bf0'), ('#6366f1', '#5b6ee0'), ('#64748b', '#71717a'), ('#94a3b8', '#a1a1aa');

-- Special cases first: To do and Sub-task are plain grey, Backlog and "No priority" lighter grey.
update public.statuses set color = '#a1a1aa' where lower(color) = '#64748b' and category = 'todo';
update public.statuses set color = '#c4c4ca' where lower(color) = '#94a3b8' and name = 'Backlog';
update public.work_item_types set color = '#a1a1aa' where lower(color) = '#64748b' and name = 'Sub-task';
update public.project_priorities set color = '#a1a1aa' where lower(color) = '#64748b' and level = 'low';
update public.project_priorities set color = '#c4c4ca' where lower(color) = '#94a3b8' and level = 'none';

update public.statuses s set color = m.new from palette_map m where lower(s.color) = m.old;
update public.work_item_types t set color = m.new from palette_map m where lower(t.color) = m.old;
update public.project_priorities p set color = m.new from palette_map m where lower(p.color) = m.old;
update public.labels l set color = m.new from palette_map m where lower(l.color) = m.old;
update public.projects p set color = m.new from palette_map m where lower(p.color) = m.old;

-- Priorities get Jira-style arrows. Only rows still on the old default icon change,
-- so a project's own picks stay.
update public.project_priorities set icon = 'chevrons-up' where icon = 'octagon-alert' and level = 'urgent';
update public.project_priorities set icon = 'chevron-up' where icon = 'signal-high' and level = 'high';
update public.project_priorities set icon = 'equal' where icon = 'signal-medium' and level = 'medium';
update public.project_priorities set icon = 'chevron-down', color = case when lower(color) in ('#a1a1aa', '#71717a') then '#4c84ec' else color end
  where icon = 'signal-low' and level = 'low';

insert into public.schema_migrations (version) values ('20261228150000') on conflict do nothing;
