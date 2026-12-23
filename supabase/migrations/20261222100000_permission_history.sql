-- Permission history: who was invited, who got which role, who joined or left
-- a team, project or docs space, and visibility changes are always written to
-- the activity log, even when an admin turns history recording off.

create or replace function app.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b jsonb;
  a jsonb;
  r jsonb;
  act text := lower(tg_op);
  changed text[];
begin
  if tg_table_name <> 'workspace_settings' and not app.history_enabled() and not (
    -- Permission changes are always recorded, even with history off:
    -- invites, workspace roles and deactivation, and who belongs to what.
    tg_table_name in ('invites', 'team_members', 'project_members', 'space_members')
    or (tg_table_name = 'profiles' and (tg_op <> 'UPDATE'
        or (to_jsonb(new)->'workspace_role') is distinct from (to_jsonb(old)->'workspace_role')
        or (to_jsonb(new)->'deactivated_at') is distinct from (to_jsonb(old)->'deactivated_at')))
    or (tg_table_name in ('projects', 'spaces') and tg_op = 'UPDATE'
        and (to_jsonb(new)->'visibility') is distinct from (to_jsonb(old)->'visibility'))
  ) then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then b := app.strip_heavy(to_jsonb(old)); end if;
  if tg_op in ('UPDATE', 'INSERT') then a := app.strip_heavy(to_jsonb(new)); end if;
  if tg_op = 'UPDATE' then
    select array_agg(k) into changed from jsonb_object_keys(a) k where (a->k) is distinct from (b->k);
    -- content-only edits (descriptions, doc bodies) still count
    if changed is null then
      if (to_jsonb(new)->'description') is distinct from (to_jsonb(old)->'description') then changed := array['description'];
      elsif (to_jsonb(new)->'content') is distinct from (to_jsonb(old)->'content') then changed := array['content'];
      elsif (to_jsonb(new)->'body') is distinct from (to_jsonb(old)->'body') then changed := array['body'];
      else return null;
      end if;
    end if;
    if a ? 'deleted_at' and (b->>'deleted_at') is null and (a->>'deleted_at') is not null then act := 'trash';
    elsif a ? 'deleted_at' and (b->>'deleted_at') is not null and (a->>'deleted_at') is null then act := 'restore';
    end if;
    -- keep only changed keys
    b := (select coalesce(jsonb_object_agg(k, b->k), '{}') from unnest(changed) k where b ? k);
    a := (select coalesce(jsonb_object_agg(k, a->k), '{}') from unnest(changed) k where a ? k);
  end if;
  r := coalesce(to_jsonb(new), to_jsonb(old));
  insert into public.activity_log (actor_id, action, entity_type, entity_id, project_id, space_id, work_item_id, summary, before, after)
  values (
    coalesce(app.uid(), nullif(app.claims()->>'sub', '')::uuid),
    act,
    tg_table_name,
    case when (r->>'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (r->>'id')::uuid
         when tg_table_name = 'profiles' then (r->>'user_id')::uuid
         when tg_table_name = 'team_members' then (r->>'team_id')::uuid
         else null end,
    case when tg_table_name = 'projects' then (r->>'id')::uuid else nullif(r->>'project_id', '')::uuid end,
    case when tg_table_name = 'spaces' then (r->>'id')::uuid
         when tg_table_name = 'docs' then nullif(r->>'space_id', '')::uuid
         else nullif(r->>'space_id', '')::uuid end,
    case when tg_table_name = 'work_items' then (r->>'id')::uuid else nullif(r->>'work_item_id', '')::uuid end,
    array_to_string(changed, ','),
    b, a
  );
  return null;
end $$;

insert into public.schema_migrations (version) values ('20261222100000') on conflict do nothing;
