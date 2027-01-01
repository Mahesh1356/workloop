-- Automations (WL-32, epic WL-116): flows per project, drawn on a canvas.
--
-- A flow is a graph (one trigger node, then condition, branch, action, approval,
-- wait and end nodes). Database triggers only write events into an outbox; the
-- server (src/lib/server/automations) claims them, finds matching flows and runs
-- them. Runs can wait for a person (approval) or for time and carry on later.
--
-- Changes a flow makes are written by the server with the service key and two
-- request headers (x-wl-rule, x-wl-run). Those headers are read only when the
-- request runs as service_role, so a signed-in person can never fake them. They
-- label history as "Workloop · flow name" and let the engine find loops.
--
-- This migration only adds things, so older code keeps working after it runs.

-- ---------------------------------------------------------------- permission
-- "Manage automations" (automations.manage): project admins have it; other roles
-- with the member base can be given it through a custom project role.
create or replace function app.project_perms_allowed(p_base text) returns text[]
language sql immutable as $$
  select case p_base
    when 'admin' then array['tickets.create','tickets.edit','tickets.edit_own','tickets.transition','tickets.assign','tickets.delete','comments.add','sprints.manage','milestones.manage','project.settings','project.members','project.integrations','automations.manage']
    when 'member' then array['tickets.create','tickets.edit','tickets.edit_own','tickets.transition','tickets.assign','tickets.delete','comments.add','sprints.manage','milestones.manage','automations.manage']
    when 'viewer' then array['comments.add']
    else array[]::text[] end
$$;

update public.roles
set permissions = array(select distinct x from unnest(permissions || array['automations.manage']) x order by x)
where scope = 'project' and is_system and key = 'project_admin';

-- ---------------------------------------------------------------- settings
alter table public.workspace_settings
  add column if not exists automations_enabled boolean not null default true,
  add column if not exists automations_ai_can_enable boolean not null default false,
  add column if not exists automation_log_days int not null default 30 check (automation_log_days between 1 and 3650),
  add column if not exists automations_tick_at timestamptz;

alter table public.projects add column if not exists automations_paused boolean not null default false;

-- ---------------------------------------------------------------- who made a change
-- The automation context of the current request: the flow and run ids the server
-- sent as headers, but only when the request runs with the service key.
create or replace function app.automation_ctx() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  h jsonb;
begin
  if coalesce(app.claims()->>'role', '') <> 'service_role' and coalesce(current_setting('role', true), '') <> 'service_role' then
    return null;
  end if;
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    return null;
  end;
  if h is null or coalesce(h->>'x-wl-rule', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return jsonb_build_object(
    'rule', h->>'x-wl-rule',
    'run', case when coalesce(h->>'x-wl-run', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then h->>'x-wl-run' end);
end $$;

-- History names the flow: "Workloop · flow name".
alter table public.activity_log add column if not exists actor_detail text;
alter table public.activity_log drop constraint if exists activity_log_actor_label_check;
alter table public.activity_log add constraint activity_log_actor_label_check
  check (actor_label is null or actor_label in ('github', 'bitbucket', 'system', 'form', 'automation'));

create or replace function app.label_activity_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lbl text := nullif(current_setting('app.actor_label', true), '');
  ax jsonb;
begin
  if new.actor_id is null and new.actor_label is null then
    ax := app.automation_ctx();
    if ax is not null then
      new.actor_label := 'automation';
      new.actor_detail := left((select r.name from public.automation_rules r where r.id = (ax->>'rule')::uuid), 120);
    elsif lbl in ('github', 'bitbucket', 'system', 'form') then
      new.actor_label := lbl;
    end if;
  end if;
  -- Code-host link rows obey the history switch (permission rows never come from here).
  if new.action = 'github' then
    new.actor_label := case when lbl = 'bitbucket' then 'bitbucket' else 'github' end;
    if new.actor_label = 'bitbucket' then new.summary := 'Bitbucket'; end if;
    if not app.history_enabled() then return null; end if;
  end if;
  return new;
end $$;

-- Comments a flow writes have no person as author.
alter table public.comments alter column author_id drop not null;
alter table public.comments add column if not exists automation_rule_id uuid;
alter table public.comments add column if not exists author_label text check (author_label is null or author_label = 'automation');
alter table public.comments add column if not exists author_detail text;


-- Watchers hear about a flow's comments too; a flow never becomes a watcher itself.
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
  where w.work_item_id = new.work_item_id and w.user_id is distinct from new.author_id
    and app.project_role_for(w.user_id, it.project_id) is not null;
  if new.author_id is not null then
    insert into public.watchers (work_item_id, user_id) values (new.work_item_id, new.author_id) on conflict do nothing;
  end if;
  return null;
end $$;

-- Notifications a flow causes say "Workloop".
create or replace function app.actor_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p.display_name from public.profiles p where p.user_id = app.uid()),
    case when app.automation_ctx() is not null then 'Workloop' end,
    case current_setting('app.actor_label', true) when 'bitbucket' then 'Bitbucket' when 'github' then 'GitHub' else null end,
    'Workloop')
$$;

-- ---------------------------------------------------------------- tables
create table if not exists public.automation_rules (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  enabled boolean not null default false,
  trigger_kind text not null,
  graph jsonb not null,
  -- A change saved by AI to a flow that is on waits here until a person uses it.
  draft_graph jsonb,
  draft_by uuid references public.profiles(user_id) on delete set null,
  draft_at timestamptz,
  made_by_ai boolean not null default false,
  template_key text,
  rr_counter int not null default 0,
  webhook_token_hash text unique,
  webhook_token_prefix text,
  -- ok | loop (blocked a loop) | error (last run failed)
  health text not null default 'ok' check (health in ('ok', 'loop', 'error')),
  health_detail jsonb,
  last_run_at timestamptz,
  busy_notified_at timestamptz,
  loop_notified_at timestamptz,
  created_by uuid references public.profiles(user_id) on delete set null,
  updated_by uuid references public.profiles(user_id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_rules_project on public.automation_rules (project_id, created_at);
create index if not exists automation_rules_live on public.automation_rules (project_id, trigger_kind) where enabled;
create trigger automation_rules_version before update on public.automation_rules for each row execute function app.touch_version();

create table if not exists public.automation_events (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  item_id uuid references public.work_items(id) on delete cascade,
  kind text not null,
  actor_id uuid,
  actor_kind text not null default 'person',
  rule_id uuid,
  run_id uuid,
  data jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'processing', 'done')),
  attempts int not null default 0,
  claimed_until timestamptz,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists automation_events_due on public.automation_events (created_at) where status <> 'done';
create index if not exists automation_events_done on public.automation_events (processed_at) where status = 'done';

create table if not exists public.automation_runs (
  id uuid primary key default app.uuid7(),
  rule_id uuid not null references public.automation_rules(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  item_id uuid references public.work_items(id) on delete set null,
  event_id uuid,
  rule_version int not null default 1,
  graph jsonb not null,
  trigger jsonb not null default '{}',
  status text not null default 'queued'
    check (status in ('queued', 'running', 'waiting', 'done', 'failed', 'skipped', 'cancelled', 'blocked')),
  current_node text,
  context jsonb not null default '{}',
  chain jsonb not null default '[]',
  wait_kind text check (wait_kind is null or wait_kind in ('approval', 'time', 'condition')),
  wait_until timestamptz,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  error text,
  source text not null default 'event' check (source in ('event', 'manual', 'schedule', 'webhook', 'tick', 'dry_run')),
  started_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists automation_runs_rule on public.automation_runs (rule_id, created_at desc);
create index if not exists automation_runs_project on public.automation_runs (project_id, created_at desc);
create index if not exists automation_runs_item on public.automation_runs (item_id, created_at desc) where item_id is not null;
create index if not exists automation_runs_due on public.automation_runs (next_attempt_at) where status in ('queued', 'running', 'waiting');
create index if not exists automation_runs_waiting_item on public.automation_runs (item_id) where status = 'waiting' and wait_kind = 'condition';

create table if not exists public.automation_run_steps (
  id uuid primary key default app.uuid7(),
  run_id uuid not null references public.automation_runs(id) on delete cascade,
  node_id text not null,
  node_type text not null,
  status text not null check (status in ('done', 'skipped', 'failed', 'waiting')),
  summary text not null default '',
  error text,
  ms int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists automation_run_steps_run on public.automation_run_steps (run_id, created_at);

create table if not exists public.automation_approvals (
  id uuid primary key default app.uuid7(),
  run_id uuid not null references public.automation_runs(id) on delete cascade,
  rule_id uuid not null references public.automation_rules(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  item_id uuid references public.work_items(id) on delete cascade,
  node_id text not null,
  question text not null,
  assignee_id uuid references public.profiles(user_id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  note text,
  answered_by uuid references public.profiles(user_id) on delete set null,
  answered_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists automation_approvals_item on public.automation_approvals (item_id) where status = 'pending';
create index if not exists automation_approvals_person on public.automation_approvals (assignee_id) where status = 'pending';
create index if not exists automation_approvals_run on public.automation_approvals (run_id);

-- Flows a team saved to reuse in other projects. Built-in templates ship in the code.
create table if not exists public.automation_templates (
  id uuid primary key default app.uuid7(),
  name text not null check (length(name) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  graph jsonb not null,
  source_project_id uuid references public.projects(id) on delete set null,
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);

-- Time triggers fire once per flow, ticket and slot (a day, or a schedule's time).
create table if not exists public.automation_fired (
  rule_id uuid not null references public.automation_rules(id) on delete cascade,
  item_id uuid not null default '00000000-0000-0000-0000-000000000000',
  slot text not null,
  created_at timestamptz not null default now(),
  primary key (rule_id, item_id, slot)
);
create index if not exists automation_fired_created on public.automation_fired (created_at);

-- Due date reminders already sent (person, ticket, due date).
create table if not exists public.due_reminders_sent (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  item_id uuid not null references public.work_items(id) on delete cascade,
  due_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id, due_date)
);

-- ---------------------------------------------------------------- access
alter table public.automation_rules enable row level security;
alter table public.automation_events enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_run_steps enable row level security;
alter table public.automation_approvals enable row level security;
alter table public.automation_templates enable row level security;
alter table public.automation_fired enable row level security;
alter table public.due_reminders_sent enable row level security;

create or replace function app.can_manage_automations(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.project_can(p_project, 'automations.manage')
$$;

create policy ar_select on public.automation_rules for select to authenticated
  using (app.can_view_project(project_id));
create policy ar_insert on public.automation_rules for insert to authenticated
  with check (app.can_manage_automations(project_id));
create policy ar_update on public.automation_rules for update to authenticated
  using (app.can_manage_automations(project_id)) with check (app.can_manage_automations(project_id));
create policy ar_delete on public.automation_rules for delete to authenticated
  using (app.can_manage_automations(project_id));

create policy arun_select on public.automation_runs for select to authenticated
  using (app.can_view_project(project_id));
create policy arstep_select on public.automation_run_steps for select to authenticated
  using (exists (select 1 from public.automation_runs r where r.id = run_id and app.can_view_project(r.project_id)));
create policy aappr_select on public.automation_approvals for select to authenticated
  using (app.can_view_project(project_id));
create policy atpl_select on public.automation_templates for select to authenticated
  using (app.is_member());
create policy atpl_insert on public.automation_templates for insert to authenticated
  with check (created_by = app.uid() and (source_project_id is null or app.can_manage_automations(source_project_id)));
create policy atpl_delete on public.automation_templates for delete to authenticated
  using (created_by = app.uid() or app.is_admin());

grant select, insert, update, delete on public.automation_rules to authenticated;
grant select on public.automation_runs, public.automation_run_steps, public.automation_approvals to authenticated;
grant select, insert, delete on public.automation_templates to authenticated;
grant all on public.automation_rules, public.automation_events, public.automation_runs, public.automation_run_steps,
  public.automation_approvals, public.automation_templates, public.automation_fired, public.due_reminders_sent to service_role;

-- ---------------------------------------------------------------- events
-- True when the project has at least one flow turned on and automations aren't paused.
create or replace function app.automations_live(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.automation_rules r where r.project_id = p_project and r.enabled)
     and coalesce((select w.automations_enabled from public.workspace_settings w where w.id = 1), true)
     and not coalesce((select p.automations_paused from public.projects p where p.id = p_project), false)
$$;

-- Also true when a run is waiting on a ticket of this project (a wait that checks the ticket).
create or replace function app.automations_listen(p_project uuid, p_item uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.automations_live(p_project)
      or (p_item is not null and exists (select 1 from public.automation_runs r where r.item_id = p_item and r.status = 'waiting' and r.wait_kind = 'condition'))
$$;

create or replace function app.automation_event(p_project uuid, p_item uuid, p_kind text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ax jsonb := app.automation_ctx();
  me uuid := app.uid();
  kind text;
begin
  kind := case
    when ax is not null then 'automation'
    when me is not null and coalesce(app.claims()->>'wl_via', '') = 'mcp' then 'ai'
    when me is not null then 'person'
    else coalesce(nullif(current_setting('app.actor_label', true), ''), 'system') end;
  insert into public.automation_events (project_id, item_id, kind, actor_id, actor_kind, rule_id, run_id, data)
  values (p_project, p_item, p_kind, me, kind, (ax->>'rule')::uuid, (ax->>'run')::uuid, coalesce(p_data, '{}'::jsonb));
end $$;

create or replace function app.automation_item_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fields text[] := array['title', 'status_id', 'priority', 'priority_id', 'assignee_id', 'sprint_id', 'milestone_id', 'story_points',
                         'start_date', 'due_date', 'type_id', 'parent_id', 'is_blocked', 'estimate_hours', 'description_text'];
  a jsonb;
  b jsonb;
  changes jsonb := '{}';
  f text;
begin
  if not app.automations_listen(new.project_id, new.id) then return null; end if;
  if tg_op = 'INSERT' then
    if new.deleted_at is null then
      perform app.automation_event(new.project_id, new.id, 'item.created', jsonb_build_object('form_id', new.form_id));
    end if;
    return null;
  end if;
  if old.deleted_at is null and new.deleted_at is not null then
    perform app.automation_event(new.project_id, new.id, 'item.deleted', '{}');
    return null;
  end if;
  if new.deleted_at is not null then return null; end if;
  a := to_jsonb(new);
  b := to_jsonb(old);
  foreach f in array fields loop
    if (a->f) is distinct from (b->f) then
      changes := changes || jsonb_build_object(f, jsonb_build_object('from', b->f, 'to', a->f));
    end if;
  end loop;
  if changes = '{}'::jsonb then return null; end if;
  perform app.automation_event(new.project_id, new.id, 'item.updated', jsonb_build_object('changes', changes));
  return null;
end $$;
drop trigger if exists work_items_automation on public.work_items;
create trigger work_items_automation after insert or update on public.work_items
  for each row execute function app.automation_item_event();

create or replace function app.automation_comment_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.work_items;
begin
  select * into w from public.work_items where id = new.work_item_id;
  if w.id is null or w.deleted_at is not null or not app.automations_listen(w.project_id, w.id) then return null; end if;
  perform app.automation_event(w.project_id, w.id, 'item.commented',
    jsonb_build_object('comment_id', new.id, 'text', left(coalesce(new.body_text, ''), 2000), 'author_id', new.author_id));
  return null;
end $$;
drop trigger if exists comments_automation on public.comments;
create trigger comments_automation after insert on public.comments
  for each row execute function app.automation_comment_event();

create or replace function app.automation_label_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.work_items;
begin
  select * into w from public.work_items where id = coalesce(new.work_item_id, old.work_item_id);
  if w.id is null or w.deleted_at is not null or not app.automations_listen(w.project_id, w.id) then return null; end if;
  perform app.automation_event(w.project_id, w.id, 'item.updated', jsonb_build_object('changes', jsonb_build_object('labels',
    jsonb_build_object(case when tg_op = 'INSERT' then 'added' else 'removed' end, coalesce(new.label_id, old.label_id)))));
  return null;
end $$;
drop trigger if exists work_item_labels_automation on public.work_item_labels;
create trigger work_item_labels_automation after insert or delete on public.work_item_labels
  for each row execute function app.automation_label_event();

create or replace function app.automation_field_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.work_items;
begin
  select * into w from public.work_items where id = new.work_item_id;
  if w.id is null or w.deleted_at is not null or not app.automations_listen(w.project_id, w.id) then return null; end if;
  if tg_op = 'UPDATE' and new.value is not distinct from old.value then return null; end if;
  perform app.automation_event(w.project_id, w.id, 'item.updated', jsonb_build_object('changes', jsonb_build_object(
    'custom:' || new.field_id, jsonb_build_object('from', case when tg_op = 'UPDATE' then old.value end, 'to', new.value))));
  return null;
end $$;
drop trigger if exists custom_field_values_automation on public.custom_field_values;
create trigger custom_field_values_automation after insert or update on public.custom_field_values
  for each row execute function app.automation_field_event();

create or replace function app.automation_sprint_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state = old.state or not app.automations_live(new.project_id) then return null; end if;
  if new.state = 'active' then
    perform app.automation_event(new.project_id, null, 'sprint.started', jsonb_build_object('sprint_id', new.id, 'name', new.name));
  elsif new.state = 'closed' then
    perform app.automation_event(new.project_id, null, 'sprint.completed', jsonb_build_object('sprint_id', new.id, 'name', new.name));
  end if;
  return null;
end $$;
drop trigger if exists sprints_automation on public.sprints;
create trigger sprints_automation after update of state on public.sprints
  for each row execute function app.automation_sprint_event();

-- Pull requests: GitHub and Bitbucket write a 'github' history row on the ticket.
create or replace function app.automation_pr_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.work_items;
begin
  if new.action <> 'github' or new.work_item_id is null then return null; end if;
  select * into w from public.work_items where id = new.work_item_id;
  if w.id is null or w.deleted_at is not null or not app.automations_live(w.project_id) then return null; end if;
  perform app.automation_event(w.project_id, w.id, 'pr.activity', coalesce(new.after, '{}'::jsonb));
  return null;
end $$;
drop trigger if exists activity_log_automation_pr on public.activity_log;
create trigger activity_log_automation_pr after insert on public.activity_log
  for each row execute function app.automation_pr_event();

-- ---------------------------------------------------------------- server functions (service role only)
-- Claim events to match against flows.
create or replace function public.automation_claim_events(p_limit int default 50)
returns setof public.automation_events
language sql security definer set search_path = '' as $$
  with due as (
    select e.id from public.automation_events e
    where e.status = 'pending' or (e.status = 'processing' and e.claimed_until < now() and e.attempts < 5)
    order by e.created_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  )
  update public.automation_events e
     set status = 'processing', attempts = e.attempts + 1, claimed_until = now() + interval '5 minutes'
    from due where e.id = due.id
  returning e.*
$$;

-- Claim runs that are due: new ones, retries, and waits whose time has come.
create or replace function public.automation_claim_runs(p_limit int default 20)
returns setof public.automation_runs
language sql security definer set search_path = '' as $$
  with due as (
    select r.id from public.automation_runs r
    where r.status in ('queued', 'running', 'waiting') and r.next_attempt_at <= now()
    order by r.next_attempt_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.automation_runs r
     set status = 'running', attempts = r.attempts + 1, next_attempt_at = now() + interval '5 minutes',
         started_at = coalesce(r.started_at, now())
    from due where r.id = due.id
  returning r.*
$$;

-- Claim one run by id (manual runs and dry runs run at once).
create or replace function public.automation_claim_run(p_id uuid)
returns setof public.automation_runs
language sql security definer set search_path = '' as $$
  update public.automation_runs r
     set status = 'running', attempts = r.attempts + 1, next_attempt_at = now() + interval '5 minutes',
         started_at = coalesce(r.started_at, now())
   where r.id = p_id and r.status in ('queued', 'waiting')
  returning r.*
$$;

-- Keep logs as long as the workspace setting says (30 days by default).
create or replace function public.automation_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
declare
  days int := coalesce((select w.automation_log_days from public.workspace_settings w where w.id = 1), 30);
begin
  delete from public.automation_runs where created_at < now() - make_interval(days => days)
    and status not in ('queued', 'running', 'waiting');
  delete from public.automation_events where status = 'done' and processed_at < now() - interval '2 days';
  delete from public.automation_fired where created_at < now() - interval '60 days';
  delete from public.due_reminders_sent where created_at < now() - interval '60 days';
end $$;

-- Who hears about a flow's trouble: the flow's creator and everyone who can manage the project's automations.
create or replace function public.automation_admins(p_project uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.user_id from public.profiles p
  where p.deactivated_at is null
    and (p.workspace_role in ('owner', 'admin')
         or 'automations.manage' = any (app.project_perms_for(p.user_id, p_project)))
$$;

-- Make a ticket from a flow (no person: the next number is taken here, history says Workloop).
create or replace function public.automation_create_item(p jsonb) returns public.work_items
language plpgsql volatile security definer set search_path = '' as $$
declare
  pid uuid := (p->>'project_id')::uuid;
  w public.work_items;
  n int;
begin
  if not exists (select 1 from public.statuses s where s.id = (p->>'status_id')::uuid and s.project_id = pid)
     or not exists (select 1 from public.work_item_types t where t.id = (p->>'type_id')::uuid and t.project_id = pid) then
    raise exception 'Pick a status and ticket type from that project' using errcode = '22023';
  end if;
  if nullif(p->>'parent_id', '') is not null
     and not exists (select 1 from public.work_items x where x.id = (p->>'parent_id')::uuid and x.project_id = pid) then
    raise exception 'The parent ticket is in another project' using errcode = '22023';
  end if;
  insert into public.project_counters (project_id, next_number) values (pid, 2)
  on conflict (project_id) do update set next_number = public.project_counters.next_number + 1
  returning next_number - 1 into n;
  insert into public.work_items (project_id, number, type_id, title, description, description_text, status_id, priority,
    assignee_id, reporter_id, parent_id, due_date, rank, is_blocked, created_via)
  values (
    pid, n, (p->>'type_id')::uuid, p->>'title', p->'description', p->>'description_text',
    (p->>'status_id')::uuid, coalesce(nullif(p->>'priority', ''), 'none')::public.priority,
    nullif(p->>'assignee_id', '')::uuid, nullif(p->>'reporter_id', '')::uuid, nullif(p->>'parent_id', '')::uuid,
    nullif(p->>'due_date', '')::date, p->>'rank', false, 'automation'
  ) returning * into w;
  return w;
end $$;

revoke execute on function public.automation_claim_events(int) from public, anon, authenticated;
revoke execute on function public.automation_claim_runs(int) from public, anon, authenticated;
revoke execute on function public.automation_claim_run(uuid) from public, anon, authenticated;
revoke execute on function public.automation_cleanup() from public, anon, authenticated;
revoke execute on function public.automation_admins(uuid) from public, anon, authenticated;
revoke execute on function public.automation_create_item(jsonb) from public, anon, authenticated;
grant execute on function public.automation_claim_events(int) to service_role;
grant execute on function public.automation_claim_runs(int) to service_role;
grant execute on function public.automation_claim_run(uuid) to service_role;
grant execute on function public.automation_cleanup() to service_role;
grant execute on function public.automation_admins(uuid) to service_role;
grant execute on function public.automation_create_item(jsonb) to service_role;

-- Of these people, the ones who can still see the project (flows skip people who left).
create or replace function public.automation_people_in_project(p_project uuid, p_users uuid[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(u), array[]::uuid[]) from unnest(p_users) u
  where app.project_role_for(u, p_project) is not null
$$;

-- Round robin: take this flow's turn number and move it on.
create or replace function public.automation_next_turn(p_rule uuid) returns int
language sql volatile security definer set search_path = '' as $$
  update public.automation_rules set rr_counter = rr_counter + 1 where id = p_rule returning rr_counter - 1
$$;
revoke execute on function public.automation_people_in_project(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.automation_next_turn(uuid) from public, anon, authenticated;
grant execute on function public.automation_people_in_project(uuid, uuid[]) to service_role;
grant execute on function public.automation_next_turn(uuid) to service_role;

-- ---------------------------------------------------------------- due date reminders
-- A personal switch (Settings › Notifications): "due_reminder": {"on": bool, "days": 0..14}.
-- On by default, 1 day before. Projects can also use the "Due date reminder" flow template.
create or replace function public.set_notification_prefs(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  cur jsonb;
  kinds jsonb;
  k text;
  field text;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select coalesce(notification_prefs, '{}'::jsonb) into cur from public.profiles where user_id = me;
  foreach field in array array['sounds', 'email', 'weekly'] loop
    if p ? field then
      if jsonb_typeof(p->field) <> 'boolean' then raise exception '% must be true or false', field using errcode = '22023'; end if;
      cur := cur || jsonb_build_object(field, p->field);
    end if;
  end loop;
  foreach field in array array['kinds', 'email_kinds'] loop
    if p ? field then
      if jsonb_typeof(p->field) <> 'object' then raise exception '% must be an object', field using errcode = '22023'; end if;
      kinds := coalesce(cur->field, '{}'::jsonb);
      for k in select jsonb_object_keys(p->field) loop
        if k not in ('assigned', 'mentioned', 'commented', 'watched_changed', 'due_soon', 'approval', 'automation') or jsonb_typeof(p->field->k) <> 'boolean' then
          raise exception 'unknown notification kind %', k using errcode = '22023';
        end if;
        kinds := kinds || jsonb_build_object(k, p->field->k);
      end loop;
      cur := cur || jsonb_build_object(field, kinds);
    end if;
  end loop;
  if p ? 'due_reminder' then
    if jsonb_typeof(p->'due_reminder') <> 'object'
       or (p->'due_reminder' ? 'on' and jsonb_typeof(p->'due_reminder'->'on') <> 'boolean')
       or (p->'due_reminder' ? 'days' and (jsonb_typeof(p->'due_reminder'->'days') <> 'number'
           or (p->'due_reminder'->>'days')::numeric not between 0 and 14)) then
      raise exception 'due_reminder must be {"on": true/false, "days": 0 to 14}' using errcode = '22023';
    end if;
    cur := cur || jsonb_build_object('due_reminder', coalesce(cur->'due_reminder', '{}'::jsonb)
      || jsonb_strip_nulls(jsonb_build_object('on', p->'due_reminder'->'on', 'days', p->'due_reminder'->'days')));
  end if;
  update public.profiles set notification_prefs = cur where user_id = me;
  return cur;
end $$;

-- Sends due date reminders that are due: for each person with the switch on, open tickets
-- assigned to them whose due date is N days from today in their own time zone, once per
-- ticket and due date, after 8 in the morning their time. Returns how many were sent.
create or replace function public.due_reminders_run(p_limit int default 500) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  n int;
begin
  with due as (
    select p.user_id, wi.id as item_id, wi.due_date, pr.key || '-' || wi.number || ' ' || wi.title as title
    from public.profiles p
    join public.work_items wi on wi.assignee_id = p.user_id and wi.deleted_at is null and wi.due_date is not null
    join public.statuses s on s.id = wi.status_id and s.category <> 'done'
    join public.projects pr on pr.id = wi.project_id and pr.deleted_at is null and pr.archived_at is null
    cross join lateral (select case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p.time_zone)
                                    then p.time_zone else 'UTC' end as tz) zone
    where p.deactivated_at is null
      and coalesce((p.notification_prefs->'due_reminder'->>'on')::boolean, true)
      and wi.due_date = (now() at time zone zone.tz)::date + coalesce((p.notification_prefs->'due_reminder'->>'days')::int, 1)
      and extract(hour from now() at time zone zone.tz) >= 8
      and not exists (select 1 from public.due_reminders_sent d where d.user_id = p.user_id and d.item_id = wi.id and d.due_date = wi.due_date)
    limit least(greatest(p_limit, 1), 2000)
  ), marked as (
    insert into public.due_reminders_sent (user_id, item_id, due_date)
    select user_id, item_id, due_date from due
    on conflict do nothing
    returning user_id, item_id
  )
  insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
  select m.user_id, 'due_soon', 'work_item', m.item_id, d.title, null
  from marked m join due d on d.user_id = m.user_id and d.item_id = m.item_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.due_reminders_run(int) from public, anon, authenticated;
grant execute on function public.due_reminders_run(int) to service_role;

-- Runs per flow in the last 7 days, for the flow list (as the caller: only projects they see).
create or replace function public.automation_run_counts(p_project uuid)
returns table (rule_id uuid, runs int, failed int, waiting int)
language sql stable security invoker set search_path = '' as $$
  select r.rule_id, count(*)::int,
         count(*) filter (where r.status in ('failed', 'blocked'))::int,
         count(*) filter (where r.status = 'waiting')::int
  from public.automation_runs r
  where r.project_id = p_project and r.created_at > now() - interval '7 days' and r.source <> 'dry_run'
  group by r.rule_id
$$;
grant execute on function public.automation_run_counts(uuid) to authenticated;

-- ---------------------------------------------------------------- notices
-- Flow notices point at the flow (entity_type automation_rule): the inbox opens the flow.
create or replace view public.my_notifications with (security_invoker = true) as
  select n.id, n.user_id, n.kind, n.entity_type, n.entity_id, n.title, n.actor_id, n.read_at, n.created_at,
    p.key as project_key, wi.number as item_number, wi.title as item_title, d.space_id as doc_space_id,
    a.display_name as actor_name, a.avatar_path as actor_avatar_path, n.changes
  from public.notifications n
  left join public.profiles a on a.user_id = n.actor_id
  left join public.work_items wi on n.entity_type = 'work_item' and wi.id = n.entity_id
  left join public.automation_rules ar on n.entity_type = 'automation_rule' and ar.id = n.entity_id
  left join public.projects p on p.id = coalesce(wi.project_id, ar.project_id)
  left join public.docs d on n.entity_type = 'doc' and d.id = n.entity_id;
grant select on public.my_notifications to authenticated;

create or replace function app.broadcast_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_build_object(
    'id', new.id, 'kind', new.kind, 'title', new.title, 'entity_type', new.entity_type, 'entity_id', new.entity_id,
    'created_at', new.created_at, 'actor_name', a.display_name, 'project_key', p.key, 'item_number', wi.number,
    'doc_space_id', d.space_id, 'changes', to_jsonb(new.changes))
  into payload
  from (select 1) one
  left join public.profiles a on a.user_id = new.actor_id
  left join public.work_items wi on new.entity_type = 'work_item' and wi.id = new.entity_id
  left join public.automation_rules ar on new.entity_type = 'automation_rule' and ar.id = new.entity_id
  left join public.projects p on p.id = coalesce(wi.project_id, ar.project_id)
  left join public.docs d on new.entity_type = 'doc' and d.id = new.entity_id;
  begin
    perform realtime.send(payload, 'notification', 'user:' || new.user_id::text, true);
  exception when others then
    null; -- live updates are best effort; the inbox and polling still work
  end;
  return null;
end $$;

-- ---------------------------------------------------------------- richer webhooks
-- Channels can follow every ticket change and deletions, and each ticket carries more
-- fields (id, type, labels, dates, points, reporter). Old fields keep their names.
alter table public.notification_channels drop constraint if exists notification_channels_events_check;
alter table public.notification_channels add constraint notification_channels_events_check
  check (events <@ array['ticket.created','ticket.status_changed','ticket.assigned','ticket.updated','ticket.deleted','comment.created',
                         'sprint.started','sprint.completed','doc.created']::text[]);

create or replace function app.ticket_payload(w public.work_items) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'project', jsonb_build_object('key', p.key, 'name', p.name),
    'ticket', jsonb_build_object(
      'id', w.id, 'key', p.key || '-' || w.number, 'number', w.number, 'title', w.title, 'priority', w.priority,
      'status', (select s.name from public.statuses s where s.id = w.status_id),
      'status_category', (select s.category from public.statuses s where s.id = w.status_id),
      'type', (select t.name from public.work_item_types t where t.id = w.type_id),
      'assignee', (select pr.display_name from public.profiles pr where pr.user_id = w.assignee_id),
      'reporter', (select pr.display_name from public.profiles pr where pr.user_id = w.reporter_id),
      'labels', coalesce((select jsonb_agg(l.name order by l.name) from public.work_item_labels wl join public.labels l on l.id = wl.label_id where wl.work_item_id = w.id), '[]'::jsonb),
      'due_date', w.due_date, 'start_date', w.start_date, 'story_points', w.story_points,
      'sprint', (select sp.name from public.sprints sp where sp.id = w.sprint_id),
      'parent', (select p.key || '-' || pw.number from public.work_items pw where pw.id = w.parent_id),
      'created_at', w.created_at, 'updated_at', w.updated_at,
      'path', '/p/' || p.key || '/items/' || w.number))
  from public.projects p where p.id = w.project_id
$$;

create or replace function app.notify_work_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changed text[] := '{}';
begin
  if not exists (select 1 from public.notification_channels c where c.project_id = new.project_id and c.enabled) then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null then
    perform app.enqueue_notification(new.project_id, null, 'ticket.deleted', app.ticket_payload(new));
    return null;
  end if;
  if new.deleted_at is not null then return null; end if;
  if tg_op = 'INSERT' then
    perform app.enqueue_notification(new.project_id, null, 'ticket.created', app.ticket_payload(new));
    return null;
  end if;
  if new.status_id is distinct from old.status_id then
    perform app.enqueue_notification(new.project_id, null, 'ticket.status_changed',
      app.ticket_payload(new) || jsonb_build_object('from_status', (select s.name from public.statuses s where s.id = old.status_id)));
  end if;
  if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null then
    perform app.enqueue_notification(new.project_id, null, 'ticket.assigned', app.ticket_payload(new));
  end if;
  -- ticket.updated: any change, with the names of the fields that changed.
  if new.title is distinct from old.title then changed := array_append(changed, 'title'); end if;
  if new.description_text is distinct from old.description_text then changed := array_append(changed, 'description'); end if;
  if new.status_id is distinct from old.status_id then changed := array_append(changed, 'status'); end if;
  if new.assignee_id is distinct from old.assignee_id then changed := array_append(changed, 'assignee'); end if;
  if new.priority is distinct from old.priority or new.priority_id is distinct from old.priority_id then changed := array_append(changed, 'priority'); end if;
  if new.due_date is distinct from old.due_date then changed := array_append(changed, 'due_date'); end if;
  if new.start_date is distinct from old.start_date then changed := array_append(changed, 'start_date'); end if;
  if new.story_points is distinct from old.story_points then changed := array_append(changed, 'story_points'); end if;
  if new.sprint_id is distinct from old.sprint_id then changed := array_append(changed, 'sprint'); end if;
  if new.type_id is distinct from old.type_id then changed := array_append(changed, 'type'); end if;
  if new.parent_id is distinct from old.parent_id then changed := array_append(changed, 'parent'); end if;
  if cardinality(changed) > 0
     and exists (select 1 from public.notification_channels c where c.project_id = new.project_id and c.enabled and 'ticket.updated' = any (c.events)) then
    perform app.enqueue_notification(new.project_id, null, 'ticket.updated', app.ticket_payload(new) || jsonb_build_object('changes', to_jsonb(changed)));
  end if;
  return null;
end $$;
drop trigger if exists work_items_channels on public.work_items;
create trigger work_items_channels
  after insert or update of status_id, assignee_id, title, description_text, priority, priority_id, due_date, start_date,
    story_points, sprint_id, type_id, parent_id, deleted_at on public.work_items
  for each row execute function app.notify_work_item();

-- Workspace history shows which flow made a change ("Workloop · flow name").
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
      'actor_label', case when l.action = 'github' then 'github' else l.actor_label end,
      'actor_detail', l.actor_detail,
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
    left join public.work_items wi on wi.id = l.work_item_id
    left join public.projects pr on pr.id = coalesce(l.project_id, wi.project_id)
    where (p_actor is null or l.actor_id = p_actor)
      and (p_entity_type is null or l.entity_type = p_entity_type)
      and (p_project is null or coalesce(l.project_id, wi.project_id) = p_project)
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

insert into public.schema_migrations (version) values ('20270101200000') on conflict do nothing;
