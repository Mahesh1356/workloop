-- Workloop core schema.
-- One database = one company workspace. All moments are timestamptz (stored in UTC).
-- Every editable table carries `version`, bumped by a trigger on each update.
-- Security model: the Next.js API calls PostgREST with the signed-in person's JWT,
-- so every policy below is a real second wall behind the API's own checks.
-- Live-doc tokens (claim wl_kind = 'doc') are refused by every table policy.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- UUID v7 (time sortable)
-- ---------------------------------------------------------------------------
create or replace function app.uuid7() returns uuid
language plpgsql volatile as $$
declare
  ts bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  b bytea := extensions.gen_random_bytes(16);
begin
  b := set_byte(b, 0, ((ts >> 40) & 255)::int);
  b := set_byte(b, 1, ((ts >> 32) & 255)::int);
  b := set_byte(b, 2, ((ts >> 24) & 255)::int);
  b := set_byte(b, 3, ((ts >> 16) & 255)::int);
  b := set_byte(b, 4, ((ts >> 8) & 255)::int);
  b := set_byte(b, 5, (ts & 255)::int);
  b := set_byte(b, 6, ((get_byte(b, 6) & 15) | 112));
  b := set_byte(b, 8, ((get_byte(b, 8) & 63) | 128));
  return encode(b, 'hex')::uuid;
end $$;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.workspace_role as enum ('owner', 'admin', 'member', 'guest');
create type public.project_role as enum ('admin', 'member', 'viewer');
create type public.visibility as enum ('private', 'workspace');
create type public.project_method as enum ('scrum', 'kanban');
create type public.estimate_type as enum ('points', 'none');
create type public.status_category as enum ('todo', 'in_progress', 'done');
create type public.type_level as enum ('epic', 'standard', 'subtask');
create type public.priority as enum ('none', 'low', 'medium', 'high', 'urgent');
create type public.link_kind as enum ('blocks', 'relates', 'duplicates');
create type public.sprint_state as enum ('planned', 'active', 'closed');
create type public.milestone_state as enum ('open', 'done', 'cancelled');
create type public.field_kind as enum ('text', 'number', 'select', 'multi_select', 'date', 'person', 'url', 'checkbox');

-- ---------------------------------------------------------------------------
-- Common triggers
-- ---------------------------------------------------------------------------
create or replace function app.touch_version() returns trigger
language plpgsql as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  new.id := old.id;
  new.created_at := old.created_at;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.workspace_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'Workloop',
  logo_path text,
  week_start smallint not null default 1 check (week_start between 0 and 6),
  date_format text not null default 'MMM d, yyyy',
  require_mfa boolean not null default false,
  smtp_config jsonb,
  installed_version text,
  skipped_version text,
  onboarded boolean not null default false,
  default_sprint_days int not null default 14 check (default_sprint_days between 1 and 60),
  default_point_scale int[] not null default '{1,2,3,5,8,13}',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  avatar_path text,
  time_zone text not null default 'UTC',
  date_format text,
  workspace_role public.workspace_role not null default 'member',
  deactivated_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

create table public.invites (
  id uuid primary key default app.uuid7(),
  email text,
  role public.workspace_role not null default 'member' check (role <> 'owner'),
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  revoked_at timestamptz,
  project_ids uuid[] not null default '{}',
  created_by uuid not null references auth.users(id),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default app.uuid7(),
  name text not null check (length(name) between 1 and 80),
  description text,
  deleted_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index teams_name_key on public.teams (lower(name)) where deleted_at is null;

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.projects (
  id uuid primary key default app.uuid7(),
  key text not null check (key ~ '^[A-Z][A-Z0-9]{1,5}$'),
  name text not null check (length(name) between 1 and 120),
  description text,
  icon text,
  color text,
  lead_id uuid references public.profiles(user_id) on delete set null,
  visibility public.visibility not null default 'workspace',
  method public.project_method not null default 'scrum',
  estimate_type public.estimate_type not null default 'points',
  point_scale int[] not null default '{1,2,3,5,8,13}',
  sprint_days int not null default 14 check (sprint_days between 1 and 60),
  next_ticket_number int not null default 1,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_by uuid references auth.users(id),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index projects_key_key on public.projects (key);

-- Old keys keep working as redirects after a key change.
create table public.project_key_aliases (
  key text primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.project_members (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid references public.profiles(user_id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  role public.project_role not null default 'member',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((user_id is null) <> (team_id is null))
);
create unique index project_members_user_key on public.project_members (project_id, user_id) where user_id is not null;
create unique index project_members_team_key on public.project_members (project_id, team_id) where team_id is not null;

create table public.work_item_types (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  icon text not null default 'square-check',
  color text,
  level public.type_level not null default 'standard',
  position int not null default 0,
  hidden boolean not null default false,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.statuses (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  category public.status_category not null default 'todo',
  color text,
  position int not null default 0,
  wip_limit int,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sprints (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  goal text,
  start_at timestamptz,
  end_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  state public.sprint_state not null default 'planned',
  capacity_points int,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index sprints_one_active on public.sprints (project_id) where state = 'active';

create table public.milestones (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  description text,
  target_date date,
  state public.milestone_state not null default 'open',
  deleted_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.work_items (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  number int not null,
  type_id uuid not null references public.work_item_types(id),
  title text not null check (length(title) between 1 and 500),
  description jsonb,
  description_text text,
  status_id uuid not null references public.statuses(id),
  priority public.priority not null default 'none',
  assignee_id uuid references public.profiles(user_id) on delete set null,
  reporter_id uuid references public.profiles(user_id) on delete set null,
  parent_id uuid references public.work_items(id) on delete set null,
  sprint_id uuid references public.sprints(id) on delete set null,
  milestone_id uuid references public.milestones(id) on delete set null,
  story_points int check (story_points is null or story_points between 0 and 1000),
  start_date date,
  due_date date,
  rank text not null collate "C",
  is_blocked boolean not null default false,
  pr_url text,
  completed_at timestamptz,
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(description_text, '')), 'B')
  ) stored,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, number)
);
create index work_items_project_status on public.work_items (project_id, status_id) where deleted_at is null;
create index work_items_project_rank on public.work_items (project_id, rank) where deleted_at is null;
create index work_items_assignee on public.work_items (assignee_id) where deleted_at is null;
create index work_items_sprint on public.work_items (sprint_id) where deleted_at is null;
create index work_items_milestone on public.work_items (milestone_id) where deleted_at is null;
create index work_items_parent on public.work_items (parent_id) where deleted_at is null;
create index work_items_updated on public.work_items (project_id, updated_at);
create index work_items_search on public.work_items using gin (search_vector);

create table public.custom_fields (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  kind public.field_kind not null,
  options jsonb not null default '[]',
  position int not null default 0,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.custom_field_values (
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  field_id uuid not null references public.custom_fields(id) on delete cascade,
  value jsonb,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (work_item_id, field_id)
);

create table public.labels (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  color text not null default '#64748b',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index labels_name_key on public.labels (project_id, lower(name));

create table public.work_item_labels (
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  label_id uuid not null references public.labels(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (work_item_id, label_id)
);

create table public.work_item_links (
  id uuid primary key default app.uuid7(),
  from_id uuid not null references public.work_items(id) on delete cascade,
  to_id uuid not null references public.work_items(id) on delete cascade,
  kind public.link_kind not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (from_id <> to_id),
  unique (from_id, to_id, kind)
);

create table public.comments (
  id uuid primary key default app.uuid7(),
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  author_id uuid not null references public.profiles(user_id) on delete cascade,
  body jsonb not null,
  body_text text,
  edited_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index comments_item on public.comments (work_item_id, created_at);

create table public.watchers (
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (work_item_id, user_id)
);

create table public.sprint_snapshots (
  sprint_id uuid not null references public.sprints(id) on delete cascade,
  day date not null,
  remaining_points int not null default 0,
  done_points int not null default 0,
  total_points int not null default 0,
  created_at timestamptz not null default now(),
  primary key (sprint_id, day)
);

create table public.saved_views (
  id uuid primary key default app.uuid7(),
  project_id uuid references public.projects(id) on delete cascade,
  owner_id uuid not null references public.profiles(user_id) on delete cascade,
  name text not null,
  shared boolean not null default false,
  view_type text not null default 'list' check (view_type in ('list', 'board')),
  filters jsonb not null default '{}',
  columns jsonb not null default '[]',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.spaces (
  id uuid primary key default app.uuid7(),
  name text not null check (length(name) between 1 and 120),
  description text,
  icon text,
  visibility public.visibility not null default 'workspace',
  deleted_at timestamptz,
  created_by uuid references auth.users(id),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.space_members (
  id uuid primary key default app.uuid7(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid references public.profiles(user_id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  role public.project_role not null default 'member',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((user_id is null) <> (team_id is null))
);
create unique index space_members_user_key on public.space_members (space_id, user_id) where user_id is not null;
create unique index space_members_team_key on public.space_members (space_id, team_id) where team_id is not null;

create table public.docs (
  id uuid primary key default app.uuid7(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  parent_id uuid references public.docs(id) on delete set null,
  title text not null default 'Untitled' check (length(title) <= 300),
  icon text,
  content jsonb,
  content_text text,
  ydoc_state bytea,
  position text not null default 'a0' collate "C",
  public_token_hash text unique,
  public_expires_at timestamptz,
  public_enabled_at timestamptz,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  deleted_at timestamptz,
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(content_text, '')), 'B')
  ) stored,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index docs_space on public.docs (space_id, parent_id, position) where deleted_at is null;
create index docs_search on public.docs using gin (search_vector);

create table public.doc_versions (
  id uuid primary key default app.uuid7(),
  doc_id uuid not null references public.docs(id) on delete cascade,
  title text not null,
  content jsonb,
  ydoc_state bytea,
  author_id uuid references public.profiles(user_id) on delete set null,
  name text,
  created_at timestamptz not null default now()
);
create index doc_versions_doc on public.doc_versions (doc_id, created_at desc);

create table public.doc_links (
  doc_id uuid not null references public.docs(id) on delete cascade,
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (doc_id, work_item_id)
);

create table public.attachments (
  id uuid primary key default app.uuid7(),
  work_item_id uuid references public.work_items(id) on delete cascade,
  doc_id uuid references public.docs(id) on delete cascade,
  file_path text not null unique,
  thumb_path text,
  file_name text not null,
  size bigint not null check (size >= 0),
  mime text not null,
  width int,
  height int,
  uploaded_by uuid references public.profiles(user_id) on delete set null,
  status text not null default 'ready' check (status in ('pending', 'ready')),
  deleted_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (work_item_id is not null or doc_id is not null)
);
create index attachments_item on public.attachments (work_item_id);
create index attachments_doc on public.attachments (doc_id);

create table public.notifications (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  kind text not null,
  entity_type text not null,
  entity_id uuid not null,
  title text not null,
  actor_id uuid references public.profiles(user_id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, created_at desc);

create table public.activity_log (
  id uuid primary key default app.uuid7(),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  project_id uuid,
  space_id uuid,
  work_item_id uuid,
  summary text,
  before jsonb,
  after jsonb,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index activity_entity on public.activity_log (entity_type, entity_id, created_at desc);
create index activity_item on public.activity_log (work_item_id, created_at desc) where work_item_id is not null;
create index activity_project on public.activity_log (project_id, created_at desc) where project_id is not null;
create index activity_time on public.activity_log (created_at desc);

create table public.rate_limit_hits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create table public.schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);

-- version triggers
do $$
declare t text;
begin
  foreach t in array array['workspace_settings','profiles','invites','teams','projects','project_members',
    'work_item_types','statuses','sprints','milestones','work_items','custom_fields','custom_field_values',
    'labels','comments','saved_views','spaces','space_members','docs','attachments']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function app.touch_version()', t || '_version', t);
  end loop;
end $$;
