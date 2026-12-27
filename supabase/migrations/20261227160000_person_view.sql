-- WL-14: one person's work for 1:1s and reviews. No ranking, no comparing people.
--
-- work_item_events (WL-21) now also keeps assignee changes and who made each change, so we
-- can tell whose ticket it was when it was finished or reopened, and who moved a ticket out
-- of review. Existing tickets are filled in from the activity log where it has the change;
-- otherwise the current assignee is used from when the ticket was created.
--
-- What counts:
--   finished      moved into a done status while assigned to the person
--   reviewed      the person moved someone else's ticket out of a review status
--                 (an in-progress status with "review" in its name)
--   commented     comments the person wrote
--   carried over  still open and assigned to the person when a sprint closed
--   reopened      moved from a done status back to a not-done one while assigned to them
--   waited        time their tickets sat in review, and time they were blocked by someone
--                 else's open ticket ("blocks" links)
--
-- Read through person_report only, which checks the people-analytics permissions (WL-17)
-- and the dashboard filter (WL-18).

alter table public.work_item_events add column if not exists actor_id uuid;
alter table public.work_item_events drop constraint if exists work_item_events_kind_check;
alter table public.work_item_events add constraint work_item_events_kind_check check (kind in ('status', 'sprint', 'assignee'));

create or replace function app.work_item_events_track() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := app.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.work_item_events (work_item_id, kind, to_id, to_category, at, actor_id)
    select new.id, 'status', new.status_id, s.category, coalesce(new.created_at, now()), who
    from public.statuses s where s.id = new.status_id;
    if new.sprint_id is not null then
      insert into public.work_item_events (work_item_id, kind, to_id, at, actor_id) values (new.id, 'sprint', new.sprint_id, coalesce(new.created_at, now()), who);
    end if;
    if new.assignee_id is not null then
      insert into public.work_item_events (work_item_id, kind, to_id, at, actor_id) values (new.id, 'assignee', new.assignee_id, coalesce(new.created_at, now()), who);
    end if;
  else
    if new.status_id is distinct from old.status_id then
      insert into public.work_item_events (work_item_id, kind, from_id, to_id, to_category, actor_id)
      select new.id, 'status', old.status_id, new.status_id, s.category, who from public.statuses s where s.id = new.status_id;
    end if;
    if new.sprint_id is distinct from old.sprint_id then
      insert into public.work_item_events (work_item_id, kind, from_id, to_id, actor_id) values (new.id, 'sprint', old.sprint_id, new.sprint_id, who);
    end if;
    if new.assignee_id is distinct from old.assignee_id then
      insert into public.work_item_events (work_item_id, kind, from_id, to_id, actor_id) values (new.id, 'assignee', old.assignee_id, new.assignee_id, who);
    end if;
  end if;
  return null;
end $$;

drop trigger if exists work_item_events_track on public.work_items;
create trigger work_item_events_track after insert or update of status_id, sprint_id, assignee_id on public.work_items
  for each row execute function app.work_item_events_track();

-- ---------------------------------------------------------------- fill in existing tickets
do $$
begin
  if exists (select 1 from public.work_item_events where kind = 'assignee') then return; end if;

  -- Who changed the status, where the activity log has it.
  update public.work_item_events e set actor_id = a.actor_id
  from public.activity_log a
  where e.kind = 'status' and e.actor_id is null and a.entity_type = 'work_items' and a.entity_id = e.work_item_id
    and a.created_at = e.at and a.actor_id is not null;

  -- Assignee when created: the creation entry, else the first change's "before", else today's.
  insert into public.work_item_events (work_item_id, kind, to_id, at)
  select wi.id, 'assignee', x.assignee_id, wi.created_at
  from public.work_items wi
  cross join lateral (
    select case
      when exists (select 1 from public.activity_log a where a.entity_type = 'work_items' and a.entity_id = wi.id and a.action = 'insert' and a.after ? 'assignee_id')
        then (select (a.after->>'assignee_id')::uuid from public.activity_log a
               where a.entity_type = 'work_items' and a.entity_id = wi.id and a.action = 'insert' and a.after ? 'assignee_id'
               order by a.created_at limit 1)
      when exists (select 1 from public.activity_log a where a.entity_type = 'work_items' and a.entity_id = wi.id and a.action = 'update' and a.before ? 'assignee_id')
        then (select (a.before->>'assignee_id')::uuid from public.activity_log a
               where a.entity_type = 'work_items' and a.entity_id = wi.id and a.action = 'update' and a.before ? 'assignee_id'
               order by a.created_at limit 1)
      else wi.assignee_id end as assignee_id
  ) x
  where x.assignee_id is not null;

  -- Assignee changes.
  insert into public.work_item_events (work_item_id, kind, from_id, to_id, at, actor_id)
  select a.entity_id, 'assignee', (a.before->>'assignee_id')::uuid, (a.after->>'assignee_id')::uuid, a.created_at, a.actor_id
  from public.activity_log a
  join public.work_items wi on wi.id = a.entity_id
  where a.entity_type = 'work_items' and a.action = 'update' and a.after ? 'assignee_id' and a.before ? 'assignee_id'
    and a.after->>'assignee_id' is distinct from a.before->>'assignee_id';
end $$;

-- Whose ticket it was at a moment (null when nobody's).
create or replace function app.assignee_at(p_item uuid, p_at timestamptz) returns uuid
language sql stable security definer set search_path = '' as $$
  select e.to_id from public.work_item_events e
  where e.work_item_id = p_item and e.kind = 'assignee' and e.at <= p_at
  order by e.at desc, e.id desc limit 1
$$;

create or replace function app.is_review_status(p_status uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.category = 'in_progress' and s.name ~* 'review' from public.statuses s where s.id = p_status), false)
$$;

-- ---------------------------------------------------------------- the report
-- p_group: sprint, month or year. The range defaults to the last 12 months.
create or replace function public.person_report(p_user uuid, p_group text default 'month',
  p_from date default null, p_to date default null, p_where jsonb default '[]'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  t date := coalesce(p_to, today);
  f date := coalesce(p_from, (date_trunc('month', coalesce(p_to, today)) - interval '11 months')::date);
  t_end timestamptz;
  f_start timestamptz;
  res jsonb;
begin
  perform app.dash_require(p_user);
  if p_group not in ('sprint', 'month', 'year') then
    raise exception 'Group by sprint, month or year' using errcode = '22023';
  end if;
  if f > t then raise exception 'The start date must be before the end date' using errcode = '22023'; end if;
  if t - f > 1830 then raise exception 'Pick a range of five years or less' using errcode = '22023'; end if;
  f_start := f::timestamptz;
  t_end := (t + 1)::timestamptz;

  with items as (select a.id from app.analytics_items(coalesce(p_where, '[]'::jsonb)) a),
  st as (
    -- status changes in view, with whose ticket it was and the old and new status group
    select e.id, e.work_item_id, e.at, e.from_id, e.to_id, e.to_category, e.actor_id,
      fs.category as from_category,
      app.assignee_at(e.work_item_id, e.at) as owner
    from public.work_item_events e
    left join public.statuses fs on fs.id = e.from_id
    where e.kind = 'status' and e.work_item_id in (select id from items)),
  finished as (
    select s.work_item_id, max(s.at) as at from st s
    where s.owner = p_user and s.to_category = 'done' and s.from_category is distinct from 'done'
      and s.at >= f_start and s.at < t_end
    group by s.work_item_id),
  reopens as (
    select s.work_item_id, s.at from st s
    where s.owner = p_user and s.from_category = 'done' and s.to_category <> 'done'
      and s.at >= f_start and s.at < t_end),
  reviewed as (
    select distinct s.work_item_id, s.at from st s
    where s.actor_id = p_user and s.owner is distinct from p_user and app.is_review_status(s.from_id)
      and s.to_id is distinct from s.from_id and s.at >= f_start and s.at < t_end),
  comments as (
    select c.work_item_id, c.created_at as at from public.comments c
    where c.author_id = p_user and c.deleted_at is null and c.created_at >= f_start and c.created_at < t_end
      and c.work_item_id in (select id from items)),
  sprints as (
    select sp.id, sp.name, p.key as project_key,
      coalesce(sp.started_at, sp.start_at) as s_start, sp.completed_at as s_end
    from public.sprints sp join public.projects p on p.id = sp.project_id
    where sp.project_id in (select s.id from app.dash_scope(null) s) and sp.state::text = 'closed'
      and sp.completed_at >= f_start and sp.completed_at < t_end),
  carried as (
    -- in the sprint and open when it closed, and theirs then
    select sp.id as sprint_id, sp.s_end as at, wi.id as work_item_id
    from sprints sp
    join public.work_item_events ev on ev.kind = 'sprint' and ev.to_id = sp.id
    join public.work_items wi on wi.id = ev.work_item_id and wi.id in (select id from items)
    where (select e.to_id from public.work_item_events e where e.work_item_id = wi.id and e.kind = 'sprint'
             and e.at <= sp.s_end order by e.at desc, e.id desc limit 1) = sp.id
      and coalesce((select e.to_category from public.work_item_events e where e.work_item_id = wi.id and e.kind = 'status'
             and e.at <= sp.s_end order by e.at desc, e.id desc limit 1) <> 'done', true)
      and app.assignee_at(wi.id, sp.s_end) = p_user
    group by sp.id, sp.s_end, wi.id),
  spans as (
    -- how long each status lasted, for the review wait
    select s.work_item_id, s.to_id, s.owner, s.at as s_from,
      coalesce(lead(s.at) over (partition by s.work_item_id order by s.at, s.id), now()) as s_to
    from st s),
  review_wait as (
    select x.work_item_id, sum(extract(epoch from (least(x.s_to, t_end) - greatest(x.s_from, f_start)))) / 86400.0 as days
    from spans x
    where x.owner = p_user and app.is_review_status(x.to_id) and x.s_to > f_start and x.s_from < t_end
    group by x.work_item_id),
  blocked as (
    -- blocked by someone else's ticket: from the link until the blocker was done (or now)
    select l.to_id as work_item_id, l.from_id as blocker_id,
      greatest(l.created_at, f_start) as b_from,
      least(coalesce((select min(e.at) from public.work_item_events e where e.work_item_id = l.from_id and e.kind = 'status'
                        and e.to_category = 'done' and e.at >= l.created_at), now()), t_end) as b_to
    from public.work_item_links l
    join public.work_items bw on bw.id = l.to_id and bw.assignee_id = p_user
    join public.work_items bl on bl.id = l.from_id and bl.assignee_id is distinct from p_user
    where l.kind = 'blocks' and l.to_id in (select id from items)),
  blocked_wait as (
    select b.work_item_id, sum(extract(epoch from (b.b_to - b.b_from))) / 86400.0 as days
    from blocked b where b.b_to > b.b_from group by b.work_item_id),
  periods as (
    select * from (
      select to_char(m, 'YYYY-MM') as key, to_char(m, 'Mon YYYY') as label, m::timestamptz as p_start,
        (m + interval '1 month')::timestamptz as p_end, null::text as project_key, null::text as state
      from generate_series(date_trunc('month', f_start), date_trunc('month', t_end - interval '1 second'), interval '1 month') m
      where p_group = 'month'
      union all
      select to_char(y, 'YYYY'), to_char(y, 'YYYY'), y::timestamptz, (y + interval '1 year')::timestamptz, null, null
      from generate_series(date_trunc('year', f_start), date_trunc('year', t_end - interval '1 second'), interval '1 year') y
      where p_group = 'year'
      union all
      -- sprints that ran in the range and had this person's tickets in them
      select sp.id::text, sp.name, coalesce(sp.started_at, sp.start_at),
        coalesce(sp.completed_at, case when sp.state::text = 'active' then now() end, sp.end_at), p.key, sp.state::text
      from public.sprints sp join public.projects p on p.id = sp.project_id
      where p_group = 'sprint' and sp.state::text in ('active', 'closed')
        and sp.project_id in (select s.id from app.dash_scope(null) s)
        and coalesce(sp.started_at, sp.start_at) < t_end
        and coalesce(sp.completed_at, now()) >= f_start
        and exists (select 1 from public.work_item_events ev where ev.kind = 'sprint' and ev.to_id = sp.id
                      and ev.work_item_id in (select id from items)
                      and app.assignee_at(ev.work_item_id, coalesce(sp.completed_at, now())) = p_user)
    ) x),
  period_rows as (
    select pr.*,
      (select count(distinct s.work_item_id) from st s where s.owner = p_user and s.at >= pr.p_start and s.at < pr.p_end
         and (p_group <> 'sprint' or exists (select 1 from public.work_item_events ev where ev.kind = 'sprint'
               and ev.work_item_id = s.work_item_id and ev.to_id::text = pr.key))) as worked_on,
      (select count(*) from finished x where x.at >= pr.p_start and x.at < pr.p_end
         and (p_group <> 'sprint' or exists (select 1 from public.work_item_events ev where ev.kind = 'sprint'
               and ev.work_item_id = x.work_item_id and ev.to_id::text = pr.key))) as completed,
      (select coalesce(sum(coalesce(wi.story_points, 0)), 0) from finished x join public.work_items wi on wi.id = x.work_item_id
         where x.at >= pr.p_start and x.at < pr.p_end
         and (p_group <> 'sprint' or exists (select 1 from public.work_item_events ev where ev.kind = 'sprint'
               and ev.work_item_id = x.work_item_id and ev.to_id::text = pr.key))) as points,
      (select count(distinct r.work_item_id) from reopens r where r.at >= pr.p_start and r.at < pr.p_end
         and (p_group <> 'sprint' or exists (select 1 from public.work_item_events ev where ev.kind = 'sprint'
               and ev.work_item_id = r.work_item_id and ev.to_id::text = pr.key))) as reopened_tickets,
      (select count(*) from reopens r where r.at >= pr.p_start and r.at < pr.p_end
         and (p_group <> 'sprint' or exists (select 1 from public.work_item_events ev where ev.kind = 'sprint'
               and ev.work_item_id = r.work_item_id and ev.to_id::text = pr.key))) as reopen_count,
      (select count(*) from carried c where case when p_group = 'sprint' then c.sprint_id::text = pr.key
         else c.at >= pr.p_start and c.at < pr.p_end end) as carried_over
    from periods pr),
  ticket as (
    select wi.id, p.key || '-' || wi.number as key, wi.title, p.key as project_key, wi.number, wi.story_points
    from public.work_items wi join public.projects p on p.id = wi.project_id)
  select jsonb_build_object(
    'person', (select jsonb_build_object('user_id', pf.user_id, 'display_name', pf.display_name, 'avatar_path', pf.avatar_path)
               from public.profiles pf where pf.user_id = p_user),
    'from', f, 'to', t, 'group', p_group,
    'summary', jsonb_build_object(
      'finished', (select count(*) from finished),
      'finished_points', (select coalesce(sum(coalesce(k.story_points, 0)), 0) from finished x join ticket k on k.id = x.work_item_id),
      'reviewed', (select count(distinct work_item_id) from reviewed),
      'comments', (select count(*) from comments),
      'commented_tickets', (select count(distinct work_item_id) from comments),
      'carried_over', (select count(*) from carried),
      'reopened_tickets', (select count(distinct work_item_id) from reopens),
      'reopen_count', (select count(*) from reopens),
      'review_wait_days', (select round(coalesce(sum(days), 0)::numeric, 1) from review_wait),
      'review_wait_tickets', (select count(*) from review_wait where days > 0),
      'review_wait_median', (select round((percentile_cont(0.5) within group (order by days))::numeric, 1) from review_wait where days > 0),
      'blocked_days', (select round(coalesce(sum(days), 0)::numeric, 1) from blocked_wait),
      'blocked_tickets', (select count(*) from blocked_wait where days > 0)),
    'periods', coalesce((select jsonb_agg(jsonb_build_object(
        'key', r.key, 'label', r.label, 'start', r.p_start, 'end', r.p_end, 'project_key', r.project_key, 'state', r.state,
        'worked_on', r.worked_on, 'completed', r.completed, 'points', r.points,
        'reopened_tickets', r.reopened_tickets, 'reopen_count', r.reopen_count, 'carried_over', r.carried_over)
        order by r.p_start) from period_rows r), '[]'::jsonb),
    'finished_items', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'key', k.key, 'title', k.title,
        'project_key', k.project_key, 'number', k.number, 'points', k.story_points, 'at', x.at) order by x.at desc)
        from (select * from finished order by at desc limit 50) x join ticket k on k.id = x.work_item_id), '[]'::jsonb),
    'reopened_items', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'key', k.key, 'title', k.title,
        'project_key', k.project_key, 'number', k.number, 'count', r.n, 'at', r.last_at) order by r.n desc, r.last_at desc)
        from (select work_item_id, count(*) as n, max(at) as last_at from reopens group by work_item_id order by count(*) desc, max(at) desc limit 50) r
        join ticket k on k.id = r.work_item_id), '[]'::jsonb),
    'carried_items', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'key', k.key, 'title', k.title,
        'project_key', k.project_key, 'number', k.number, 'sprint', sp.name, 'at', c.at) order by c.at desc)
        from (select * from carried order by at desc limit 50) c join ticket k on k.id = c.work_item_id join sprints sp on sp.id = c.sprint_id), '[]'::jsonb),
    'waiting_items', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'key', k.key, 'title', k.title,
        'project_key', k.project_key, 'number', k.number,
        'review_days', round(coalesce(w.review, 0)::numeric, 1), 'blocked_days', round(coalesce(w.blocked, 0)::numeric, 1))
        order by coalesce(w.review, 0) + coalesce(w.blocked, 0) desc)
        from (select coalesce(r.work_item_id, b.work_item_id) as work_item_id, r.days as review, b.days as blocked
              from review_wait r full join blocked_wait b on b.work_item_id = r.work_item_id
              where coalesce(r.days, 0) + coalesce(b.days, 0) > 0
              order by coalesce(r.days, 0) + coalesce(b.days, 0) desc limit 20) w
        join ticket k on k.id = w.work_item_id), '[]'::jsonb)
  ) into res;
  return res;
end $$;

revoke execute on function app.assignee_at(uuid, timestamptz), app.is_review_status(uuid),
  public.person_report(uuid, text, date, date, jsonb) from public, anon;
grant execute on function public.person_report(uuid, text, date, date, jsonb) to authenticated;

insert into public.schema_migrations (version) values ('20261227160000') on conflict do nothing;
