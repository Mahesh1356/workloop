-- Planning: board, backlog, sprints, burndown, milestones and epics.
-- Everything is computed in Postgres so the API handlers stay thin.
-- Custom SQLSTATEs used by these functions (mapped by the API):
--   WL404 -> 404 not_found, WL409 -> 409 conflict, WL400 -> 400 bad_request, 42501 -> 403 forbidden.
-- Sprint dates: start_at/end_at hold the plain calendar day at 00:00 UTC (end_at = last day, inclusive).

-- ---------------------------------------------------------------------------
-- Project by key (current key or an old alias), with the caller's role.
-- ---------------------------------------------------------------------------
create or replace function public.planning_project(p_key text)
returns table (
  id uuid, key text, name text, icon text, color text, method public.project_method,
  estimate_type public.estimate_type, point_scale int[], sprint_days int, archived_at timestamptz, my_role public.project_role
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.key, p.name, p.icon, p.color, p.method, p.estimate_type, p.point_scale, p.sprint_days, p.archived_at,
         app.project_role(p.id)
  from public.projects p
  where p.deleted_at is null
    and (p.key = upper(p_key)
         or p.id = (select a.project_id from public.project_key_aliases a where a.key = upper(p_key)))
  order by (p.key = upper(p_key)) desc
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Lightweight ticket "card" used by board, backlog and milestone detail.
-- security_invoker: row level security of the caller applies.
-- ---------------------------------------------------------------------------
create or replace view public.planning_cards with (security_invoker = true) as
  select wi.id, wi.project_id, wi.number, wi.title, wi.status_id, st.category, wi.priority, wi.assignee_id,
    wi.story_points, wi.type_id, t.level as type_level,
    coalesce((select array_agg(l.label_id order by l.label_id) from public.work_item_labels l where l.work_item_id = wi.id),
             '{}'::uuid[]) as label_ids,
    wi.start_date, wi.due_date, wi.is_blocked, wi.rank, wi.parent_id, wi.version, wi.sprint_id, wi.milestone_id,
    wi.completed_at, wi.updated_at,
    coalesce(rc.children, 0)::int as children, coalesce(rc.children_done, 0)::int as children_done
  from public.work_items wi
  join public.statuses st on st.id = wi.status_id
  join public.work_item_types t on t.id = wi.type_id
  left join lateral (
    select count(*) as children, count(*) filter (where cs.category = 'done') as children_done
    from public.work_items c join public.statuses cs on cs.id = c.status_id
    where c.parent_id = wi.id and c.deleted_at is null
  ) rc on true
  where wi.deleted_at is null;

revoke all on public.planning_cards from anon;
grant select on public.planning_cards to authenticated;

create or replace function public.planning_card_json(c public.planning_cards, p_key text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'number', c.number, 'key', p_key || '-' || c.number, 'title', c.title, 'status_id', c.status_id,
    'category', c.category, 'priority', c.priority, 'assignee_id', c.assignee_id, 'story_points', c.story_points,
    'type_id', c.type_id, 'labels', to_jsonb(c.label_ids), 'start_date', c.start_date, 'due_date', c.due_date,
    'is_blocked', c.is_blocked, 'rank', c.rank, 'parent_id', c.parent_id, 'version', c.version, 'sprint_id', c.sprint_id,
    'milestone_id', c.milestone_id, 'completed_at', c.completed_at, 'children', c.children, 'children_done', c.children_done
  )
$$;

-- Shared lookups for rendering (statuses, types, labels).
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
      from public.labels l where l.project_id = p_project), '[]'::jsonb)
  )
$$;

create or replace function public.planning_sprint_json(s public.sprints) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(s) || coalesce((
    select jsonb_build_object(
      'count', count(*),
      'done_count', count(*) filter (where st.category = 'done'),
      'points_total', coalesce(sum(wi.story_points), 0),
      'points_done', coalesce(sum(wi.story_points) filter (where st.category = 'done'), 0)
    )
    from public.work_items wi join public.statuses st on st.id = wi.status_id
    where wi.sprint_id = s.id and wi.deleted_at is null
  ), '{}'::jsonb)
$$;

-- ---------------------------------------------------------------------------
-- Board: project basics, statuses with counts, items (filtered), people.
-- p_sprint: 'active' | 'all' | 'backlog' | <sprint uuid>. Kanban ignores it.
-- p_filters: {assignees: uuid[], unassigned: bool, labels: uuid[], priorities: text[], types: uuid[], q: text, blocked: bool}
-- ---------------------------------------------------------------------------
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
            else not (c.category = 'done' and c.completed_at < now() - interval '14 days')
          end
  ),
  filtered as (
    select c.* from scope c
    where (not f_has_assignee or c.assignee_id = any(f_assignees) or (f_unassigned and c.assignee_id is null))
      and (cardinality(f_labels) = 0 or c.label_ids && f_labels)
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

-- ---------------------------------------------------------------------------
-- Backlog: planned/active sprints with their items and totals, then the
-- ranked backlog (scrum: no sprint and not done; kanban: everything not done).
-- ---------------------------------------------------------------------------
create or replace function public.planning_backlog(p_key text) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  pr record;
  out jsonb;
begin
  select * into pr from public.planning_project(p_key);
  if pr.id is null then return null; end if;

  select jsonb_build_object(
    'project', jsonb_build_object('id', pr.id, 'key', pr.key, 'name', pr.name, 'icon', pr.icon, 'color', pr.color,
      'method', pr.method, 'estimate_type', pr.estimate_type, 'point_scale', to_jsonb(pr.point_scale),
      'sprint_days', pr.sprint_days, 'my_role', pr.my_role),
    'sprints', case when pr.method = 'scrum' then coalesce((
      select jsonb_agg(public.planning_sprint_json(s) || jsonb_build_object('items', coalesce((
          select jsonb_agg(public.planning_card_json(c, pr.key) order by c.rank, c.id)
          from public.planning_cards c where c.sprint_id = s.id and c.type_level <> 'epic'), '[]'::jsonb))
        order by (s.state = 'active') desc, s.start_at nulls last, s.created_at)
      from public.sprints s where s.project_id = pr.id and s.state in ('planned', 'active')), '[]'::jsonb)
      else '[]'::jsonb end,
    'backlog', coalesce((
      select jsonb_agg(public.planning_card_json(c, pr.key) order by c.rank, c.id)
      from public.planning_cards c
      where c.project_id = pr.id and c.type_level <> 'epic' and c.category <> 'done'
        and (pr.method = 'kanban' or c.sprint_id is null)), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name,
        'avatar_path', p.avatar_path) order by p.display_name)
      from public.profiles p where p.user_id in (
        select wi.assignee_id from public.work_items wi
        where wi.project_id = pr.id and wi.deleted_at is null and wi.assignee_id is not null)), '[]'::jsonb)
  ) into out;
  return out || public.planning_meta(pr.id);
end $$;

-- ---------------------------------------------------------------------------
-- Sprints
-- ---------------------------------------------------------------------------
create or replace function public.planning_create_sprint(p_project uuid, p jsonb default '{}') returns public.sprints
language plpgsql security invoker set search_path = '' as $$
declare
  pr record;
  r public.sprints;
  n int;
  ws int;
  today date := (now() at time zone 'utc')::date;
  v_start date;
  v_end date;
  last_end date;
begin
  select pp.id, pp.key, pp.sprint_days into pr from public.projects pp where pp.id = p_project and pp.deleted_at is null;
  if pr.id is null then raise exception 'Project not found' using errcode = 'WL404'; end if;
  if not app.can_edit_project(p_project) then
    raise exception 'You don''t have permission to plan sprints in this project' using errcode = '42501';
  end if;
  select count(*) + 1 into n from public.sprints s where s.project_id = p_project;
  select w.week_start into ws from public.workspace_settings w where w.id = 1;
  ws := coalesce(ws, 1);
  v_start := nullif(p->>'start_date', '')::date;
  if v_start is null then
    select max((s.end_at at time zone 'utc')::date) into last_end
    from public.sprints s where s.project_id = p_project and s.state in ('planned', 'active');
    v_start := today + ((ws - extract(dow from today)::int + 7) % 7);
    if last_end is not null and last_end >= v_start then v_start := last_end + 1; end if;
  end if;
  v_end := coalesce(nullif(p->>'end_date', '')::date, v_start + pr.sprint_days - 1);
  if v_end < v_start then raise exception 'The end date is before the start date' using errcode = 'WL400'; end if;
  insert into public.sprints (project_id, name, goal, start_at, end_at, capacity_points)
  values (p_project, coalesce(nullif(trim(p->>'name'), ''), pr.key || ' Sprint ' || n), nullif(trim(p->>'goal'), ''),
    v_start::timestamp at time zone 'utc', v_end::timestamp at time zone 'utc', nullif(p->>'capacity_points', '')::int)
  returning * into r;
  return r;
end $$;

create or replace function public.planning_start_sprint(p_sprint uuid, p_start date default null, p_end date default null)
returns public.sprints
language plpgsql security invoker set search_path = '' as $$
declare
  s public.sprints;
  a text;
begin
  select * into s from public.sprints where id = p_sprint;
  if s.id is null then raise exception 'Sprint not found' using errcode = 'WL404'; end if;
  if not app.can_edit_project(s.project_id) then
    raise exception 'You don''t have permission to start sprints in this project' using errcode = '42501';
  end if;
  if s.state = 'active' then raise exception 'This sprint is already running' using errcode = 'WL409'; end if;
  if s.state = 'closed' then raise exception 'This sprint is already completed' using errcode = 'WL409'; end if;
  select x.name into a from public.sprints x where x.project_id = s.project_id and x.state = 'active' limit 1;
  if a is not null then
    raise exception 'Complete "%" before starting another sprint. Only one sprint can run at a time.', a using errcode = 'WL409';
  end if;
  if p_start is not null and p_end is not null and p_end < p_start then
    raise exception 'The end date is before the start date' using errcode = 'WL400';
  end if;
  return public.start_sprint(p_sprint,
    case when p_start is not null then p_start::timestamp at time zone 'utc' end,
    case when p_end is not null then p_end::timestamp at time zone 'utc' end);
end $$;

-- p_target: null/'' / 'backlog' = backlog, 'new' = create the next sprint first, or a planned sprint id.
create or replace function public.planning_complete_sprint(p_sprint uuid, p_target text default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  s public.sprints;
  t public.sprints;
  v_target uuid;
  v_moved int;
  v_done int;
  r public.sprints;
begin
  select * into s from public.sprints where id = p_sprint;
  if s.id is null then raise exception 'Sprint not found' using errcode = 'WL404'; end if;
  if not app.can_edit_project(s.project_id) then
    raise exception 'You don''t have permission to complete sprints in this project' using errcode = '42501';
  end if;
  if s.state <> 'active' then raise exception 'Only a running sprint can be completed' using errcode = 'WL409'; end if;

  if p_target = 'new' then
    t := public.planning_create_sprint(s.project_id, '{}'::jsonb);
    v_target := t.id;
  elsif p_target is null or p_target in ('', 'backlog') then
    v_target := null;
  else
    begin
      v_target := p_target::uuid;
    exception when others then
      raise exception 'Unknown target sprint' using errcode = 'WL400';
    end;
    select * into t from public.sprints where id = v_target and project_id = s.project_id;
    if t.id is null then raise exception 'Target sprint not found' using errcode = 'WL404'; end if;
    if t.state <> 'planned' then raise exception 'Unfinished tickets can only move to a planned sprint' using errcode = 'WL409'; end if;
  end if;

  select count(*) filter (where st.category <> 'done'), count(*) filter (where st.category = 'done')
    into v_moved, v_done
  from public.work_items wi join public.statuses st on st.id = wi.status_id
  where wi.sprint_id = p_sprint and wi.deleted_at is null;

  r := public.complete_sprint(p_sprint, v_target);
  return jsonb_build_object('sprint', to_jsonb(r), 'target_sprint_id', v_target,
    'target_sprint', case when v_target is not null then to_jsonb(t) end, 'moved', v_moved, 'done', v_done);
end $$;

-- Velocity: committed (first snapshot's total) vs completed points of the last 6 closed sprints, oldest first.
create or replace function public.planning_velocity(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'completed_at', x.completed_at,
      'committed', x.committed, 'completed', x.completed) order by x.completed_at), '[]'::jsonb)
  from (
    select s.id, s.name, s.completed_at,
      coalesce((select ss.total_points from public.sprint_snapshots ss where ss.sprint_id = s.id order by ss.day limit 1), 0) as committed,
      coalesce((select sum(wi.story_points) from public.work_items wi join public.statuses st on st.id = wi.status_id
                where wi.sprint_id = s.id and wi.deleted_at is null and st.category = 'done'), 0) as completed
    from public.sprints s
    where s.project_id = p_project and s.state = 'closed'
    order by s.completed_at desc nulls last
    limit 6
  ) x
$$;

create or replace function public.planning_sprints(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'sprints', coalesce((select jsonb_agg(public.planning_sprint_json(s)
        order by case s.state when 'active' then 0 when 'planned' then 1 else 2 end,
                 case when s.state = 'closed' then -extract(epoch from coalesce(s.completed_at, s.created_at))
                      else extract(epoch from coalesce(s.start_at, s.created_at)) end)
      from public.sprints s where s.project_id = p_project), '[]'::jsonb),
    'velocity', public.planning_velocity(p_project)
  )
$$;

-- Burndown: refreshes today's snapshot (active sprints), then returns one row per sprint day
-- with remaining points (carried forward from the last snapshot) and the ideal line.
create or replace function public.planning_burndown(p_sprint uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.sprints;
  v_start date;
  v_end date;
  v_cut date;
  v_scope numeric;
  v_n int;
  today date := (now() at time zone 'utc')::date;
  totals jsonb;
  days jsonb;
begin
  select * into s from public.sprints where id = p_sprint;
  if s.id is null or not app.can_view_project(s.project_id) then
    raise exception 'Sprint not found' using errcode = 'WL404';
  end if;
  if s.state = 'active' then perform public.snapshot_sprint(p_sprint); end if;

  v_start := coalesce((s.start_at at time zone 'utc')::date, (s.started_at at time zone 'utc')::date, today);
  v_end := coalesce((s.end_at at time zone 'utc')::date, v_start + 13);
  if v_end < v_start then v_end := v_start; end if;
  v_cut := case when s.state = 'closed' then (coalesce(s.completed_at, now()) at time zone 'utc')::date
                when s.state = 'active' then today
                else v_start - 1 end;
  v_n := (v_end - v_start);

  select jsonb_build_object('count', count(*), 'done_count', count(*) filter (where st.category = 'done'),
      'points_total', coalesce(sum(wi.story_points), 0),
      'points_done', coalesce(sum(wi.story_points) filter (where st.category = 'done'), 0),
      'points_remaining', coalesce(sum(wi.story_points) filter (where st.category <> 'done'), 0))
    into totals
  from public.work_items wi join public.statuses st on st.id = wi.status_id
  where wi.sprint_id = p_sprint and wi.deleted_at is null;

  select coalesce((select ss.total_points from public.sprint_snapshots ss where ss.sprint_id = p_sprint order by ss.day limit 1),
                  (totals->>'points_total')::numeric, 0)
    into v_scope;

  select coalesce(jsonb_agg(jsonb_build_object(
      'day', g.d::date,
      'ideal', round(v_scope * (1 - (g.i - 1)::numeric / greatest(v_n, 1)), 2),
      'remaining', case when g.d::date <= v_cut then
         (select ss.remaining_points from public.sprint_snapshots ss where ss.sprint_id = p_sprint and ss.day <= g.d::date order by ss.day desc limit 1) end,
      'done', case when g.d::date <= v_cut then
         (select ss.done_points from public.sprint_snapshots ss where ss.sprint_id = p_sprint and ss.day <= g.d::date order by ss.day desc limit 1) end,
      'total', case when g.d::date <= v_cut then
         (select ss.total_points from public.sprint_snapshots ss where ss.sprint_id = p_sprint and ss.day <= g.d::date order by ss.day desc limit 1) end
    ) order by g.d), '[]'::jsonb)
    into days
  from generate_series(v_start::timestamp, v_end::timestamp, interval '1 day') with ordinality as g(d, i);

  return jsonb_build_object(
    'sprint', to_jsonb(s),
    'start_day', v_start,
    'end_day', v_end,
    'ideal', jsonb_build_object('start', v_scope, 'end', 0),
    'totals', totals,
    'days', days,
    'snapshots', coalesce((select jsonb_agg(jsonb_build_object('day', ss.day, 'remaining_points', ss.remaining_points,
        'done_points', ss.done_points, 'total_points', ss.total_points) order by ss.day)
      from public.sprint_snapshots ss where ss.sprint_id = p_sprint), '[]'::jsonb),
    'velocity', public.planning_velocity(s.project_id)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Milestones and epics
-- ---------------------------------------------------------------------------
create or replace function public.planning_milestone_json(m public.milestones) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(m) || jsonb_build_object(
    'total', coalesce(mp.total, 0), 'done', coalesce(mp.done, 0),
    'points_total', coalesce(mp.points_total, 0), 'points_done', coalesce(mp.points_done, 0),
    'epics', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'number', e.number, 'title', e.title,
        'key', p.key || '-' || e.number) order by e.rank, e.id)
      from public.work_items e
      join public.work_item_types t on t.id = e.type_id and t.level = 'epic'
      join public.projects p on p.id = e.project_id
      where e.milestone_id = m.id and e.deleted_at is null), '[]'::jsonb)
  )
  from (select 1) one
  left join public.milestone_progress mp on mp.milestone_id = m.id and mp.project_id = m.project_id
$$;

create or replace function public.planning_milestones(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(public.planning_milestone_json(m)
      order by (m.state <> 'open'), m.target_date nulls last, m.created_at), '[]'::jsonb)
  from public.milestones m where m.project_id = p_project and m.deleted_at is null
$$;

-- Epics with roll-up of their children (counts and points), ordered by rank.
create or replace function public.planning_epics(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'number', e.number, 'key', p.key || '-' || e.number, 'title', e.title, 'status_id', e.status_id,
      'category', st.category, 'milestone_id', e.milestone_id, 'assignee_id', e.assignee_id, 'start_date', e.start_date,
      'due_date', e.due_date, 'rank', e.rank, 'version', e.version,
      'children', coalesce(r.children, 0), 'children_done', coalesce(r.children_done, 0),
      'points_total', coalesce(r.points_total, 0), 'points_done', coalesce(r.points_done, 0)
    ) order by e.rank, e.id), '[]'::jsonb)
  from public.work_items e
  join public.work_item_types t on t.id = e.type_id and t.level = 'epic'
  join public.statuses st on st.id = e.status_id
  join public.projects p on p.id = e.project_id
  left join lateral (
    select count(*) as children, count(*) filter (where cs.category = 'done') as children_done,
      coalesce(sum(c.story_points), 0) as points_total,
      coalesce(sum(c.story_points) filter (where cs.category = 'done'), 0) as points_done
    from public.work_items c join public.statuses cs on cs.id = c.status_id
    where c.parent_id = e.id and c.deleted_at is null
  ) r on true
  where e.project_id = p_project and e.deleted_at is null
$$;

-- One milestone with its epics (rolled up) and tickets grouped by status category.
create or replace function public.planning_milestone(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  m public.milestones;
  v_key text;
begin
  select * into m from public.milestones where id = p_id and deleted_at is null;
  if m.id is null then return null; end if;
  select key into v_key from public.projects where id = m.project_id;
  return public.planning_milestone_json(m) || jsonb_build_object(
    'project', (select jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name, 'my_role', app.project_role(p.id))
                from public.projects p where p.id = m.project_id),
    'epic_rollups', coalesce((select jsonb_agg(e) from jsonb_array_elements(public.planning_epics(m.project_id)) e
                              where e->>'milestone_id' = m.id::text), '[]'::jsonb),
    'tickets', jsonb_build_object(
      'todo', coalesce((select jsonb_agg(public.planning_card_json(c, v_key) order by c.rank, c.id) from public.planning_cards c
                        where c.milestone_id = m.id and c.type_level <> 'epic' and c.category = 'todo'), '[]'::jsonb),
      'in_progress', coalesce((select jsonb_agg(public.planning_card_json(c, v_key) order by c.rank, c.id) from public.planning_cards c
                        where c.milestone_id = m.id and c.type_level <> 'epic' and c.category = 'in_progress'), '[]'::jsonb),
      'done', coalesce((select jsonb_agg(public.planning_card_json(c, v_key) order by c.rank, c.id) from public.planning_cards c
                        where c.milestone_id = m.id and c.type_level <> 'epic' and c.category = 'done'), '[]'::jsonb)
    )
  );
end $$;

-- Rank neighbours for a move (one query): the two named rows plus the nearest global ranks
-- around them, so a new key never collides with an item in another column or list.
create or replace function public.planning_rank_neighbours(p_item uuid, p_before uuid, p_after uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with me as (select id, project_id from public.work_items where id = p_item),
  b as (select wi.rank from public.work_items wi, me where wi.id = p_before and wi.project_id = me.project_id and wi.deleted_at is null),
  a as (select wi.rank from public.work_items wi, me where wi.id = p_after and wi.project_id = me.project_id and wi.deleted_at is null)
  select jsonb_build_object(
    'before', (select rank from b),
    'after', (select rank from a),
    'before_next', (select min(wi.rank) from public.work_items wi, me, b
                    where p_after is null and wi.project_id = me.project_id and wi.deleted_at is null and wi.id <> p_item and wi.rank > b.rank),
    'after_prev', (select max(wi.rank) from public.work_items wi, me, a
                   where p_before is null and wi.project_id = me.project_id and wi.deleted_at is null and wi.id <> p_item and wi.rank < a.rank)
  )
$$;

revoke execute on function public.planning_project(text), public.planning_card_json(public.planning_cards, text),
  public.planning_meta(uuid), public.planning_sprint_json(public.sprints), public.planning_board(text, text, jsonb),
  public.planning_backlog(text), public.planning_create_sprint(uuid, jsonb), public.planning_start_sprint(uuid, date, date),
  public.planning_complete_sprint(uuid, text), public.planning_velocity(uuid), public.planning_sprints(uuid),
  public.planning_burndown(uuid), public.planning_milestone_json(public.milestones), public.planning_milestones(uuid),
  public.planning_epics(uuid), public.planning_milestone(uuid), public.planning_rank_neighbours(uuid, uuid, uuid)
  from public, anon;
grant execute on function public.planning_project(text), public.planning_card_json(public.planning_cards, text),
  public.planning_meta(uuid), public.planning_sprint_json(public.sprints), public.planning_board(text, text, jsonb),
  public.planning_backlog(text), public.planning_create_sprint(uuid, jsonb), public.planning_start_sprint(uuid, date, date),
  public.planning_complete_sprint(uuid, text), public.planning_velocity(uuid), public.planning_sprints(uuid),
  public.planning_burndown(uuid), public.planning_milestone_json(public.milestones), public.planning_milestones(uuid),
  public.planning_epics(uuid), public.planning_milestone(uuid), public.planning_rank_neighbours(uuid, uuid, uuid)
  to authenticated, service_role;

insert into public.schema_migrations (version) values ('20261222030000') on conflict do nothing;
