-- Phone app sign-in. The Workloop app signs in with email and password (and
-- the two-step code) and gets its own access and refresh tokens instead of
-- browser cookies. Each signed-in phone is one row here, tied to its Supabase
-- auth session, so people can see their phones in Profile and remove one.
-- Removing a phone, "Sign out everywhere" and turning an account off end the
-- phone's session at once: the API checks this row on every call.

create table if not exists public.app_sessions (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  -- The Supabase auth session behind the tokens (the session_id claim of the access token).
  auth_session_id uuid not null unique,
  device_name text not null check (length(device_name) between 1 and 80),
  platform text not null check (platform in ('ios', 'android', 'other')),
  app_version text check (app_version is null or length(app_version) <= 32),
  -- For phone push alerts (set by the app once push is built; never shown in the web).
  push_token text check (push_token is null or length(push_token) <= 4096),
  push_token_updated_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text check (revoked_reason is null or revoked_reason in ('removed', 'signed_out', 'sign_out_everywhere', 'password_changed', 'deactivated', 'replaced'))
);
create index if not exists app_sessions_user on public.app_sessions (user_id, last_used_at desc) where revoked_at is null;

alter table public.app_sessions enable row level security;
revoke all on public.app_sessions from anon, authenticated;
-- People list their own phones. The session id and push token are never readable;
-- every change goes through the functions below or the server.
grant select (id, user_id, device_name, platform, app_version, created_at, last_used_at, revoked_at) on public.app_sessions to authenticated;
drop policy if exists app_sessions_read on public.app_sessions;
create policy app_sessions_read on public.app_sessions for select to authenticated using (user_id = app.uid());

-- Record adds and removals in the activity history, like permission changes (even with history off).
create or replace function app.log_app_session(p_row public.app_sessions, p_action text) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_log (actor_id, action, entity_type, entity_id, summary, before, after)
  values (
    coalesce(app.uid(), p_row.user_id),
    p_action,
    'app_sessions',
    p_row.id,
    case when p_action = 'update' then 'revoked_at' else null end,
    case when p_action = 'update' then jsonb_build_object('name', p_row.device_name, 'revoked_at', null) else null end,
    jsonb_build_object('name', p_row.device_name, 'platform', p_row.platform, 'user_id', p_row.user_id)
      || case when p_action = 'update' then jsonb_build_object('revoked_at', p_row.revoked_at, 'reason', p_row.revoked_reason) else '{}'::jsonb end
  )
$$;

-- End the Supabase auth session behind a phone, so its refresh token stops working.
-- Best effort: the API also refuses revoked rows on every call and refresh.
create or replace function app.end_auth_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions where id = p_session;
exception when others then
  null;
end $$;

-- A new phone sign-in (server only, after the password check).
create or replace function public.app_session_start(
  p_user uuid, p_auth_session uuid, p_device_name text, p_platform text, p_app_version text
) returns public.app_sessions
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_sessions;
  old record;
begin
  insert into public.app_sessions (user_id, auth_session_id, device_name, platform, app_version)
  values (p_user, p_auth_session, p_device_name, p_platform, p_app_version)
  on conflict (auth_session_id) do update set last_used_at = now()
  returning * into r;
  perform app.log_app_session(r, 'insert');
  -- Keep at most 20 phones per person: the least recently used ones are signed out.
  for old in
    select s.id from public.app_sessions s
     where s.user_id = p_user and s.revoked_at is null
     order by s.last_used_at desc offset 20
  loop
    perform public.app_session_revoke_internal(old.id, 'replaced');
  end loop;
  return r;
end $$;

-- Revoke one phone: mark it, end its auth session and log it.
create or replace function public.app_session_revoke_internal(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_sessions;
begin
  update public.app_sessions set revoked_at = now(), revoked_reason = p_reason, push_token = null
   where id = p_id and revoked_at is null
  returning * into r;
  if r.id is null then return false; end if;
  perform app.end_auth_session(r.auth_session_id);
  perform app.log_app_session(r, 'update');
  return true;
end $$;

-- Remove one of my phones. (Turning an account off signs out all its phones; see the trigger below.)
create or replace function public.app_session_revoke(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
begin
  if app.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select s.user_id into owner_id from public.app_sessions s where s.id = p_id;
  if owner_id is distinct from app.uid() then
    raise exception 'You can only remove your own phones' using errcode = '42501';
  end if;
  return public.app_session_revoke_internal(p_id, 'removed');
end $$;

-- Sign out every phone of mine, except optionally the one making the call.
create or replace function public.app_sessions_revoke_mine(p_reason text, p_except uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int := 0;
  s record;
begin
  if app.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if p_reason not in ('signed_out', 'sign_out_everywhere', 'password_changed') then
    raise exception 'Unknown reason' using errcode = '22023';
  end if;
  for s in select a.id from public.app_sessions a where a.user_id = app.uid() and a.revoked_at is null and a.id is distinct from p_except loop
    if public.app_session_revoke_internal(s.id, p_reason) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Called on every API request made with a phone's access token: is this phone
-- still signed in? Records use at most every 5 minutes.
create or replace function public.app_session_check() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  r public.app_sessions;
  has_mfa boolean;
begin
  begin
    sid := (app.claims()->>'session_id')::uuid;
  exception when others then
    return null;
  end;
  if sid is null or app.uid() is null then return null; end if;
  select * into r from public.app_sessions s where s.auth_session_id = sid and s.user_id = app.uid();
  if r.id is null or r.revoked_at is not null then return null; end if;
  if r.last_used_at < now() - interval '5 minutes' then
    update public.app_sessions set last_used_at = now() where id = r.id;
  end if;
  -- Has this person set up two-step sign-in? (The web reads this from its cookie session.)
  begin
    has_mfa := exists (select 1 from auth.mfa_factors f where f.user_id = r.user_id and f.status = 'verified');
  exception when others then
    has_mfa := null;
  end;
  return jsonb_build_object('id', r.id, 'device_name', r.device_name, 'platform', r.platform, 'has_mfa', has_mfa);
end $$;

-- Turning an account off signs out all its phones.
create or replace function app.app_sessions_on_deactivate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s record;
begin
  if new.deactivated_at is not null and old.deactivated_at is null then
    for s in select a.id from public.app_sessions a where a.user_id = new.user_id and a.revoked_at is null loop
      perform public.app_session_revoke_internal(s.id, 'deactivated');
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists profiles_app_sessions_deactivate on public.profiles;
create trigger profiles_app_sessions_deactivate after update of deactivated_at on public.profiles
  for each row execute function app.app_sessions_on_deactivate();

revoke execute on function public.app_session_start(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.app_session_start(uuid, uuid, text, text, text) to service_role;
revoke execute on function public.app_session_revoke_internal(uuid, text) from public, anon, authenticated;
grant execute on function public.app_session_revoke_internal(uuid, text) to service_role;
revoke execute on function public.app_session_revoke(uuid) from public, anon;
grant execute on function public.app_session_revoke(uuid) to authenticated;
revoke execute on function public.app_sessions_revoke_mine(text, uuid) from public, anon;
grant execute on function public.app_sessions_revoke_mine(text, uuid) to authenticated;
revoke execute on function public.app_session_check() from public, anon;
grant execute on function public.app_session_check() to authenticated;
revoke execute on function app.log_app_session(public.app_sessions, text) from public, anon, authenticated;
revoke execute on function app.end_auth_session(uuid) from public, anon, authenticated;

-- Cheap change marker for "My work" (drives ETag / 304 replies): my open
-- tickets, the statuses and sprints of their projects, and project changes.
create or replace function public.my_work_etag() returns text
language sql stable security invoker set search_path = '' as $$
  select concat_ws(':',
    (select count(*) || '.' || coalesce(extract(epoch from max(wi.updated_at))::text, '0')
       from public.work_items wi where wi.assignee_id = app.uid()),
    (select coalesce(extract(epoch from max(s.updated_at))::text, '0') from public.statuses s
      where s.project_id in (select wi.project_id from public.work_items wi where wi.assignee_id = app.uid())),
    (select coalesce(extract(epoch from max(s.updated_at))::text, '0') from public.sprints s
      where s.project_id in (select wi.project_id from public.work_items wi where wi.assignee_id = app.uid())),
    (select coalesce(extract(epoch from max(p.updated_at))::text, '0') from public.projects p
      where p.id in (select wi.project_id from public.work_items wi where wi.assignee_id = app.uid())))
$$;
revoke execute on function public.my_work_etag() from public, anon;
grant execute on function public.my_work_etag() to authenticated;

insert into public.schema_migrations (version) values ('20261224060000') on conflict do nothing;
