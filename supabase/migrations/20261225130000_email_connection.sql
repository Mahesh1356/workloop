-- WL-5, part 1: one email (SMTP) connection for the whole workspace.
--
-- Workspace admins ("settings.manage") set it up through the server, which
-- checks it (log in + a test email) before saving and keeps the password
-- sealed. Nothing here is readable from the browser except through the API.
-- Sending notification emails comes in part 2 and uses the same row: when the
-- server refuses the login later, status turns 'failing' and sending pauses.

create table public.email_connection (
  -- One row at most.
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  preset text not null default 'other' check (char_length(preset) <= 40),
  host text not null check (char_length(host) between 1 and 253),
  port int not null check (port in (465, 587)),
  username text not null check (char_length(username) between 1 and 320),
  from_name text not null check (char_length(from_name) between 1 and 100),
  from_address text not null check (char_length(from_address) between 3 and 320),
  status text not null default 'ok' check (status in ('ok', 'failing')),
  last_error text check (char_length(last_error) <= 500),
  last_checked_at timestamptz,
  failing_since timestamptz,
  updated_by uuid references public.profiles (user_id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.email_connection enable row level security;

-- Settings changes bump the version (so two admins can't overwrite each other);
-- check results (status, last_error, ...) don't.
create or replace function app.touch_email_connection_version() returns trigger
language plpgsql as $$
begin
  new.created_at := old.created_at;
  if (new.enabled, new.preset, new.host, new.port, new.username, new.from_name, new.from_address)
     is distinct from (old.enabled, old.preset, old.host, old.port, old.username, old.from_name, old.from_address) then
    new.version := old.version + 1;
    new.updated_at := now();
  else
    new.version := old.version;
  end if;
  return new;
end $$;
create trigger email_connection_version before update on public.email_connection
  for each row execute function app.touch_email_connection_version();

-- The sealed SMTP password.
create table public.email_connection_secrets (
  id boolean primary key default true check (id) references public.email_connection (id) on delete cascade,
  sealed text not null
);
alter table public.email_connection_secrets enable row level security;

insert into public.schema_migrations (version) values ('20261225130000') on conflict do nothing;
