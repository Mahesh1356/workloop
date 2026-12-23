-- Ticket history names GitHub when a GitHub push or pull request changed a
-- ticket (instead of "Someone"), and GitHub's own history rows follow the
-- history on/off switch like every other change.

alter table public.activity_log add column if not exists actor_label text
  check (actor_label is null or actor_label in ('github', 'system'));

-- github_ingest runs inside this wrapper, which marks the transaction so every
-- activity row written during it (status moves included) is labelled GitHub.
alter function public.github_ingest(uuid, text, text, text, text, jsonb, text) rename to github_ingest_inner;
revoke execute on function public.github_ingest_inner(uuid, text, text, text, text, jsonb, text) from public, anon, authenticated, service_role;

create or replace function public.github_ingest(p_connection uuid, p_delivery text, p_event text, p_action text,
  p_repo text, p_refs jsonb, p_message text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('app.actor_label', 'github', true);
  return public.github_ingest_inner(p_connection, p_delivery, p_event, p_action, p_repo, p_refs, p_message);
end $$;
revoke execute on function public.github_ingest(uuid, text, text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.github_ingest(uuid, text, text, text, text, jsonb, text) to service_role;

create or replace function app.label_activity_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lbl text := nullif(current_setting('app.actor_label', true), '');
begin
  if new.actor_id is null and new.actor_label is null and lbl in ('github', 'system') then
    new.actor_label := lbl;
  end if;
  -- GitHub's own link rows obey the history switch (permission rows never come from here).
  if new.action = 'github' then
    new.actor_label := 'github';
    if not app.history_enabled() then return null; end if;
  end if;
  return new;
end $$;

drop trigger if exists activity_log_actor_label on public.activity_log;
create trigger activity_log_actor_label before insert on public.activity_log
  for each row execute function app.label_activity_actor();

-- The workspace activity screen shows the label too.
create or replace function public.admin_activity(
  p_actor uuid default null,
  p_entity_type text default null,
  p_project uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 50
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100);
  rows jsonb;
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x order by x->>'created_at' desc, x->>'id' desc), '[]'::jsonb) into rows
  from (
    select jsonb_build_object(
      'id', l.id,
      'created_at', l.created_at,
      'action', l.action,
      'entity_type', l.entity_type,
      'entity_id', l.entity_id,
      'summary', l.summary,
      'actor_label', case when l.action = 'github' then 'github' else l.actor_label end,
      'before', l.before,
      'after', l.after,
      'actor', case when pa.user_id is null then null
                    else jsonb_build_object('user_id', pa.user_id, 'display_name', pa.display_name, 'avatar_path', pa.avatar_path) end,
      'project', case when pr.id is null then null else jsonb_build_object('id', pr.id, 'key', pr.key, 'name', pr.name) end,
      'item', case when wi.id is null then null else jsonb_build_object('id', wi.id, 'number', wi.number, 'title', wi.title) end,
      'label', coalesce(l.after->>'title', l.before->>'title', l.after->>'name', l.before->>'name',
                        l.after->>'display_name', l.before->>'display_name', l.after->>'email', l.before->>'email',
                        case l.entity_type when 'profiles' then pe.display_name
                                           when 'teams' then (select t.name from public.teams t where t.id = l.entity_id)
                                           when 'team_members' then (select t.name from public.teams t where t.id = l.entity_id)
                                           when 'docs' then (select d.title from public.docs d where d.id = l.entity_id)
                                           when 'sprints' then (select s.name from public.sprints s where s.id = l.entity_id)
                                           when 'milestones' then (select m.name from public.milestones m where m.id = l.entity_id)
                                           when 'spaces' then (select sp.name from public.spaces sp where sp.id = l.entity_id)
                                           else null end),
      'subject', case when l.entity_type in ('project_members', 'space_members', 'team_members') then
                   (select ps.display_name from public.profiles ps
                     where ps.user_id = nullif(coalesce(l.after->>'user_id', l.before->>'user_id'), '')::uuid)
                 else null end
    ) as x
    from public.activity_log l
    left join public.profiles pa on pa.user_id = l.actor_id
    left join public.profiles pe on l.entity_type = 'profiles' and pe.user_id = l.entity_id
    left join public.projects pr on pr.id = l.project_id
    left join public.work_items wi on wi.id = l.work_item_id
    where (p_actor is null or l.actor_id = p_actor)
      and (p_entity_type is null or l.entity_type = p_entity_type)
      and (p_project is null or l.project_id = p_project)
      and (p_from is null or l.created_at >= p_from)
      and (p_to is null or l.created_at < p_to)
      and (p_before is null or (l.created_at, l.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by l.created_at desc, l.id desc
    limit lim + 1
  ) s;
  return jsonb_build_object(
    'entries', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (select e from jsonb_array_elements(rows) with ordinality as t(e, n) where n <= lim order by n) z),
    'has_more', jsonb_array_length(rows) > lim
  );
end $$;
revoke execute on function public.admin_activity(uuid, text, uuid, timestamptz, timestamptz, timestamptz, uuid, int) from public, anon;
grant execute on function public.admin_activity(uuid, text, uuid, timestamptz, timestamptz, timestamptz, uuid, int) to authenticated;

insert into public.schema_migrations (version) values ('20261222060000') on conflict do nothing;


insert into public.schema_migrations (version) values ('20261222130000') on conflict do nothing;
