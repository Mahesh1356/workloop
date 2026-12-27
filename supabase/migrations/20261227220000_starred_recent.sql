-- Each person's starred and recently opened projects, doc spaces and forms. The sidebar lists
-- starred first, then recent, then the rest. Only the owner sees or changes their rows.
-- target_id isn't a foreign key (it points at three tables); readers only show targets the
-- person can still see, and rows for deleted targets are cleaned up when the target goes.

create table if not exists public.starred_items (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  kind text not null check (kind in ('project', 'space', 'form')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, target_id)
);

create table if not exists public.recent_items (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  kind text not null check (kind in ('project', 'space', 'form')),
  target_id uuid not null,
  visited_at timestamptz not null default now(),
  primary key (user_id, kind, target_id)
);
create index if not exists recent_items_user_kind_visited on public.recent_items (user_id, kind, visited_at desc);

alter table public.starred_items enable row level security;
alter table public.starred_items force row level security;
alter table public.recent_items enable row level security;
alter table public.recent_items force row level security;

drop policy if exists starred_items_own on public.starred_items;
create policy starred_items_own on public.starred_items for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());
drop policy if exists recent_items_own on public.recent_items;
create policy recent_items_own on public.recent_items for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

revoke all on public.starred_items, public.recent_items from anon;
grant select, insert, delete on public.starred_items to authenticated;
grant select, insert, update, delete on public.recent_items to authenticated;

-- Remember that I opened something, keeping my 20 latest per kind.
create or replace function public.touch_recent(p_kind text, p_target uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare me uuid := app.uid();
begin
  if me is null then return; end if;
  insert into public.recent_items (user_id, kind, target_id, visited_at) values (me, p_kind, p_target, now())
  on conflict (user_id, kind, target_id) do update set visited_at = excluded.visited_at;
  delete from public.recent_items r
  where r.user_id = me and r.kind = p_kind
    and r.target_id not in (select x.target_id from public.recent_items x where x.user_id = me and x.kind = p_kind order by x.visited_at desc limit 20);
end $$;
revoke execute on function public.touch_recent(text, uuid) from public, anon;
grant execute on function public.touch_recent(text, uuid) to authenticated;

-- Stars and recents go when what they point at is deleted for good.
create or replace function app.forget_starred_recent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.starred_items where kind = tg_argv[0] and target_id = old.id;
  delete from public.recent_items where kind = tg_argv[0] and target_id = old.id;
  return old;
end $$;
drop trigger if exists projects_forget_starred on public.projects;
create trigger projects_forget_starred after delete on public.projects for each row execute function app.forget_starred_recent('project');
drop trigger if exists spaces_forget_starred on public.spaces;
create trigger spaces_forget_starred after delete on public.spaces for each row execute function app.forget_starred_recent('space');
drop trigger if exists forms_forget_starred on public.forms;
create trigger forms_forget_starred after delete on public.forms for each row execute function app.forget_starred_recent('form');

insert into public.schema_migrations (version) values ('20261227220000') on conflict do nothing;
