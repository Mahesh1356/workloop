-- Workspace admin: history switch, update check cache, people overview,
-- activity log screen and a guard for owner-only workspace settings.

-- ---------------------------------------------------------------------------
-- New workspace settings columns (add-first; all have defaults or are nullable)
-- ---------------------------------------------------------------------------
alter table public.workspace_settings
  add column if not exists record_history boolean not null default true,
  add column if not exists latest_version text,
  add column if not exists latest_checked_at timestamptz,
  add column if not exists latest_notes text,
  add column if not exists latest_url text,
  add column if not exists latest_security boolean not null default false;

-- Guests invited to projects join them with this role (viewer or member).
alter table public.invites
  add column if not exists project_role public.project_role not null default 'viewer';
do $$ begin
  alter table public.invites add constraint invites_project_role_check check (project_role in ('viewer', 'member'));
exception when duplicate_object then null; end $$;

-- The update check writes the latest_* cache twice a day; keep that out of the
-- activity log (the keys only exist on workspace_settings).
create or replace function app.strip_heavy(j jsonb) returns jsonb
language sql immutable as $$
  select j - 'description' - 'content' - 'ydoc_state' - 'search_vector' - 'body' - 'smtp_config'
           - 'description_text' - 'content_text' - 'body_text' - 'version' - 'updated_at'
           - 'latest_version' - 'latest_checked_at' - 'latest_notes' - 'latest_url' - 'latest_security'
$$;

-- ---------------------------------------------------------------------------
-- History switch: when record_history is off, triggers skip writing activity
-- rows, except for changes to workspace_settings itself, so turning history
-- on or off is always recorded with who and when.
-- ---------------------------------------------------------------------------
create or replace function app.history_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select w.record_history from public.workspace_settings w where w.id = 1), true)
$$;

create or replace function app.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b jsonb;
  a jsonb;
  r jsonb;
  act text := lower(tg_op);
  changed text[];
begin
  if tg_table_name <> 'workspace_settings' and not app.history_enabled() then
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

-- ---------------------------------------------------------------------------
-- Guard: owner-only settings (two-step rule) and history switch for admins.
-- RLS already limits updates to admins; this adds the owner rule in the DB.
-- ---------------------------------------------------------------------------
create or replace function app.guard_workspace_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.uid() is null then return new; end if; -- trusted server jobs
  if new.require_mfa is distinct from old.require_mfa then
    if not app.is_owner() then
      raise exception 'only the workspace owner can change the two-step rule' using errcode = '42501';
    end if;
    if coalesce(app.claims()->>'aal', 'aal1') <> 'aal2' then
      raise exception 'complete a two-step check first' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists workspace_settings_guard on public.workspace_settings;
create trigger workspace_settings_guard before update on public.workspace_settings
  for each row execute function app.guard_workspace_settings();

-- ---------------------------------------------------------------------------
-- People overview for admins: role, status, two-step on/off, last sign-in.
-- Reads auth.users / auth.mfa_factors, so it is security definer and checks
-- the caller is an admin itself.
-- ---------------------------------------------------------------------------
create or replace function public.admin_people()
returns table (
  user_id uuid,
  email text,
  display_name text,
  avatar_path text,
  workspace_role public.workspace_role,
  deactivated_at timestamptz,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  mfa_enabled boolean,
  team_count int,
  version int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
  select p.user_id, p.email, p.display_name, p.avatar_path, p.workspace_role, p.deactivated_at, p.created_at,
         u.last_sign_in_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.user_id and f.status = 'verified'),
         (select count(*)::int from public.team_members tm join public.teams t on t.id = tm.team_id
           where tm.user_id = p.user_id and t.deleted_at is null),
         p.version
  from public.profiles p
  left join auth.users u on u.id = p.user_id
  order by (p.deactivated_at is not null), case p.workspace_role when 'owner' then 0 when 'admin' then 1 when 'member' then 2 else 3 end,
           lower(p.display_name);
end $$;
revoke execute on function public.admin_people() from public, anon;
grant execute on function public.admin_people() to authenticated;

-- ---------------------------------------------------------------------------
-- Teams with member counts (members of the workspace can read teams).
-- ---------------------------------------------------------------------------
create or replace function public.teams_overview()
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'version', t.version, 'created_at', t.created_at,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name, 'email', p.email,
                                          'avatar_path', p.avatar_path) order by lower(p.display_name))
      from public.team_members tm join public.profiles p on p.user_id = tm.user_id
      where tm.team_id = t.id
    ), '[]'::jsonb),
    'project_count', (select count(*) from public.project_members pm where pm.team_id = t.id)
  ) order by lower(t.name)), '[]'::jsonb)
  from public.teams t
  where t.deleted_at is null
$$;

-- ---------------------------------------------------------------------------
-- Activity log screen: filters, keyset pagination and readable labels.
-- Runs as the caller (RLS on activity_log) and refuses non-admins.
-- ---------------------------------------------------------------------------
create or replace function public.admin_activity(
  p_actor uuid default null,
  p_entity_type text default null,
  p_project uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 50
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100);
  rows jsonb;
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x order by x->>'created_at' desc, x->>'id' desc), '[]'::jsonb) into rows
  from (
    select jsonb_build_object(
      'id', l.id,
      'created_at', l.created_at,
      'action', l.action,
      'entity_type', l.entity_type,
      'entity_id', l.entity_id,
      'summary', l.summary,
      'before', l.before,
      'after', l.after,
      'actor', case when pa.user_id is null then null
                    else jsonb_build_object('user_id', pa.user_id, 'display_name', pa.display_name, 'avatar_path', pa.avatar_path) end,
      'project', case when pr.id is null then null else jsonb_build_object('id', pr.id, 'key', pr.key, 'name', pr.name) end,
      'item', case when wi.id is null then null else jsonb_build_object('id', wi.id, 'number', wi.number, 'title', wi.title) end,
      'label', coalesce(l.after->>'title', l.before->>'title', l.after->>'name', l.before->>'name',
                        l.after->>'display_name', l.before->>'display_name', l.after->>'email', l.before->>'email',
                        case l.entity_type when 'profiles' then pe.display_name
                                           when 'teams' then (select t.name from public.teams t where t.id = l.entity_id)
                                           when 'team_members' then (select t.name from public.teams t where t.id = l.entity_id)
                                           when 'docs' then (select d.title from public.docs d where d.id = l.entity_id)
                                           when 'sprints' then (select s.name from public.sprints s where s.id = l.entity_id)
                                           when 'milestones' then (select m.name from public.milestones m where m.id = l.entity_id)
                                           when 'spaces' then (select sp.name from public.spaces sp where sp.id = l.entity_id)
                                           else null end),
      'subject', case when l.entity_type in ('project_members', 'space_members', 'team_members') then
                   (select ps.display_name from public.profiles ps
                     where ps.user_id = nullif(coalesce(l.after->>'user_id', l.before->>'user_id'), '')::uuid)
                 else null end
    ) as x
    from public.activity_log l
    left join public.profiles pa on pa.user_id = l.actor_id
    left join public.profiles pe on l.entity_type = 'profiles' and pe.user_id = l.entity_id
    left join public.projects pr on pr.id = l.project_id
    left join public.work_items wi on wi.id = l.work_item_id
    where (p_actor is null or l.actor_id = p_actor)
      and (p_entity_type is null or l.entity_type = p_entity_type)
      and (p_project is null or l.project_id = p_project)
      and (p_from is null or l.created_at >= p_from)
      and (p_to is null or l.created_at < p_to)
      and (p_before is null or (l.created_at, l.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by l.created_at desc, l.id desc
    limit lim + 1
  ) s;
  return jsonb_build_object(
    'entries', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (select e from jsonb_array_elements(rows) with ordinality as t(e, n) where n <= lim order by n) z),
    'has_more', jsonb_array_length(rows) > lim
  );
end $$;
revoke execute on function public.admin_activity(uuid, text, uuid, timestamptz, timestamptz, timestamptz, uuid, int) from public, anon;
grant execute on function public.admin_activity(uuid, text, uuid, timestamptz, timestamptz, timestamptz, uuid, int) to authenticated;

insert into public.schema_migrations (version) values ('20261222060000') on conflict do nothing;
