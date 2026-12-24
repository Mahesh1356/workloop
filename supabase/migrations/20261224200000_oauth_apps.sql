-- AI apps that sign in with Workloop (OAuth 2.1), for Claude and ChatGPT on the
-- web and other MCP clients that can't take a pasted token. The app sends the
-- person to /oauth/authorize, they sign in, pick what the app may do (read,
-- write, delete) and press Allow. Each Allow is one "connected app" (a grant)
-- that shows in the person's Profile with a Remove button.
--
-- Only hashes of codes and tokens are stored. All OAuth endpoints run on the
-- server with the service key; people can read and remove only their own grants.

-- Apps that registered themselves (dynamic client registration, RFC 7591) or
-- that identify themselves by a URL to their own metadata (client ID metadata document).
create table if not exists public.oauth_clients (
  id uuid primary key default app.uuid7(),
  client_id text not null unique check (length(client_id) between 8 and 500),
  kind text not null check (kind in ('dcr', 'cimd')),
  client_name text not null check (length(client_name) between 1 and 100),
  client_uri text check (client_uri is null or length(client_uri) <= 500),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10),
  token_endpoint_auth_method text not null default 'none'
    check (token_endpoint_auth_method in ('none', 'client_secret_post', 'client_secret_basic')),
  secret_hash text,
  metadata_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- One per Allow: what the app may do and for whom. Removing it stops every token at once.
create table if not exists public.oauth_grants (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  client_id uuid not null references public.oauth_clients(id) on delete cascade,
  app_name text not null check (length(app_name) between 1 and 100),
  redirect_host text not null check (length(redirect_host) between 1 and 255),
  scopes text[] not null check (scopes <@ array['read', 'write', 'delete']::text[] and 'read' = any(scopes)),
  resource text not null check (length(resource) <= 500),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text check (revoked_reason is null or revoked_reason in
    ('removed', 'sign_out_everywhere', 'password_changed', 'deactivated', 'app_revoked'))
);
create index if not exists oauth_grants_user on public.oauth_grants (user_id, created_at desc) where revoked_at is null;

-- One-time codes (10 minutes) between Allow and the app's token request.
create table if not exists public.oauth_codes (
  code_hash text primary key,
  grant_id uuid not null references public.oauth_grants(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  resource text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Access tokens (1 hour) and refresh tokens (rotated on every use).
create table if not exists public.oauth_tokens (
  token_hash text primary key,
  grant_id uuid not null references public.oauth_grants(id) on delete cascade,
  kind text not null check (kind in ('access', 'refresh')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists oauth_tokens_grant on public.oauth_tokens (grant_id);
create index if not exists oauth_tokens_expiry on public.oauth_tokens (expires_at);

alter table public.oauth_clients enable row level security;
alter table public.oauth_grants enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_tokens enable row level security;
revoke all on public.oauth_clients, public.oauth_grants, public.oauth_codes, public.oauth_tokens from anon, authenticated;

-- People list their own connected apps (no secrets live in this table).
grant select (id, user_id, app_name, redirect_host, scopes, created_at, last_used_at, revoked_at) on public.oauth_grants to authenticated;
drop policy if exists oauth_grants_read on public.oauth_grants;
create policy oauth_grants_read on public.oauth_grants for select to authenticated using (user_id = app.uid());

-- Record connects and removals in the activity history, like permission changes (even with history off).
create or replace function app.log_oauth_grant(p_row public.oauth_grants, p_action text) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_log (actor_id, action, entity_type, entity_id, summary, before, after)
  values (
    coalesce(app.uid(), p_row.user_id),
    p_action,
    'oauth_grants',
    p_row.id,
    case when p_action = 'update' then 'revoked_at' else null end,
    case when p_action = 'update' then jsonb_build_object('name', p_row.app_name, 'revoked_at', null) else null end,
    jsonb_build_object('name', p_row.app_name, 'scopes', p_row.scopes, 'user_id', p_row.user_id)
      || case when p_action = 'update' then jsonb_build_object('revoked_at', p_row.revoked_at, 'reason', p_row.revoked_reason) else '{}'::jsonb end
  )
$$;

-- Allow pressed (server only): the grant and its one-time code.
create or replace function public.oauth_grant_create(
  p_user uuid, p_client uuid, p_app_name text, p_redirect_host text, p_scopes text[], p_resource text,
  p_code_hash text, p_redirect_uri text, p_code_challenge text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  g public.oauth_grants;
  old record;
begin
  insert into public.oauth_grants (user_id, client_id, app_name, redirect_host, scopes, resource)
  values (p_user, p_client, p_app_name, p_redirect_host, p_scopes, p_resource)
  returning * into g;
  insert into public.oauth_codes (code_hash, grant_id, redirect_uri, code_challenge, resource, expires_at)
  values (p_code_hash, g.id, p_redirect_uri, p_code_challenge, p_resource, now() + interval '10 minutes');
  perform app.log_oauth_grant(g, 'insert');
  -- Keep it tidy: a person has at most 25 connected apps; the least recently used are removed.
  for old in
    select x.id from public.oauth_grants x where x.user_id = p_user and x.revoked_at is null
     order by coalesce(x.last_used_at, x.created_at) desc offset 25
  loop
    perform public.oauth_grant_revoke_internal(old.id, 'removed');
  end loop;
  return g.id;
end $$;

-- Revoke one grant: mark it, drop its tokens and log it.
create or replace function public.oauth_grant_revoke_internal(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  g public.oauth_grants;
begin
  update public.oauth_grants set revoked_at = now(), revoked_reason = p_reason
   where id = p_id and revoked_at is null
  returning * into g;
  if g.id is null then return false; end if;
  delete from public.oauth_tokens where grant_id = g.id;
  delete from public.oauth_codes where grant_id = g.id;
  perform app.log_oauth_grant(g, 'update');
  return true;
end $$;

-- Remove one of my connected apps.
create or replace function public.oauth_grant_revoke(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
begin
  if app.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select g.user_id into owner_id from public.oauth_grants g where g.id = p_id;
  if owner_id is distinct from app.uid() then
    raise exception 'You can only remove your own connected apps' using errcode = '42501';
  end if;
  return public.oauth_grant_revoke_internal(p_id, 'removed');
end $$;

-- Disconnect every app of mine ("Sign out everywhere", password change).
create or replace function public.oauth_grants_revoke_mine(p_reason text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int := 0;
  s record;
begin
  if app.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if p_reason not in ('sign_out_everywhere', 'password_changed') then
    raise exception 'Unknown reason' using errcode = '22023';
  end if;
  for s in select g.id from public.oauth_grants g where g.user_id = app.uid() and g.revoked_at is null loop
    if public.oauth_grant_revoke_internal(s.id, p_reason) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Turning an account off disconnects all its apps.
create or replace function app.oauth_grants_on_deactivate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s record;
begin
  if new.deactivated_at is not null and old.deactivated_at is null then
    for s in select g.id from public.oauth_grants g where g.user_id = new.user_id and g.revoked_at is null loop
      perform public.oauth_grant_revoke_internal(s.id, 'deactivated');
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists profiles_oauth_grants_deactivate on public.profiles;
create trigger profiles_oauth_grants_deactivate after update of deactivated_at on public.profiles
  for each row execute function app.oauth_grants_on_deactivate();

-- Access-token lookup for /api/mcp (service role only): who an app's token acts as.
-- Same answer shape as mcp_resolve_token, so both paths share every later check.
create or replace function public.mcp_resolve_app_token(p_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'token_id', g.id, 'grant_id', g.id, 'user_id', p.user_id, 'email', p.email, 'display_name', p.display_name,
    'role', p.workspace_role, 'last_used_at', g.last_used_at, 'scopes', g.scopes, 'resource', g.resource,
    'app_name', g.app_name,
    'allowed', app.mcp_allowed(p.user_id),
    'read_only', coalesce((select w.mcp_read_only from public.workspace_settings w where w.id = 1), false),
    'require_mfa', coalesce((select w.require_mfa from public.workspace_settings w where w.id = 1), false))
  from public.oauth_tokens t
  join public.oauth_grants g on g.id = t.grant_id and g.revoked_at is null
  join public.profiles p on p.user_id = g.user_id and p.deactivated_at is null
  where t.token_hash = p_hash and t.kind = 'access' and t.expires_at > now()
$$;

-- The admin list counts connected apps beside tokens (no details of either).
create or replace function public.mcp_token_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not app.is_admin() then '[]'::jsonb else coalesce(jsonb_agg(x order by x->>'display_name'), '[]'::jsonb) end
  from (
    select jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name,
      'tokens', coalesce(t.n, 0), 'apps', coalesce(g.n, 0),
      'last_used_at', greatest(t.last_used_at, g.last_used_at),
      'can_write', coalesce(t.can_write, false) or coalesce(g.can_write, false),
      'can_delete', coalesce(t.can_delete, false) or coalesce(g.can_delete, false)) x
    from public.profiles p
    left join (
      select user_id, count(*) n, max(last_used_at) last_used_at,
        bool_or('write' = any(scopes)) can_write, bool_or('delete' = any(scopes)) can_delete
      from public.personal_access_tokens
      where revoked_at is null and (expires_at is null or expires_at > now())
      group by user_id) t on t.user_id = p.user_id
    left join (
      select user_id, count(*) n, max(last_used_at) last_used_at,
        bool_or('write' = any(scopes)) can_write, bool_or('delete' = any(scopes)) can_delete
      from public.oauth_grants where revoked_at is null
      group by user_id) g on g.user_id = p.user_id
    where t.user_id is not null or g.user_id is not null
  ) s
$$;

-- Expired codes and tokens are cleared by the daily clean-up.
create or replace function public.oauth_purge_expired() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int := 0;
  m int := 0;
begin
  delete from public.oauth_codes where expires_at < now() - interval '1 day';
  get diagnostics n = row_count;
  delete from public.oauth_tokens where expires_at < now() - interval '1 day';
  get diagnostics m = row_count;
  return n + m;
end $$;

revoke execute on function public.oauth_grant_create(uuid, uuid, text, text, text[], text, text, text, text) from public, anon, authenticated;
grant execute on function public.oauth_grant_create(uuid, uuid, text, text, text[], text, text, text, text) to service_role;
revoke execute on function public.oauth_grant_revoke_internal(uuid, text) from public, anon, authenticated;
grant execute on function public.oauth_grant_revoke_internal(uuid, text) to service_role;
revoke execute on function public.oauth_grant_revoke(uuid) from public, anon;
grant execute on function public.oauth_grant_revoke(uuid) to authenticated;
revoke execute on function public.oauth_grants_revoke_mine(text) from public, anon;
grant execute on function public.oauth_grants_revoke_mine(text) to authenticated;
revoke execute on function public.mcp_resolve_app_token(text) from public, anon, authenticated;
grant execute on function public.mcp_resolve_app_token(text) to service_role;
revoke execute on function public.oauth_purge_expired() from public, anon, authenticated;
grant execute on function public.oauth_purge_expired() to service_role;
revoke execute on function app.log_oauth_grant(public.oauth_grants, text) from public, anon, authenticated;

insert into public.schema_migrations (version) values ('20261224200000') on conflict do nothing;
