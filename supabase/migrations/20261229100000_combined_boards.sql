-- WL-26: combined boards, one board for tickets from several projects (like Jira's).
--
-- A board is a name, a WQL query that picks its tickets, and a home project (where it sits in
-- the left menu). Columns are To do / In progress / Done by default (each status's category);
-- the owner can instead set their own columns, each grouping status names from any project:
--   columns: null | [{ name, statuses: ["In review", "QA", ...] }]
-- Cards always show the ticket's own status. Moving a card to a column sets the first status of
-- that ticket's own project that fits the column; that goes through the normal ticket move, so
-- project permissions apply.
-- A board is private to its owner until shared with people, teams or everyone. Viewers still see
-- only tickets they may see (row-level security on tickets); only the owner changes the board.

create table if not exists public.boards (
  id uuid primary key default app.uuid7(),
  owner_id uuid not null default app.uid() references public.profiles(user_id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  name text not null check (length(btrim(name)) between 1 and 80),
  wql text not null default '' check (length(wql) <= 2000),
  columns jsonb check (columns is null or (jsonb_typeof(columns) = 'array' and jsonb_array_length(columns) between 1 and 12)),
  swimlane text not null default 'none' check (swimlane in ('none', 'project', 'assignee')),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists boards_owner on public.boards (owner_id, created_at);
create index if not exists boards_project on public.boards (project_id);
drop trigger if exists boards_version on public.boards;
create trigger boards_version before update on public.boards for each row execute function app.touch_version();

create table if not exists public.board_shares (
  board_id uuid not null references public.boards(id) on delete cascade,
  target text not null check (target in ('everyone', 'team', 'user')),
  target_id uuid,
  created_at timestamptz not null default now(),
  check ((target = 'everyone') = (target_id is null))
);
create unique index if not exists board_shares_unique
  on public.board_shares (board_id, target, coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists board_shares_target on public.board_shares (target, target_id);

-- Shared with me by name, through a team I'm in, or with everyone.
create or replace function app.board_shared_with_me(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.board_shares s
    where s.board_id = p_id
      and (s.target = 'everyone'
        or (s.target = 'user' and s.target_id = app.uid())
        or (s.target = 'team' and exists (
              select 1 from public.team_members tm join public.teams t on t.id = tm.team_id and t.deleted_at is null
              where tm.team_id = s.target_id and tm.user_id = app.uid())))
  )
$$;

alter table public.boards enable row level security;
alter table public.board_shares enable row level security;

drop policy if exists boards_select on public.boards;
create policy boards_select on public.boards for select to authenticated
  using (owner_id = app.uid() or app.board_shared_with_me(id));
drop policy if exists boards_insert on public.boards;
create policy boards_insert on public.boards for insert to authenticated with check (owner_id = app.uid());
drop policy if exists boards_update on public.boards;
create policy boards_update on public.boards for update to authenticated
  using (owner_id = app.uid()) with check (owner_id = app.uid());
drop policy if exists boards_delete on public.boards;
create policy boards_delete on public.boards for delete to authenticated using (owner_id = app.uid());

-- Owners see who their boards are shared with. Changes go through board_set_shares.
drop policy if exists board_shares_select on public.board_shares;
create policy board_shares_select on public.board_shares for select to authenticated
  using (exists (select 1 from public.boards b where b.id = board_id and b.owner_id = app.uid()));

revoke all on public.boards, public.board_shares from anon;
grant select, insert, update, delete on public.boards to authenticated;
grant select on public.board_shares to authenticated;

-- Replace who a board is shared with.
create or replace function public.board_set_shares(p_id uuid, p_everyone boolean, p_teams uuid[], p_users uuid[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  owner uuid;
  teams uuid[] := array(select distinct x from unnest(coalesce(p_teams, '{}')) x);
  users uuid[] := array(select distinct x from unnest(coalesce(p_users, '{}')) x where x <> me);
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select b.owner_id into owner from public.boards b where b.id = p_id;
  if owner is null or owner <> me then raise exception 'Board not found' using errcode = 'P0002'; end if;
  if cardinality(teams) > 50 or cardinality(users) > 200 then
    raise exception 'Too many to share with at once' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(teams) x where not exists (select 1 from public.teams t where t.id = x and t.deleted_at is null)) then
    raise exception 'Unknown team' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(users) x where not exists (select 1 from public.profiles p where p.user_id = x and p.deactivated_at is null)) then
    raise exception 'Unknown person' using errcode = '22023';
  end if;

  delete from public.board_shares where board_id = p_id;
  if coalesce(p_everyone, false) then
    insert into public.board_shares (board_id, target) values (p_id, 'everyone');
  end if;
  insert into public.board_shares (board_id, target, target_id) select p_id, 'team', x from unnest(teams) x;
  insert into public.board_shares (board_id, target, target_id) select p_id, 'user', x from unnest(users) x;
  return jsonb_build_object('everyone', coalesce(p_everyone, false), 'teams', to_jsonb(teams), 'people', to_jsonb(users));
end $$;

revoke execute on function app.board_shared_with_me(uuid), public.board_set_shares(uuid, boolean, uuid[], uuid[]) from public, anon;
grant execute on function app.board_shared_with_me(uuid), public.board_set_shares(uuid, boolean, uuid[], uuid[]) to authenticated;

-- Boards can be starred and show in recents, like projects, doc spaces and forms.
alter table public.starred_items drop constraint if exists starred_items_kind_check;
alter table public.starred_items add constraint starred_items_kind_check check (kind in ('project', 'space', 'form', 'board'));
alter table public.recent_items drop constraint if exists recent_items_kind_check;
alter table public.recent_items add constraint recent_items_kind_check check (kind in ('project', 'space', 'form', 'board'));
drop trigger if exists boards_forget_starred on public.boards;
create trigger boards_forget_starred after delete on public.boards for each row execute function app.forget_starred_recent('board');

insert into public.schema_migrations (version) values ('20261229100000') on conflict do nothing;
