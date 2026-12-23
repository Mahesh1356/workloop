-- The address people open Workloop at, saved at first-run setup (and confirmed by an admin
-- when it changes). Used for links in invites, notifications and chat apps when APP_URL isn't
-- set and the app isn't on Vercel (where Vercel's production domain is used instead).
alter table public.workspace_settings
  add column site_url text check (site_url is null or site_url ~ '^https?://[A-Za-z0-9.:\[\]-]+$');

insert into public.schema_migrations (version) values ('20261222210000') on conflict do nothing;
