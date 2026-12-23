-- Project access for members: 'all' (every workspace-visible project, including ones created
-- later; the old behaviour, so existing people keep it) or 'selected' (only projects they, or
-- a team they're in, were added to). Private projects always need to be added to, either way.
-- Owners and admins see every project; guests only see projects they were added to.
alter table public.profiles add column project_access text not null default 'all' check (project_access in ('all', 'selected'));
alter table public.invites add column project_access text not null default 'all' check (project_access in ('all', 'selected'));

create or replace function app.project_role_for(p_user uuid, p_project uuid) returns public.project_role
language plpgsql stable security definer set search_path = '' as $$
declare
  wr public.workspace_role;
  pa text;
  vis public.visibility;
  best int := 0;
  n int := 0;
begin
  if p_user is null or p_project is null then return null; end if;
  select workspace_role, project_access into wr, pa from public.profiles where user_id = p_user and deactivated_at is null;
  if wr is null then return null; end if;
  select visibility into vis from public.projects where id = p_project;
  if vis is null then return null; end if;
  if wr in ('owner', 'admin') then return 'admin'; end if;
  select coalesce(max(app.role_rank(pm.role)), 0), count(*) into best, n
  from public.project_members pm
  where pm.project_id = p_project
    and (pm.user_id = p_user
         or pm.team_id in (select tm.team_id from public.team_members tm
                           join public.teams t on t.id = tm.team_id and t.deleted_at is null
                           where tm.user_id = p_user));
  if wr = 'member' and pa = 'all' and vis = 'workspace' and n = 0 then best := 2; end if;
  return app.rank_role(best);
end $$;

create or replace function app.project_perms_for(p_user uuid, p_project uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  wr public.workspace_role;
  pa text;
  vis public.visibility;
  n int := 0;
  perms text[];
begin
  if p_user is null or p_project is null then return array[]::text[]; end if;
  select workspace_role, project_access into wr, pa from public.profiles where user_id = p_user and deactivated_at is null;
  if wr is null then return array[]::text[]; end if;
  select visibility into vis from public.projects where id = p_project;
  if vis is null then return array[]::text[]; end if;
  if wr in ('owner', 'admin') then return app.project_perms_allowed('admin'); end if;
  select count(*) into n
  from public.project_members pm
  where pm.project_id = p_project
    and (pm.user_id = p_user
         or pm.team_id in (select tm.team_id from public.team_members tm
                           join public.teams t on t.id = tm.team_id and t.deleted_at is null
                           where tm.user_id = p_user));
  if n = 0 then
    if wr = 'member' and pa = 'all' and vis = 'workspace' then
      return coalesce((select r.permissions from public.roles r where r.scope = 'project' and r.key = 'developer'), array[]::text[]);
    end if;
    return array[]::text[];
  end if;
  select coalesce(array_agg(distinct x), array[]::text[]) into perms
  from public.project_members pm
  join public.roles r on r.id = pm.role_id
  cross join lateral unnest(r.permissions) x
  where pm.project_id = p_project
    and (pm.user_id = p_user
         or pm.team_id in (select tm.team_id from public.team_members tm
                           join public.teams t on t.id = tm.team_id and t.deleted_at is null
                           where tm.user_id = p_user))
    and x = any (app.project_perms_allowed(r.base));
  return perms;
end $$;

-- Only people who manage people can change someone's project access.
create or replace function app.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') and app.uid() is null then
    return new; -- trusted server jobs (setup, invites, role edits)
  end if;
  if new.email is distinct from old.email then
    raise exception 'email can only change through sign-in settings' using errcode = '42501';
  end if;
  if new.project_access is distinct from old.project_access and not app.ws_can('people.manage') then
    raise exception 'Your role doesn''t allow changing people''s project access' using errcode = 'WL403';
  end if;
  if new.workspace_role is distinct from old.workspace_role or new.deactivated_at is distinct from old.deactivated_at then
    if not app.ws_can('people.manage') then
      raise exception 'Your role doesn''t allow changing people''s roles' using errcode = 'WL403';
    end if;
    if (new.workspace_role = 'owner' or old.workspace_role = 'owner') and not app.is_owner() then
      raise exception 'only the owner can change ownership' using errcode = '42501';
    end if;
    if old.user_id = app.uid() and old.workspace_role = 'owner' and new.workspace_role <> 'owner'
       and not exists (select 1 from public.profiles where workspace_role = 'owner' and user_id <> old.user_id) then
      raise exception 'the workspace needs at least one owner' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- A change of someone's project access is a permission change: always recorded, even with history off.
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
        or (to_jsonb(new)->'deactivated_at') is distinct from (to_jsonb(old)->'deactivated_at')
        or (to_jsonb(new)->'project_access') is distinct from (to_jsonb(old)->'project_access')))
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

insert into public.schema_migrations (version) values ('20261222230000') on conflict do nothing;
