-- Background writes to workspace_settings (the update check, the trash clean-up
-- timestamp, the installed version) no longer bump its version. They raced with
-- the first save in onboarding on a new deploy and showed "Someone else saved a
-- newer version" although nobody had.
create or replace function app.keep_settings_version() returns trigger
language plpgsql as $$
declare system text[] := array['version','updated_at','latest_version','latest_checked_at','latest_notes',
                               'latest_url','latest_security','trash_purged_at','installed_version'];
begin
  if (to_jsonb(new) - system) = (to_jsonb(old) - system) then
    new.version := old.version;
    new.updated_at := old.updated_at;
  end if;
  return new;
end $$;
-- Runs after workspace_settings_version (triggers fire in name order).
create trigger workspace_settings_zz_keep_version before update on public.workspace_settings
  for each row execute function app.keep_settings_version();

insert into public.schema_migrations (version) values ('20261222180000') on conflict do nothing;
