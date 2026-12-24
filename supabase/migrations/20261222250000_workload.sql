-- Workload: an hours estimate on tickets, capacity per person per sprint, and time off.

-- 1. Hours estimate (story points stay as they are).
alter table public.work_items add column if not exists estimate_hours numeric(7,2)
  check (estimate_hours is null or (estimate_hours >= 0 and estimate_hours <= 10000));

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
    wi.estimate_hours
  from public.work_items wi
  join public.projects p on p.id = wi.project_id
  join public.statuses st on st.id = wi.status_id
  left join public.sprints sp on sp.id = wi.sprint_id;

grant select on public.work_item_list to authenticated;

-- 2. Capacity: how much one person can take on in one sprint of one project.
-- A row with no sprint is that person's usual capacity for every sprint (or every week,
-- in projects without sprints); a row for a sprint overrides it for that sprint.
create table if not exists public.capacity (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  sprint_id uuid references public.sprints(id) on delete cascade,
  points numeric(7,1) check (points is null or (points >= 0 and points <= 100000)),
  hours numeric(7,1) check (hours is null or (hours >= 0 and hours <= 100000)),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists capacity_default_key on public.capacity (project_id, user_id) where sprint_id is null;
create unique index if not exists capacity_sprint_key on public.capacity (sprint_id, user_id) where sprint_id is not null;
create trigger capacity_version before update on public.capacity for each row execute function app.touch_version();

-- The sprint has to belong to the same project.
create or replace function app.check_capacity_sprint() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sprint_id is not null and not exists (select 1 from public.sprints s where s.id = new.sprint_id and s.project_id = new.project_id) then
    raise exception 'That sprint is in another project' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger capacity_sprint before insert or update on public.capacity for each row execute function app.check_capacity_sprint();

alter table public.capacity enable row level security;
create policy capacity_select on public.capacity for select to authenticated using (app.can_view_project(project_id));
create policy capacity_write on public.capacity for all to authenticated
  using (app.project_can(project_id, 'sprints.manage') or app.project_can(project_id, 'project.members'))
  with check (app.project_can(project_id, 'sprints.manage') or app.project_can(project_id, 'project.members'));
grant select, insert, update, delete on public.capacity to authenticated;

-- 3. Time off: days someone isn't working (leave, holidays, sick days). Workspace-wide.
create table if not exists public.time_off (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (ends_on - starts_on <= 366)
);
create index if not exists time_off_user on public.time_off (user_id, starts_on);

alter table public.time_off enable row level security;
-- Workspace members see everyone's time off (guests only their own).
create policy time_off_select on public.time_off for select to authenticated using (user_id = auth.uid() or app.is_member());
-- People add their own; those who manage people can add it for anyone.
create policy time_off_write on public.time_off for all to authenticated
  using (user_id = auth.uid() or app.ws_can('people.manage'))
  with check (user_id = auth.uid() or app.ws_can('people.manage'));
grant select, insert, update, delete on public.time_off to authenticated;

-- New tickets can carry an hours estimate.
create or replace function public.create_work_item(p jsonb) returns public.work_items
language plpgsql security invoker set search_path = '' as $$
declare
  r public.work_items;
  pid uuid := (p->>'project_id')::uuid;
begin
  insert into public.work_items (project_id, number, type_id, title, description, description_text, status_id, priority,
    assignee_id, reporter_id, parent_id, sprint_id, milestone_id, story_points, estimate_hours, start_date, due_date, rank, is_blocked, pr_url)
  values (
    pid, app.take_ticket_number(pid), (p->>'type_id')::uuid, p->>'title', p->'description', p->>'description_text',
    (p->>'status_id')::uuid, coalesce(p->>'priority', 'none')::public.priority,
    nullif(p->>'assignee_id', '')::uuid, app.uid(), nullif(p->>'parent_id', '')::uuid,
    nullif(p->>'sprint_id', '')::uuid, nullif(p->>'milestone_id', '')::uuid,
    nullif(p->>'story_points', '')::int, nullif(p->>'estimate_hours', '')::numeric, nullif(p->>'start_date', '')::date, nullif(p->>'due_date', '')::date,
    p->>'rank', coalesce((p->>'is_blocked')::boolean, false), nullif(p->>'pr_url', '')
  ) returning * into r;
  return r;
end $$;

insert into public.schema_migrations (version) values ('20261222250000') on conflict do nothing;
