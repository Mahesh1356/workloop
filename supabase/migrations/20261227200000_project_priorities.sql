-- Each project has its own priorities: name, colour, icon and order, managed in project
-- settings. A new project starts with the standard five (Urgent, High, Medium, Low, No priority).
--
-- Every priority also "counts as" one of the five standard levels (`level`). Tickets keep
-- their `priority` column holding that level, kept in step by a trigger, so everything that
-- sorts, filters or groups across projects (My work, dashboards, analytics, emails, the AI
-- connection, the phone app) keeps working unchanged. `priority_id` says which of the
-- project's own priorities the ticket has.
--
-- Writing either column works:
--   * set `priority_id`  -> `priority` becomes that priority's level
--   * set `priority`     -> `priority_id` becomes the project's first priority on that level
-- A ticket moved to another project gets the new project's priority on the same level.

create table if not exists public.project_priorities (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  color text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null default 'signal-medium' check (icon ~ '^[a-z0-9-]{1,40}$'),
  -- Fixed after creation, so tickets' stored level stays true (change it by making a new one).
  level public.priority not null,
  position int not null default 0,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists project_priorities_name_key on public.project_priorities (project_id, lower(name));
create index if not exists project_priorities_project_idx on public.project_priorities (project_id, position);

drop trigger if exists project_priorities_version on public.project_priorities;
create trigger project_priorities_version before update on public.project_priorities
  for each row execute function app.touch_version();

create or replace function app.priority_level_fixed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.level is distinct from old.level then
    raise exception 'A priority''s level can''t change. Add a new priority instead.' using errcode = '22023';
  end if;
  if new.project_id is distinct from old.project_id then
    raise exception 'A priority stays in its project' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists project_priorities_fixed on public.project_priorities;
create trigger project_priorities_fixed before update on public.project_priorities
  for each row execute function app.priority_level_fixed();

alter table public.project_priorities enable row level security;
alter table public.project_priorities force row level security;
revoke all on public.project_priorities from anon;
drop policy if exists project_priorities_select on public.project_priorities;
create policy project_priorities_select on public.project_priorities for select to authenticated
  using (app.can_view_project(project_id));
drop policy if exists project_priorities_write on public.project_priorities;
create policy project_priorities_write on public.project_priorities for all to authenticated
  using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
grant select, insert, update, delete on public.project_priorities to authenticated;

drop trigger if exists project_priorities_perm on public.project_priorities;
create trigger project_priorities_perm before insert or update or delete on public.project_priorities for each row
  execute function app.perm_project_table('project.settings', 'changing priorities');

-- ---------------------------------------------------------------------------
-- The standard five, for new projects and for every project that exists now.
-- ---------------------------------------------------------------------------
create or replace function app.seed_project_priorities(p_project uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.project_priorities (project_id, name, color, icon, level, position)
  select p_project, d.name, d.color, d.icon, d.level::public.priority, d.pos
  from (values
    ('Urgent', '#ef4444', 'octagon-alert', 'urgent', 0),
    ('High', '#f97316', 'signal-high', 'high', 1),
    ('Medium', '#eab308', 'signal-medium', 'medium', 2),
    ('Low', '#64748b', 'signal-low', 'low', 3),
    ('No priority', '#94a3b8', 'minus', 'none', 4)
  ) as d(name, color, icon, level, pos)
  where not exists (select 1 from public.project_priorities pp where pp.project_id = p_project)
$$;
revoke execute on function app.seed_project_priorities(uuid) from public, anon, authenticated;

-- Runs when the save that created the project finishes, so the creator is already the
-- project's admin. Tickets made in the same save get their priority too.
create or replace function app.project_seed_priorities() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.projects where id = new.id) then return null; end if;
  perform app.seed_project_priorities(new.id);
  update public.work_items wi set priority_id = pp.id
  from public.project_priorities pp
  where wi.project_id = new.id and wi.priority_id is null and pp.project_id = new.id and pp.level = wi.priority;
  return null;
end $$;
drop trigger if exists projects_seed_priorities on public.projects;
create constraint trigger projects_seed_priorities after insert on public.projects
  deferrable initially deferred
  for each row execute function app.project_seed_priorities();

do $$
declare r record;
begin
  for r in select id from public.projects loop
    perform app.seed_project_priorities(r.id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Tickets point at a project priority.
-- ---------------------------------------------------------------------------
alter table public.work_items add column if not exists priority_id uuid
  references public.project_priorities(id) on delete set null;
create index if not exists work_items_priority_id_idx on public.work_items (priority_id);

create or replace function app.sync_item_priority() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lvl public.priority;
begin
  if new.priority_id is not null
     and (tg_op = 'INSERT' or new.priority_id is distinct from old.priority_id) then
    select level into lvl from public.project_priorities where id = new.priority_id and project_id = new.project_id;
    if lvl is null then
      raise exception 'priority belongs to another project' using errcode = '23514';
    end if;
    new.priority := lvl;
  elsif tg_op = 'INSERT' or new.priority_id is null
     or new.priority is distinct from old.priority or new.project_id is distinct from old.project_id then
    new.priority_id := (select pp.id from public.project_priorities pp
                        where pp.project_id = new.project_id and pp.level = new.priority
                        order by pp.position, pp.created_at limit 1);
  end if;
  return new;
end $$;
drop trigger if exists work_items_priority on public.work_items;
create trigger work_items_priority before insert or update of priority, priority_id, project_id on public.work_items
  for each row execute function app.sync_item_priority();

-- Existing tickets: point at their project's priority on the same level. Written as a
-- trusted job so no activity, notifications or "updated" times change.
do $$
begin
  alter table public.work_items disable trigger user;
  update public.work_items wi set priority_id = pp.id
  from public.project_priorities pp
  where pp.project_id = wi.project_id and pp.level = wi.priority and wi.priority_id is null;
  alter table public.work_items enable trigger user;
end $$;

-- ---------------------------------------------------------------------------
-- Delete a priority, moving its tickets to another one of the same project.
-- ---------------------------------------------------------------------------
create or replace function public.delete_priority(p_priority uuid, p_target uuid default null) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  pid uuid;
  n int := 0;
begin
  select project_id into pid from public.project_priorities where id = p_priority;
  if pid is null then raise exception 'priority not found' using errcode = '22023'; end if;
  if not app.is_project_admin(pid) then raise exception 'only project admins can change priorities' using errcode = '42501'; end if;
  if (select count(*) from public.project_priorities where project_id = pid) <= 1 then
    raise exception 'A project needs at least one priority' using errcode = '22023';
  end if;
  if exists (select 1 from public.work_items where priority_id = p_priority) then
    if p_target is null then
      raise exception 'Tickets have this priority. Choose a priority to move them to.' using errcode = '22023';
    end if;
    if p_target = p_priority or not exists (select 1 from public.project_priorities where id = p_target and project_id = pid) then
      raise exception 'Choose another priority in the same project' using errcode = '22023';
    end if;
    update public.work_items set priority_id = p_target where priority_id = p_priority;
    get diagnostics n = row_count;
  end if;
  delete from public.project_priorities where id = p_priority;
  return n;
end $$;
grant execute on function public.delete_priority(uuid, uuid) to authenticated;
revoke execute on function public.delete_priority(uuid, uuid) from public, anon;

-- Reorder now also knows priorities.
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
  elsif p_kind = 'priorities' then
    update public.project_priorities s set position = o.idx::int - 1 from unnest(p_ids) with ordinality o(id, idx)
    where s.id = o.id and s.project_id = p_project and s.position is distinct from o.idx::int - 1;
  else
    raise exception 'unknown kind' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- Copy labels from another project you can see (skips names this project already has).
create or replace function public.copy_project_labels(p_project uuid, p_from uuid) returns int
language plpgsql security invoker set search_path = '' as $$
declare n int := 0;
begin
  if p_project = p_from then raise exception 'Choose another project' using errcode = '22023'; end if;
  if not app.can_edit_project(p_project) then raise exception 'you can''t change labels in this project' using errcode = '42501'; end if;
  if not app.can_view_project(p_from) then raise exception 'project not found' using errcode = '22023'; end if;
  insert into public.labels (project_id, name, color)
  select p_project, l.name, l.color from public.labels l
  where l.project_id = p_from
    and not exists (select 1 from public.labels x where x.project_id = p_project and lower(x.name) = lower(l.name));
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.copy_project_labels(uuid, uuid) to authenticated;
revoke execute on function public.copy_project_labels(uuid, uuid) from public, anon;

-- Creating a ticket accepts priority_id as well as the level.
create or replace function public.create_work_item(p jsonb) returns public.work_items
language plpgsql security invoker set search_path = '' as $$
declare
  r public.work_items;
  pid uuid := (p->>'project_id')::uuid;
begin
  insert into public.work_items (project_id, number, type_id, title, description, description_text, status_id, priority, priority_id,
    assignee_id, reporter_id, parent_id, sprint_id, milestone_id, story_points, estimate_hours, start_date, due_date, rank, is_blocked, pr_url)
  values (
    pid, app.take_ticket_number(pid), (p->>'type_id')::uuid, p->>'title', p->'description', p->>'description_text',
    (p->>'status_id')::uuid, coalesce(p->>'priority', 'none')::public.priority, nullif(p->>'priority_id', '')::uuid,
    nullif(p->>'assignee_id', '')::uuid, app.uid(), nullif(p->>'parent_id', '')::uuid,
    nullif(p->>'sprint_id', '')::uuid, nullif(p->>'milestone_id', '')::uuid,
    nullif(p->>'story_points', '')::int, nullif(p->>'estimate_hours', '')::numeric, nullif(p->>'start_date', '')::date, nullif(p->>'due_date', '')::date,
    p->>'rank', coalesce((p->>'is_blocked')::boolean, false), nullif(p->>'pr_url', '')
  ) returning * into r;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- Readers: the views and the board card carry priority_id; project detail and the board's
-- shared lookups list the project's priorities.
-- ---------------------------------------------------------------------------
create or replace view public.planning_cards with (security_invoker = true) as
  select wi.id, wi.project_id, wi.number, wi.title, wi.status_id, st.category, wi.priority, wi.assignee_id,
    wi.story_points, wi.type_id, t.level as type_level,
    coalesce((select array_agg(l.label_id order by l.label_id) from public.work_item_labels l where l.work_item_id = wi.id),
             '{}'::uuid[]) as label_ids,
    wi.start_date, wi.due_date, wi.is_blocked, wi.rank, wi.parent_id, wi.version, wi.sprint_id, wi.milestone_id,
    wi.completed_at, wi.updated_at,
    coalesce(rc.children, 0)::int as children, coalesce(rc.children_done, 0)::int as children_done,
    wi.form_id,
    par.key as parent_key, par.title as parent_title,
    wi.priority_id
  from public.work_items wi
  join public.statuses st on st.id = wi.status_id
  join public.work_item_types t on t.id = wi.type_id
  left join lateral (
    select count(*) as children, count(*) filter (where cs.category = 'done') as children_done
    from public.work_items c join public.statuses cs on cs.id = c.status_id
    where c.parent_id = wi.id and c.deleted_at is null
  ) rc on true
  left join lateral (
    select pp.key || '-' || pw.number as key, pw.title
    from public.work_items pw join public.projects pp on pp.id = pw.project_id
    where pw.id = wi.parent_id and pw.deleted_at is null
  ) par on true
  where wi.deleted_at is null;

create or replace function public.planning_card_json(c public.planning_cards, p_key text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'number', c.number, 'key', p_key || '-' || c.number, 'title', c.title, 'status_id', c.status_id,
    'category', c.category, 'priority', c.priority, 'priority_id', c.priority_id, 'assignee_id', c.assignee_id, 'story_points', c.story_points,
    'type_id', c.type_id, 'labels', to_jsonb(c.label_ids), 'start_date', c.start_date, 'due_date', c.due_date,
    'is_blocked', c.is_blocked, 'rank', c.rank, 'parent_id', c.parent_id, 'version', c.version, 'sprint_id', c.sprint_id,
    'milestone_id', c.milestone_id, 'completed_at', c.completed_at, 'children', c.children, 'children_done', c.children_done,
    'form_id', c.form_id,
    'parent', case when c.parent_key is not null then jsonb_build_object('id', c.parent_id, 'key', c.parent_key, 'title', c.parent_title) end
  )
$$;

create or replace view public.work_item_list with (security_invoker = true) as
  select wi.id, wi.project_id, p.key as project_key, p.name as project_name, p.color as project_color, p.icon as project_icon,
    (p.archived_at is null and p.deleted_at is null) as project_active,
    wi.number, p.key || '-' || wi.number as key, wi.title, wi.type_id, wi.status_id,
    st.category as status_category, st.position as status_position,
    wi.priority, wi.assignee_id, wi.reporter_id, wi.parent_id, wi.sprint_id, sp.state as sprint_state, wi.milestone_id,
    wi.story_points, wi.start_date, wi.due_date, wi.rank, wi.is_blocked, wi.pr_url, wi.completed_at,
    wi.version, wi.created_at, wi.updated_at, wi.deleted_at, wi.search_vector,
    coalesce((select array_agg(l.label_id order by l.created_at) from public.work_item_labels l where l.work_item_id = wi.id), '{}'::uuid[]) as label_ids,
    (select count(*) from public.work_items c where c.parent_id = wi.id and c.deleted_at is null)::int as children,
    (select count(*) from public.work_items c join public.statuses cs on cs.id = c.status_id
      where c.parent_id = wi.id and c.deleted_at is null and cs.category = 'done')::int as children_done,
    wi.estimate_hours,
    wi.form_id,
    wi.priority_id
  from public.work_items wi
  join public.projects p on p.id = wi.project_id
  join public.statuses st on st.id = wi.status_id
  left join public.sprints sp on sp.id = wi.sprint_id;

create or replace function public.planning_meta(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'statuses', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'category', s.category,
        'color', s.color, 'position', s.position, 'wip_limit', s.wip_limit) order by s.position, s.created_at)
      from public.statuses s where s.project_id = p_project), '[]'::jsonb),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'icon', t.icon, 'color', t.color,
        'level', t.level, 'hidden', t.hidden) order by t.position, t.created_at)
      from public.work_item_types t where t.project_id = p_project), '[]'::jsonb),
    'labels', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'color', l.color) order by lower(l.name))
      from public.labels l where l.project_id = p_project), '[]'::jsonb),
    'priorities', coalesce((select jsonb_agg(jsonb_build_object('id', pp.id, 'name', pp.name, 'color', pp.color, 'icon', pp.icon,
        'level', pp.level, 'position', pp.position) order by pp.position, pp.created_at)
      from public.project_priorities pp where pp.project_id = p_project), '[]'::jsonb)
  )
$$;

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
    'priorities', (select coalesce(jsonb_agg(to_jsonb(pp) order by pp.position, pp.created_at), '[]'::jsonb)
                   from public.project_priorities pp where pp.project_id = p.id),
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

insert into public.schema_migrations (version) values ('20261227200000') on conflict do nothing;
