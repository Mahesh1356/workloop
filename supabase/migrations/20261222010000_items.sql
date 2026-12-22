-- Tickets (work items): read helpers for the list, detail, my-work and inbox screens.
-- Everything is security invoker, so the caller's RLS applies to every row.

-- Resolve a project key (or an old key kept as an alias) in one query.
create or replace function public.project_by_key(p_key text) returns setof public.projects
language sql stable security invoker set search_path = '' as $$
  select p.* from public.projects p
  where p.deleted_at is null
    and (p.key = upper(p_key)
         or p.id = (select a.project_id from public.project_key_aliases a where a.key = upper(p_key)))
  order by (p.key = upper(p_key)) desc
  limit 1
$$;

-- Flat ticket rows for lists and boards: key, status category, label ids and
-- sub-task roll-up, so filtering and sorting stay in PostgREST.
create or replace view public.work_item_list with (security_invoker = true) as
  select wi.id, wi.project_id, p.key as project_key, p.name as project_name, p.color as project_color, p.icon as project_icon,
    (p.archived_at is null and p.deleted_at is null) as project_active,
    wi.number, p.key || '-' || wi.number as key, wi.title, wi.type_id, wi.status_id,
    st.category as status_category, st.position as status_position,
    wi.priority, wi.assignee_id, wi.reporter_id, wi.parent_id, wi.sprint_id, sp.state as sprint_state, wi.milestone_id,
    wi.story_points, wi.start_date, wi.due_date, wi.rank, wi.is_blocked, wi.pr_url, wi.completed_at,
    wi.version, wi.created_at, wi.updated_at, wi.deleted_at, wi.search_vector,
    coalesce((select array_agg(l.label_id order by l.created_at) from public.work_item_labels l where l.work_item_id = wi.id), '{}'::uuid[]) as label_ids,
    (select count(*) from public.work_items c where c.parent_id = wi.id and c.deleted_at is null)::int as children,
    (select count(*) from public.work_items c join public.statuses cs on cs.id = c.status_id
      where c.parent_id = wi.id and c.deleted_at is null and cs.category = 'done')::int as children_done
  from public.work_items wi
  join public.projects p on p.id = wi.project_id
  join public.statuses st on st.id = wi.status_id
  left join public.sprints sp on sp.id = wi.sprint_id;

grant select on public.work_item_list to authenticated;

-- Cheap change marker for a project's ticket list (drives ETag / 304 replies).
create or replace function public.items_etag(p_project uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select concat_ws(':',
    (select count(*) || '.' || coalesce(extract(epoch from max(wi.updated_at))::text, '0') from public.work_items wi where wi.project_id = p_project),
    (select coalesce(extract(epoch from max(s.updated_at))::text, '0') from public.statuses s where s.project_id = p_project),
    (select coalesce(extract(epoch from max(s.updated_at))::text, '0') from public.sprints s where s.project_id = p_project))
$$;

-- Defaults for a new ticket: first "to do" status, Task and Sub-task types, last rank.
create or replace function public.item_create_defaults(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'status_id', (select s.id from public.statuses s where s.project_id = p_project
                  order by (s.category = 'todo') desc, s.position, s.created_at limit 1),
    'type_id', (select t.id from public.work_item_types t where t.project_id = p_project and not t.hidden and t.level = 'standard'
                order by (lower(t.name) = 'task') desc, t.position limit 1),
    'subtask_type_id', (select t.id from public.work_item_types t where t.project_id = p_project and not t.hidden and t.level = 'subtask'
                order by t.position limit 1),
    'last_rank', (select wi.rank from public.work_items wi where wi.project_id = p_project order by wi.rank desc limit 1)
  )
$$;

-- Notifications with what the inbox needs to open the right ticket or doc.
create or replace view public.my_notifications with (security_invoker = true) as
  select n.id, n.user_id, n.kind, n.entity_type, n.entity_id, n.title, n.actor_id, n.read_at, n.created_at,
    p.key as project_key, wi.number as item_number, wi.title as item_title, d.space_id as doc_space_id,
    a.display_name as actor_name, a.avatar_path as actor_avatar_path
  from public.notifications n
  left join public.profiles a on a.user_id = n.actor_id
  left join public.work_items wi on n.entity_type = 'work_item' and wi.id = n.entity_id
  left join public.projects p on p.id = wi.project_id
  left join public.docs d on n.entity_type = 'doc' and d.id = n.entity_id;

grant select on public.my_notifications to authenticated;

-- Activity rows of child tables (labels, comments, links, attachments) carry the
-- ticket id but no project id; let anyone who can see the ticket read them.
drop policy if exists activity_item_select on public.activity_log;
create policy activity_item_select on public.activity_log for select to authenticated
  using (work_item_id is not null and app.can_view_project(app.item_project(work_item_id)));

grant execute on function public.project_by_key(text), public.items_etag(uuid), public.item_create_defaults(uuid) to authenticated;

insert into public.schema_migrations (version) values ('20261222010000') on conflict do nothing;
