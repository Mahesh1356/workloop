-- AI connection (MCP). People make personal access tokens in their profile;
-- an AI app sends one to /api/mcp and then acts as that person, through the
-- same API and row level security as the app. Only a SHA-256 hash of each
-- token is stored. Admins turn the connection on or off for the workspace,
-- for teams and for people, and can make it read-only.

alter table public.workspace_settings
  add column if not exists mcp_enabled boolean not null default false,
  add column if not exists mcp_read_only boolean not null default false;

-- Exceptions to the workspace switch: one row per team or person.
create table if not exists public.mcp_access (
  id uuid primary key default app.uuid7(),
  team_id uuid references public.teams(id) on delete cascade,
  user_id uuid references public.profiles(user_id) on delete cascade,
  allowed boolean not null,
  created_at timestamptz not null default now(),
  check ((team_id is null) <> (user_id is null))
);
create unique index if not exists mcp_access_team on public.mcp_access (team_id) where team_id is not null;
create unique index if not exists mcp_access_user on public.mcp_access (user_id) where user_id is not null;

create table if not exists public.personal_access_tokens (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  token_hash text not null unique,
  prefix text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz
);
create index if not exists personal_access_tokens_user on public.personal_access_tokens (user_id, created_at desc);

alter table public.mcp_access enable row level security;
alter table public.personal_access_tokens enable row level security;
revoke all on public.mcp_access, public.personal_access_tokens from anon;

-- Admins manage the exceptions; everyone signed in can read them (to know if they may connect).
create policy mcp_access_read on public.mcp_access for select to authenticated using (app.uid() is not null);
create policy mcp_access_write on public.mcp_access for all to authenticated using (app.is_admin()) with check (app.is_admin());

-- People see and revoke only their own tokens. The hash column is never readable.
revoke select, update on public.personal_access_tokens from authenticated;
grant select (id, user_id, name, prefix, created_at, last_used_at, expires_at, revoked_at) on public.personal_access_tokens to authenticated;
grant update (revoked_at) on public.personal_access_tokens to authenticated;
create policy pat_read on public.personal_access_tokens for select to authenticated using (user_id = app.uid());
create policy pat_insert on public.personal_access_tokens for insert to authenticated with check (user_id = app.uid());
create policy pat_revoke on public.personal_access_tokens for update to authenticated using (user_id = app.uid()) with check (user_id = app.uid());

-- May this person use the AI connection right now?
create or replace function app.mcp_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select w.mcp_enabled from public.workspace_settings w where w.id = 1), false)
     and exists (select 1 from public.profiles p where p.user_id = p_user and p.deactivated_at is null)
     and coalesce(
           (select a.allowed from public.mcp_access a where a.user_id = p_user),
           not exists (select 1 from public.mcp_access a
                         join public.team_members tm on tm.team_id = a.team_id
                         join public.teams t on t.id = a.team_id and t.deleted_at is null
                        where tm.user_id = p_user and a.allowed = false),
           true)
$$;

create or replace function public.mcp_my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'enabled', coalesce((select w.mcp_enabled from public.workspace_settings w where w.id = 1), false),
    'read_only', coalesce((select w.mcp_read_only from public.workspace_settings w where w.id = 1), false),
    'allowed', app.uid() is not null and app.mcp_allowed(app.uid()))
$$;
revoke execute on function public.mcp_my_access() from public, anon;
grant execute on function public.mcp_my_access() to authenticated;

-- Token lookup for /api/mcp (service role only): the person behind a token hash.
create or replace function public.mcp_resolve_token(p_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'token_id', t.id, 'user_id', p.user_id, 'email', p.email, 'display_name', p.display_name,
    'role', p.workspace_role, 'last_used_at', t.last_used_at,
    'allowed', app.mcp_allowed(p.user_id),
    'read_only', coalesce((select w.mcp_read_only from public.workspace_settings w where w.id = 1), false),
    'require_mfa', coalesce((select w.require_mfa from public.workspace_settings w where w.id = 1), false))
  from public.personal_access_tokens t
  join public.profiles p on p.user_id = t.user_id and p.deactivated_at is null
  where t.token_hash = p_hash and t.revoked_at is null and (t.expires_at is null or t.expires_at > now())
$$;
revoke execute on function public.mcp_resolve_token(text) from public, anon, authenticated;
grant execute on function public.mcp_resolve_token(text) to service_role;

-- Turning the connection on or off, read-only mode and exceptions are permission changes: always logged.
drop trigger if exists mcp_access_activity on public.mcp_access;
create trigger mcp_access_activity after insert or update or delete on public.mcp_access
  for each row execute function app.log_change();

-- AI connection exceptions count as permission changes (logged even with history off).
create or replace function app.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b jsonb;
  a jsonb;
  r jsonb;
  act text := lower(tg_op);
  changed text[];
begin
  if tg_table_name <> 'workspace_settings' and not app.history_enabled() and not (
    -- Permission changes are always recorded, even with history off:
    -- invites, workspace roles and deactivation, and who belongs to what.
    tg_table_name in ('invites', 'team_members', 'project_members', 'space_members', 'mcp_access')
    or (tg_table_name = 'profiles' and (tg_op <> 'UPDATE'
        or (to_jsonb(new)->'workspace_role') is distinct from (to_jsonb(old)->'workspace_role')
        or (to_jsonb(new)->'deactivated_at') is distinct from (to_jsonb(old)->'deactivated_at')))
    or (tg_table_name in ('projects', 'spaces') and tg_op = 'UPDATE'
        and (to_jsonb(new)->'visibility') is distinct from (to_jsonb(old)->'visibility'))
  ) then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then b := app.strip_heavy(to_jsonb(old)); end if;
  if tg_op in ('UPDATE', 'INSERT') then a := app.strip_heavy(to_jsonb(new)); end if;
  if tg_op = 'UPDATE' then
    select array_agg(k) into changed from jsonb_object_keys(a) k where (a->k) is distinct from (b->k);
    -- content-only edits (descriptions, doc bodies) still count
    if changed is null then
      if (to_jsonb(new)->'description') is distinct from (to_jsonb(old)->'description') then changed := array['description'];
      elsif (to_jsonb(new)->'content') is distinct from (to_jsonb(old)->'content') then changed := array['content'];
      elsif (to_jsonb(new)->'body') is distinct from (to_jsonb(old)->'body') then changed := array['body'];
      else return null;
      end if;
    end if;
    if a ? 'deleted_at' and (b->>'deleted_at') is null and (a->>'deleted_at') is not null then act := 'trash';
    elsif a ? 'deleted_at' and (b->>'deleted_at') is not null and (a->>'deleted_at') is null then act := 'restore';
    end if;
    -- keep only changed keys
    b := (select coalesce(jsonb_object_agg(k, b->k), '{}') from unnest(changed) k where b ? k);
    a := (select coalesce(jsonb_object_agg(k, a->k), '{}') from unnest(changed) k where a ? k);
  end if;
  r := coalesce(to_jsonb(new), to_jsonb(old));
  insert into public.activity_log (actor_id, action, entity_type, entity_id, project_id, space_id, work_item_id, summary, before, after)
  values (
    coalesce(app.uid(), nullif(app.claims()->>'sub', '')::uuid),
    act,
    tg_table_name,
    case when (r->>'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (r->>'id')::uuid
         when tg_table_name = 'profiles' then (r->>'user_id')::uuid
         when tg_table_name = 'team_members' then (r->>'team_id')::uuid
         else null end,
    case when tg_table_name = 'projects' then (r->>'id')::uuid else nullif(r->>'project_id', '')::uuid end,
    case when tg_table_name = 'spaces' then (r->>'id')::uuid
         when tg_table_name = 'docs' then nullif(r->>'space_id', '')::uuid
         else nullif(r->>'space_id', '')::uuid end,
    case when tg_table_name = 'work_items' then (r->>'id')::uuid else nullif(r->>'work_item_id', '')::uuid end,
    array_to_string(changed, ','),
    b, a
  );
  return null;
end $$;


-- For the admin screen: people with working tokens (no token details).
create or replace function public.mcp_token_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not app.is_admin() then '[]'::jsonb else coalesce(jsonb_agg(x order by x->>'display_name'), '[]'::jsonb) end
  from (
    select jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name, 'tokens', count(*), 'last_used_at', max(t.last_used_at)) x
    from public.personal_access_tokens t join public.profiles p on p.user_id = t.user_id
    where t.revoked_at is null and (t.expires_at is null or t.expires_at > now())
    group by p.user_id, p.display_name
  ) s
$$;
revoke execute on function public.mcp_token_counts() from public, anon;
grant execute on function public.mcp_token_counts() to authenticated;

insert into public.schema_migrations (version) values ('20261222140000') on conflict do nothing;
