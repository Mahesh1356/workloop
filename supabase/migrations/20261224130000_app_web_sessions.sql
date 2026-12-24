-- The web's Docs editor inside the phone app. The app asks for a one-time
-- link (60 seconds, single use, for one page of the editor) that signs its
-- WebView in as the same person. The WebView gets an ordinary browser
-- session, tied to the phone: removing the phone ends it too, and when the
-- phone's sign-in had passed two-step sign-in, the WebView's session counts
-- as having passed it as well.

-- One-time codes. Only the hash is kept; rows are deleted when used and
-- cleaned up when old.
create table if not exists public.app_handoff_codes (
  code_hash text primary key,
  app_session_id uuid not null references public.app_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  doc_id uuid not null,
  next_path text not null check (next_path like '/app/%' and length(next_path) <= 300),
  aal text not null check (aal in ('aal1', 'aal2')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists app_handoff_codes_expires on public.app_handoff_codes (expires_at);

-- Browser sessions made from a handoff (the WebView), linked to their phone.
create table if not exists public.app_web_sessions (
  auth_session_id uuid primary key,
  app_session_id uuid not null references public.app_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  aal text not null check (aal in ('aal1', 'aal2')),
  created_at timestamptz not null default now()
);
create index if not exists app_web_sessions_phone on public.app_web_sessions (app_session_id);

alter table public.app_handoff_codes enable row level security;
alter table public.app_web_sessions enable row level security;
revoke all on public.app_handoff_codes, public.app_web_sessions from anon, authenticated;
-- No policies: only the server (service role) and the functions below touch these tables.

-- Use a code once: returns what it is for, and deletes it. Null when unknown, used or expired.
create or replace function public.app_handoff_take(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_handoff_codes;
  phone public.app_sessions;
begin
  delete from public.app_handoff_codes where expires_at < now() - interval '1 hour';
  delete from public.app_handoff_codes where code_hash = p_hash returning * into r;
  if r.code_hash is null or r.expires_at < now() then return null; end if;
  select * into phone from public.app_sessions s where s.id = r.app_session_id;
  if phone.id is null or phone.revoked_at is not null then return null; end if;
  if exists (select 1 from public.profiles p where p.user_id = r.user_id and p.deactivated_at is not null) then return null; end if;
  return jsonb_build_object('app_session_id', r.app_session_id, 'user_id', r.user_id, 'doc_id', r.doc_id,
                            'next_path', r.next_path, 'aal', r.aal, 'device_name', phone.device_name);
end $$;

-- Record the WebView's new browser session and log it like other sign-ins from the app.
create or replace function public.app_web_session_start(p_auth_session uuid, p_app_session uuid, p_user uuid, p_aal text, p_doc uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  phone public.app_sessions;
begin
  insert into public.app_web_sessions (auth_session_id, app_session_id, user_id, aal)
  values (p_auth_session, p_app_session, p_user, p_aal)
  on conflict (auth_session_id) do nothing;
  select * into phone from public.app_sessions s where s.id = p_app_session;
  insert into public.activity_log (actor_id, action, entity_type, entity_id, summary, after)
  values (p_user, 'handoff', 'app_sessions', p_app_session, 'editor',
          jsonb_build_object('name', phone.device_name, 'platform', phone.platform, 'user_id', p_user, 'doc_id', p_doc));
end $$;

-- For a browser session made by a sign-in link (only the app's handoff makes
-- those): is it a WebView from a phone that is still signed in, and did that
-- phone pass two-step sign-in? Null for any other session.
create or replace function public.app_web_session_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sid uuid;
  w record;
begin
  begin
    sid := (app.claims()->>'session_id')::uuid;
  exception when others then
    return null;
  end;
  if sid is null or app.uid() is null then return null; end if;
  select ws.aal, s.revoked_at into w
    from public.app_web_sessions ws join public.app_sessions s on s.id = ws.app_session_id
   where ws.auth_session_id = sid and ws.user_id = app.uid();
  if not found then return jsonb_build_object('live', false, 'aal2', false); end if;
  return jsonb_build_object('live', w.revoked_at is null, 'aal2', w.revoked_at is null and w.aal = 'aal2');
end $$;

-- Removing a phone (or anything else that signs it out) also ends its WebView sessions.
create or replace function public.app_session_revoke_internal(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_sessions;
  w record;
begin
  update public.app_sessions set revoked_at = now(), revoked_reason = p_reason, push_token = null
   where id = p_id and revoked_at is null
  returning * into r;
  if r.id is null then return false; end if;
  perform app.end_auth_session(r.auth_session_id);
  for w in select ws.auth_session_id from public.app_web_sessions ws where ws.app_session_id = r.id loop
    perform app.end_auth_session(w.auth_session_id);
  end loop;
  delete from public.app_web_sessions where app_session_id = r.id;
  delete from public.app_handoff_codes where app_session_id = r.id;
  perform app.log_app_session(r, 'update');
  return true;
end $$;

revoke execute on function public.app_handoff_take(text) from public, anon, authenticated;
grant execute on function public.app_handoff_take(text) to service_role;
revoke execute on function public.app_web_session_start(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.app_web_session_start(uuid, uuid, uuid, text, uuid) to service_role;
revoke execute on function public.app_web_session_state() from public, anon;
grant execute on function public.app_web_session_state() to authenticated;
revoke execute on function public.app_session_revoke_internal(uuid, text) from public, anon, authenticated;
grant execute on function public.app_session_revoke_internal(uuid, text) to service_role;

insert into public.schema_migrations (version) values ('20261224130000') on conflict do nothing;
