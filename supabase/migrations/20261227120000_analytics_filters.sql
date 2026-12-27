-- WL-18: filters for any field, with custom dates.
--
-- A filter is a date range (resolved to p_from / p_to by the API) plus conditions:
--   [{ field, op: is|is_not|empty|not_empty, values: [...], field_id? }]
-- Fields: project, team, assignee, reporter, type, status, status_category, priority,
-- label, sprint, milestone, field (custom field, field_id). Types, statuses and labels
-- differ per project, so they match by name (case ignored). Special values: "me" (the
-- viewer), "none" (empty), "active" (the active sprint).
-- People rules from WL-17 apply: filtering by a person or a team needs that the viewer may
-- see those people's numbers.

-- ---------------------------------------------------------------- tickets matching a filter
-- Tickets (not epics) in active projects the viewer can open, matching every condition.
create or replace function app.analytics_items(p_where jsonb) returns table (id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb;
  f text;
  op text;
  vals text[];
  me uuid := app.uid();
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  if p_where is not null and jsonb_typeof(p_where) <> 'array' then
    raise exception 'Filter conditions must be a list' using errcode = '22023';
  end if;

  -- People checks first, so a refused filter never runs.
  for c in select x from jsonb_array_elements(coalesce(p_where, '[]'::jsonb)) x loop
    f := c->>'field';
    vals := array(select jsonb_array_elements_text(coalesce(c->'values', '[]'::jsonb)));
    if f in ('assignee', 'reporter') then
      if exists (select 1 from unnest(vals) v where v not in ('me', 'none')
                 and (v !~ '^[0-9a-f-]{36}$' or not app.can_see_person(v::uuid))) then
        raise exception 'You can''t see this person''s numbers' using errcode = '42501';
      end if;
    elsif f = 'team' then
      if exists (select 1 from unnest(vals) v where v !~ '^[0-9a-f-]{36}$') then
        raise exception 'Unknown team' using errcode = '22023';
      end if;
      if exists (select 1 from public.team_members tm where tm.team_id::text = any (vals)
                 and not app.can_see_person(tm.user_id)) then
        raise exception 'You can''t see the numbers of everyone in this team' using errcode = '42501';
      end if;
    end if;
  end loop;

  return query
  with base as (
    select wi.id, wi.project_id, wi.assignee_id, wi.reporter_id, wi.type_id, wi.status_id, wi.priority,
           wi.sprint_id, wi.milestone_id
    from public.work_items wi
    join public.work_item_types ty on ty.id = wi.type_id and ty.level <> 'epic'
    where wi.deleted_at is null and wi.project_id in (select s.id from app.dash_scope(null) s)
  )
  select b.id from base b
  where not exists (
    -- a condition this ticket fails
    select 1 from jsonb_array_elements(coalesce(p_where, '[]'::jsonb)) x
    cross join lateral (
      select x->>'field' as f, coalesce(x->>'op', 'is') as op,
             array(select lower(v) from jsonb_array_elements_text(coalesce(x->'values', '[]'::jsonb)) v) as vals,
             nullif(x->>'field_id', '') as field_id
    ) k
    cross join lateral (
      -- the ticket's values for that field, lower case; empty array when it has none
      select case k.f
        when 'project' then array[b.project_id::text]
        when 'assignee' then case when b.assignee_id is null then array[]::text[] else array[b.assignee_id::text] end
        when 'reporter' then case when b.reporter_id is null then array[]::text[] else array[b.reporter_id::text] end
        when 'team' then array(select tm.team_id::text from public.team_members tm where tm.user_id = b.assignee_id)
        when 'type' then array(select lower(t.name) from public.work_item_types t where t.id = b.type_id)
        when 'status' then array(select lower(s.name) from public.statuses s where s.id = b.status_id)
        when 'status_category' then array(select s.category::text from public.statuses s where s.id = b.status_id)
        when 'priority' then array[b.priority::text]
        when 'label' then array(select lower(l.name) from public.work_item_labels wl join public.labels l on l.id = wl.label_id where wl.work_item_id = b.id)
        when 'sprint' then case when b.sprint_id is null then array[]::text[] else
          array[b.sprint_id::text] || array(select 'active' from public.sprints sp where sp.id = b.sprint_id and sp.state = 'active') end
        when 'milestone' then case when b.milestone_id is null then array[]::text[] else array[b.milestone_id::text] end
        when 'field' then coalesce((
          select case jsonb_typeof(v.value)
                   when 'array' then array(select lower(e) from jsonb_array_elements_text(v.value) e)
                   when 'null' then array[]::text[]
                   else array[lower(v.value #>> '{}')] end
          from public.custom_field_values v
          where v.work_item_id = b.id and v.field_id::text = k.field_id), array[]::text[])
        else array[]::text[] end as have
    ) h
    cross join lateral (
      -- "me" and "none" stand for the viewer and for no value
      select array(select case when v = 'me' then me::text else v end from unnest(k.vals) v where v <> 'none') as want,
             'none' = any (k.vals) as want_none
    ) w
    where not case k.op
      when 'empty' then cardinality(h.have) = 0
      when 'not_empty' then cardinality(h.have) > 0
      when 'is_not' then not (h.have && w.want) and not (w.want_none and cardinality(h.have) = 0)
      else (h.have && w.want) or (w.want_none and cardinality(h.have) = 0)
    end
  );
end $$;

-- ---------------------------------------------------------------- widget numbers
-- One entry point for dashboard widgets. p_kind: kpis, throughput, overdue, workload, health.
-- Totals need "See the dashboard"; workload rows only list people the viewer may see.
create or replace function public.analytics_query(p_kind text, p_where jsonb default '[]'::jsonb,
  p_from date default null, p_to date default null, p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  t date := coalesce(p_to, today);
  f date := coalesce(p_from, coalesce(p_to, today) - 89);
  span int;
  res jsonb;
begin
  perform app.dash_require(null);
  if f > t then raise exception 'The start date must be before the end date' using errcode = '22023'; end if;
  if t - f > 1100 then raise exception 'Pick a range of three years or less' using errcode = '22023'; end if;
  span := t - f + 1;

  if p_kind = 'kpis' or p_kind = 'throughput' then
    with items as (
      select wi.created_at, wi.completed_at, wi.due_date, st.category,
        (wi.created_at at time zone 'utc')::date as created_on, (wi.completed_at at time zone 'utc')::date as done_on
      from public.work_items wi join public.statuses st on st.id = wi.status_id
      where wi.id in (select a.id from app.analytics_items(p_where) a)),
    weeks as (
      select w::date as week_start from generate_series(date_trunc('week', f::timestamp), date_trunc('week', t::timestamp), interval '1 week') w)
    select jsonb_build_object(
      'from', f, 'to', t,
      'weeks', case when p_kind = 'throughput' then (select coalesce(jsonb_agg(jsonb_build_object(
                  'week', w.week_start,
                  'done', (select count(*) from items i where i.category = 'done' and i.done_on between greatest(w.week_start, f) and least(w.week_start + 6, t)),
                  'created', (select count(*) from items i where i.created_on between greatest(w.week_start, f) and least(w.week_start + 6, t))
                ) order by w.week_start), '[]'::jsonb) from weeks w) else '[]'::jsonb end,
      'totals', (select jsonb_build_object(
                  'done', count(*) filter (where i.category = 'done' and i.done_on between f and t),
                  'done_prev', count(*) filter (where i.category = 'done' and i.done_on between f - span and f - 1),
                  'created', count(*) filter (where i.created_on between f and t),
                  'open', count(*) filter (where i.category <> 'done'),
                  'overdue', count(*) filter (where i.category <> 'done' and i.due_date < today),
                  'avg_cycle_days', round(avg(extract(epoch from i.completed_at - i.created_at) / 86400.0)
                                     filter (where i.category = 'done' and i.done_on between f and t)::numeric, 1))
                from items i)
    ) into res;
    return res;
  end if;

  if p_kind = 'overdue' then
    select jsonb_build_object(
      'total', (select count(*) from public.work_items wi join public.statuses st on st.id = wi.status_id
                where wi.id in (select a.id from app.analytics_items(p_where) a) and st.category <> 'done' and wi.due_date < today),
      'items', coalesce(jsonb_agg(to_jsonb(x) order by x.due_date, x.key), '[]'::jsonb))
    into res
    from (
      select wi.id, p.key || '-' || wi.number as key, p.key as project_key, wi.number, wi.title, wi.due_date,
        today - wi.due_date as days_overdue, wi.priority, st.name as status_name, st.color as status_color,
        wi.assignee_id, pr.display_name as assignee_name, pr.avatar_path as assignee_avatar
      from public.work_items wi
      join public.statuses st on st.id = wi.status_id
      join public.projects p on p.id = wi.project_id
      left join public.profiles pr on pr.user_id = wi.assignee_id
      where wi.id in (select a.id from app.analytics_items(p_where) a) and st.category <> 'done' and wi.due_date < today
      order by wi.due_date, p.key, wi.number
      limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) x;
    return res;
  end if;

  if p_kind = 'workload' then
    with visible as (select v as user_id from app.visible_people() v),
    items as (
      select wi.id, wi.assignee_id, wi.created_at, wi.due_date, wi.completed_at, wi.story_points,
        st.category, (st.category = 'in_progress' and st.name ~* 'review') as in_review
      from public.work_items wi join public.statuses st on st.id = wi.status_id
      where wi.id in (select a.id from app.analytics_items(p_where) a)
        and wi.assignee_id in (select user_id from visible)),
    ages as (
      select i.assignee_id, i.in_review,
        extract(epoch from now() - coalesce((
          select max(a.created_at) from public.activity_log a
          where a.work_item_id = i.id and a.entity_type = 'work_items' and a.after ? 'status_id'), i.created_at)) / 86400.0 as days
      from items i where i.category = 'in_progress'),
    per as (
      select i.assignee_id,
        count(*) filter (where i.category <> 'done') as open,
        count(*) filter (where i.category <> 'done' and i.due_date < today) as overdue,
        count(*) filter (where i.category = 'in_progress' and not i.in_review) as in_progress,
        count(*) filter (where i.in_review) as in_review,
        coalesce(sum(i.story_points) filter (where i.category <> 'done'), 0) as open_points,
        count(*) filter (where i.category = 'done' and (i.completed_at at time zone 'utc')::date between f and t) as done,
        count(*) filter (where i.category = 'done' and (i.completed_at at time zone 'utc')::date between f - span and f - 1) as done_prev
      from items i group by i.assignee_id),
    age as (
      select assignee_id,
        round(avg(days) filter (where not in_review)::numeric, 1) as avg_days_in_progress,
        round(avg(days) filter (where in_review)::numeric, 1) as avg_days_in_review
      from ages group by assignee_id)
    select jsonb_build_object('from', f, 'to', t, 'people', coalesce(jsonb_agg(jsonb_build_object(
        'user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path,
        'open', per.open, 'overdue', per.overdue, 'in_progress', per.in_progress, 'in_review', per.in_review,
        'open_points', per.open_points, 'done', per.done, 'done_prev', per.done_prev,
        'avg_days_in_progress', age.avg_days_in_progress, 'avg_days_in_review', age.avg_days_in_review
      ) order by lower(pr.display_name)), '[]'::jsonb))
    into res
    from per join public.profiles pr on pr.user_id = per.assignee_id
    left join age on age.assignee_id = per.assignee_id
    where per.open > 0 or per.done > 0 or per.done_prev > 0;
    return res;
  end if;

  if p_kind = 'health' then
    -- Health covers whole projects: only project conditions apply.
    return coalesce((
      select jsonb_agg(h) from jsonb_array_elements(public.dashboard_health(null)) h
      where not exists (
        select 1 from jsonb_array_elements(coalesce(p_where, '[]'::jsonb)) x
        where x->>'field' = 'project' and (
          (coalesce(x->>'op', 'is') = 'is' and not (h #>> '{project,id}') = any (array(select jsonb_array_elements_text(x->'values'))))
          or (x->>'op' = 'is_not' and (h #>> '{project,id}') = any (array(select jsonb_array_elements_text(x->'values')))))
      )), '[]'::jsonb);
  end if;

  raise exception 'Unknown widget: %', left(coalesce(p_kind, ''), 40) using errcode = '22023';
end $$;

-- ---------------------------------------------------------------- what can be filtered
-- Choices for the filter builder, limited to what the viewer can see.
create or replace function public.analytics_options() returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select s.id from app.dash_scope(null) s)
  select jsonb_build_object(
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name, 'icon', p.icon, 'color', p.color) order by lower(p.name))
                          from public.projects p where p.id in (select id from scope)), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by lower(t.name))
                       from public.teams t where t.deleted_at is null), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path) order by lower(pr.display_name))
                        from public.profiles pr where pr.user_id in (select app.visible_people()) and pr.deactivated_at is null), '[]'::jsonb),
    'types', coalesce((select jsonb_agg(n order by n) from (select distinct t.name as n from public.work_item_types t
                       where t.project_id in (select id from scope) and t.level <> 'epic' and not t.hidden) x), '[]'::jsonb),
    'statuses', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'category', c) order by c, n) from (
                          select distinct on (lower(s.name)) s.name as n, s.category::text as c
                          from public.statuses s where s.project_id in (select id from scope) order by lower(s.name), s.position) x), '[]'::jsonb),
    'labels', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'color', col) order by lower(n)) from (
                        select distinct on (lower(l.name)) l.name as n, l.color as col
                        from public.labels l where l.project_id in (select id from scope) order by lower(l.name)) x), '[]'::jsonb),
    'sprints', coalesce((select jsonb_agg(jsonb_build_object('id', sp.id, 'name', sp.name, 'state', sp.state, 'project_key', p.key) order by sp.state = 'active' desc, coalesce(sp.started_at, sp.created_at) desc)
                         from (select * from public.sprints sp where sp.project_id in (select id from scope)
                               order by coalesce(sp.started_at, sp.created_at) desc limit 150) sp
                         join public.projects p on p.id = sp.project_id), '[]'::jsonb),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'state', m.state, 'project_key', p.key) order by m.state = 'open' desc, m.target_date nulls last)
                            from public.milestones m join public.projects p on p.id = m.project_id
                            where m.project_id in (select id from scope) and m.deleted_at is null), '[]'::jsonb),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('id', cf.id, 'name', cf.name, 'kind', cf.kind, 'options', cf.options, 'project_key', p.key) order by p.key, cf.position)
                        from public.custom_fields cf join public.projects p on p.id = cf.project_id
                        where cf.project_id in (select id from scope)), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------- saved filters
create table if not exists public.analytics_filters (
  id uuid primary key default app.uuid7(),
  owner_id uuid not null default app.uid() references public.profiles(user_id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  filter jsonb not null default '{}'::jsonb,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists analytics_filters_owner on public.analytics_filters (owner_id, lower(name));
create trigger analytics_filters_version before update on public.analytics_filters for each row execute function app.touch_version();
alter table public.analytics_filters enable row level security;
create policy analytics_filters_select on public.analytics_filters for select to authenticated using (owner_id = app.uid());
create policy analytics_filters_insert on public.analytics_filters for insert to authenticated with check (owner_id = app.uid() and app.ws_can('dashboard.view'));
create policy analytics_filters_update on public.analytics_filters for update to authenticated using (owner_id = app.uid()) with check (owner_id = app.uid());
create policy analytics_filters_delete on public.analytics_filters for delete to authenticated using (owner_id = app.uid());

revoke execute on function app.analytics_items(jsonb), public.analytics_query(text, jsonb, date, date, int), public.analytics_options() from public, anon;
grant execute on function app.analytics_items(jsonb), public.analytics_query(text, jsonb, date, date, int), public.analytics_options() to authenticated;

insert into public.schema_migrations (version) values ('20261227120000') on conflict do nothing;
