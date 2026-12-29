-- WL-142: keep undated completed tickets visible when their status moves into Done.

create or replace function public.planning_board(p_key text, p_sprint text default 'active', p_filters jsonb default '{}')
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  pr record;
  v_scope text;
  v_sprint_id uuid;
  v_active public.sprints;
  v_selected public.sprints;
  f_assignees uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'assignees', '[]')))::uuid[];
  f_unassigned boolean := coalesce((p_filters->>'unassigned')::boolean, false);
  f_labels uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'labels', '[]')))::uuid[];
  f_priorities public.priority[] := array(select jsonb_array_elements_text(coalesce(p_filters->'priorities', '[]')))::public.priority[];
  f_types uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters->'types', '[]')))::uuid[];
  f_q text := nullif(trim(coalesce(p_filters->>'q', '')), '');
  f_blocked boolean := coalesce((p_filters->>'blocked')::boolean, false);
  f_has_assignee boolean;
  v_num int;
  out jsonb;
begin
  select * into pr from public.planning_project(p_key);
  if pr.id is null then return null; end if;
  f_has_assignee := cardinality(f_assignees) > 0 or f_unassigned;
  if f_q ~ '^[A-Za-z][A-Za-z0-9]*-[0-9]+$' then v_num := split_part(f_q, '-', 2)::int;
  elsif f_q ~ '^[0-9]{1,9}$' then v_num := f_q::int;
  end if;

  select * into v_active from public.sprints s where s.project_id = pr.id and s.state = 'active' limit 1;

  if pr.method = 'kanban' or p_sprint = 'all' then
    v_scope := 'all';
  elsif p_sprint = 'backlog' then
    v_scope := 'backlog';
  elsif p_sprint is null or p_sprint = '' or p_sprint = 'active' then
    if v_active.id is null then v_scope := 'none'; else v_scope := 'sprint'; v_sprint_id := v_active.id; end if;
  else
    begin
      v_sprint_id := p_sprint::uuid;
    exception when others then
      raise exception 'Unknown sprint' using errcode = 'WL400';
    end;
    select * into v_selected from public.sprints s where s.id = v_sprint_id and s.project_id = pr.id;
    if v_selected.id is null then raise exception 'Sprint not found' using errcode = 'WL404'; end if;
    v_scope := 'sprint';
  end if;

  with scope as (
    select c.* from public.planning_cards c
    where c.project_id = pr.id and c.type_level <> 'epic'
      and case v_scope
            when 'sprint' then c.sprint_id = v_sprint_id
            when 'backlog' then c.sprint_id is null
            when 'none' then false
            -- Reclassifying a status as done does not set a completion date on its tickets.
            else (c.category = 'done' and c.completed_at < now() - interval '14 days') is not true
          end
  ),
  filtered as (
    select c.* from scope c
    where (not f_has_assignee or c.assignee_id = any(f_assignees) or (f_unassigned and c.assignee_id is null))
      and (cardinality(f_labels) = 0 or c.label_ids && f_labels)
      and (cardinality(f_priorities) = 0 or c.priority = any(f_priorities))
      and (cardinality(f_types) = 0 or c.type_id = any(f_types))
      and (not f_blocked or c.is_blocked)
      and (f_q is null or strpos(lower(c.title), lower(f_q)) > 0 or c.number = v_num)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(public.planning_card_json(c, pr.key) order by c.rank, c.id) from filtered c), '[]'::jsonb),
    'status_counts', coalesce((select jsonb_object_agg(z.status_id, z.n) from (select status_id, count(*) n from scope group by status_id) z), '{}'::jsonb),
    'totals', (select jsonb_build_object('count', count(*), 'done_count', count(*) filter (where category = 'done'),
        'points_total', coalesce(sum(story_points), 0), 'points_done', coalesce(sum(story_points) filter (where category = 'done'), 0))
      from scope),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name,
        'avatar_path', p.avatar_path) order by p.display_name)
      from public.profiles p where p.user_id in (select distinct assignee_id from scope where assignee_id is not null)), '[]'::jsonb)
  ) into out;

  return out || public.planning_meta(pr.id) || jsonb_build_object(
    'project', jsonb_build_object('id', pr.id, 'key', pr.key, 'name', pr.name, 'icon', pr.icon, 'color', pr.color,
      'method', pr.method, 'estimate_type', pr.estimate_type, 'point_scale', to_jsonb(pr.point_scale),
      'sprint_days', pr.sprint_days, 'my_role', pr.my_role),
    'scope', v_scope,
    'sprint', case when v_scope = 'sprint' and v_selected.id is not null then public.planning_sprint_json(v_selected)
                   when v_scope = 'sprint' then public.planning_sprint_json(v_active) end,
    'active_sprint', case when v_active.id is not null then public.planning_sprint_json(v_active) end,
    'sprints', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'state', s.state,
        'start_at', s.start_at, 'end_at', s.end_at) order by (s.state = 'closed'), s.start_at nulls last, s.created_at)
      from (select * from public.sprints s0 where s0.project_id = pr.id and s0.state <> 'closed'
            union all
            (select * from public.sprints s1 where s1.project_id = pr.id and s1.state = 'closed' order by s1.completed_at desc limit 5)) s),
      '[]'::jsonb)
  );
end $$;

insert into public.schema_migrations (version) values ('20261229170000') on conflict do nothing;
