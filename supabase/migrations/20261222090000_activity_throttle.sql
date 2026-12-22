-- Doc autosave runs every few seconds while someone types. Keep one "edited the
-- page" activity row per person per page per 5 minutes, so the history stays
-- readable and small on the Supabase free plan. Title, move and trash changes
-- are always kept.

create or replace function app.throttle_doc_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.entity_type = 'docs' and new.action = 'update'
     and coalesce(new.summary, '') in ('content', 'updated_by', 'content,updated_by', 'updated_by,content')
     and exists (
       select 1 from public.activity_log a
       where a.entity_type = 'docs' and a.entity_id = new.entity_id
         and a.actor_id is not distinct from new.actor_id
         and a.action = 'update'
         and a.created_at > now() - interval '5 minutes'
     ) then
    return null;
  end if;
  return new;
end $$;

drop trigger if exists activity_log_throttle_docs on public.activity_log;
create trigger activity_log_throttle_docs before insert on public.activity_log
  for each row execute function app.throttle_doc_activity();

insert into public.schema_migrations (version) values ('20261222090000') on conflict do nothing;
