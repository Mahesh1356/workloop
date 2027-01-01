-- Personal due date reminders are off until a person turns them on in Settings › Notifications,
-- as the settings screen and the API already say. (The first version sent them to everyone
-- who had never touched the switch.)
create or replace function public.due_reminders_run(p_limit int default 500) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  n int;
begin
  with due as (
    select p.user_id, wi.id as item_id, wi.due_date, pr.key || '-' || wi.number || ' ' || wi.title as title
    from public.profiles p
    join public.work_items wi on wi.assignee_id = p.user_id and wi.deleted_at is null and wi.due_date is not null
    join public.statuses s on s.id = wi.status_id and s.category <> 'done'
    join public.projects pr on pr.id = wi.project_id and pr.deleted_at is null and pr.archived_at is null
    cross join lateral (select case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p.time_zone)
                                    then p.time_zone else 'UTC' end as tz) zone
    where p.deactivated_at is null
      and coalesce((p.notification_prefs->'due_reminder'->>'on')::boolean, false)
      and wi.due_date = (now() at time zone zone.tz)::date + coalesce((p.notification_prefs->'due_reminder'->>'days')::int, 1)
      and extract(hour from now() at time zone zone.tz) >= 8
      and not exists (select 1 from public.due_reminders_sent d where d.user_id = p.user_id and d.item_id = wi.id and d.due_date = wi.due_date)
    limit least(greatest(p_limit, 1), 2000)
  ), marked as (
    insert into public.due_reminders_sent (user_id, item_id, due_date)
    select user_id, item_id, due_date from due
    on conflict do nothing
    returning user_id, item_id
  )
  insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
  select m.user_id, 'due_soon', 'work_item', m.item_id, d.title, null
  from marked m join due d on d.user_id = m.user_id and d.item_id = m.item_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.due_reminders_run(int) from public, anon, authenticated;
grant execute on function public.due_reminders_run(int) to service_role;

insert into public.schema_migrations (version) values ('20270102090000') on conflict do nothing;
