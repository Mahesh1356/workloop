-- Projects area: one-call project payload, list stats, overview, activity feed,
-- safe deletes for statuses/types (move tickets first), reorder, last-admin guard.
-- All read functions are security invoker, so RLS applies to every row they touch.

-- ---------------------------------------------------------------------------
-- Fix: create_project as security invoker could not work: INSERT ... RETURNING
-- must pass the SELECT policy before the creator is a member (and a private
-- project is invisible until then), and authenticated has no rights on
-- project_counters. It now runs as definer and checks access itself.
-- The counter row is created on the first ticket by app.take_ticket_number.
-- ---------------------------------------------------------------------------
create or replace function public.create_project(p jsonb) returns public.projects
language plpgsql security definer set search_path = '' as $$
declare
  r public.projects;
  me uuid := app.uid();
  lead uuid := coalesce(nullif(p->>'lead_id', '')::uuid, me);
begin
  if me is null or not app.is_member() then
    raise exception 'only workspace members can create projects' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where user_id = lead and deactivated_at is null) then
    raise exception 'The chosen lead is not an active person in this workspace' using errcode = '22023';
  end if;
  insert into public.projects (key, name, description, icon, color, lead_id, visibility, method, estimate_type, point_scale, sprint_days, created_by)
  values (
    upper(p->>'key'), p->>'name', nullif(p->>'description', ''), p->>'icon', p->>'color', lead,
    coalesce(p->>'visibility', 'workspace')::public.visibility,
    coalesce(p->>'method', 'scrum')::public.project_method,
    coalesce(p->>'estimate_type', 'points')::public.estimate_type,
    coalesce((select array_agg(x::int) from jsonb_array_elements_text(p->'point_scale') x), '{1,2,3,5,8,13}'),
    coalesce((p->>'sprint_days')::int, 14),
    me
  ) returning * into r;
  insert into public.project_members (project_id, user_id, role) values (r.id, me, 'admin');
  if lead <> me then
    insert into public.project_members (project_id, user_id, role) values (r.id, lead, 'admin') on conflict do nothing;
  end if;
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
revoke execute on function public.create_project(jsonb) from public, anon;
grant execute on function public.create_project(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Resolve a key (or an old key kept as an alias) to a project the caller can see.
-- ---------------------------------------------------------------------------
create or replace function public.project_ref(p_key text)
returns table (id uuid, key text, my_role public.project_role, archived_at timestamptz, deleted_at timestamptz, version int, via_alias boolean)
language plpgsql stable security invoker set search_path = '' as $$
declare
  pid uuid;
  alias boolean := false;
begin
  select p.id into pid from public.projects p where p.key = upper(p_key);
  if pid is null then
    select a.project_id into pid from public.project_key_aliases a where a.key = upper(p_key);
    alias := pid is not null;
  end if;
  if pid is null then return; end if;
  return query
    select p.id, p.key, app.project_role(p.id), p.archived_at, p.deleted_at, p.version, alias
    from public.projects p
    where p.id = pid and (p.deleted_at is null or app.is_project_admin(p.id)); -- trash: admins only
end $$;

-- ---------------------------------------------------------------------------
-- Everything a project screen needs, in one round trip.
-- ---------------------------------------------------------------------------
create or replace function public.project_detail(p_key text) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  ref record;
  res jsonb;
begin
  select * into ref from public.project_ref(p_key);
  if ref.id is null then return null; end if;
  select jsonb_build_object(
    'project', to_jsonb(p),
    'my_role', ref.my_role,
    'via_alias', ref.via_alias,
    'lead', (select jsonb_build_object('user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path)
             from public.profiles pr where pr.user_id = p.lead_id),
    'statuses', (select coalesce(jsonb_agg(to_jsonb(s) order by s.position, s.created_at), '[]'::jsonb)
                 from public.statuses s where s.project_id = p.id),
    'types', (select coalesce(jsonb_agg(to_jsonb(t) order by t.position, t.created_at), '[]'::jsonb)
              from public.work_item_types t where t.project_id = p.id),
    'labels', (select coalesce(jsonb_agg(to_jsonb(l) order by lower(l.name)), '[]'::jsonb)
               from public.labels l where l.project_id = p.id),
    'fields', (select coalesce(jsonb_agg(to_jsonb(f) order by f.position, f.created_at), '[]'::jsonb)
               from public.custom_fields f where f.project_id = p.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', m.id, 'role', m.role, 'version', m.version, 'created_at', m.created_at,
                  'user_id', m.user_id, 'team_id', m.team_id,
                  'user', case when m.user_id is null then null else jsonb_build_object(
                     'user_id', m.user_id, 'display_name', coalesce(pr.display_name, 'Unknown person'), 'email', pr.email,
                     'avatar_path', pr.avatar_path, 'workspace_role', pr.workspace_role, 'deactivated', pr.deactivated_at is not null) end,
                  'team', case when m.team_id is null then null else jsonb_build_object(
                     'id', m.team_id, 'name', coalesce(t.name, 'Team'),
                     'member_count', (select count(*) from public.team_members tm where tm.team_id = m.team_id)) end
                ) order by app.role_rank(m.role) desc, coalesce(pr.display_name, t.name)), '[]'::jsonb)
                from public.project_members m
                left join public.profiles pr on pr.user_id = m.user_id
                left join public.teams t on t.id = m.team_id
                where m.project_id = p.id)
  ) into res
  from public.projects p where p.id = ref.id;
  return res;
end $$;

-- ---------------------------------------------------------------------------
-- Project list with counts (for the Projects page). Trashed projects are
-- listed only for their admins, so they can restore them.
-- ---------------------------------------------------------------------------
create or replace function app.project_counts(p_project uuid)
returns table (open_count bigint, done_count bigint, total_count bigint, member_count bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from public.work_items wi join public.statuses st on st.id = wi.status_id
      where wi.project_id = p_project and wi.deleted_at is null and st.category <> 'done'),
    (select count(*) from public.work_items wi join public.statuses st on st.id = wi.status_id
      where wi.project_id = p_project and wi.deleted_at is null and st.category = 'done'),
    (select count(*) from public.work_items wi where wi.project_id = p_project and wi.deleted_at is null),
    (select count(*) from public.project_members pm where pm.project_id = p_project)
  where app.can_view_project(p_project)
$$;
revoke execute on function app.project_counts(uuid) from public, anon;
grant execute on function app.project_counts(uuid) to authenticated;

create or replace function public.projects_overview()
returns table (
  id uuid, key text, name text, icon text, color text, visibility public.visibility, method public.project_method,
  description text, lead_id uuid, lead_name text, lead_avatar text, archived_at timestamptz, deleted_at timestamptz,
  version int, created_at timestamptz, updated_at timestamptz, my_role public.project_role,
  open_count bigint, done_count bigint, total_count bigint, member_count bigint
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.key, p.name, p.icon, p.color, p.visibility, p.method, p.description, p.lead_id,
         pr.display_name, pr.avatar_path, p.archived_at, p.deleted_at, p.version, p.created_at, p.updated_at,
         app.project_role(p.id), c.open_count, c.done_count, c.total_count, c.member_count
  from public.projects p
  left join public.profiles pr on pr.user_id = p.lead_id
  left join lateral app.project_counts(p.id) c on true
  where p.deleted_at is null or app.is_project_admin(p.id)
  order by p.name
$$;

-- ---------------------------------------------------------------------------
-- Overview: summary + status breakdown + active sprint + milestones + workload.
-- ---------------------------------------------------------------------------
create or replace function public.project_overview(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'summary', public.project_summary(p_project),
    'by_status', (
      select coalesce(jsonb_agg(jsonb_build_object('status_id', s.id, 'name', s.name, 'category', s.category,
               'color', s.color, 'count', coalesce(c.n, 0)) order by s.position, s.created_at), '[]'::jsonb)
      from public.statuses s
      left join (select wi.status_id, count(*) n from public.work_items wi
                 where wi.project_id = p_project and wi.deleted_at is null group by wi.status_id) c on c.status_id = s.id
      where s.project_id = p_project),
    'active_sprint', (
      select jsonb_build_object('id', sp.id, 'name', sp.name, 'goal', sp.goal, 'start_at', sp.start_at, 'end_at', sp.end_at,
               'started_at', sp.started_at, 'capacity_points', sp.capacity_points,
               'snapshot', (select jsonb_build_object('day', ss.day, 'remaining_points', ss.remaining_points,
                              'done_points', ss.done_points, 'total_points', ss.total_points)
                            from public.sprint_snapshots ss where ss.sprint_id = sp.id order by ss.day desc limit 1),
               'live', (select jsonb_build_object('total', count(*), 'done', count(*) filter (where st.category = 'done'),
                          'points_total', coalesce(sum(wi.story_points), 0),
                          'points_done', coalesce(sum(wi.story_points) filter (where st.category = 'done'), 0))
                        from public.work_items wi join public.statuses st on st.id = wi.status_id
                        where wi.sprint_id = sp.id and wi.deleted_at is null))
      from public.sprints sp where sp.project_id = p_project and sp.state = 'active' limit 1),
    'milestones', (
      select coalesce(jsonb_agg(x order by x.ord, x.target_date nulls last, x.name), '[]'::jsonb) from (
        select m.id, m.name, m.target_date, m.state, case m.state when 'open' then 0 else 1 end as ord,
               coalesce(mp.total, 0) as total, coalesce(mp.done, 0) as done,
               coalesce(mp.points_total, 0) as points_total, coalesce(mp.points_done, 0) as points_done
        from public.milestones m left join public.milestone_progress mp on mp.milestone_id = m.id
        where m.project_id = p_project and m.deleted_at is null and m.state <> 'cancelled'
        order by case m.state when 'open' then 0 else 1 end, m.target_date nulls last
        limit 8) x),
    'workload', (
      select coalesce(jsonb_agg(jsonb_build_object('assignee_id', w.assignee_id, 'display_name', pr.display_name,
               'avatar_path', pr.avatar_path, 'todo', w.todo, 'in_progress', w.in_progress, 'done', w.done,
               'open_points', w.open_points) order by (w.todo + w.in_progress) desc, pr.display_name nulls last), '[]'::jsonb)
      from (select wi.assignee_id,
              count(*) filter (where st.category = 'todo') as todo,
              count(*) filter (where st.category = 'in_progress') as in_progress,
              count(*) filter (where st.category = 'done') as done,
              coalesce(sum(wi.story_points) filter (where st.category <> 'done'), 0) as open_points
            from public.work_items wi join public.statuses st on st.id = wi.status_id
            where wi.project_id = p_project and wi.deleted_at is null
            group by wi.assignee_id) w
      left join public.profiles pr on pr.user_id = w.assignee_id)
  )
$$;

-- ---------------------------------------------------------------------------
-- Activity feed (newest first, keyset paginated on created_at + id).
-- ---------------------------------------------------------------------------
create or replace function public.project_activity(p_project uuid, p_before_at timestamptz default null,
  p_before_id uuid default null, p_limit int default 30) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) from (
    select a.id, a.action, a.entity_type, a.entity_id, a.work_item_id, a.summary, a.before, a.after, a.created_at,
           a.actor_id, pr.display_name as actor_name, pr.avatar_path as actor_avatar,
           wi.number as item_number, wi.title as item_title
    from public.activity_log a
    left join public.profiles pr on pr.user_id = a.actor_id
    left join public.work_items wi on wi.id = a.work_item_id
    where a.project_id = p_project
      and (p_before_at is null or (a.created_at, a.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by a.created_at desc, a.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100)
  ) x
$$;

-- ---------------------------------------------------------------------------
-- Delete a status / type, moving its tickets (trashed ones too) in one transaction.
-- Invoker: RLS decides who may (project admins).
-- ---------------------------------------------------------------------------
create or replace function public.delete_status(p_status uuid, p_target uuid default null) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  pid uuid;
  n int := 0;
begin
  select project_id into pid from public.statuses where id = p_status;
  if pid is null then raise exception 'status not found' using errcode = '22023'; end if;
  if not app.is_project_admin(pid) then raise exception 'only project admins can change the workflow' using errcode = '42501'; end if;
  if (select count(*) from public.statuses where project_id = pid) <= 1 then
    raise exception 'A project needs at least one status' using errcode = '22023';
  end if;
  if exists (select 1 from public.work_items where status_id = p_status) then
    if p_target is null then
      raise exception 'This status has tickets. Choose a status to move them to.' using errcode = '22023';
    end if;
    if p_target = p_status or not exists (select 1 from public.statuses where id = p_target and project_id = pid) then
      raise exception 'Choose another status in the same project' using errcode = '22023';
    end if;
    update public.work_items set status_id = p_target where status_id = p_status;
    get diagnostics n = row_count;
  end if;
  delete from public.statuses where id = p_status;
  return n;
end $$;

create or replace function public.delete_item_type(p_type uuid, p_target uuid default null) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  pid uuid;
  n int := 0;
begin
  select project_id into pid from public.work_item_types where id = p_type;
  if pid is null then raise exception 'type not found' using errcode = '22023'; end if;
  if not app.is_project_admin(pid) then raise exception 'only project admins can change types' using errcode = '42501'; end if;
  if (select count(*) from public.work_item_types where project_id = pid) <= 1 then
    raise exception 'A project needs at least one type' using errcode = '22023';
  end if;
  if exists (select 1 from public.work_items where type_id = p_type) then
    if p_target is null then
      raise exception 'This type is used by tickets. Choose a type to change them to, or hide it instead.' using errcode = '22023';
    end if;
    if p_target = p_type or not exists (select 1 from public.work_item_types where id = p_target and project_id = pid) then
      raise exception 'Choose another type in the same project' using errcode = '22023';
    end if;
    update public.work_items set type_id = p_target where type_id = p_type;
    get diagnostics n = row_count;
  end if;
  delete from public.work_item_types where id = p_type;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Reorder statuses / types / custom fields: position = index in p_ids.
-- ---------------------------------------------------------------------------
create or replace function public.reorder_project_config(p_kind text, p_project uuid, p_ids uuid[]) returns int
language plpgsql security invoker set search_path = '' as $$
declare n int := 0;
begin
  if not app.is_project_admin(p_project) then raise exception 'only project admins can reorder' using errcode = '42501'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 200 then raise exception 'too many rows' using errcode = '22023'; end if;
  if p_kind = 'statuses' then
    update public.statuses s set position = o.idx::int - 1 from unnest(p_ids) with ordinality o(id, idx)
    where s.id = o.id and s.project_id = p_project and s.position is distinct from o.idx::int - 1;
  elsif p_kind = 'types' then
    update public.work_item_types s set position = o.idx::int - 1 from unnest(p_ids) with ordinality o(id, idx)
    where s.id = o.id and s.project_id = p_project and s.position is distinct from o.idx::int - 1;
  elsif p_kind = 'fields' then
    update public.custom_fields s set position = o.idx::int - 1 from unnest(p_ids) with ordinality o(id, idx)
    where s.id = o.id and s.project_id = p_project and s.position is distinct from o.idx::int - 1;
  else
    raise exception 'unknown kind' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- A project always keeps at least one admin row (person or team).
-- Skipped for trusted server jobs and cascades (project already gone).
-- ---------------------------------------------------------------------------
create or replace function app.guard_last_project_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.uid() is null then return coalesce(new, old); end if;
  if old.role <> 'admin' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.role = 'admin' then return new; end if;
  if not exists (select 1 from public.projects where id = old.project_id) then return coalesce(new, old); end if;
  if not exists (select 1 from public.project_members
                 where project_id = old.project_id and role = 'admin' and id <> old.id) then
    raise exception 'A project needs at least one admin. Make someone else an admin first.' using errcode = '22023';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists project_members_last_admin on public.project_members;
create trigger project_members_last_admin before update or delete on public.project_members
  for each row execute function app.guard_last_project_admin();

grant execute on function public.project_ref(text), public.project_detail(text), public.projects_overview(),
  public.project_overview(uuid), public.project_activity(uuid, timestamptz, uuid, int),
  public.delete_status(uuid, uuid), public.delete_item_type(uuid, uuid),
  public.reorder_project_config(text, uuid, uuid[]) to authenticated;
revoke execute on function public.project_ref(text), public.project_detail(text), public.projects_overview(),
  public.project_overview(uuid), public.project_activity(uuid, timestamptz, uuid, int),
  public.delete_status(uuid, uuid), public.delete_item_type(uuid, uuid),
  public.reorder_project_config(text, uuid, uuid[]) from public, anon;

insert into public.schema_migrations (version) values ('20261222020000') on conflict do nothing;
