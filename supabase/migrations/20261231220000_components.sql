-- WL-28: components. Each project can list its parts (Authentication, Payments, …) with a
-- description, a lead and a default assignee. A ticket can have several components, all from
-- its own project. Project admins manage the list; anyone who can edit a ticket can set its
-- components.

create table if not exists public.project_components (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  description text check (char_length(description) <= 1000),
  lead_id uuid references public.profiles(user_id) on delete set null,
  -- New tickets with this component and no assignee chosen go to this person.
  default_assignee_id uuid references public.profiles(user_id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists project_components_name_key on public.project_components (project_id, lower(name));

create table if not exists public.work_item_components (
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  component_id uuid not null references public.project_components(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (work_item_id, component_id)
);
create index if not exists work_item_components_component on public.work_item_components (component_id);

create trigger project_components_version before update on public.project_components
  for each row execute function app.touch_version();

-- A component stays in its project, and its lead and default assignee must be able to see it.
create or replace function app.guard_component() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id then
    raise exception 'A component stays in its project' using errcode = '22023';
  end if;
  if new.lead_id is not null and (tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id)
     and app.project_role_for(new.lead_id, new.project_id) is null then
    raise exception 'The lead needs access to this project' using errcode = '22023';
  end if;
  if new.default_assignee_id is not null and (tg_op = 'INSERT' or new.default_assignee_id is distinct from old.default_assignee_id)
     and app.project_role_for(new.default_assignee_id, new.project_id) is null then
    raise exception 'The default assignee needs access to this project' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger project_components_guard before insert or update on public.project_components
  for each row execute function app.guard_component();

-- A ticket only takes components of its own project.
create or replace function app.guard_item_component() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.work_items w join public.project_components c on c.project_id = w.project_id
    where w.id = new.work_item_id and c.id = new.component_id) then
    raise exception 'That component is in another project' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger work_item_components_guard before insert or update on public.work_item_components
  for each row execute function app.guard_item_component();

create trigger project_components_perm before insert or update or delete on public.project_components for each row
  execute function app.perm_project_table('project.settings', 'changing components');
create trigger work_item_components_perm before insert or delete on public.work_item_components for each row
  execute function app.perm_item_child();
create trigger project_components_activity after insert or update or delete on public.project_components
  for each row execute function app.log_change();
create trigger work_item_components_activity after insert or update or delete on public.work_item_components
  for each row execute function app.log_change();

alter table public.project_components enable row level security;
alter table public.project_components force row level security;
alter table public.work_item_components enable row level security;
alter table public.work_item_components force row level security;
revoke all on public.project_components, public.work_item_components from anon;
create policy project_components_select on public.project_components for select to authenticated
  using (app.can_view_project(project_id));
create policy project_components_write on public.project_components for all to authenticated
  using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
create policy work_item_components_select on public.work_item_components for select to authenticated
  using (app.can_view_project(app.item_project(work_item_id)));
create policy work_item_components_write on public.work_item_components for all to authenticated
  using (app.can_edit_project(app.item_project(work_item_id))) with check (app.can_edit_project(app.item_project(work_item_id)));
grant select, insert, update, delete on public.project_components to authenticated;
grant select, insert, delete on public.work_item_components to authenticated;

-- The Components page: every component with its ticket counts (trash left out).
create or replace function public.project_component_list(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('total', n.total, 'done', n.done) order by lower(c.name)), '[]'::jsonb)
  from public.project_components c
  cross join lateral (
    select count(*)::int as total, count(*) filter (where s.category = 'done')::int as done
    from public.work_item_components x
    join public.work_items w on w.id = x.work_item_id and w.deleted_at is null
    join public.statuses s on s.id = w.status_id
    where x.component_id = c.id
  ) n
  where c.project_id = p_project
$$;

-- Delete a component; with a target its tickets move to that one first. Returns how many
-- tickets had it. Their updated_at changes so open lists and boards notice.
create or replace function public.delete_component(p_component uuid, p_target uuid default null) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  pid uuid;
  ids uuid[];
begin
  select project_id into pid from public.project_components where id = p_component;
  if pid is null then raise exception 'Component not found' using errcode = 'P0002'; end if;
  if p_target is not null and (p_target = p_component
     or not exists (select 1 from public.project_components where id = p_target and project_id = pid)) then
    raise exception 'Pick another component of this project' using errcode = '22023';
  end if;
  ids := array(select work_item_id from public.work_item_components where component_id = p_component);
  if p_target is not null then
    insert into public.work_item_components (work_item_id, component_id)
    select unnest(ids), p_target on conflict do nothing;
  end if;
  delete from public.project_components where id = p_component;
  if not found then raise exception 'Only project admins can delete components' using errcode = '42501'; end if;
  update public.work_items set updated_at = now() where id = any(ids);
  return cardinality(ids);
end $$;

-- Who a new ticket goes to: the first of its components with a default assignee who can still
-- see the project.
create or replace function public.component_default_assignee(p_project uuid, p_components uuid[]) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.default_assignee_id
  from unnest(p_components) with ordinality as x(id, n)
  join public.project_components c on c.id = x.id and c.project_id = p_project
  where app.can_view_project(p_project) and app.project_role_for(c.default_assignee_id, p_project) is not null
  order by x.n
  limit 1
$$;

revoke execute on function public.project_component_list(uuid), public.delete_component(uuid, uuid),
  public.component_default_assignee(uuid, uuid[]) from public, anon;
grant execute on function public.project_component_list(uuid), public.delete_component(uuid, uuid),
  public.component_default_assignee(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Readers: lists, boards and the backlog carry component_ids; the board can filter by them.
-- ---------------------------------------------------------------------------
create or replace view public.planning_cards with (security_invoker = true) as
  select wi.id, wi.project_id, wi.number, wi.title, wi.status_id, st.category, wi.priority, wi.assignee_id,
    wi.story_points, wi.type_id, t.level as type_level,
    coalesce((select array_agg(l.label_id order by l.label_id) from public.work_item_labels l where l.work_item_id = wi.id),
             '{}'::uuid[]) as label_ids,
    wi.start_date, wi.due_date, wi.is_blocked, wi.rank, wi.parent_id, wi.version, wi.sprint_id, wi.milestone_id,
    wi.completed_at, wi.updated_at,
    coalesce(rc.children, 0)::int as children, coalesce(rc.children_done, 0)::int as children_done,
    wi.form_id,
    par.key as parent_key, par.title as parent_title,
    wi.priority_id,
    coalesce((select array_agg(x.component_id order by x.component_id) from public.work_item_components x where x.work_item_id = wi.id),
             '{}'::uuid[]) as component_ids
  from public.work_items wi
  join public.statuses st on st.id = wi.status_id
  join public.work_item_types t on t.id = wi.type_id
  left join lateral (
    select count(*) as children, count(*) filter (where cs.category = 'done') as children_done
    from public.work_items c join public.statuses cs on cs.id = c.status_id
    where c.parent_id = wi.id and c.deleted_at is null
  ) rc on true
  left join lateral (
    select pp.key || '-' || pw.number as key, pw.title
    from public.work_items pw join public.projects pp on pp.id = pw.project_id
    where pw.id = wi.parent_id and pw.deleted_at is null
  ) par on true
  where wi.deleted_at is null;

create or replace function public.planning_card_json(c public.planning_cards, p_key text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'number', c.number, 'key', p_key || '-' || c.number, 'title', c.title, 'status_id', c.status_id,
    'category', c.category, 'priority', c.priority, 'priority_id', c.priority_id, 'assignee_id', c.assignee_id, 'story_points', c.story_points,
    'type_id', c.type_id, 'labels', to_jsonb(c.label_ids), 'components', to_jsonb(c.component_ids), 'start_date', c.start_date, 'due_date', c.due_date,
    'is_blocked', c.is_blocked, 'rank', c.rank, 'parent_id', c.parent_id, 'version', c.version, 'sprint_id', c.sprint_id,
    'milestone_id', c.milestone_id, 'completed_at', c.completed_at, 'children', c.children, 'children_done', c.children_done,
    'form_id', c.form_id,
    'parent', case when c.parent_key is not null then jsonb_build_object('id', c.parent_id, 'key', c.parent_key, 'title', c.parent_title) end
  )
$$;

create or replace view public.work_item_list with (security_invoker = true) as
  select wi.id, wi.project_id, p.key as project_key, p.name as project_name, p.color as project_color, p.icon as project_icon,
    (p.archived_at is null and p.deleted_at is null) as project_active,
    wi.number, p.key || '-' || wi.number as key, wi.title, wi.type_id, wi.status_id,
    st.category as status_category, st.position as status_position,
    wi.priority, wi.assignee_id, wi.reporter_id, wi.parent_id, wi.sprint_id, sp.state as sprint_state, wi.milestone_id,
    wi.story_points, wi.start_date, wi.due_date, wi.rank, wi.is_blocked, wi.pr_url, wi.completed_at,
    wi.version, wi.created_at, wi.updated_at, wi.deleted_at, wi.search_vector,
    coalesce((select array_agg(l.label_id order by l.created_at) from public.work_item_labels l where l.work_item_id = wi.id), '{}'::uuid[]) as label_ids,
    (select count(*) from public.work_items c where c.parent_id = wi.id and c.deleted_at is null)::int as children,
    (select count(*) from public.work_items c join public.statuses cs on cs.id = c.status_id
      where c.parent_id = wi.id and c.deleted_at is null and cs.category = 'done')::int as children_done,
    wi.estimate_hours,
    wi.form_id,
    wi.priority_id,
    coalesce((select array_agg(x.component_id order by x.created_at, x.component_id) from public.work_item_components x where x.work_item_id = wi.id), '{}'::uuid[]) as component_ids
  from public.work_items wi
  join public.projects p on p.id = wi.project_id
  join public.statuses st on st.id = wi.status_id
  left join public.sprints sp on sp.id = wi.sprint_id;

create or replace function public.planning_meta(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'statuses', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'category', s.category,
        'color', s.color, 'position', s.position, 'wip_limit', s.wip_limit) order by s.position, s.created_at)
      from public.statuses s where s.project_id = p_project), '[]'::jsonb),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'icon', t.icon, 'color', t.color,
        'level', t.level, 'hidden', t.hidden) order by t.position, t.created_at)
      from public.work_item_types t where t.project_id = p_project), '[]'::jsonb),
    'labels', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'color', l.color) order by lower(l.name))
      from public.labels l where l.project_id = p_project), '[]'::jsonb),
    'priorities', coalesce((select jsonb_agg(jsonb_build_object('id', pp.id, 'name', pp.name, 'color', pp.color, 'icon', pp.icon,
        'level', pp.level, 'position', pp.position) order by pp.position, pp.created_at)
      from public.project_priorities pp where pp.project_id = p_project), '[]'::jsonb),
    'components', coalesce((select jsonb_agg(jsonb_build_object('id', pc.id, 'name', pc.name) order by lower(pc.name))
      from public.project_components pc where pc.project_id = p_project), '[]'::jsonb)
  )
$$;

create or replace function public.planning_board(p_key text, p_sprint text default 'active', p_filters jsonb default '{}')
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  pr record;
  v_scope text;
  v_sprint_id uuid;
  v_active public.sprints;
  v_selected public.sprints;
  f_assignees uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'assignees', '[]')))::uuid[];
  f_unassigned boolean := coalesce((p_filters->>'unassigned')::boolean, false);
  f_labels uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'labels', '[]')))::uuid[];
  f_components uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'components', '[]')))::uuid[];
  f_priorities public.priority[] := array(select jsonb_array_elements_text(coalesce(p_filters->'priorities', '[]')))::public.priority[];
  f_types uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'types', '[]')))::uuid[];
  f_q text := nullif(trim(coalesce(p_filters->>'q', '')), '');
  f_blocked boolean := coalesce((p_filters->>'blocked')::boolean, false);
  f_has_assignee boolean;
  v_num int;
  out jsonb;
begin
  select * into pr from public.planning_project(p_key);
  if pr.id is null then return null; end if;
  f_has_assignee := cardinality(f_assignees) > 0 or f_unassigned;
  if f_q ~ '^[A-Za-z][A-Za-z0-9]*-[0-9]+$' then v_num := split_part(f_q, '-', 2)::int;
  elsif f_q ~ '^[0-9]{1,9}$' then v_num := f_q::int;
  end if;

  select * into v_active from public.sprints s where s.project_id = pr.id and s.state = 'active' limit 1;

  if pr.method = 'kanban' or p_sprint = 'all' then
    v_scope := 'all';
  elsif p_sprint = 'backlog' then
    v_scope := 'backlog';
  elsif p_sprint is null or p_sprint = '' or p_sprint = 'active' then
    if v_active.id is null then v_scope := 'none'; else v_scope := 'sprint'; v_sprint_id := v_active.id; end if;
  else
    begin
      v_sprint_id := p_sprint::uuid;
    exception when others then
      raise exception 'Unknown sprint' using errcode = 'WL400';
    end;
    select * into v_selected from public.sprints s where s.id = v_sprint_id and s.project_id = pr.id;
    if v_selected.id is null then raise exception 'Sprint not found' using errcode = 'WL404'; end if;
    v_scope := 'sprint';
  end if;

  with scope as (
    select c.* from public.planning_cards c
    where c.project_id = pr.id and c.type_level <> 'epic'
      and case v_scope
            when 'sprint' then c.sprint_id = v_sprint_id
            when 'backlog' then c.sprint_id is null
            when 'none' then false
            -- Reclassifying a status as done does not set a completion date on its tickets.
            else (c.category = 'done' and c.completed_at < now() - interval '14 days') is not true
          end
  ),
  filtered as (
    select c.* from scope c
    where (not f_has_assignee or c.assignee_id = any(f_assignees) or (f_unassigned and c.assignee_id is null))
      and (cardinality(f_labels) = 0 or c.label_ids && f_labels)
      and (cardinality(f_components) = 0 or c.component_ids && f_components)
      and (cardinality(f_priorities) = 0 or c.priority = any(f_priorities))
      and (cardinality(f_types) = 0 or c.type_id = any(f_types))
      and (not f_blocked or c.is_blocked)
      and (f_q is null or strpos(lower(c.title), lower(f_q)) > 0 or c.number = v_num)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(public.planning_card_json(c, pr.key) order by c.rank, c.id) from filtered c), '[]'::jsonb),
    'status_counts', coalesce((select jsonb_object_agg(z.status_id, z.n) from (select status_id, count(*) n from scope group by status_id) z), '{}'::jsonb),
    'totals', (select jsonb_build_object('count', count(*), 'done_count', count(*) filter (where category = 'done'),
        'points_total', coalesce(sum(story_points), 0), 'points_done', coalesce(sum(story_points) filter (where category = 'done'), 0))
      from scope),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name,
        'avatar_path', p.avatar_path) order by p.display_name)
      from public.profiles p where p.user_id in (select distinct assignee_id from scope where assignee_id is not null)), '[]'::jsonb)
  ) into out;

  return out || public.planning_meta(pr.id) || jsonb_build_object(
    'project', jsonb_build_object('id', pr.id, 'key', pr.key, 'name', pr.name, 'icon', pr.icon, 'color', pr.color,
      'method', pr.method, 'estimate_type', pr.estimate_type, 'point_scale', to_jsonb(pr.point_scale),
      'sprint_days', pr.sprint_days, 'my_role', pr.my_role),
    'scope', v_scope,
    'sprint', case when v_scope = 'sprint' and v_selected.id is not null then public.planning_sprint_json(v_selected)
                   when v_scope = 'sprint' then public.planning_sprint_json(v_active) end,
    'active_sprint', case when v_active.id is not null then public.planning_sprint_json(v_active) end,
    'sprints', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'state', s.state,
        'start_at', s.start_at, 'end_at', s.end_at) order by (s.state = 'closed'), s.start_at nulls last, s.created_at)
      from (select * from public.sprints s0 where s0.project_id = pr.id and s0.state <> 'closed'
            union all
            (select * from public.sprints s1 where s1.project_id = pr.id and s1.state = 'closed' order by s1.completed_at desc limit 5)) s),
      '[]'::jsonb)
  );
end $$;

insert into public.schema_migrations (version) values ('20261231220000') on conflict do nothing;
