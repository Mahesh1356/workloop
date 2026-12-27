-- WL-17: who may see other people's numbers on the dashboard.
--
-- Four new workspace permissions, ticked on roles in Settings › Roles:
--   analytics.people_teams     people in teams they lead
--   analytics.people_projects  people in projects they lead
--   analytics.people_all       everyone
--   dashboards.share           share dashboards (used by WL-20)
-- Owner and Admin always have them. Members can be given them through a custom role.
-- Teams get leads (a team can have more than one).
-- Everyone always sees their own numbers. Project access still filters every number.

-- ---------------------------------------------------------------- permissions
create or replace function app.ws_perms_allowed(p_base text) returns text[]
language sql immutable as $$
  select case p_base
    when 'owner' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage',
                            'analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share']
    when 'admin' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage',
                            'analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share']
    when 'member' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use',
                             'analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share']
    when 'guest' then array['ai.use']
    else array[]::text[] end
$$;

-- The built-in Owner and Admin roles hold everything. The built-in Member role doesn't
-- get them: admins tick them on a custom role (for example "Team lead").
update public.roles
set permissions = array(select distinct x from unnest(permissions || array['analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share']) x order by x)
where scope = 'workspace' and is_system and key in ('owner', 'admin');

-- ---------------------------------------------------------------- team leads
alter table public.team_members add column if not exists is_lead boolean not null default false;
drop policy if exists team_members_update on public.team_members;
create policy team_members_update on public.team_members for update to authenticated
  using (app.is_admin()) with check (app.is_admin());

create or replace function public.teams_overview()
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'version', t.version, 'created_at', t.created_at,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name, 'email', p.email,
                                          'avatar_path', p.avatar_path, 'is_lead', tm.is_lead)
                       order by tm.is_lead desc, lower(p.display_name))
      from public.team_members tm join public.profiles p on p.user_id = tm.user_id
      where tm.team_id = t.id
    ), '[]'::jsonb),
    'project_count', (select count(*) from public.project_members pm where pm.team_id = t.id)
  ) order by lower(t.name)), '[]'::jsonb)
  from public.teams t
  where t.deleted_at is null
$$;

-- ---------------------------------------------------------------- whose numbers I may see
-- Me; everyone with people_all; people in teams I lead with people_teams; people in
-- projects I lead (directly or through a team) with people_projects.
create or replace function app.visible_people() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (select app.uid() as id, coalesce(app.ws_perms_for(app.uid()), array[]::text[]) as perms)
  select p.user_id
  from public.profiles p, me
  where me.id is not null
    and (p.user_id = me.id
      or 'analytics.people_all' = any (me.perms)
      or ('analytics.people_teams' = any (me.perms) and exists (
            select 1
            from public.team_members lead
            join public.teams t on t.id = lead.team_id and t.deleted_at is null
            join public.team_members tm on tm.team_id = lead.team_id
            where lead.user_id = me.id and lead.is_lead and tm.user_id = p.user_id))
      or ('analytics.people_projects' = any (me.perms) and exists (
            select 1
            from public.projects pj
            join public.project_members pm on pm.project_id = pj.id
            where pj.lead_id = me.id and pj.deleted_at is null
              and (pm.user_id = p.user_id
                or pm.team_id in (select tm.team_id from public.team_members tm where tm.user_id = p.user_id)))))
$$;

create or replace function app.can_see_person(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and (p_user = app.uid() or exists (select 1 from app.visible_people() v where v = p_user))
$$;

-- What the dashboard needs to know: how far I can see, and who (for the Person filter).
create or replace function public.dashboard_people() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'scope', case
      when 'analytics.people_all' = any (coalesce(app.ws_perms_for(app.uid()), array[]::text[])) then 'everyone'
      when coalesce(app.ws_perms_for(app.uid()), array[]::text[]) && array['analytics.people_teams','analytics.people_projects'] then 'some'
      else 'me' end,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name, 'avatar_path', p.avatar_path)
                       order by lower(p.display_name))
      from public.profiles p
      where p.user_id in (select app.visible_people()) and p.deactivated_at is null and p.workspace_role <> 'guest'
    ), '[]'::jsonb))
$$;

-- ---------------------------------------------------------------- dashboard checks
-- Totals across projects need "See the dashboard". One person's numbers need that the
-- caller may see that person (always true for themselves).
create or replace function app.dash_require(p_person uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.uid() is null then raise exception 'sign in required' using errcode = '42501'; end if;
  if p_person is null then
    if not app.ws_can('dashboard.view') then
      raise exception 'Your role doesn''t allow this' using errcode = '42501';
    end if;
  elsif not app.can_see_person(p_person) then
    raise exception 'You can''t see this person''s numbers' using errcode = '42501';
  end if;
end $$;

-- Workload per person, now only for people the caller may see.
create or replace function public.dashboard_workload(p_project uuid default null, p_person uuid default null,
  p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  t date := coalesce(p_to, today);
  f date := coalesce(p_from, coalesce(p_to, today) - 83);
  span int;
  res jsonb;
begin
  perform app.dash_require(p_person);
  if f > t then raise exception 'from must be before to' using errcode = '22023'; end if;
  span := t - f + 1;
  with scope as (select id from app.dash_scope(p_project)),
  visible as (select v as user_id from app.visible_people() v),
  items as (
    select wi.id, wi.assignee_id, wi.status_id, wi.created_at, wi.due_date, wi.completed_at, wi.story_points,
      st.category, (st.category = 'in_progress' and st.name ~* 'review') as in_review
    from public.work_items wi join public.statuses st on st.id = wi.status_id
    join public.work_item_types ty on ty.id = wi.type_id and ty.level <> 'epic'
    where wi.project_id in (select id from scope) and wi.deleted_at is null and wi.assignee_id is not null
      and (p_person is null or wi.assignee_id = p_person)
      and wi.assignee_id in (select user_id from visible)),
  ages as (
    select i.assignee_id, i.in_review,
      extract(epoch from now() - coalesce((
        select max(a.created_at) from public.activity_log a
        where a.work_item_id = i.id and a.entity_type = 'work_items' and a.after ? 'status_id'), i.created_at)) / 86400.0 as days
    from items i where i.category = 'in_progress'),
  per as (
    select i.assignee_id,
      count(*) filter (where i.category <> 'done') as open,
      count(*) filter (where i.category <> 'done' and i.due_date < today) as overdue,
      count(*) filter (where i.category = 'in_progress' and not i.in_review) as in_progress,
      count(*) filter (where i.in_review) as in_review,
      coalesce(sum(i.story_points) filter (where i.category <> 'done'), 0) as open_points,
      count(*) filter (where i.category = 'done' and (i.completed_at at time zone 'utc')::date between f and t) as done,
      count(*) filter (where i.category = 'done' and (i.completed_at at time zone 'utc')::date between f - span and f - 1) as done_prev
    from items i group by i.assignee_id),
  age as (
    select assignee_id,
      round(avg(days) filter (where not in_review)::numeric, 1) as avg_days_in_progress,
      round(avg(days) filter (where in_review)::numeric, 1) as avg_days_in_review
    from ages group by assignee_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path,
      'open', per.open, 'overdue', per.overdue, 'in_progress', per.in_progress, 'in_review', per.in_review,
      'open_points', per.open_points, 'done', per.done, 'done_prev', per.done_prev,
      'avg_days_in_progress', age.avg_days_in_progress, 'avg_days_in_review', age.avg_days_in_review
    ) order by lower(pr.display_name)), '[]'::jsonb)
  into res
  from per join public.profiles pr on pr.user_id = per.assignee_id
  left join age on age.assignee_id = per.assignee_id
  where per.open > 0 or per.done > 0 or per.done_prev > 0;
  return jsonb_build_object('from', f, 'to', t, 'people', res);
end $$;

revoke execute on function app.visible_people(), app.can_see_person(uuid), public.dashboard_people() from public, anon;
grant execute on function app.visible_people(), app.can_see_person(uuid), public.dashboard_people() to authenticated;

insert into public.schema_migrations (version) values ('20261227100000') on conflict do nothing;
