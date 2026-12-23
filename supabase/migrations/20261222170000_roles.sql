-- Custom roles.
--
-- Every person has a workspace role and every project member (person or team) a
-- project role. A role has an access level (its "base": the built-in level the
-- row-level security works from) and a list of permissions. Permissions can only
-- narrow what the access level allows, so a custom role never gives more than its
-- level. Database triggers check the permissions, so the app, the API and AI
-- (MCP) tokens all get the same answer.
--
-- Default roles, as most organisations use them in Jira:
--   workspace: Owner (locked), Admin, Member, Guest
--   project:   Project admin, Developer, Reporter, Viewer
-- Existing people and members move to the matching default role.

create table public.roles (
  id uuid primary key default app.uuid7(),
  scope text not null check (scope in ('workspace', 'project')),
  key text,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  base text not null,
  permissions text[] not null default '{}',
  is_system boolean not null default false,
  position int not null default 100,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'workspace' and base in ('owner', 'admin', 'member', 'guest'))
      or (scope = 'project' and base in ('admin', 'member', 'viewer'))),
  unique (scope, key)
);
create unique index roles_name_unique on public.roles (scope, lower(btrim(name)));
create trigger roles_version before update on public.roles for each row execute function app.touch_version();
alter table public.roles enable row level security;

-- What each access level may hold.
create or replace function app.ws_perms_allowed(p_base text) returns text[]
language sql immutable as $$
  select case p_base
    when 'owner' then array['projects.create','spaces.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage']
    when 'admin' then array['projects.create','spaces.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage']
    when 'member' then array['projects.create','spaces.create','dashboard.view','ai.use']
    when 'guest' then array['ai.use']
    else array[]::text[] end
$$;

create or replace function app.project_perms_allowed(p_base text) returns text[]
language sql immutable as $$
  select case p_base
    when 'admin' then array['tickets.create','tickets.edit','tickets.edit_own','tickets.transition','tickets.assign','tickets.delete','comments.add','sprints.manage','milestones.manage','project.settings','project.members','project.integrations']
    when 'member' then array['tickets.create','tickets.edit','tickets.edit_own','tickets.transition','tickets.assign','tickets.delete','comments.add','sprints.manage','milestones.manage']
    when 'viewer' then array['comments.add']
    else array[]::text[] end
$$;

insert into public.roles (scope, key, name, description, base, permissions, is_system, position) values
  ('workspace', 'owner', 'Owner', 'Full control, including transferring ownership. Can''t be edited.', 'owner', app.ws_perms_allowed('owner'), true, 1),
  ('workspace', 'admin', 'Admin', 'Manages people, teams, settings and integrations, and has full access to every project.', 'admin', app.ws_perms_allowed('admin'), true, 2),
  ('workspace', 'member', 'Member', 'Works in projects and docs, and can create new ones.', 'member', app.ws_perms_allowed('member'), true, 3),
  ('workspace', 'guest', 'Guest', 'Sees only the projects they''re added to. Good for clients and contractors.', 'guest', app.ws_perms_allowed('guest'), true, 4),
  ('project', 'project_admin', 'Project admin', 'Everything in the project, including settings, members and integrations.', 'admin', app.project_perms_allowed('admin'), true, 1),
  ('project', 'developer', 'Developer', 'Creates, edits, moves and assigns tickets, and plans sprints and milestones.', 'member', app.project_perms_allowed('member'), true, 2),
  ('project', 'reporter', 'Reporter', 'Creates tickets and comments, and edits only their own tickets.', 'member', array['tickets.create','tickets.edit_own','comments.add'], true, 3),
  ('project', 'viewer', 'Viewer', 'Reads the project and comments on tickets.', 'viewer', array['comments.add'], true, 4);

create or replace function app.system_role(p_scope text, p_key text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.roles where scope = p_scope and key = p_key
$$;
create or replace function app.project_role_key(p_role public.project_role) returns text
language sql immutable as $$
  select case p_role when 'admin' then 'project_admin' when 'member' then 'developer' else 'viewer' end
$$;

-- Role rules: permissions within the level, system roles keep their level, Owner is fixed.
create or replace function app.guard_role() returns trigger
language plpgsql security definer set search_path = '' as $$
declare allowed text[];
begin
  if tg_op = 'DELETE' then
    if old.is_system then raise exception 'Default roles can''t be deleted' using errcode = '22023'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.scope <> old.scope or new.key is distinct from old.key or new.is_system <> old.is_system then
      raise exception 'A role''s scope can''t change' using errcode = '22023';
    end if;
    if old.is_system and new.base <> old.base then
      raise exception 'A default role keeps its access level. Duplicate it to make one with another level.' using errcode = '22023';
    end if;
    if old.key = 'owner' and old.scope = 'workspace' and app.uid() is not null then
      raise exception 'The Owner role can''t be changed' using errcode = '22023';
    end if;
  end if;
  if new.scope = 'workspace' and new.base = 'owner' and not (new.is_system and new.key = 'owner') then
    raise exception 'Only the Owner role has owner access. Transfer ownership instead.' using errcode = '22023';
  end if;
  allowed := case new.scope when 'workspace' then app.ws_perms_allowed(new.base) else app.project_perms_allowed(new.base) end;
  if exists (select 1 from unnest(new.permissions) p where p <> all (allowed)) then
    raise exception 'This access level doesn''t allow: %',
      (select string_agg(p, ', ') from unnest(new.permissions) p where p <> all (allowed)) using errcode = '22023';
  end if;
  new.permissions := array(select distinct p from unnest(new.permissions) p order by p);
  new.name := btrim(new.name);
  return new;
end $$;
create trigger roles_guard before insert or update or delete on public.roles for each row execute function app.guard_role();

-- ---------------------------------------------------------------- workspace roles
alter table public.profiles add column role_id uuid references public.roles (id);
update public.profiles p set role_id = app.system_role('workspace', p.workspace_role::text) where role_id is null;
-- role_id is always set by profiles_a_role (left nullable so inserts can omit it)
create index profiles_role_idx on public.profiles (role_id);

create or replace function app.ws_perms_for(p_user uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select case
    when p.workspace_role = 'owner' then app.ws_perms_allowed('owner')
    else coalesce(array(select x from unnest(r.permissions) x where x = any (app.ws_perms_allowed(p.workspace_role::text))), array[]::text[])
  end
  from public.profiles p
  left join public.roles r on r.id = p.role_id
  where p.user_id = p_user and p.deactivated_at is null
$$;

create or replace function app.ws_can(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_perm = any (app.ws_perms_for(app.uid())), false)
$$;

-- Keep role_id and workspace_role in step. Runs before profiles_guard (name order).
create or replace function app.sync_profile_role() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    if new.role_id is null then
      new.role_id := app.system_role('workspace', new.workspace_role::text);
    else
      select scope, base into r from public.roles where id = new.role_id;
      if r.scope is distinct from 'workspace' or r.base = 'owner' then
        raise exception 'Pick a workspace role' using errcode = '22023';
      end if;
      new.workspace_role := r.base::public.workspace_role;
    end if;
    return new;
  end if;
  if new.role_id is distinct from old.role_id then
    if app.uid() is not null and not app.ws_can('people.manage') then
      raise exception 'Your role doesn''t allow changing people''s roles' using errcode = 'WL403';
    end if;
    if new.role_id is null then
      new.role_id := app.system_role('workspace', new.workspace_role::text);
    else
      select scope, base into r from public.roles where id = new.role_id;
      if r.scope is distinct from 'workspace' then raise exception 'Pick a workspace role' using errcode = '22023'; end if;
      if r.base = 'owner' and old.workspace_role <> 'owner' then
        raise exception 'Use Transfer ownership to make someone the owner' using errcode = '22023';
      end if;
      new.workspace_role := r.base::public.workspace_role;
    end if;
  elsif new.workspace_role is distinct from old.workspace_role then
    new.role_id := app.system_role('workspace', new.workspace_role::text);
  end if;
  return new;
end $$;
create trigger profiles_a_role before insert or update on public.profiles for each row execute function app.sync_profile_role();

-- The profile guard now asks for people.manage instead of any admin.
create or replace function app.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') and app.uid() is null then
    return new; -- trusted server jobs (setup, invites, role edits)
  end if;
  if new.email is distinct from old.email then
    raise exception 'email can only change through sign-in settings' using errcode = '42501';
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

-- ---------------------------------------------------------------- project roles
alter table public.project_members add column role_id uuid references public.roles (id);
update public.project_members pm set role_id = app.system_role('project', app.project_role_key(pm.role)) where role_id is null;
-- role_id is always set by project_members_a_role
create index project_members_role_idx on public.project_members (role_id);

create or replace function app.sync_member_role() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'UPDATE' and new.role_id is not distinct from old.role_id and new.role is distinct from old.role then
    new.role_id := app.system_role('project', app.project_role_key(new.role));
  elsif new.role_id is null then
    new.role_id := app.system_role('project', app.project_role_key(new.role));
  else
    select scope, base into r from public.roles where id = new.role_id;
    if r.scope is distinct from 'project' then raise exception 'Pick a project role' using errcode = '22023'; end if;
    new.role := r.base::public.project_role;
  end if;
  return new;
end $$;
create trigger project_members_a_role before insert or update on public.project_members for each row execute function app.sync_member_role();

-- When a custom role's level changes, move everyone holding it to the new level.
create or replace function app.roles_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.base <> old.base then
    if new.scope = 'workspace' then
      update public.profiles set workspace_role = new.base::public.workspace_role, role_id = new.id where role_id = new.id;
    else
      update public.project_members set role = new.base::public.project_role, role_id = new.id where role_id = new.id;
    end if;
  end if;
  return null;
end $$;
create trigger roles_after_update after update on public.roles for each row execute function app.roles_after_update();

-- An explicit role on a project (own or team) now wins over the implied Member
-- access that workspace members get on workspace-visible projects.
create or replace function app.project_role_for(p_user uuid, p_project uuid) returns public.project_role
language plpgsql stable security definer set search_path = '' as $$
declare
  wr public.workspace_role;
  vis public.visibility;
  best int := 0;
  n int := 0;
begin
  if p_user is null or p_project is null then return null; end if;
  select workspace_role into wr from public.profiles where user_id = p_user and deactivated_at is null;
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
  if wr = 'member' and vis = 'workspace' and n = 0 then best := 2; end if;
  return app.rank_role(best);
end $$;

create or replace function app.project_perms_for(p_user uuid, p_project uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  wr public.workspace_role;
  vis public.visibility;
  n int := 0;
  perms text[];
begin
  if p_user is null or p_project is null then return array[]::text[]; end if;
  select workspace_role into wr from public.profiles where user_id = p_user and deactivated_at is null;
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
    if wr = 'member' and vis = 'workspace' then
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

create or replace function app.project_can(p_project uuid, p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_perm = any (app.project_perms_for(app.uid(), p_project)), false)
$$;

-- Raise a readable "not allowed" error unless the caller has one of the permissions.
create or replace function app.need_project(p_project uuid, p_perms text[], p_what text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.uid() is null then return; end if; -- server jobs (GitHub, setup)
  if not (app.project_perms_for(app.uid(), p_project) && p_perms) then
    raise exception 'Your project role doesn''t allow %', p_what using errcode = 'WL403';
  end if;
end $$;

create or replace function app.need_ws(p_perm text, p_what text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.uid() is null then return; end if;
  if not app.ws_can(p_perm) then
    raise exception 'Your role doesn''t allow %', p_what using errcode = 'WL403';
  end if;
end $$;

-- ---------------------------------------------------------------- enforcement
create or replace function app.perm_work_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  neutral text[] := array['status_id','assignee_id','rank','version','updated_at','completed_at','search_vector',
                          'description_text','is_blocked','pr_url','deleted_at'];
  changed boolean;
begin
  if app.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    perform app.need_project(new.project_id, array['tickets.create'], 'creating tickets');
    return new;
  end if;
  if old.deleted_at is null and new.deleted_at is not null then
    perform app.need_project(old.project_id, array['tickets.delete'], 'deleting tickets');
    return new;
  end if;
  if new.status_id is distinct from old.status_id then
    perform app.need_project(old.project_id, array['tickets.transition'], 'moving tickets to another status');
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    perform app.need_project(old.project_id, array['tickets.assign'], 'assigning tickets');
  end if;
  select (to_jsonb(new) - neutral) is distinct from (to_jsonb(old) - neutral) into changed;
  if changed then
    if old.reporter_id = app.uid() then
      perform app.need_project(old.project_id, array['tickets.edit', 'tickets.edit_own'], 'editing this ticket');
    else
      perform app.need_project(old.project_id, array['tickets.edit'], 'editing tickets created by others');
    end if;
  end if;
  return new;
end $$;
create trigger work_items_perm before insert or update on public.work_items for each row execute function app.perm_work_item();

create or replace function app.perm_item_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  item uuid := case when tg_op = 'DELETE' then old.work_item_id else new.work_item_id end;
  w record;
begin
  if app.uid() is null then return coalesce(new, old); end if;
  select project_id, reporter_id into w from public.work_items where id = item;
  if w.project_id is null then return coalesce(new, old); end if;
  if w.reporter_id = app.uid() then
    perform app.need_project(w.project_id, array['tickets.edit', 'tickets.edit_own'], 'editing this ticket');
  else
    perform app.need_project(w.project_id, array['tickets.edit'], 'editing tickets created by others');
  end if;
  return coalesce(new, old);
end $$;
create trigger work_item_labels_perm before insert or delete on public.work_item_labels for each row execute function app.perm_item_child();

create or replace function app.perm_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.need_project(app.item_project(new.work_item_id), array['comments.add'], 'commenting');
  return new;
end $$;
create trigger comments_perm before insert on public.comments for each row execute function app.perm_comment();

-- Tables owned by a project, each guarded by one permission.
create or replace function app.perm_project_table() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pid uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end;
  perm text := tg_argv[0];
  alt text := coalesce(tg_argv[2], tg_argv[0]);
begin
  perform app.need_project(pid, array[perm, alt], tg_argv[1]);
  return coalesce(new, old);
end $$;
create trigger sprints_perm before insert or update or delete on public.sprints for each row
  execute function app.perm_project_table('sprints.manage', 'managing sprints');
create trigger milestones_perm before insert or update or delete on public.milestones for each row
  execute function app.perm_project_table('milestones.manage', 'managing milestones');
create trigger statuses_perm before insert or update or delete on public.statuses for each row
  execute function app.perm_project_table('project.settings', 'changing the workflow');
create trigger work_item_types_perm before insert or update or delete on public.work_item_types for each row
  execute function app.perm_project_table('project.settings', 'changing ticket types');
create trigger custom_fields_perm before insert or update or delete on public.custom_fields for each row
  execute function app.perm_project_table('project.settings', 'changing custom fields');
create trigger labels_perm before insert or update or delete on public.labels for each row
  execute function app.perm_project_table('tickets.edit', 'changing labels', 'project.settings');
create trigger github_connections_perm before insert or update or delete on public.github_connections for each row
  execute function app.perm_project_table('project.integrations', 'changing integrations');

create or replace function app.perm_project_members() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end;
begin
  -- The creator's own first membership is written by the project setup function.
  if tg_op = 'INSERT' and not exists (select 1 from public.project_members where project_id = pid) then return new; end if;
  perform app.need_project(pid, array['project.members'], 'managing project members');
  return coalesce(new, old);
end $$;
create trigger project_members_perm before insert or update or delete on public.project_members for each row
  execute function app.perm_project_members();

create or replace function app.perm_project() returns trigger
language plpgsql security definer set search_path = '' as $$
declare neutral text[] := array['version','updated_at','client_portal_enabled'];
begin
  if app.uid() is null then return new; end if;
  if (to_jsonb(new) - neutral) is distinct from (to_jsonb(old) - neutral) then
    perform app.need_project(old.id, array['project.settings'], 'changing project settings');
  end if;
  if new.client_portal_enabled is distinct from old.client_portal_enabled then
    perform app.need_project(old.id, array['project.integrations'], 'changing the client portal');
  end if;
  return new;
end $$;
create trigger projects_perm before update on public.projects for each row execute function app.perm_project();

-- Projects and spaces are created through definer functions, so check here too.
create or replace function app.perm_create_container() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'projects' then perform app.need_ws('projects.create', 'creating projects');
  else perform app.need_ws('spaces.create', 'creating docs spaces'); end if;
  return new;
end $$;
create trigger projects_create_perm before insert on public.projects for each row execute function app.perm_create_container();
create trigger spaces_create_perm before insert on public.spaces for each row execute function app.perm_create_container();

-- Workspace-level permissions on the policies that used "any admin" or "any member".
drop policy projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check (app.ws_can('projects.create') and created_by = app.uid());
drop policy spaces_insert on public.spaces;
create policy spaces_insert on public.spaces for insert to authenticated
  with check (app.ws_can('spaces.create') and created_by = app.uid());
drop policy invites_all on public.invites;
drop policy invites_insert on public.invites;
drop policy invites_update on public.invites;
create policy invites_all on public.invites for select to authenticated using (app.ws_can('people.manage'));
create policy invites_insert on public.invites for insert to authenticated with check (app.ws_can('people.manage') and created_by = app.uid());
create policy invites_update on public.invites for update to authenticated using (app.ws_can('people.manage')) with check (app.ws_can('people.manage'));
drop policy teams_insert on public.teams;
drop policy teams_update on public.teams;
create policy teams_insert on public.teams for insert to authenticated with check (app.ws_can('teams.manage'));
create policy teams_update on public.teams for update to authenticated using (app.ws_can('teams.manage')) with check (app.ws_can('teams.manage'));
drop policy team_members_insert on public.team_members;
drop policy team_members_delete on public.team_members;
create policy team_members_insert on public.team_members for insert to authenticated with check (app.ws_can('teams.manage'));
create policy team_members_delete on public.team_members for delete to authenticated using (app.ws_can('teams.manage'));
drop policy ws_update on public.workspace_settings;
create policy ws_update on public.workspace_settings for update to authenticated
  using (app.ws_can('settings.manage') or app.ws_can('ai.manage')) with check (app.ws_can('settings.manage') or app.ws_can('ai.manage'));

-- The AI-connection columns need ai.manage, the rest settings.manage.
create or replace function app.perm_workspace_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ai text[] := array['mcp_enabled','mcp_read_only','version','updated_at','trash_purged_at',
                           'latest_version','latest_checked_at','latest_notes','latest_url','latest_security'];
begin
  if app.uid() is null then return new; end if;
  if new.mcp_enabled is distinct from old.mcp_enabled or new.mcp_read_only is distinct from old.mcp_read_only then
    perform app.need_ws('ai.manage', 'changing the AI connection');
  end if;
  if (to_jsonb(new) - ai) is distinct from (to_jsonb(old) - ai) then
    perform app.need_ws('settings.manage', 'changing workspace settings');
  end if;
  return new;
end $$;
create trigger workspace_settings_perm before update on public.workspace_settings for each row execute function app.perm_workspace_settings();

-- Personal AI tokens follow ai.use: no new tokens, and existing ones stop working.
drop policy pat_insert on public.personal_access_tokens;
create policy pat_insert on public.personal_access_tokens for insert to authenticated
  with check (user_id = app.uid() and app.ws_can('ai.use'));
create or replace function app.mcp_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select w.mcp_enabled from public.workspace_settings w where w.id = 1), false)
     and exists (select 1 from public.profiles p where p.user_id = p_user and p.deactivated_at is null)
     and coalesce('ai.use' = any (app.ws_perms_for(p_user)), false)
     and coalesce(
           (select a.allowed from public.mcp_access a where a.user_id = p_user),
           not exists (select 1 from public.mcp_access a
                         join public.team_members tm on tm.team_id = a.team_id
                         join public.teams t on t.id = a.team_id and t.deleted_at is null
                        where tm.user_id = p_user and a.allowed = false),
           true)
$$;

-- ---------------------------------------------------------------- invites
alter table public.invites add column role_id uuid references public.roles (id) on delete set null;
alter table public.invites add column project_role_id uuid references public.roles (id) on delete set null;
create or replace function app.sync_invite_role() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.role_id is not null then
    select scope, base into r from public.roles where id = new.role_id;
    if r.scope is distinct from 'workspace' or r.base = 'owner' then raise exception 'Pick a workspace role' using errcode = '22023'; end if;
    new.role := r.base::public.workspace_role;
  end if;
  if new.project_role_id is not null then
    select scope, base into r from public.roles where id = new.project_role_id;
    if r.scope is distinct from 'project' or r.base = 'admin' then raise exception 'Pick a Developer- or Viewer-level project role' using errcode = '22023'; end if;
    new.project_role := r.base::public.project_role;
  end if;
  return new;
end $$;
create trigger invites_a_role before insert or update on public.invites for each row execute function app.sync_invite_role();

-- ---------------------------------------------------------------- reading roles
create policy roles_select on public.roles for select to authenticated using (app.uid() is not null);
create policy roles_insert on public.roles for insert to authenticated with check (app.ws_can('people.manage') and not is_system);
create policy roles_update on public.roles for update to authenticated using (app.ws_can('people.manage')) with check (app.ws_can('people.manage'));
create policy roles_delete on public.roles for delete to authenticated using (app.ws_can('people.manage') and not is_system);
grant select, insert, update, delete on public.roles to authenticated;

create or replace function public.my_permissions() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(app.ws_perms_for(app.uid()), array[]::text[])
$$;
create or replace function public.my_project_permissions(p_project uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select app.project_perms_for(app.uid(), p_project)
$$;
-- Roles with how many people and project members hold each.
create or replace function public.roles_usage() returns table (role_id uuid, people int, members int, invites int)
language sql stable security definer set search_path = '' as $$
  select r.id,
         (select count(*)::int from public.profiles p where p.role_id = r.id and p.deactivated_at is null),
         (select count(*)::int from public.project_members pm where pm.role_id = r.id),
         (select count(*)::int from public.invites i where (i.role_id = r.id or i.project_role_id = r.id)
            and i.accepted_at is null and i.revoked_at is null and i.expires_at > now())
  from public.roles r
  where app.ws_can('people.manage')
$$;
-- Move everyone on one role to another (same scope), then delete it.
create or replace function public.delete_role(p_role uuid, p_replace uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; t record;
begin
  perform app.need_ws('people.manage', 'managing roles');
  select * into r from public.roles where id = p_role;
  if r.id is null then raise exception 'Role not found' using errcode = 'P0002'; end if;
  if r.is_system then raise exception 'Default roles can''t be deleted' using errcode = '22023'; end if;
  if p_replace is not null then
    select * into t from public.roles where id = p_replace;
    if t.id is null or t.scope <> r.scope or t.id = r.id then raise exception 'Pick another role of the same kind' using errcode = '22023'; end if;
    if t.scope = 'workspace' and t.base = 'owner' then raise exception 'Pick another role' using errcode = '22023'; end if;
    if r.scope = 'workspace' then
      update public.profiles set role_id = t.id where role_id = r.id;
      update public.invites set role_id = t.id where role_id = r.id;
    else
      update public.project_members set role_id = t.id where role_id = r.id;
      update public.invites set project_role_id = t.id where project_role_id = r.id;
    end if;
  elsif exists (select 1 from public.profiles where role_id = r.id)
     or exists (select 1 from public.project_members where role_id = r.id) then
    raise exception 'People still have this role. Pick a role to move them to.' using errcode = '22023';
  end if;
  delete from public.roles where id = r.id;
end $$;

revoke execute on function public.my_permissions() from public, anon;
revoke execute on function public.my_project_permissions(uuid) from public, anon;
revoke execute on function public.roles_usage() from public, anon;
revoke execute on function public.delete_role(uuid, uuid) from public, anon;
grant execute on function public.my_permissions() to authenticated;
grant execute on function public.my_project_permissions(uuid) to authenticated;
grant execute on function public.roles_usage() to authenticated;
grant execute on function public.delete_role(uuid, uuid) to authenticated;

insert into public.schema_migrations (version) values ('20261222170000') on conflict do nothing;
