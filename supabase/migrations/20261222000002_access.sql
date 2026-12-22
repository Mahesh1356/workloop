-- Access helpers, row level security, activity log, notifications and RPCs.

alter table public.projects drop column next_ticket_number;
create table public.project_counters (
  project_id uuid primary key references public.projects(id) on delete cascade,
  next_number int not null default 1
);

-- ---------------------------------------------------------------------------
-- Identity helpers (security definer, so they can read membership tables
-- without recursing into RLS). All return NULL for doc tokens.
-- ---------------------------------------------------------------------------
create or replace function app.claims() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function app.uid() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb := app.claims();
  u uuid;
begin
  if c->>'role' is distinct from 'authenticated' then return null; end if;
  if c ? 'wl_kind' then return null; end if; -- live-doc tokens never read tables
  begin
    u := (c->>'sub')::uuid;
  exception when others then return null;
  end;
  if not exists (select 1 from public.profiles p where p.user_id = u and p.deactivated_at is null) then
    return null;
  end if;
  return u;
end $$;

create or replace function app.workspace_role() returns public.workspace_role
language sql stable security definer set search_path = '' as $$
  select p.workspace_role from public.profiles p where p.user_id = app.uid()
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.workspace_role() in ('owner', 'admin'), false)
$$;

create or replace function app.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.workspace_role() = 'owner', false)
$$;

create or replace function app.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.workspace_role() in ('owner', 'admin', 'member'), false)
$$;

create or replace function app.role_rank(r public.project_role) returns int
language sql immutable as $$
  select case r when 'admin' then 3 when 'member' then 2 when 'viewer' then 1 else 0 end
$$;

create or replace function app.rank_role(n int) returns public.project_role
language sql immutable as $$
  select case n when 3 then 'admin'::public.project_role when 2 then 'member'::public.project_role
    when 1 then 'viewer'::public.project_role else null end
$$;

-- Effective project role for a given user: max(own role, any team role),
-- 'member' on workspace-visible projects for workspace members, 'admin' for workspace admins.
create or replace function app.project_role_for(p_user uuid, p_project uuid) returns public.project_role
language plpgsql stable security definer set search_path = '' as $$
declare
  wr public.workspace_role;
  vis public.visibility;
  best int := 0;
begin
  if p_user is null or p_project is null then return null; end if;
  select workspace_role into wr from public.profiles where user_id = p_user and deactivated_at is null;
  if wr is null then return null; end if;
  select visibility into vis from public.projects where id = p_project;
  if vis is null then return null; end if;
  if wr in ('owner', 'admin') then return 'admin'; end if;
  select coalesce(max(app.role_rank(pm.role)), 0) into best
  from public.project_members pm
  where pm.project_id = p_project
    and (pm.user_id = p_user
         or pm.team_id in (select tm.team_id from public.team_members tm
                           join public.teams t on t.id = tm.team_id and t.deleted_at is null
                           where tm.user_id = p_user));
  if wr = 'member' and vis = 'workspace' and best < 2 then best := 2; end if;
  return app.rank_role(best);
end $$;

create or replace function app.project_role(p_project uuid) returns public.project_role
language sql stable security definer set search_path = '' as $$
  select app.project_role_for(app.uid(), p_project)
$$;

create or replace function app.can_view_project(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.project_role(p_project) is not null
$$;

create or replace function app.can_edit_project(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.project_role(p_project) in ('admin', 'member'), false)
$$;

create or replace function app.is_project_admin(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.project_role(p_project) = 'admin', false)
$$;

create or replace function app.item_project(p_item uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select project_id from public.work_items where id = p_item
$$;

create or replace function app.space_role_for(p_user uuid, p_space uuid) returns public.project_role
language plpgsql stable security definer set search_path = '' as $$
declare
  wr public.workspace_role;
  vis public.visibility;
  best int := 0;
begin
  if p_user is null or p_space is null then return null; end if;
  select workspace_role into wr from public.profiles where user_id = p_user and deactivated_at is null;
  if wr is null then return null; end if;
  select visibility into vis from public.spaces where id = p_space;
  if vis is null then return null; end if;
  if wr in ('owner', 'admin') then return 'admin'; end if;
  select coalesce(max(app.role_rank(sm.role)), 0) into best
  from public.space_members sm
  where sm.space_id = p_space
    and (sm.user_id = p_user
         or sm.team_id in (select tm.team_id from public.team_members tm
                           join public.teams t on t.id = tm.team_id and t.deleted_at is null
                           where tm.user_id = p_user));
  if wr = 'member' and vis = 'workspace' and best < 2 then best := 2; end if;
  return app.rank_role(best);
end $$;

create or replace function app.space_role(p_space uuid) returns public.project_role
language sql stable security definer set search_path = '' as $$
  select app.space_role_for(app.uid(), p_space)
$$;

create or replace function app.can_view_space(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.space_role(p_space) is not null
$$;

create or replace function app.can_edit_space(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.space_role(p_space) in ('admin', 'member'), false)
$$;

create or replace function app.is_space_admin(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.space_role(p_space) = 'admin', false)
$$;

create or replace function app.doc_space(p_doc uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select space_id from public.docs where id = p_doc
$$;

-- Can a guest (or anyone) see this profile? Members see everyone; guests see
-- themselves and people who share a project or space with them.
create or replace function app.can_see_profile(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.uid();
begin
  if me is null then return false; end if;
  if me = p_user or app.is_member() then return true; end if;
  return exists (
    select 1 from public.projects pr
    where pr.deleted_at is null
      and app.project_role_for(me, pr.id) is not null
      and app.project_role_for(p_user, pr.id) is not null
  ) or exists (
    select 1 from public.spaces s
    where s.deleted_at is null
      and app.space_role_for(me, s.id) is not null
      and app.space_role_for(p_user, s.id) is not null
  );
end $$;

grant execute on all functions in schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------
create or replace function app.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') and app.uid() is null then
    return new; -- trusted server jobs (setup, invites)
  end if;
  if new.email is distinct from old.email then
    raise exception 'email can only change through sign-in settings' using errcode = '42501';
  end if;
  if new.workspace_role is distinct from old.workspace_role or new.deactivated_at is distinct from old.deactivated_at then
    if not app.is_admin() then
      raise exception 'only admins can change roles' using errcode = '42501';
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
create trigger profiles_guard before update on public.profiles for each row execute function app.guard_profile();

-- Members may delete (trash) only tickets they reported; project admins any.
create or replace function app.guard_work_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.uid() is null then return new; end if;
  if new.project_id is distinct from old.project_id then
    raise exception 'use move to change a ticket''s project' using errcode = '42501';
  end if;
  if old.deleted_at is null and new.deleted_at is not null
     and not app.is_project_admin(old.project_id) and old.reporter_id is distinct from app.uid() then
    raise exception 'only project admins can delete tickets reported by others' using errcode = '42501';
  end if;
  if old.deleted_at is not null and new.deleted_at is null and not app.is_project_admin(old.project_id) then
    raise exception 'only project admins can restore from trash' using errcode = '42501';
  end if;
  -- completion timestamp follows the status category
  if new.status_id is distinct from old.status_id then
    if (select category from public.statuses where id = new.status_id) = 'done' then
      new.completed_at := coalesce(new.completed_at, now());
    else
      new.completed_at := null;
    end if;
  end if;
  return new;
end $$;
create trigger work_items_guard before update on public.work_items for each row execute function app.guard_work_item();

create or replace function app.check_item_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.statuses where id = new.status_id and project_id = new.project_id) then
    raise exception 'status belongs to another project' using errcode = '23514';
  end if;
  if not exists (select 1 from public.work_item_types where id = new.type_id and project_id = new.project_id) then
    raise exception 'type belongs to another project' using errcode = '23514';
  end if;
  if new.sprint_id is not null and not exists (select 1 from public.sprints where id = new.sprint_id and project_id = new.project_id) then
    raise exception 'sprint belongs to another project' using errcode = '23514';
  end if;
  if new.milestone_id is not null and not exists (select 1 from public.milestones where id = new.milestone_id and project_id = new.project_id) then
    raise exception 'milestone belongs to another project' using errcode = '23514';
  end if;
  if new.parent_id is not null then
    if new.parent_id = new.id or not exists (select 1 from public.work_items where id = new.parent_id and project_id = new.project_id) then
      raise exception 'parent belongs to another project' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'INSERT' then
    if (select category from public.statuses where id = new.status_id) = 'done' then
      new.completed_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger work_items_refs before insert or update on public.work_items for each row execute function app.check_item_refs();

create or replace function app.block_changes() returns trigger
language plpgsql as $$
begin
  raise exception 'this table is append-only' using errcode = '42501';
end $$;

-- ---------------------------------------------------------------------------
-- Activity log (append-only, written by triggers)
-- ---------------------------------------------------------------------------
create or replace function app.strip_heavy(j jsonb) returns jsonb
language sql immutable as $$
  select j - 'description' - 'content' - 'ydoc_state' - 'search_vector' - 'body' - 'smtp_config'
           - 'description_text' - 'content_text' - 'body_text' - 'version' - 'updated_at'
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
    case when (r->>'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (r->>'id')::uuid else null end,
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

do $$
declare t text;
begin
  foreach t in array array['workspace_settings','profiles','invites','teams','team_members','projects','project_members',
    'work_item_types','statuses','sprints','milestones','work_items','custom_fields','labels','work_item_links',
    'comments','spaces','space_members','docs','attachments','doc_links','work_item_labels']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app.log_change()', t || '_activity', t);
  end loop;
end $$;

create trigger activity_log_append_only before update or delete on public.activity_log
  for each row execute function app.block_changes();

-- ---------------------------------------------------------------------------
-- Notifications (created by triggers and a checked RPC)
-- ---------------------------------------------------------------------------
create or replace function app.notify_item_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  k text := (select key from public.projects where id = new.project_id);
  t text := k || '-' || new.number || ' ' || new.title;
begin
  if new.assignee_id is not null and new.assignee_id is distinct from me
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
    values (new.assignee_id, 'assigned', 'work_item', new.id, t, me);
  end if;
  if tg_op = 'UPDATE' and (new.status_id is distinct from old.status_id or new.deleted_at is distinct from old.deleted_at) then
    insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
    select w.user_id, 'watched_changed', 'work_item', new.id, t, me
    from public.watchers w
    where w.work_item_id = new.id and w.user_id is distinct from me and w.user_id is distinct from new.assignee_id
      and app.project_role_for(w.user_id, new.project_id) is not null;
  end if;
  -- reporters and assignees watch automatically
  if tg_op = 'INSERT' then
    insert into public.watchers (work_item_id, user_id)
    select new.id, u from unnest(array[new.reporter_id, new.assignee_id]) u where u is not null
    on conflict do nothing;
  elsif new.assignee_id is not null and new.assignee_id is distinct from old.assignee_id then
    insert into public.watchers (work_item_id, user_id) values (new.id, new.assignee_id) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger work_items_notify after insert or update on public.work_items for each row execute function app.notify_item_change();

create or replace function app.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  it record;
begin
  select wi.id, wi.project_id, wi.number, wi.title, p.key into it
  from public.work_items wi join public.projects p on p.id = wi.project_id where wi.id = new.work_item_id;
  insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
  select w.user_id, 'commented', 'work_item', it.id, it.key || '-' || it.number || ' ' || it.title, new.author_id
  from public.watchers w
  where w.work_item_id = new.work_item_id and w.user_id <> new.author_id
    and app.project_role_for(w.user_id, it.project_id) is not null;
  insert into public.watchers (work_item_id, user_id) values (new.work_item_id, new.author_id) on conflict do nothing;
  return null;
end $$;
create trigger comments_notify after insert on public.comments for each row execute function app.notify_comment();

-- Mentions: the caller must be the author of the comment (or editor of the
-- ticket / doc), and only people who can see the entity get notified.
create or replace function public.notify_mentions(p_entity_type text, p_entity_id uuid, p_user_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  proj uuid;
  sp uuid;
  t text;
  n int := 0;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  if coalesce(array_length(p_user_ids, 1), 0) > 50 then raise exception 'too many mentions' using errcode = '22023'; end if;
  if p_entity_type = 'work_item' then
    select wi.project_id, p.key || '-' || wi.number || ' ' || wi.title into proj, t
    from public.work_items wi join public.projects p on p.id = wi.project_id where wi.id = p_entity_id;
    if proj is null or not app.can_view_project(proj) then raise exception 'not found' using errcode = '42501'; end if;
    insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
    select distinct u, 'mentioned', 'work_item', p_entity_id, t, me from unnest(p_user_ids) u
    where u <> me and app.project_role_for(u, proj) is not null;
    get diagnostics n = row_count;
  elsif p_entity_type = 'doc' then
    select d.space_id, d.title into sp, t from public.docs d where d.id = p_entity_id;
    if sp is null or not app.can_edit_space(sp) then raise exception 'not found' using errcode = '42501'; end if;
    insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
    select distinct u, 'mentioned', 'doc', p_entity_id, t, me from unnest(p_user_ids) u
    where u <> me and app.space_role_for(u, sp) is not null;
    get diagnostics n = row_count;
  else
    raise exception 'unknown entity' using errcode = '22023';
  end if;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window counters in Postgres)
-- ---------------------------------------------------------------------------
create or replace function public.hit_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  ws timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  c int;
begin
  insert into public.rate_limit_hits (key, window_start, count) values (p_key, ws, 1)
  on conflict (key, window_start) do update set count = public.rate_limit_hits.count + 1
  returning count into c;
  if random() < 0.01 then
    delete from public.rate_limit_hits where window_start < now() - interval '1 day';
  end if;
  return c <= p_limit;
end $$;

-- ---------------------------------------------------------------------------
-- Ticket creation with a race-free number
-- ---------------------------------------------------------------------------
create or replace function app.take_ticket_number(p_project uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not app.can_edit_project(p_project) then
    raise exception 'no access to this project' using errcode = '42501';
  end if;
  insert into public.project_counters (project_id, next_number) values (p_project, 2)
  on conflict (project_id) do update set next_number = public.project_counters.next_number + 1
  returning next_number - 1 into n;
  return n;
end $$;

create or replace function public.create_work_item(p jsonb) returns public.work_items
language plpgsql security invoker set search_path = '' as $$
declare
  r public.work_items;
  pid uuid := (p->>'project_id')::uuid;
begin
  insert into public.work_items (project_id, number, type_id, title, description, description_text, status_id, priority,
    assignee_id, reporter_id, parent_id, sprint_id, milestone_id, story_points, start_date, due_date, rank, is_blocked, pr_url)
  values (
    pid, app.take_ticket_number(pid), (p->>'type_id')::uuid, p->>'title', p->'description', p->>'description_text',
    (p->>'status_id')::uuid, coalesce(p->>'priority', 'none')::public.priority,
    nullif(p->>'assignee_id', '')::uuid, app.uid(), nullif(p->>'parent_id', '')::uuid,
    nullif(p->>'sprint_id', '')::uuid, nullif(p->>'milestone_id', '')::uuid,
    nullif(p->>'story_points', '')::int, nullif(p->>'start_date', '')::date, nullif(p->>'due_date', '')::date,
    p->>'rank', coalesce((p->>'is_blocked')::boolean, false), nullif(p->>'pr_url', '')
  ) returning * into r;
  return r;
end $$;

-- Project creation with default types, statuses and a counter, as the caller.
create or replace function public.create_project(p jsonb) returns public.projects
language plpgsql security invoker set search_path = '' as $$
declare
  r public.projects;
  me uuid := app.uid();
begin
  insert into public.projects (key, name, description, icon, color, lead_id, visibility, method, estimate_type, point_scale, sprint_days, created_by)
  values (
    upper(p->>'key'), p->>'name', p->>'description', p->>'icon', p->>'color',
    coalesce(nullif(p->>'lead_id', '')::uuid, me),
    coalesce(p->>'visibility', 'workspace')::public.visibility,
    coalesce(p->>'method', 'scrum')::public.project_method,
    coalesce(p->>'estimate_type', 'points')::public.estimate_type,
    coalesce((select array_agg(x::int) from jsonb_array_elements_text(p->'point_scale') x), '{1,2,3,5,8,13}'),
    coalesce((p->>'sprint_days')::int, 14),
    me
  ) returning * into r;
  insert into public.project_members (project_id, user_id, role) values (r.id, me, 'admin');
  insert into public.project_counters (project_id, next_number) values (r.id, 1);
  insert into public.work_item_types (project_id, name, icon, color, level, position) values
    (r.id, 'Epic', 'zap', '#8b5cf6', 'epic', 0),
    (r.id, 'Story', 'bookmark', '#22c55e', 'standard', 1),
    (r.id, 'Task', 'square-check', '#3b82f6', 'standard', 2),
    (r.id, 'Bug', 'bug', '#ef4444', 'standard', 3),
    (r.id, 'Sub-task', 'git-branch', '#64748b', 'subtask', 4);
  if r.method = 'kanban' then
    insert into public.statuses (project_id, name, category, color, position) values
      (r.id, 'Backlog', 'todo', '#94a3b8', 0),
      (r.id, 'To do', 'todo', '#64748b', 1),
      (r.id, 'In progress', 'in_progress', '#f59e0b', 2),
      (r.id, 'In review', 'in_progress', '#8b5cf6', 3),
      (r.id, 'Done', 'done', '#22c55e', 4);
  else
    insert into public.statuses (project_id, name, category, color, position) values
      (r.id, 'To do', 'todo', '#64748b', 0),
      (r.id, 'In progress', 'in_progress', '#f59e0b', 1),
      (r.id, 'In review', 'in_progress', '#8b5cf6', 2),
      (r.id, 'Done', 'done', '#22c55e', 3);
  end if;
  return r;
end $$;

-- Change a project's key and keep the old key as a redirect.
create or replace function public.change_project_key(p_project uuid, p_key text) returns public.projects
language plpgsql security invoker set search_path = '' as $$
declare old_key text; r public.projects;
begin
  select key into old_key from public.projects where id = p_project;
  if old_key is null then raise exception 'not found' using errcode = '42501'; end if;
  update public.projects set key = upper(p_key) where id = p_project returning * into r;
  if r.id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if old_key <> r.key then
    insert into public.project_key_aliases (key, project_id) values (old_key, p_project)
    on conflict (key) do update set project_id = excluded.project_id;
    delete from public.project_key_aliases where key = r.key;
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- Sprints: snapshot (drives burndown) and completion with roll-over
-- ---------------------------------------------------------------------------
create or replace function public.snapshot_sprint(p_sprint uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare s record;
begin
  select id, project_id, state into s from public.sprints where id = p_sprint;
  if s.id is null or s.state <> 'active' then return; end if;
  insert into public.sprint_snapshots (sprint_id, day, remaining_points, done_points, total_points)
  select p_sprint, (now() at time zone 'utc')::date,
    coalesce(sum(wi.story_points) filter (where st.category <> 'done'), 0),
    coalesce(sum(wi.story_points) filter (where st.category = 'done'), 0),
    coalesce(sum(wi.story_points), 0)
  from public.work_items wi join public.statuses st on st.id = wi.status_id
  where wi.sprint_id = p_sprint and wi.deleted_at is null
  on conflict (sprint_id, day) do update set
    remaining_points = excluded.remaining_points, done_points = excluded.done_points, total_points = excluded.total_points;
end $$;

create or replace function public.start_sprint(p_sprint uuid, p_start timestamptz, p_end timestamptz) returns public.sprints
language plpgsql security invoker set search_path = '' as $$
declare r public.sprints;
begin
  update public.sprints set state = 'active', started_at = now(),
    start_at = coalesce(p_start, start_at, now()), end_at = coalesce(p_end, end_at)
  where id = p_sprint and state = 'planned' returning * into r;
  if r.id is null then raise exception 'sprint not found or not planned' using errcode = '22023'; end if;
  perform public.snapshot_sprint(p_sprint);
  return r;
end $$;

create or replace function public.complete_sprint(p_sprint uuid, p_target uuid) returns public.sprints
language plpgsql security invoker set search_path = '' as $$
declare r public.sprints;
begin
  perform public.snapshot_sprint(p_sprint);
  update public.work_items wi set sprint_id = p_target
  from public.statuses st
  where st.id = wi.status_id and wi.sprint_id = p_sprint and st.category <> 'done' and wi.deleted_at is null;
  update public.sprints set state = 'closed', completed_at = now() where id = p_sprint and state = 'active' returning * into r;
  if r.id is null then raise exception 'sprint not found or not active' using errcode = '22023'; end if;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- Counting happens in Postgres (keeps the API thin)
-- ---------------------------------------------------------------------------
create or replace function public.project_summary(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'total', count(*),
    'todo', count(*) filter (where st.category = 'todo'),
    'in_progress', count(*) filter (where st.category = 'in_progress'),
    'done', count(*) filter (where st.category = 'done'),
    'blocked', count(*) filter (where wi.is_blocked and st.category <> 'done'),
    'overdue', count(*) filter (where wi.due_date < (now() at time zone 'utc')::date and st.category <> 'done'),
    'points_total', coalesce(sum(wi.story_points), 0),
    'points_done', coalesce(sum(wi.story_points) filter (where st.category = 'done'), 0)
  )
  from public.work_items wi join public.statuses st on st.id = wi.status_id
  where wi.project_id = p_project and wi.deleted_at is null
$$;

create or replace view public.milestone_progress with (security_invoker = true) as
  select m.id as milestone_id, m.project_id,
    count(wi.id) filter (where wi.deleted_at is null) as total,
    count(wi.id) filter (where wi.deleted_at is null and st.category = 'done') as done,
    coalesce(sum(wi.story_points) filter (where wi.deleted_at is null), 0) as points_total,
    coalesce(sum(wi.story_points) filter (where wi.deleted_at is null and st.category = 'done'), 0) as points_done
  from public.milestones m
  left join public.work_items wi on wi.milestone_id = m.id
  left join public.statuses st on st.id = wi.status_id
  group by m.id, m.project_id;

create or replace view public.item_rollups with (security_invoker = true) as
  select wi.parent_id as item_id,
    count(*) as children,
    count(*) filter (where st.category = 'done') as children_done
  from public.work_items wi join public.statuses st on st.id = wi.status_id
  where wi.parent_id is not null and wi.deleted_at is null
  group by wi.parent_id;

create or replace function public.quick_search(q text, lim int default 20) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  tsq tsquery;
  res jsonb;
  m text[];
begin
  q := trim(coalesce(q, ''));
  if q = '' then return '[]'::jsonb; end if;
  lim := least(greatest(lim, 1), 50);
  tsq := (select to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' & '))
          from regexp_split_to_table(regexp_replace(q, '[^[:alnum:][:space:]-]', ' ', 'g'), '\s+') w where w <> '');
  m := regexp_match(upper(q), '^([A-Z][A-Z0-9]{1,5})-(\d+)$');
  with hits as (
    (select 'work_item' as type, wi.id, p.key || '-' || wi.number as key, wi.title, p.key as project_key, null::uuid as space_id,
       case when m is not null and p.key = m[1] and wi.number = m[2]::int then 10 else ts_rank(wi.search_vector, tsq) end as score
     from public.work_items wi join public.projects p on p.id = wi.project_id
     where wi.deleted_at is null and p.deleted_at is null
       and ((m is not null and p.key = m[1] and wi.number = m[2]::int) or (tsq is not null and wi.search_vector @@ tsq))
     order by score desc limit lim)
    union all
    (select 'doc', d.id, null, d.title, null, d.space_id, ts_rank(d.search_vector, tsq)
     from public.docs d where d.deleted_at is null and tsq is not null and d.search_vector @@ tsq
     order by 7 desc limit lim)
    union all
    (select 'project', p.id, p.key, p.name, p.key, null, 5
     from public.projects p where p.deleted_at is null and (p.name ilike '%' || q || '%' or p.key = upper(q)) limit 5)
  )
  select coalesce(jsonb_agg(to_jsonb(h) order by h.score desc), '[]') into res from (select * from hits order by score desc limit lim) h;
  return res;
end $$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['workspace_settings','profiles','invites','teams','team_members','projects','project_key_aliases',
    'project_members','project_counters','work_item_types','statuses','sprints','milestones','work_items','custom_fields',
    'custom_field_values','labels','work_item_labels','work_item_links','comments','watchers','sprint_snapshots','saved_views',
    'spaces','space_members','docs','doc_versions','doc_links','attachments','notifications','activity_log','rate_limit_hits',
    'schema_migrations']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Nothing is readable without sign-in; anon gets no table rights at all.
revoke all on public.activity_log, public.rate_limit_hits, public.schema_migrations, public.project_counters from authenticated;
grant select on public.activity_log to authenticated;
revoke execute on function public.hit_rate_limit(text, int, int) from public;
grant execute on function public.hit_rate_limit(text, int, int) to anon, authenticated, service_role;

-- workspace settings
create policy ws_select on public.workspace_settings for select to authenticated using (app.uid() is not null);
create policy ws_update on public.workspace_settings for update to authenticated using (app.is_admin()) with check (app.is_admin());

-- profiles
create policy profiles_select on public.profiles for select to authenticated using (app.can_see_profile(user_id));
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = app.uid() or app.is_admin()) with check (user_id = app.uid() or app.is_admin());

-- invites
create policy invites_all on public.invites for select to authenticated using (app.is_admin());
create policy invites_insert on public.invites for insert to authenticated with check (app.is_admin() and created_by = app.uid());
create policy invites_update on public.invites for update to authenticated using (app.is_admin()) with check (app.is_admin());

-- teams
create policy teams_select on public.teams for select to authenticated using (app.is_member());
create policy teams_insert on public.teams for insert to authenticated with check (app.is_admin());
create policy teams_update on public.teams for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy team_members_select on public.team_members for select to authenticated using (app.is_member() or user_id = app.uid());
create policy team_members_insert on public.team_members for insert to authenticated with check (app.is_admin());
create policy team_members_delete on public.team_members for delete to authenticated using (app.is_admin());

-- projects
create policy projects_select on public.projects for select to authenticated using (app.can_view_project(id));
create policy projects_insert on public.projects for insert to authenticated with check (app.is_member() and created_by = app.uid());
create policy projects_update on public.projects for update to authenticated using (app.is_project_admin(id)) with check (app.is_project_admin(id));
create policy aliases_select on public.project_key_aliases for select to authenticated using (app.can_view_project(project_id));
create policy aliases_write on public.project_key_aliases for all to authenticated using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));

-- project members: the creator can add themselves as admin in create_project
create policy pm_select on public.project_members for select to authenticated using (app.can_view_project(project_id));
create policy pm_insert on public.project_members for insert to authenticated with check (
  app.is_project_admin(project_id)
  or (user_id = app.uid() and role = 'admin'
      and exists (select 1 from public.projects p where p.id = project_id and p.created_by = app.uid())
      and not exists (select 1 from public.project_members x where x.project_id = project_members.project_id))
);
create policy pm_update on public.project_members for update to authenticated using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
create policy pm_delete on public.project_members for delete to authenticated using (app.is_project_admin(project_id));

-- project configuration: types, statuses, custom fields (admins); labels (editors)
create policy types_select on public.work_item_types for select to authenticated using (app.can_view_project(project_id));
create policy types_write on public.work_item_types for all to authenticated using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
create policy statuses_select on public.statuses for select to authenticated using (app.can_view_project(project_id));
create policy statuses_write on public.statuses for all to authenticated using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
create policy fields_select on public.custom_fields for select to authenticated using (app.can_view_project(project_id));
create policy fields_write on public.custom_fields for all to authenticated using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
create policy labels_select on public.labels for select to authenticated using (app.can_view_project(project_id));
create policy labels_write on public.labels for all to authenticated using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));

-- sprints and milestones: members run them
create policy sprints_select on public.sprints for select to authenticated using (app.can_view_project(project_id));
create policy sprints_write on public.sprints for all to authenticated using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));
create policy snapshots_select on public.sprint_snapshots for select to authenticated
  using (app.can_view_project((select s.project_id from public.sprints s where s.id = sprint_id)));
create policy snapshots_write on public.sprint_snapshots for all to authenticated
  using (app.can_edit_project((select s.project_id from public.sprints s where s.id = sprint_id)))
  with check (app.can_edit_project((select s.project_id from public.sprints s where s.id = sprint_id)));
create policy milestones_select on public.milestones for select to authenticated using (app.can_view_project(project_id));
create policy milestones_write on public.milestones for all to authenticated using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));

-- work items
create policy items_select on public.work_items for select to authenticated using (app.can_view_project(project_id));
create policy items_insert on public.work_items for insert to authenticated with check (app.can_edit_project(project_id) and reporter_id = app.uid());
create policy items_update on public.work_items for update to authenticated using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));

create policy cfv_select on public.custom_field_values for select to authenticated using (app.can_view_project(app.item_project(work_item_id)));
create policy cfv_write on public.custom_field_values for all to authenticated
  using (app.can_edit_project(app.item_project(work_item_id))) with check (app.can_edit_project(app.item_project(work_item_id)));
create policy wil_select on public.work_item_labels for select to authenticated using (app.can_view_project(app.item_project(work_item_id)));
create policy wil_write on public.work_item_labels for all to authenticated
  using (app.can_edit_project(app.item_project(work_item_id))) with check (app.can_edit_project(app.item_project(work_item_id)));
create policy links_select on public.work_item_links for select to authenticated
  using (app.can_view_project(app.item_project(from_id)) and app.can_view_project(app.item_project(to_id)));
create policy links_write on public.work_item_links for all to authenticated
  using (app.can_edit_project(app.item_project(from_id)))
  with check (app.can_edit_project(app.item_project(from_id)) and app.can_view_project(app.item_project(to_id)));

-- comments: viewers can comment; authors edit their own; project admins can remove
create policy comments_select on public.comments for select to authenticated using (app.can_view_project(app.item_project(work_item_id)));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = app.uid() and app.can_view_project(app.item_project(work_item_id)));
create policy comments_update on public.comments for update to authenticated
  using (author_id = app.uid() or app.is_project_admin(app.item_project(work_item_id)))
  with check (author_id = app.uid() or app.is_project_admin(app.item_project(work_item_id)));

create policy watchers_select on public.watchers for select to authenticated using (app.can_view_project(app.item_project(work_item_id)));
create policy watchers_insert on public.watchers for insert to authenticated
  with check ((user_id = app.uid() and app.can_view_project(app.item_project(work_item_id))) or app.can_edit_project(app.item_project(work_item_id)));
create policy watchers_delete on public.watchers for delete to authenticated
  using (user_id = app.uid() or app.is_project_admin(app.item_project(work_item_id)));

-- saved views
create policy views_select on public.saved_views for select to authenticated
  using (owner_id = app.uid() or (shared and project_id is not null and app.can_view_project(project_id)));
create policy views_write on public.saved_views for all to authenticated
  using (owner_id = app.uid()) with check (owner_id = app.uid() and (project_id is null or app.can_view_project(project_id)));

-- docs spaces
create policy spaces_select on public.spaces for select to authenticated using (app.can_view_space(id));
create policy spaces_insert on public.spaces for insert to authenticated with check (app.is_member() and created_by = app.uid());
create policy spaces_update on public.spaces for update to authenticated using (app.is_space_admin(id)) with check (app.is_space_admin(id));
create policy sm_select on public.space_members for select to authenticated using (app.can_view_space(space_id));
create policy sm_insert on public.space_members for insert to authenticated with check (
  app.is_space_admin(space_id)
  or (user_id = app.uid() and role = 'admin'
      and exists (select 1 from public.spaces s where s.id = space_id and s.created_by = app.uid())
      and not exists (select 1 from public.space_members x where x.space_id = space_members.space_id))
);
create policy sm_update on public.space_members for update to authenticated using (app.is_space_admin(space_id)) with check (app.is_space_admin(space_id));
create policy sm_delete on public.space_members for delete to authenticated using (app.is_space_admin(space_id));

create policy docs_select on public.docs for select to authenticated using (app.can_view_space(space_id));
create policy docs_insert on public.docs for insert to authenticated with check (app.can_edit_space(space_id) and created_by = app.uid());
create policy docs_update on public.docs for update to authenticated using (app.can_edit_space(space_id)) with check (app.can_edit_space(space_id));
create policy doc_versions_select on public.doc_versions for select to authenticated using (app.can_view_space(app.doc_space(doc_id)));
create policy doc_versions_insert on public.doc_versions for insert to authenticated with check (app.can_edit_space(app.doc_space(doc_id)));
create policy doc_links_select on public.doc_links for select to authenticated
  using (app.can_view_space(app.doc_space(doc_id)) and app.can_view_project(app.item_project(work_item_id)));
create policy doc_links_write on public.doc_links for all to authenticated
  using (app.can_edit_space(app.doc_space(doc_id)) or app.can_edit_project(app.item_project(work_item_id)))
  with check ((app.can_edit_space(app.doc_space(doc_id)) and app.can_view_project(app.item_project(work_item_id)))
           or (app.can_edit_project(app.item_project(work_item_id)) and app.can_view_space(app.doc_space(doc_id))));

-- attachments
create or replace function app.can_view_attachment_parent(p_item uuid, p_doc uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_item is not null then app.can_view_project(app.item_project(p_item))
              else app.can_view_space(app.doc_space(p_doc)) end
$$;
create or replace function app.can_edit_attachment_parent(p_item uuid, p_doc uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_item is not null then app.can_edit_project(app.item_project(p_item))
              else app.can_edit_space(app.doc_space(p_doc)) end
$$;
grant execute on function app.can_view_attachment_parent(uuid, uuid), app.can_edit_attachment_parent(uuid, uuid) to authenticated;

create policy att_select on public.attachments for select to authenticated
  using (app.is_admin() or app.can_view_attachment_parent(work_item_id, doc_id));
create policy att_insert on public.attachments for insert to authenticated
  with check (uploaded_by = app.uid() and app.can_edit_attachment_parent(work_item_id, doc_id));
create policy att_update on public.attachments for update to authenticated
  using (uploaded_by = app.uid() or app.is_admin()
         or (work_item_id is not null and app.is_project_admin(app.item_project(work_item_id)))
         or (doc_id is not null and app.is_space_admin(app.doc_space(doc_id))))
  with check (true);
create policy att_delete on public.attachments for delete to authenticated using (app.is_admin());

-- notifications: own only
create policy notif_select on public.notifications for select to authenticated using (user_id = app.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = app.uid()) with check (user_id = app.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = app.uid());

-- activity log: admins see all; others see entries for projects/spaces they can see
create policy activity_select on public.activity_log for select to authenticated using (
  app.is_admin()
  or (project_id is not null and app.can_view_project(project_id))
  or (space_id is not null and app.can_view_space(space_id))
);

-- ---------------------------------------------------------------------------
-- Storage: one private bucket. Paths: att/<attachment_id>/<file> and pub/<...>.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('workloop', 'workloop', false, 52428800)
on conflict (id) do nothing;

create or replace function app.storage_can_read(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and (
    p_name like 'pub/%'
    or exists (select 1 from public.attachments a
               where (a.file_path = p_name or a.thumb_path = p_name) and a.deleted_at is null
                 and (app.is_admin() or app.can_view_attachment_parent(a.work_item_id, a.doc_id)))
  )
$$;
create or replace function app.storage_can_write(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and (
    (p_name like 'pub/avatars/' || app.uid()::text || '/%')
    or (p_name like 'pub/logo/%' and app.is_admin())
    or exists (select 1 from public.attachments a
               where (a.file_path = p_name or a.thumb_path = p_name) and a.uploaded_by = app.uid()
                 and a.status = 'pending' and app.can_edit_attachment_parent(a.work_item_id, a.doc_id))
  )
$$;
create or replace function app.storage_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and (
    app.is_admin()
    or (p_name like 'pub/avatars/' || app.uid()::text || '/%')
    or exists (select 1 from public.attachments a where (a.file_path = p_name or a.thumb_path = p_name) and a.uploaded_by = app.uid())
  )
$$;
grant execute on function app.storage_can_read(text), app.storage_can_write(text), app.storage_can_delete(text) to authenticated;

create policy wl_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'workloop' and app.storage_can_read(name));
create policy wl_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'workloop' and app.storage_can_write(name));
create policy wl_storage_update on storage.objects for update to authenticated
  using (bucket_id = 'workloop' and app.storage_can_write(name)) with check (bucket_id = 'workloop' and app.storage_can_write(name));
create policy wl_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'workloop' and app.storage_can_delete(name));

-- ---------------------------------------------------------------------------
-- Realtime: live-doc channels "doc:<id>", joined only with a doc token made
-- by our API for that page; access is re-checked on every authorization.
-- ---------------------------------------------------------------------------
create or replace function app.doc_token_ok(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  c jsonb := app.claims();
  d uuid;
  u uuid;
begin
  if c->>'wl_kind' is distinct from 'doc' then return false; end if;
  if p_topic is distinct from 'doc:' || (c->>'wl_doc') then return false; end if;
  begin
    d := (c->>'wl_doc')::uuid;
    u := (c->>'sub')::uuid;
  exception when others then return false;
  end;
  return coalesce(app.space_role_for(u, (select space_id from public.docs where id = d and deleted_at is null)) in ('admin', 'member'), false);
end $$;
grant execute on function app.doc_token_ok(text) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute $p$create policy wl_doc_read on realtime.messages for select to authenticated using (app.doc_token_ok(realtime.topic()))$p$;
    execute $p$create policy wl_doc_write on realtime.messages for insert to authenticated with check (app.doc_token_ok(realtime.topic()))$p$;
  end if;
end $$;

insert into public.workspace_settings (id) values (1) on conflict do nothing;
insert into public.schema_migrations (version) values ('20261222000001'), ('20261222000002') on conflict do nothing;
