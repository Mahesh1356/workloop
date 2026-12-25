-- Board and backlog cards name their parent ticket ("APCOG-1 AI control…").
-- planning_cards gets parent_key and parent_title at the end (a view can only gain
-- columns at the end). security_invoker: a parent the caller can't see stays empty.

create or replace view public.planning_cards with (security_invoker = true) as
  select wi.id, wi.project_id, wi.number, wi.title, wi.status_id, st.category, wi.priority, wi.assignee_id,
    wi.story_points, wi.type_id, t.level as type_level,
    coalesce((select array_agg(l.label_id order by l.label_id) from public.work_item_labels l where l.work_item_id = wi.id),
             '{}'::uuid[]) as label_ids,
    wi.start_date, wi.due_date, wi.is_blocked, wi.rank, wi.parent_id, wi.version, wi.sprint_id, wi.milestone_id,
    wi.completed_at, wi.updated_at,
    coalesce(rc.children, 0)::int as children, coalesce(rc.children_done, 0)::int as children_done,
    wi.form_id,
    par.key as parent_key, par.title as parent_title
  from public.work_items wi
  join public.statuses st on st.id = wi.status_id
  join public.work_item_types t on t.id = wi.type_id
  left join lateral (
    select count(*) as children, count(*) filter (where cs.category = 'done') as children_done
    from public.work_items c join public.statuses cs on cs.id = c.status_id
    where c.parent_id = wi.id and c.deleted_at is null
  ) rc on true
  left join lateral (
    select pp.key || '-' || pw.number as key, pw.title
    from public.work_items pw join public.projects pp on pp.id = pw.project_id
    where pw.id = wi.parent_id and pw.deleted_at is null
  ) par on true
  where wi.deleted_at is null;
revoke all on public.planning_cards from anon;
grant select on public.planning_cards to authenticated;

create or replace function public.planning_card_json(c public.planning_cards, p_key text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'number', c.number, 'key', p_key || '-' || c.number, 'title', c.title, 'status_id', c.status_id,
    'category', c.category, 'priority', c.priority, 'assignee_id', c.assignee_id, 'story_points', c.story_points,
    'type_id', c.type_id, 'labels', to_jsonb(c.label_ids), 'start_date', c.start_date, 'due_date', c.due_date,
    'is_blocked', c.is_blocked, 'rank', c.rank, 'parent_id', c.parent_id, 'version', c.version, 'sprint_id', c.sprint_id,
    'milestone_id', c.milestone_id, 'completed_at', c.completed_at, 'children', c.children, 'children_done', c.children_done,
    'form_id', c.form_id,
    'parent', case when c.parent_key is not null then jsonb_build_object('id', c.parent_id, 'key', c.parent_key, 'title', c.parent_title) end
  )
$$;

insert into public.schema_migrations (version) values ('20261226110000') on conflict do nothing;
