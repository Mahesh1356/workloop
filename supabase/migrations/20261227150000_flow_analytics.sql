-- WL-21: flow widgets — cycle time, ageing work, cumulative flow, sprint report, breakdown.
--
-- These need to know when a ticket changed status or sprint. The activity log has that, but
-- it can be switched off and it holds much more. work_item_events keeps just those two
-- changes, always, written by a trigger. Existing tickets are filled in from the activity
-- log; sprint moves weren't logged before, so a ticket's current sprint counts from when it
-- (or the sprint) was created. Numbers for older sprints are therefore approximate.
--
-- The events are read only through analytics_flow, which applies the same filter and people
-- rules as analytics_query (WL-17, WL-18).

create table if not exists public.work_item_events (
  id bigint generated always as identity primary key,
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  kind text not null check (kind in ('status', 'sprint')),
  from_id uuid,
  to_id uuid,
  to_category public.status_category,
  at timestamptz not null default now()
);
create index if not exists work_item_events_item on public.work_item_events (work_item_id, kind, at);
create index if not exists work_item_events_to on public.work_item_events (kind, to_id, at);
alter table public.work_item_events enable row level security;
-- No policies: read through analytics_flow only.

create or replace function app.work_item_events_track() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.work_item_events (work_item_id, kind, to_id, to_category, at)
    select new.id, 'status', new.status_id, s.category, coalesce(new.created_at, now())
    from public.statuses s where s.id = new.status_id;
    if new.sprint_id is not null then
      insert into public.work_item_events (work_item_id, kind, to_id, at) values (new.id, 'sprint', new.sprint_id, coalesce(new.created_at, now()));
    end if;
  else
    if new.status_id is distinct from old.status_id then
      insert into public.work_item_events (work_item_id, kind, from_id, to_id, to_category)
      select new.id, 'status', old.status_id, new.status_id, s.category from public.statuses s where s.id = new.status_id;
    end if;
    if new.sprint_id is distinct from old.sprint_id then
      insert into public.work_item_events (work_item_id, kind, from_id, to_id) values (new.id, 'sprint', old.sprint_id, new.sprint_id);
    end if;
  end if;
  return null;
end $$;

drop trigger if exists work_item_events_track on public.work_items;
create trigger work_item_events_track after insert or update of status_id, sprint_id on public.work_items
  for each row execute function app.work_item_events_track();

-- ---------------------------------------------------------------- fill in existing tickets
do $$
begin
  if exists (select 1 from public.work_item_events) then return; end if;

  -- Status when created: from the creation entry, else the first change's "before", else now.
  insert into public.work_item_events (work_item_id, kind, to_id, to_category, at)
  select wi.id, 'status', x.status_id, s.category, wi.created_at
  from public.work_items wi
  cross join lateral (
    select coalesce(
      (select (a.after->>'status_id')::uuid from public.activity_log a
        where a.entity_type = 'work_items' and a.entity_id = wi.id and a.action = 'insert' and a.after ? 'status_id'
        order by a.created_at limit 1),
      (select (a.before->>'status_id')::uuid from public.activity_log a
        where a.entity_type = 'work_items' and a.entity_id = wi.id and a.action = 'update' and a.before ? 'status_id'
        order by a.created_at limit 1),
      wi.status_id) as status_id
  ) x
  join public.statuses s on s.id = x.status_id;

  -- Status changes.
  insert into public.work_item_events (work_item_id, kind, from_id, to_id, to_category, at)
  select a.entity_id, 'status', (a.before->>'status_id')::uuid, (a.after->>'status_id')::uuid, s.category, a.created_at
  from public.activity_log a
  join public.work_items wi on wi.id = a.entity_id
  join public.statuses s on s.id = (a.after->>'status_id')::uuid
  where a.entity_type = 'work_items' and a.action = 'update' and a.after ? 'status_id' and a.before ? 'status_id'
    and a.after->>'status_id' is distinct from a.before->>'status_id';

  -- Sprint: the current one, from when the ticket or the sprint was created (whichever is later).
  insert into public.work_item_events (work_item_id, kind, to_id, at)
  select wi.id, 'sprint', wi.sprint_id, greatest(wi.created_at, sp.created_at)
  from public.work_items wi join public.sprints sp on sp.id = wi.sprint_id;
end $$;

-- ---------------------------------------------------------------- the numbers
-- p_kind: cycle_time, ageing, cfd, sprints, breakdown. p_group (breakdown): status,
-- status_category, priority, type, project, assignee, label, sprint, milestone, or field:<uuid>.
create or replace function public.analytics_flow(p_kind text, p_where jsonb default '[]'::jsonb,
  p_from date default null, p_to date default null, p_limit int default 10, p_group text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  t date := coalesce(p_to, today);
  f date := coalesce(p_from, coalesce(p_to, today) - 89);
  span int;
  lim int := least(greatest(coalesce(p_limit, 10), 1), 200);
  res jsonb;
  me uuid := app.uid();
begin
  perform app.dash_require(null);
  if f > t then raise exception 'The start date must be before the end date' using errcode = '22023'; end if;
  if t - f > 1100 then raise exception 'Pick a range of three years or less' using errcode = '22023'; end if;
  span := t - f + 1;

  if p_kind = 'cycle_time' then
    with done as (
      select wi.id, p.key || '-' || wi.number as key, p.key as project_key, wi.number, wi.title, wi.created_at, wi.completed_at,
        (select min(e.at) from public.work_item_events e
          where e.work_item_id = wi.id and e.kind = 'status' and e.to_category = 'in_progress' and e.at <= wi.completed_at) as started
      from public.work_items wi
      join public.projects p on p.id = wi.project_id
      join public.statuses st on st.id = wi.status_id and st.category = 'done'
      where wi.id in (select a.id from app.analytics_items(p_where) a)
        and wi.completed_at is not null and (wi.completed_at at time zone 'utc')::date between f and t),
    d as (
      select *, extract(epoch from completed_at - started) / 86400.0 as cycle, extract(epoch from completed_at - created_at) / 86400.0 as lead
      from done)
    select jsonb_build_object(
      'from', f, 'to', t,
      'count', count(*) filter (where started is not null),
      'not_started', count(*) filter (where started is null),
      'p50', round((percentile_cont(0.5) within group (order by cycle))::numeric, 1),
      'p85', round((percentile_cont(0.85) within group (order by cycle))::numeric, 1),
      'p95', round((percentile_cont(0.95) within group (order by cycle))::numeric, 1),
      'lead_p50', round((percentile_cont(0.5) within group (order by lead))::numeric, 1),
      'lead_p85', round((percentile_cont(0.85) within group (order by lead))::numeric, 1),
      'buckets', (
        select jsonb_agg(jsonb_build_object('label', b.label, 'count',
                 (select count(*) from d where d.cycle is not null and d.cycle >= b.lo and d.cycle < b.hi)) order by b.lo)
        from (values ('< 1 day', 0, 1), ('1–2 days', 1, 3), ('3–5 days', 3, 6), ('6–10 days', 6, 11),
                     ('11–20 days', 11, 21), ('21–40 days', 21, 41), ('Over 40 days', 41, 1000000)) b(label, lo, hi)),
      'slowest', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'key', s.key, 'project_key', s.project_key, 'number', s.number,
                 'title', s.title, 'days', round(s.cycle::numeric, 1)) order by s.cycle desc)
        from (select * from d where cycle is not null order by cycle desc limit lim) s), '[]'::jsonb)
    ) into res
    from d;
    return res;

  elsif p_kind = 'ageing' then
    -- Work in progress, oldest first, against how long finished work took (85th percentile).
    with wip as (
      select wi.id, p.key || '-' || wi.number as key, p.key as project_key, wi.number, wi.title, st.name as status,
        wi.assignee_id, pr.display_name as assignee_name, pr.avatar_path as assignee_avatar,
        coalesce((select min(e.at) from public.work_item_events e
                   where e.work_item_id = wi.id and e.kind = 'status' and e.to_category = 'in_progress'), wi.created_at) as started
      from public.work_items wi
      join public.projects p on p.id = wi.project_id
      join public.statuses st on st.id = wi.status_id and st.category = 'in_progress'
      left join public.profiles pr on pr.user_id = wi.assignee_id
      where wi.id in (select a.id from app.analytics_items(p_where) a)),
    ref as (
      select percentile_cont(0.85) within group (order by extract(epoch from wi.completed_at - s.started) / 86400.0) as p85
      from public.work_items wi
      join public.statuses st on st.id = wi.status_id and st.category = 'done'
      cross join lateral (select min(e.at) as started from public.work_item_events e
                          where e.work_item_id = wi.id and e.kind = 'status' and e.to_category = 'in_progress' and e.at <= wi.completed_at) s
      where wi.id in (select a.id from app.analytics_items(p_where) a)
        and s.started is not null and (wi.completed_at at time zone 'utc')::date between f and t)
    select jsonb_build_object(
      'total', (select count(*) from wip),
      'p85', (select round(ref.p85::numeric, 1) from ref),
      'over_p85', (select count(*) from wip, ref where ref.p85 is not null and extract(epoch from now() - wip.started) / 86400.0 > ref.p85),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', w.id, 'key', w.key, 'project_key', w.project_key, 'number', w.number,
                 'title', w.title, 'status', w.status, 'days', round((extract(epoch from now() - w.started) / 86400.0)::numeric, 1),
                 'assignee_id', case when w.assignee_id is null or app.can_see_person(w.assignee_id) then w.assignee_id end,
                 'assignee_name', case when w.assignee_id is null or app.can_see_person(w.assignee_id) then w.assignee_name end,
                 'assignee_avatar', case when w.assignee_id is null or app.can_see_person(w.assignee_id) then w.assignee_avatar end)
               order by w.started)
        from (select * from wip order by started limit lim) w), '[]'::jsonb)
    ) into res;
    return res;

  elsif p_kind = 'cfd' then
    -- Tickets in each status group at the end of each day (or week, for long ranges).
    with pts as (
      select d::date as d from generate_series(f::timestamp, t::timestamp,
        case when span <= 120 then interval '1 day' else interval '7 days' end) d),
    items as (select wi.id, wi.created_at from public.work_items wi where wi.id in (select a.id from app.analytics_items(p_where) a))
    select jsonb_build_object('from', f, 'to', t, 'grain', case when span <= 120 then 'day' else 'week' end,
      'points', coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'todo', x.todo, 'in_progress', x.wip, 'done', x.done) order by x.d), '[]'::jsonb))
    into res
    from (
      select p.d,
        count(*) filter (where c.cat = 'todo') as todo,
        count(*) filter (where c.cat = 'in_progress') as wip,
        count(*) filter (where c.cat = 'done') as done
      from pts p
      left join items i on i.created_at < ((p.d + 1)::timestamp at time zone 'utc')
      left join lateral (
        select e.to_category as cat from public.work_item_events e
        where e.work_item_id = i.id and e.kind = 'status' and e.at < ((p.d + 1)::timestamp at time zone 'utc')
        order by e.at desc limit 1) c on true
      group by p.d
    ) x;
    return res;

  elsif p_kind = 'sprints' then
    -- Committed at the start, added during, removed, done and carried over, per sprint.
    -- A sprint condition picks the sprints; without one, the latest started sprints in view.
    declare
      sprint_vals text[] := array(
        select lower(v) from jsonb_array_elements(coalesce(p_where, '[]'::jsonb)) x, jsonb_array_elements_text(coalesce(x->'values', '[]'::jsonb)) v
        where x->>'field' = 'sprint' and coalesce(x->>'op', 'is') = 'is');
      rest jsonb := coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(p_where, '[]'::jsonb)) x where x->>'field' <> 'sprint'), '[]'::jsonb);
    begin
      with chosen as (
        select sp.id, sp.name, sp.state::text as state, p.key as project_key,
          coalesce(sp.started_at, sp.start_at::timestamptz) as s_start,
          coalesce(sp.completed_at, case when sp.state::text = 'active' then now() end, sp.end_at::timestamptz) as s_end
        from public.sprints sp
        join public.projects p on p.id = sp.project_id
        where sp.project_id in (select s.id from app.dash_scope(null) s)
          and sp.state::text in ('active', 'closed')
          and (cardinality(sprint_vals) = 0 or sp.id::text = any (sprint_vals) or ('active' = any (sprint_vals) and sp.state::text = 'active'))
          and coalesce(sp.started_at, sp.start_at::timestamptz) is not null
        order by coalesce(sp.started_at, sp.start_at::timestamptz) desc
        limit lim),
      items as (select a.id from app.analytics_items(rest) a),
      member as (
        -- each ticket that was ever in a chosen sprint, and where it stood at the start and end
        select c.id as sprint_id, wi.id as item_id, coalesce(wi.story_points, 0) as pts,
          (select e.to_id from public.work_item_events e where e.work_item_id = wi.id and e.kind = 'sprint'
             and e.at <= c.s_start + interval '15 minutes' order by e.at desc limit 1) = c.id as at_start,
          (select e.to_id from public.work_item_events e where e.work_item_id = wi.id and e.kind = 'sprint'
             and e.at <= c.s_end order by e.at desc limit 1) = c.id as at_end,
          (select e.to_category from public.work_item_events e where e.work_item_id = wi.id and e.kind = 'status'
             and e.at <= c.s_end order by e.at desc limit 1) = 'done' as done_at_end
        from chosen c
        join public.work_item_events ev on ev.kind = 'sprint' and ev.to_id = c.id
        join public.work_items wi on wi.id = ev.work_item_id and wi.id in (select id from items)
        group by c.id, c.s_start, c.s_end, wi.id, wi.story_points)
      select jsonb_build_object('sprints', coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'name', c.name, 'state', c.state, 'project_key', c.project_key, 'start', c.s_start, 'end', c.s_end,
          'committed', (select count(*) from member m where m.sprint_id = c.id and m.at_start),
          'committed_points', (select coalesce(sum(m.pts), 0) from member m where m.sprint_id = c.id and m.at_start),
          'added', (select count(*) from member m where m.sprint_id = c.id and not coalesce(m.at_start, false)),
          'removed', (select count(*) from member m where m.sprint_id = c.id and not coalesce(m.at_end, false)),
          'done', (select count(*) from member m where m.sprint_id = c.id and m.at_end and m.done_at_end),
          'done_points', (select coalesce(sum(m.pts), 0) from member m where m.sprint_id = c.id and m.at_end and m.done_at_end),
          'carried_over', (select count(*) from member m where m.sprint_id = c.id and m.at_end and not coalesce(m.done_at_end, false))
        ) order by c.s_start), '[]'::jsonb))
      into res
      from chosen c;
      return res;
    end;

  elsif p_kind = 'breakdown' then
    if p_group is null or (p_group not in ('status', 'status_category', 'priority', 'type', 'project', 'assignee', 'label', 'sprint', 'milestone')
                           and p_group !~ '^field:[0-9a-f-]{36}$') then
      raise exception 'Pick what to group by' using errcode = '22023';
    end if;
    with items as (
      select wi.id, wi.project_id, wi.assignee_id, wi.type_id, wi.status_id, wi.priority::text as priority, wi.sprint_id, wi.milestone_id,
        st.name as status_name, st.category::text as category,
        (wi.completed_at at time zone 'utc')::date between f and t and st.category = 'done' as done_in_range
      from public.work_items wi join public.statuses st on st.id = wi.status_id
      where wi.id in (select a.id from app.analytics_items(p_where) a)),
    keyed as (
      select i.*, g.key, g.label from items i
      cross join lateral (
        select * from (
          select lower(i.status_name) as key, i.status_name as label where p_group = 'status'
          union all select i.category, initcap(replace(i.category, '_', ' ')) where p_group = 'status_category'
          union all select i.priority, initcap(i.priority) where p_group = 'priority'
          union all select lower(ty.name), ty.name from public.work_item_types ty where p_group = 'type' and ty.id = i.type_id
          union all select pj.id::text, pj.name from public.projects pj where p_group = 'project' and pj.id = i.project_id
          union all select case when i.assignee_id is null then 'none' when app.can_see_person(i.assignee_id) then i.assignee_id::text else 'others' end,
                           case when i.assignee_id is null then 'Unassigned' when app.can_see_person(i.assignee_id)
                                then (select pr.display_name from public.profiles pr where pr.user_id = i.assignee_id) else 'Other people' end
                    where p_group = 'assignee'
          union all select lower(l.name), l.name from public.work_item_labels wl join public.labels l on l.id = wl.label_id
                    where p_group = 'label' and wl.work_item_id = i.id
          union all select 'none', 'No labels' where p_group = 'label' and not exists (select 1 from public.work_item_labels wl where wl.work_item_id = i.id)
          union all select coalesce(sp.id::text, 'none'), coalesce(sp.name, 'No sprint') from (select 1) o
                    left join public.sprints sp on sp.id = i.sprint_id where p_group = 'sprint'
          union all select coalesce(ms.id::text, 'none'), coalesce(ms.name, 'No milestone') from (select 1) o
                    left join public.milestones ms on ms.id = i.milestone_id where p_group = 'milestone'
          union all select coalesce(lower(fv.v), 'none'), coalesce(fv.v, 'Empty') from (select 1) o
                    left join lateral (
                      select case jsonb_typeof(v.value) when 'array' then e.x else v.value #>> '{}' end as v
                      from public.custom_field_values v
                      left join lateral jsonb_array_elements_text(case when jsonb_typeof(v.value) = 'array' then v.value else '[]'::jsonb end) e(x) on true
                      where v.work_item_id = i.id and 'field:' || v.field_id::text = p_group and jsonb_typeof(v.value) <> 'null') fv on true
                    where p_group like 'field:%'
        ) any_key
      ) g)
    select jsonb_build_object('group', p_group, 'from', f, 'to', t,
      'total_groups', (select count(distinct key) from keyed),
      'rows', coalesce((
        select jsonb_agg(r order by (r->>'open')::int + (r->>'done')::int desc, r->>'label')
        from (
          select jsonb_build_object('key', k.key, 'label', min(k.label),
                   'open', count(*) filter (where k.category <> 'done'),
                   'in_progress', count(*) filter (where k.category = 'in_progress'),
                   'done', count(*) filter (where k.done_in_range)) as r
          from keyed k group by k.key
          order by count(*) filter (where k.category <> 'done') + count(*) filter (where k.done_in_range) desc
          limit lim) s), '[]'::jsonb)
    ) into res;
    return res;
  end if;

  raise exception 'Unknown widget: %', p_kind using errcode = '22023';
end $$;

revoke execute on function public.analytics_flow(text, jsonb, date, date, int, text) from public, anon;
grant execute on function public.analytics_flow(text, jsonb, date, date, int, text) to authenticated;

insert into public.schema_migrations (version) values ('20261227150000') on conflict do nothing;
