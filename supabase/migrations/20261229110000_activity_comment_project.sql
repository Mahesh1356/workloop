-- WL-41: activity entries for comments name their ticket. Comment rows carry the ticket but not
-- its project, so the project (shown and filtered on) now falls back to the ticket's own project.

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
    left join public.work_items wi on wi.id = l.work_item_id
    left join public.projects pr on pr.id = coalesce(l.project_id, wi.project_id)
    where (p_actor is null or l.actor_id = p_actor)
      and (p_entity_type is null or l.entity_type = p_entity_type)
      and (p_project is null or coalesce(l.project_id, wi.project_id) = p_project)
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

insert into public.schema_migrations (version) values ('20261229110000') on conflict do nothing;
