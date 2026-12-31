-- Recovery codes (WL-74): a way back in after a forgotten password that needs no
-- email and no admin. Each person can keep 10 one-time codes. Only a keyed hash
-- of each code is stored (HMAC from WORKLOOP_SECRET, see src/lib/server/recovery-codes.ts),
-- so a copy of the database can't be used to reset anyone's password.
-- Only the server (service role) reads or writes this table.

create table if not exists public.recovery_codes (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create unique index if not exists recovery_codes_user_hash on public.recovery_codes (user_id, code_hash);

alter table public.recovery_codes enable row level security;
revoke all on table public.recovery_codes from anon, authenticated;
grant select, insert, update, delete on table public.recovery_codes to service_role;

-- Replace a person's codes with a new set. Old codes stop working at once.
create or replace function public.recovery_codes_replace(p_user uuid, p_hashes text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if p_user is null or coalesce(array_length(p_hashes, 1), 0) = 0 then
    raise exception 'Missing codes' using errcode = '22023';
  end if;
  delete from public.recovery_codes where user_id = p_user;
  insert into public.recovery_codes (user_id, code_hash) select p_user, h from unnest(p_hashes) as h;
  get diagnostics n = row_count;
  insert into public.activity_log (actor_id, action, entity_type, entity_id, summary, after)
  values (p_user, 'update', 'recovery_codes', p_user, 'recovery_codes_created', jsonb_build_object('count', n));
  return n;
end $$;

-- After a password reset with a recovery code: sign the person out everywhere.
-- Phones, AI apps that signed in with Workloop, personal access tokens and web
-- sessions all end, so whoever had the old password loses access too.
create or replace function public.recovery_revoke_access(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  phones int := 0;
  apps int := 0;
  tokens int := 0;
  s record;
begin
  if p_user is null then raise exception 'Missing person' using errcode = '22023'; end if;
  for s in select a.id from public.app_sessions a where a.user_id = p_user and a.revoked_at is null loop
    if public.app_session_revoke_internal(s.id, 'password_changed') then phones := phones + 1; end if;
  end loop;
  for s in select g.id from public.oauth_grants g where g.user_id = p_user and g.revoked_at is null loop
    if public.oauth_grant_revoke_internal(s.id, 'password_changed') then apps := apps + 1; end if;
  end loop;
  update public.personal_access_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
  get diagnostics tokens = row_count;
  -- Web sign-ins: ending the Supabase Auth sessions stops their refresh tokens.
  begin
    delete from auth.sessions where user_id = p_user;
  exception when others then
    null;
  end;
  insert into public.activity_log (actor_id, action, entity_type, entity_id, summary, after)
  values (p_user, 'update', 'recovery_codes', p_user, 'password_reset_with_recovery_code',
          jsonb_build_object('phones', phones, 'apps', apps, 'tokens', tokens));
  return jsonb_build_object('phones', phones, 'apps', apps, 'tokens', tokens);
end $$;

revoke all on function public.recovery_codes_replace(uuid, text[]) from public, anon, authenticated;
revoke all on function public.recovery_revoke_access(uuid) from public, anon, authenticated;
grant execute on function public.recovery_codes_replace(uuid, text[]) to service_role;
grant execute on function public.recovery_revoke_access(uuid) to service_role;

insert into public.schema_migrations (version) values ('20261231200000') on conflict do nothing;
