-- Each person's own arrangement, the same on every project: the order of the project tabs
-- and the project overview widgets. Missing means the standard order and overview.

create table if not exists public.ui_layouts (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  project_tabs text[] check (project_tabs is null or cardinality(project_tabs) <= 30),
  project_overview jsonb check (project_overview is null or (jsonb_typeof(project_overview) = 'array' and jsonb_array_length(project_overview) <= 24)),
  updated_at timestamptz not null default now()
);
alter table public.ui_layouts enable row level security;

drop policy if exists ui_layouts_select on public.ui_layouts;
create policy ui_layouts_select on public.ui_layouts for select to authenticated using (user_id = app.uid());
drop policy if exists ui_layouts_insert on public.ui_layouts;
create policy ui_layouts_insert on public.ui_layouts for insert to authenticated with check (user_id = app.uid());
drop policy if exists ui_layouts_update on public.ui_layouts;
create policy ui_layouts_update on public.ui_layouts for update to authenticated using (user_id = app.uid()) with check (user_id = app.uid());
grant select, insert, update on public.ui_layouts to authenticated;

insert into public.schema_migrations (version) values ('20261227180000') on conflict do nothing;
