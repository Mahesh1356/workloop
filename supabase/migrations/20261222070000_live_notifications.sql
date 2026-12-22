-- Live notifications: a Realtime broadcast per new notification (private topic
-- "user:<id>", joined only with a 10-minute notif token made by our API),
-- browser push subscriptions, per-person notification preferences.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.notifications add column if not exists pushed_at timestamptz;
-- dispatch looks only at the last few minutes of unpushed rows
create index if not exists notifications_push_pending on public.notifications (created_at) where pushed_at is null;

-- {"sounds": bool, "kinds": {"assigned": bool, "mentioned": bool, "commented": bool, "watched_changed": bool}}
-- Missing keys mean "on".
alter table public.profiles add column if not exists notification_prefs jsonb not null default '{}'::jsonb;

-- Fix: the shared version trigger copied old.id, but profiles has no "id"
-- column (its key is user_id), so every profile update failed. Keep id only
-- where the table has one.
create or replace function app.touch_version() returns trigger
language plpgsql as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  new.created_at := old.created_at;
  if to_jsonb(old) ? 'id' then
    new := jsonb_populate_record(new, jsonb_build_object('id', to_jsonb(old)->'id'));
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Push subscriptions (one row per browser; the endpoint is the browser's secret address)
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 2048),
  p256dh text not null check (length(p256dh) <= 256),
  auth text not null check (length(auth) <= 128),
  user_agent text check (length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists push_sub_select on public.push_subscriptions;
create policy push_sub_select on public.push_subscriptions for select to authenticated using (user_id = app.uid());
drop policy if exists push_sub_insert on public.push_subscriptions;
create policy push_sub_insert on public.push_subscriptions for insert to authenticated with check (user_id = app.uid());
drop policy if exists push_sub_update on public.push_subscriptions;
create policy push_sub_update on public.push_subscriptions for update to authenticated using (user_id = app.uid()) with check (user_id = app.uid());
drop policy if exists push_sub_delete on public.push_subscriptions;
create policy push_sub_delete on public.push_subscriptions for delete to authenticated using (user_id = app.uid());

-- Register this browser for the caller. A browser that was registered by
-- someone else before (shared computer) moves to the caller: only that browser
-- knows its endpoint and keys, so holding them proves it is the same device.
create or replace function public.register_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  rid uuid;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> me;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (me, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 512))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent
  returning id into rid;
  return rid;
end $$;
revoke execute on function public.register_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;

-- Merge the caller's notification preferences (only known keys, booleans only).
create or replace function public.set_notification_prefs(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  cur jsonb;
  kinds jsonb;
  k text;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select coalesce(notification_prefs, '{}'::jsonb) into cur from public.profiles where user_id = me;
  if p ? 'sounds' then
    if jsonb_typeof(p->'sounds') <> 'boolean' then raise exception 'sounds must be true or false' using errcode = '22023'; end if;
    cur := cur || jsonb_build_object('sounds', p->'sounds');
  end if;
  if p ? 'kinds' then
    kinds := coalesce(cur->'kinds', '{}'::jsonb);
    for k in select jsonb_object_keys(p->'kinds') loop
      if k not in ('assigned', 'mentioned', 'commented', 'watched_changed') or jsonb_typeof(p->'kinds'->k) <> 'boolean' then
        raise exception 'unknown notification kind %', k using errcode = '22023';
      end if;
      kinds := kinds || jsonb_build_object(k, p->'kinds'->k);
    end loop;
    cur := cur || jsonb_build_object('kinds', kinds);
  end if;
  update public.profiles set notification_prefs = cur where user_id = me;
  return cur;
end $$;
revoke execute on function public.set_notification_prefs(jsonb) from public, anon;
grant execute on function public.set_notification_prefs(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Push dispatch: claim recent unpushed notifications of people who have a
-- browser registered (atomic, so two dispatchers never send the same row).
-- Service role only.
-- ---------------------------------------------------------------------------
create or replace function public.claim_push_batch(p_limit int default 50)
returns table (
  id uuid, user_id uuid, kind text, title text, entity_type text, entity_id uuid, created_at timestamptz,
  actor_name text, project_key text, item_number int, doc_space_id uuid, prefs jsonb, subscriptions jsonb
) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with picked as (
    select n.id from public.notifications n
    where n.pushed_at is null and n.created_at > now() - interval '10 minutes'
      and exists (select 1 from public.push_subscriptions s where s.user_id = n.user_id)
    order by n.created_at
    limit least(greatest(p_limit, 1), 200)
    for update of n skip locked
  ), claimed as (
    update public.notifications n set pushed_at = now() from picked where n.id = picked.id
    returning n.id, n.user_id, n.kind, n.title, n.entity_type, n.entity_id, n.created_at, n.actor_id
  )
  select c.id, c.user_id, c.kind, c.title, c.entity_type, c.entity_id, c.created_at,
    a.display_name, p.key, wi.number, d.space_id, coalesce(pr.notification_prefs, '{}'::jsonb),
    (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
       from public.push_subscriptions s where s.user_id = c.user_id)
  from claimed c
  left join public.profiles pr on pr.user_id = c.user_id
  left join public.profiles a on a.user_id = c.actor_id
  left join public.work_items wi on c.entity_type = 'work_item' and wi.id = c.entity_id
  left join public.projects p on p.id = wi.project_id
  left join public.docs d on c.entity_type = 'doc' and d.id = c.entity_id;
end $$;
revoke execute on function public.claim_push_batch(int) from public, anon, authenticated;
grant execute on function public.claim_push_batch(int) to service_role;

-- ---------------------------------------------------------------------------
-- Realtime: broadcast each new notification to "user:<id>" (private topic).
-- Never blocks the insert if Realtime is unavailable.
-- ---------------------------------------------------------------------------
create or replace function app.broadcast_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_build_object(
    'id', new.id, 'kind', new.kind, 'title', new.title, 'entity_type', new.entity_type, 'entity_id', new.entity_id,
    'created_at', new.created_at, 'actor_name', a.display_name, 'project_key', p.key, 'item_number', wi.number,
    'doc_space_id', d.space_id)
  into payload
  from (select 1) one
  left join public.profiles a on a.user_id = new.actor_id
  left join public.work_items wi on new.entity_type = 'work_item' and wi.id = new.entity_id
  left join public.projects p on p.id = wi.project_id
  left join public.docs d on new.entity_type = 'doc' and d.id = new.entity_id;
  begin
    perform realtime.send(payload, 'notification', 'user:' || new.user_id::text, true);
  exception when others then
    null; -- live updates are best effort; the inbox and polling still work
  end;
  return null;
end $$;

drop trigger if exists notifications_broadcast on public.notifications;
create trigger notifications_broadcast after insert on public.notifications
  for each row execute function app.broadcast_notification();

-- A notif token (wl_kind = 'notif') may read only its own topic "user:<sub>",
-- and only while that person is active. Table policies already refuse it
-- because app.uid() returns null for any wl_kind token.
create or replace function app.notif_token_ok(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb := app.claims();
  u uuid;
begin
  if c->>'role' is distinct from 'authenticated' then return false; end if;
  if c->>'wl_kind' is distinct from 'notif' then return false; end if;
  begin
    u := (c->>'sub')::uuid;
  exception when others then return false;
  end;
  if u is null or p_topic is distinct from 'user:' || u::text then return false; end if;
  return exists (select 1 from public.profiles p where p.user_id = u and p.deactivated_at is null);
end $$;
grant execute on function app.notif_token_ok(text) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute 'drop policy if exists wl_notif_read on realtime.messages';
    execute $p$create policy wl_notif_read on realtime.messages for select to authenticated using (app.notif_token_ok(realtime.topic()))$p$;
  end if;
end $$;

insert into public.schema_migrations (version) values ('20261222070000') on conflict do nothing;
