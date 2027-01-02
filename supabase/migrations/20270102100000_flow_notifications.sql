-- Notifications a flow causes: say which flow sent them, and group one run's changes
-- to the same ticket for the same person into one notice ("Workloop · Auto assign
-- assigned you and changed the status of APCOG-6"), instead of one per step.
-- Only adds columns and replaces functions, triggers and the view.

alter table public.notifications add column if not exists actor_label text;
alter table public.notifications add column if not exists actor_detail text;
alter table public.notifications add column if not exists run_id uuid;

create index if not exists notifications_run_idx on public.notifications (user_id, entity_id, run_id) where run_id is not null;

create or replace function app.notification_from_flow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ax jsonb := app.automation_ctx();
  mine text[];
  theirs text[];
  merged text[];
  existing record;
begin
  if ax is null or new.actor_id is not null then
    return new;
  end if;
  new.actor_label := 'automation';
  new.actor_detail := left((select r.name from public.automation_rules r where r.id = (ax->>'rule')::uuid), 120);
  new.run_id := nullif(ax->>'run', '')::uuid;

  -- Only ticket changes group; a flow's message, approval or problem stays its own notice.
  if new.run_id is null or new.entity_type <> 'work_item' or new.kind not in ('assigned', 'watched_changed') then
    return new;
  end if;

  select n.id, n.kind, n.changes into existing
  from public.notifications n
  where n.user_id = new.user_id and n.entity_type = 'work_item' and n.entity_id = new.entity_id
    and n.run_id = new.run_id and n.read_at is null and n.emailed_at is null
    and n.kind in ('assigned', 'watched_changed')
  order by n.created_at desc
  limit 1
  for update;
  if not found then
    return new;
  end if;

  -- The same notice from the same run (a step that ran twice): nothing new to say.
  if existing.kind = new.kind and coalesce(existing.changes, '{}') @> coalesce(new.changes, '{}') then
    return null;
  end if;

  theirs := case when existing.kind = 'assigned' then array['assigned'] else '{}' end || coalesce(existing.changes, '{}');
  mine := case when new.kind = 'assigned' then array['assigned'] else '{}' end || coalesce(new.changes, '{}');
  select array_agg(x order by o) into merged
  from (select x, min(o) o from unnest(theirs || mine) with ordinality t(x, o) group by x) s;

  -- "assigned" leads when it's there, so the kind stays one people can turn on or off.
  update public.notifications
     set kind = case when 'assigned' = any(merged) then 'assigned' else 'watched_changed' end,
         changes = array_remove(merged, 'assigned'),
         title = new.title,
         created_at = now()
   where id = existing.id;
  return null;
end $$;

drop trigger if exists notifications_from_flow on public.notifications;
create trigger notifications_from_flow before insert on public.notifications
  for each row execute function app.notification_from_flow();

create or replace view public.my_notifications with (security_invoker = true) as
  select n.id, n.user_id, n.kind, n.entity_type, n.entity_id, n.title, n.actor_id, n.read_at, n.created_at,
    p.key as project_key, wi.number as item_number, wi.title as item_title, d.space_id as doc_space_id,
    a.display_name as actor_name, a.avatar_path as actor_avatar_path, n.changes,
    n.actor_label, n.actor_detail
  from public.notifications n
  left join public.profiles a on a.user_id = n.actor_id
  left join public.work_items wi on n.entity_type = 'work_item' and wi.id = n.entity_id
  left join public.automation_rules ar on n.entity_type = 'automation_rule' and ar.id = n.entity_id
  left join public.projects p on p.id = coalesce(wi.project_id, ar.project_id)
  left join public.docs d on n.entity_type = 'doc' and d.id = n.entity_id;

grant select on public.my_notifications to authenticated;

insert into public.schema_migrations (version) values ('20270102100000') on conflict do nothing;
