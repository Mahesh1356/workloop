-- One-click updates: a GitHub token (encrypted, "Actions: write" on the admin's own copy
-- of Workloop) that lets the app start the "Update Workloop" workflow. One row, id = 1.
-- No policies: only the service role reads or writes it; the API checks the admin's permission.
create table public.update_link (
  id int primary key default 1 check (id = 1),
  repo text check (repo is null or repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  token_sealed text,
  token_hint text,
  auto_update boolean not null default false,
  connected_by uuid references public.profiles (user_id) on delete set null,
  connected_at timestamptz,
  run_id bigint,
  run_version text,
  run_url text,
  run_started_at timestamptz,
  run_by uuid references public.profiles (user_id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.update_link (id) values (1) on conflict do nothing;
alter table public.update_link enable row level security;
revoke all on public.update_link from anon, authenticated;
grant select, insert, update, delete on public.update_link to service_role;

insert into public.schema_migrations (version) values ('20261222220000') on conflict do nothing;
