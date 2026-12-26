-- WL-24: basic time tracking. People log time spent on a ticket (how long, which day, a note).
-- The ticket's hours estimate (estimate_hours) is the original estimate; time spent is the sum
-- of its logs, and time left is the estimate minus time spent.
-- Who can: anyone who can edit the ticket's project logs time; you edit and delete your own
-- logs; project admins can fix or remove anyone's.

create table if not exists public.work_logs (
  id uuid primary key default app.uuid7(),
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  user_id uuid not null default app.uid() references public.profiles(user_id) on delete cascade,
  minutes int not null check (minutes between 1 and 14400),
  spent_on date not null default current_date,
  note text check (note is null or char_length(note) <= 2000),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists work_logs_item_idx on public.work_logs (work_item_id, spent_on desc, created_at desc);
create index if not exists work_logs_user_idx on public.work_logs (user_id, spent_on desc);

create or replace trigger work_logs_version before update on public.work_logs
  for each row execute function app.touch_version();

alter table public.work_logs enable row level security;

create policy work_logs_select on public.work_logs for select to authenticated
  using (app.can_view_project(app.item_project(work_item_id)));
create policy work_logs_insert on public.work_logs for insert to authenticated
  with check (user_id = app.uid() and app.can_edit_project(app.item_project(work_item_id)));
create policy work_logs_update on public.work_logs for update to authenticated
  using ((user_id = app.uid() and app.can_edit_project(app.item_project(work_item_id))) or app.is_project_admin(app.item_project(work_item_id)))
  with check ((user_id = app.uid() and app.can_edit_project(app.item_project(work_item_id))) or app.is_project_admin(app.item_project(work_item_id)));
create policy work_logs_delete on public.work_logs for delete to authenticated
  using ((user_id = app.uid() and app.can_edit_project(app.item_project(work_item_id))) or app.is_project_admin(app.item_project(work_item_id)));

grant select, insert, update, delete on public.work_logs to authenticated;

-- A log can't move to another ticket or person.
create or replace function app.work_logs_fixed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.work_item_id <> old.work_item_id or new.user_id <> old.user_id then
    raise exception 'A time log stays on its ticket and person.' using errcode = 'WL400';
  end if;
  return new;
end $$;

create or replace trigger work_logs_fixed before update on public.work_logs
  for each row execute function app.work_logs_fixed();

insert into public.schema_migrations (version) values ('20261228120000') on conflict do nothing;
