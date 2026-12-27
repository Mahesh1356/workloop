-- WL-24: automatic time tracking. How long a ticket was worked on, from its status history:
-- every stretch it spent in an "in progress" status (In progress, In review…), counting only
-- working hours: 9:00–17:00, Monday to Friday, in the assignee's time zone, skipping their
-- time off. Nothing is entered by hand; work_item_events already records each status change.

create or replace function app.working_minutes(p_from timestamptz, p_to timestamptz, p_tz text, p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(0, extract(epoch from (
      least(p_to, ((d + time '17:00') at time zone p_tz)) - greatest(p_from, ((d + time '09:00') at time zone p_tz))
    )) / 60)), 0)::int
  from generate_series((p_from at time zone p_tz)::date, (p_to at time zone p_tz)::date, interval '1 day') as g(day)
  cross join lateral (select g.day::date as d) x
  where p_to > p_from
    and extract(isodow from x.d) < 6
    and not exists (select 1 from public.time_off t where t.user_id = p_user and x.d between t.starts_on and t.ends_on)
$$;

revoke all on function app.working_minutes(timestamptz, timestamptz, text, uuid) from public;

/** A ticket's working time in progress, when work started, and when it was done. */
create or replace function public.item_work_time(p_item uuid)
returns table (minutes int, started_at timestamptz, done_at timestamptz, in_progress boolean, time_zone text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_project uuid := app.item_project(p_item);
  v_user uuid;
  v_tz text;
  v_cat public.status_category;
begin
  if v_project is null or not app.can_view_project(v_project) then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  select wi.assignee_id, s.category into v_user, v_cat
  from public.work_items wi join public.statuses s on s.id = wi.status_id where wi.id = p_item;
  select coalesce(nullif(p.time_zone, ''), 'UTC') into v_tz from public.profiles p where p.user_id = v_user;
  v_tz := coalesce(v_tz, 'UTC');
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then v_tz := 'UTC'; end if;

  return query
  with ev as (
    select e.to_category, e.at, lead(e.at) over (order by e.at, e.id) as next_at
    from public.work_item_events e
    where e.work_item_id = p_item and e.kind = 'status'
  )
  select
    coalesce((select sum(app.working_minutes(ev.at, coalesce(ev.next_at, now()), v_tz, v_user)) from ev where ev.to_category = 'in_progress'), 0)::int,
    (select min(ev.at) from ev where ev.to_category = 'in_progress'),
    case when v_cat = 'done' then (select max(ev.at) from ev where ev.to_category = 'done') end,
    v_cat = 'in_progress',
    v_tz;
end $$;

revoke all on function public.item_work_time(uuid) from public;
grant execute on function public.item_work_time(uuid) to authenticated;

insert into public.schema_migrations (version) values ('20261228130000') on conflict do nothing;
