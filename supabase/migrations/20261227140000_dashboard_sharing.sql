-- WL-20: shared dashboards.
--
-- The owner shares a dashboard with people, teams or everyone. Sharing with people needs only
-- "See the dashboard"; teams and everyone need "Share dashboards" (dashboards.share).
-- Only the owner changes a dashboard; others open it, change its filter for themselves
-- without saving, or make their own copy. Numbers in every widget still follow the viewer's
-- own permissions (analytics_query checks them on each request).
-- An admin can make one dashboard shared with everyone the default: people opening the
-- dashboard for the first time get a copy of it.

create table if not exists public.dashboard_shares (
  dashboard_id uuid not null references public.dashboards(id) on delete cascade,
  target text not null check (target in ('everyone', 'team', 'user')),
  target_id uuid,
  created_at timestamptz not null default now(),
  check ((target = 'everyone') = (target_id is null))
);
create unique index if not exists dashboard_shares_unique
  on public.dashboard_shares (dashboard_id, target, coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists dashboard_shares_target on public.dashboard_shares (target, target_id);

alter table public.dashboards add column if not exists is_default boolean not null default false;
create unique index if not exists dashboards_one_default on public.dashboards ((true)) where is_default;

-- Shared with me (by name, through a team I'm in, or with everyone), and I may see dashboards.
create or replace function app.dashboard_shared_with_me(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.ws_can('dashboard.view') and exists (
    select 1 from public.dashboard_shares s
    where s.dashboard_id = p_id
      and (s.target = 'everyone'
        or (s.target = 'user' and s.target_id = app.uid())
        or (s.target = 'team' and exists (
              select 1 from public.team_members tm join public.teams t on t.id = tm.team_id and t.deleted_at is null
              where tm.team_id = s.target_id and tm.user_id = app.uid())))
  )
$$;

drop policy if exists dashboards_select on public.dashboards;
create policy dashboards_select on public.dashboards for select to authenticated
  using (owner_id = app.uid() or app.dashboard_shared_with_me(id));

-- Owners see who their dashboards are shared with. Changes go through dashboard_set_shares.
alter table public.dashboard_shares enable row level security;
create policy dashboard_shares_select on public.dashboard_shares for select to authenticated
  using (exists (select 1 from public.dashboards d where d.id = dashboard_id and d.owner_id = app.uid()));

-- Replace who a dashboard is shared with.
create or replace function public.dashboard_set_shares(p_id uuid, p_everyone boolean, p_teams uuid[], p_users uuid[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  owner uuid;
  teams uuid[] := array(select distinct x from unnest(coalesce(p_teams, '{}')) x);
  users uuid[] := array(select distinct x from unnest(coalesce(p_users, '{}')) x where x <> me);
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select d.owner_id into owner from public.dashboards d where d.id = p_id;
  if owner is null or owner <> me then raise exception 'Dashboard not found' using errcode = 'P0002'; end if;
  if not app.ws_can('dashboard.view') then
    raise exception 'Your role doesn''t allow this' using errcode = '42501';
  end if;
  if (coalesce(p_everyone, false) or cardinality(teams) > 0) and not app.ws_can('dashboards.share') then
    raise exception 'Your role doesn''t allow sharing with teams or everyone' using errcode = '42501';
  end if;
  if cardinality(teams) > 50 or cardinality(users) > 200 then
    raise exception 'Too many to share with at once' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(teams) x where not exists (select 1 from public.teams t where t.id = x and t.deleted_at is null)) then
    raise exception 'Unknown team' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(users) x where not exists (select 1 from public.profiles p where p.user_id = x and p.deactivated_at is null)) then
    raise exception 'Unknown person' using errcode = '22023';
  end if;

  delete from public.dashboard_shares where dashboard_id = p_id;
  if coalesce(p_everyone, false) then
    insert into public.dashboard_shares (dashboard_id, target) values (p_id, 'everyone');
  else
    -- The default for new people has to be open to everyone.
    update public.dashboards set is_default = false where id = p_id and is_default;
  end if;
  insert into public.dashboard_shares (dashboard_id, target, target_id) select p_id, 'team', x from unnest(teams) x;
  insert into public.dashboard_shares (dashboard_id, target, target_id) select p_id, 'user', x from unnest(users) x;

  return jsonb_build_object('everyone', coalesce(p_everyone, false), 'teams', to_jsonb(teams), 'people', to_jsonb(users));
end $$;

-- Admins: the dashboard new people start from (null: the built-in widgets).
create or replace function public.dashboard_set_default(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only admins can choose the default dashboard' using errcode = '42501'; end if;
  if p_id is not null and not exists (
    select 1 from public.dashboard_shares s where s.dashboard_id = p_id and s.target = 'everyone'
  ) then
    raise exception 'Share the dashboard with everyone first' using errcode = '22023';
  end if;
  update public.dashboards set is_default = false where is_default and id is distinct from p_id;
  if p_id is not null then update public.dashboards set is_default = true where id = p_id; end if;
end $$;

revoke execute on function app.dashboard_shared_with_me(uuid), public.dashboard_set_shares(uuid, boolean, uuid[], uuid[]), public.dashboard_set_default(uuid) from public, anon;
grant execute on function app.dashboard_shared_with_me(uuid), public.dashboard_set_shares(uuid, boolean, uuid[], uuid[]), public.dashboard_set_default(uuid) to authenticated;

-- A person's first dashboard, made once even if two tabs open the page at the same moment.
-- Returns the new dashboard's id, or null if they already have one.
create or replace function public.dashboard_create_first(p_name text, p_filter jsonb, p_widgets jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := app.uid();
  made uuid;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('dashboard_first:' || me::text));
  if exists (select 1 from public.dashboards d where d.owner_id = me) then return null; end if;
  insert into public.dashboards (owner_id, name, filter, widgets) values (me, p_name, p_filter, p_widgets) returning id into made;
  return made;
end $$;
revoke execute on function public.dashboard_create_first(text, jsonb, jsonb) from public, anon;
grant execute on function public.dashboard_create_first(text, jsonb, jsonb) to authenticated;

insert into public.schema_migrations (version) values ('20261227140000') on conflict do nothing;
