-- WL-19: dashboards each person arranges for themselves.
--
-- A dashboard has a name, a filter (dates and conditions, as in WL-18) and a list of widgets:
--   [{ id, kind, size: s|m|l|xl, title?, filter?: { range?, where? } }]
-- The API checks widget kinds, sizes and permissions (src/lib/shared/dashboard-widgets.ts);
-- the numbers in each widget are checked again by analytics_query on every request.
-- Only the owner sees or changes their dashboards for now; sharing arrives with WL-20.

create table if not exists public.dashboards (
  id uuid primary key default app.uuid7(),
  owner_id uuid not null default app.uid() references public.profiles(user_id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  filter jsonb not null default '{}'::jsonb check (jsonb_typeof(filter) = 'object'),
  widgets jsonb not null default '[]'::jsonb check (jsonb_typeof(widgets) = 'array' and jsonb_array_length(widgets) <= 24),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dashboards_owner on public.dashboards (owner_id, created_at);
create trigger dashboards_version before update on public.dashboards for each row execute function app.touch_version();

alter table public.dashboards enable row level security;
create policy dashboards_select on public.dashboards for select to authenticated using (owner_id = app.uid());
create policy dashboards_insert on public.dashboards for insert to authenticated
  with check (owner_id = app.uid() and app.ws_can('dashboard.view'));
create policy dashboards_update on public.dashboards for update to authenticated
  using (owner_id = app.uid()) with check (owner_id = app.uid());
create policy dashboards_delete on public.dashboards for delete to authenticated using (owner_id = app.uid());

-- The dashboard each person last opened, so the page opens on it next time.
create table if not exists public.dashboard_prefs (
  user_id uuid primary key default app.uid() references public.profiles(user_id) on delete cascade,
  current_id uuid references public.dashboards(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.dashboard_prefs enable row level security;
create policy dashboard_prefs_select on public.dashboard_prefs for select to authenticated using (user_id = app.uid());
create policy dashboard_prefs_insert on public.dashboard_prefs for insert to authenticated with check (user_id = app.uid());
create policy dashboard_prefs_update on public.dashboard_prefs for update to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

insert into public.schema_migrations (version) values ('20261227130000') on conflict do nothing;
