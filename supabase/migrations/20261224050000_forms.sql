-- Forms: a section like Docs where people build forms, share them with the
-- workspace, one project's members or anyone with the link, and collect
-- responses. A form can turn every response into a ticket in a project, and a
-- form manager can turn a single response into a ticket by hand.
--
-- Tickets made from a form keep form_id and form_response_id, so the app shows
-- a "Form" badge, a "From form" block and a Form filter. form_responses.source
-- says where a response was filled (web for now; Slack and Teams can be added
-- later without changing the tables).

-- ---------------------------------------------------------------- permission
-- New workspace permission "forms.create" for owners, admins and members.
create or replace function app.ws_perms_allowed(p_base text) returns text[]
language sql immutable as $$
  select case p_base
    when 'owner' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage']
    when 'admin' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage']
    when 'member' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use']
    when 'guest' then array['ai.use']
    else array[]::text[] end
$$;

update public.roles set permissions = array_append(permissions, 'forms.create')
where scope = 'workspace' and key in ('owner', 'admin', 'member') and not ('forms.create' = any (permissions));

-- ---------------------------------------------------------------- forms
create table public.forms (
  id uuid primary key default app.uuid7(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  -- [{ id, type, label, help, required, options[], max }]
  fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 50),
  -- Who can fill it: workspace members, the members of one project, or anyone with the link.
  access text not null default 'workspace' check (access in ('workspace', 'project', 'public')),
  access_project_id uuid references public.projects (id) on delete set null,
  -- The link is /f/<slug> for every kind of form; public forms open without signing in.
  slug text not null unique default rtrim(replace(replace(encode(extensions.gen_random_bytes(16), 'base64'), '+', '-'), '/', '_'), '='),
  accepting boolean not null default true,
  thank_you text not null default '' check (char_length(thank_you) <= 1000),
  -- "Create a ticket for every response"
  ticket_enabled boolean not null default false,
  ticket_project_id uuid references public.projects (id) on delete set null,
  ticket_status_id uuid references public.statuses (id) on delete set null,
  ticket_type_id uuid references public.work_item_types (id) on delete set null,
  -- { title_field, description_field, priority_field, due_field, priority, assignee_id, include_all }
  ticket_map jsonb not null default '{}'::jsonb check (jsonb_typeof(ticket_map) = 'object'),
  response_count int not null default 0,
  last_response_at timestamptz,
  created_by uuid references public.profiles (user_id) on delete set null default app.uid(),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (access <> 'project' or access_project_id is not null),
  check (not ticket_enabled or ticket_project_id is not null)
);
create index forms_created_by on public.forms (created_by) where deleted_at is null;
create index forms_access_project on public.forms (access_project_id) where access_project_id is not null;
create trigger forms_version before update on public.forms for each row execute function app.touch_version();

-- The slug is fixed (links already sent keep working); the counters are written by submit_form_response only.
create or replace function app.guard_form() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app.uid() is not null then
      perform app.need_ws('forms.create', 'creating forms');
      new.created_by := app.uid();
    end if;
    new.response_count := 0;
    new.last_response_at := null;
  else
    if new.slug is distinct from old.slug and app.uid() is not null then
      raise exception 'A form''s link can''t change' using errcode = '22023';
    end if;
    if app.uid() is not null then
      new.response_count := old.response_count;
      new.last_response_at := old.last_response_at;
      new.created_by := old.created_by;
    end if;
  end if;
  if new.ticket_project_id is not null then
    if new.ticket_status_id is not null and not exists (
      select 1 from public.statuses s where s.id = new.ticket_status_id and s.project_id = new.ticket_project_id) then
      raise exception 'That status is in another project' using errcode = '22023';
    end if;
    if new.ticket_type_id is not null and not exists (
      select 1 from public.work_item_types t where t.id = new.ticket_type_id and t.project_id = new.ticket_project_id) then
      raise exception 'That ticket type is in another project' using errcode = '22023';
    end if;
    -- Whoever turns tickets on must be allowed to create tickets in that project.
    if new.ticket_enabled and (tg_op = 'INSERT' or new.ticket_project_id is distinct from old.ticket_project_id
                               or not old.ticket_enabled) then
      perform app.need_project(new.ticket_project_id, array['tickets.create'], 'creating tickets in that project');
    end if;
  end if;
  if new.access = 'project' and app.uid() is not null and (tg_op = 'INSERT' or new.access_project_id is distinct from old.access_project_id) then
    if not app.can_view_project(new.access_project_id) then
      raise exception 'Pick a project you''re in' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger forms_guard before insert or update on public.forms for each row execute function app.guard_form();
create trigger forms_activity after insert or update or delete on public.forms for each row execute function app.log_change();

-- Who manages a form: the person who made it and workspace admins.
create or replace function app.can_manage_form(p_form uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forms f
    where f.id = p_form and app.uid() is not null and (f.created_by = app.uid() or app.is_admin())
  )
$$;

-- Who can fill a form while signed in (public forms: anyone, signed in or not).
create or replace function app.can_fill_form(p_form uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forms f
    where f.id = p_form and f.deleted_at is null and (
      f.access = 'public'
      or (f.access = 'workspace' and app.is_member())
      or (f.access = 'project' and f.access_project_id is not null and app.can_view_project(f.access_project_id))
      or (app.uid() is not null and (f.created_by = app.uid() or app.is_admin()))
    )
  )
$$;

alter table public.forms enable row level security;
-- Policies read the row's own columns (a lookup by id can't see a row while it's being inserted).
create policy forms_select on public.forms for select to authenticated
  using (created_by = app.uid() or app.is_admin()
         or (deleted_at is null and (access = 'public'
             or (access = 'workspace' and app.is_member())
             or (access = 'project' and access_project_id is not null and app.can_view_project(access_project_id)))));
create policy forms_insert on public.forms for insert to authenticated
  with check (app.ws_can('forms.create') and created_by = app.uid());
create policy forms_update on public.forms for update to authenticated
  using (created_by = app.uid() or app.is_admin()) with check (created_by = app.uid() or app.is_admin());
create policy forms_delete on public.forms for delete to authenticated using (created_by = app.uid() or app.is_admin());
grant select, insert, update, delete on public.forms to authenticated;

-- ---------------------------------------------------------------- responses
create table public.form_responses (
  id uuid primary key default app.uuid7(),
  form_id uuid not null references public.forms (id) on delete cascade,
  number int not null,
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  -- Signed-in sender; null for a public visitor.
  submitted_by uuid references public.profiles (user_id) on delete set null,
  -- Where it was filled: the web form today; Slack, Teams or the API later.
  source text not null default 'web' check (source in ('web', 'slack', 'teams', 'api')),
  -- Details of the source (for example a Slack channel and user), never shown to public visitors.
  source_meta jsonb not null default '{}'::jsonb,
  ip_hash text,
  work_item_id uuid references public.work_items (id) on delete set null,
  ticket_created_by uuid references public.profiles (user_id) on delete set null,
  ticket_created_at timestamptz,
  created_at timestamptz not null default now(),
  unique (form_id, number)
);
create index form_responses_form on public.form_responses (form_id, number desc);
create index form_responses_item on public.form_responses (work_item_id) where work_item_id is not null;
create index form_responses_sender on public.form_responses (submitted_by) where submitted_by is not null;

alter table public.form_responses enable row level security;
-- Form managers see every response; signed-in senders see their own.
create policy form_responses_select on public.form_responses for select to authenticated
  using (app.can_manage_form(form_id) or submitted_by = app.uid());
create policy form_responses_delete on public.form_responses for delete to authenticated
  using (app.can_manage_form(form_id));
-- Responses are written by submit_form_response and form_ticket_create only.
grant select, delete on public.form_responses to authenticated;

-- ---------------------------------------------------------------- tickets
-- Plain columns (no foreign keys), so deleting a form or a response never edits tickets.
alter table public.work_items add column if not exists form_id uuid;
alter table public.work_items add column if not exists form_response_id uuid;
create index if not exists work_items_form on public.work_items (project_id, form_id) where form_id is not null;

-- Lists and boards carry form_id for the badge and the filter.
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
      where c.parent_id = wi.id and c.deleted_at is null and cs.category = 'done')::int as children_done,
    wi.estimate_hours,
    wi.form_id
  from public.work_items wi
  join public.projects p on p.id = wi.project_id
  join public.statuses st on st.id = wi.status_id
  left join public.sprints sp on sp.id = wi.sprint_id;
grant select on public.work_item_list to authenticated;

create or replace view public.planning_cards with (security_invoker = true) as
  select wi.id, wi.project_id, wi.number, wi.title, wi.status_id, st.category, wi.priority, wi.assignee_id,
    wi.story_points, wi.type_id, t.level as type_level,
    coalesce((select array_agg(l.label_id order by l.label_id) from public.work_item_labels l where l.work_item_id = wi.id),
             '{}'::uuid[]) as label_ids,
    wi.start_date, wi.due_date, wi.is_blocked, wi.rank, wi.parent_id, wi.version, wi.sprint_id, wi.milestone_id,
    wi.completed_at, wi.updated_at,
    coalesce(rc.children, 0)::int as children, coalesce(rc.children_done, 0)::int as children_done,
    wi.form_id
  from public.work_items wi
  join public.statuses st on st.id = wi.status_id
  join public.work_item_types t on t.id = wi.type_id
  left join lateral (
    select count(*) as children, count(*) filter (where cs.category = 'done') as children_done
    from public.work_items c join public.statuses cs on cs.id = c.status_id
    where c.parent_id = wi.id and c.deleted_at is null
  ) rc on true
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
    'form_id', c.form_id
  )
$$;

-- Ticket history names "Form" for tickets a form made by itself.
alter table public.activity_log drop constraint if exists activity_log_actor_label_check;
alter table public.activity_log add constraint activity_log_actor_label_check
  check (actor_label is null or actor_label in ('github', 'bitbucket', 'system', 'form'));

create or replace function app.label_activity_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lbl text := nullif(current_setting('app.actor_label', true), '');
begin
  if new.actor_id is null and new.actor_label is null and lbl in ('github', 'bitbucket', 'system', 'form') then
    new.actor_label := lbl;
  end if;
  -- Code-host link rows obey the history switch (permission rows never come from here).
  if new.action = 'github' then
    new.actor_label := case when lbl = 'bitbucket' then 'bitbucket' else 'github' end;
    if new.actor_label = 'bitbucket' then new.summary := 'Bitbucket'; end if;
    if not app.history_enabled() then return null; end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- functions
-- Store one response. Called by the server (service role) after it checked who
-- may fill the form, validated the answers and applied the rate limit.
create or replace function public.submit_form_response(p_form uuid, p_answers jsonb, p_user uuid,
  p_source text default 'web', p_ip_hash text default null, p_meta jsonb default '{}'::jsonb)
returns public.form_responses
language plpgsql volatile security definer set search_path = '' as $$
declare
  f public.forms;
  r public.form_responses;
begin
  select * into f from public.forms where id = p_form and deleted_at is null for update;
  if f.id is null then raise exception 'Form not found' using errcode = 'P0002'; end if;
  if not f.accepting then raise exception 'This form isn''t taking responses right now' using errcode = 'WL409'; end if;
  update public.forms set response_count = response_count + 1, last_response_at = now() where id = f.id
    returning response_count into f.response_count;
  insert into public.form_responses (form_id, number, answers, submitted_by, source, source_meta, ip_hash)
  values (f.id, f.response_count, coalesce(p_answers, '{}'::jsonb), p_user, coalesce(p_source, 'web'), coalesce(p_meta, '{}'::jsonb), p_ip_hash)
  returning * into r;
  return r;
end $$;
revoke execute on function public.submit_form_response(uuid, jsonb, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_form_response(uuid, jsonb, uuid, text, text, jsonb) to service_role;

-- Make the ticket for one response. The server builds the fields (title, description,
-- rank) and passes them in p. Signed-in callers (the "Create ticket" button) must manage
-- the form, and the ticket permission check runs as them. The server itself (automatic
-- tickets) runs with no signed-in person, so the history says "Form".
create or replace function public.form_ticket_create(p_response uuid, p jsonb) returns public.work_items
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  resp public.form_responses;
  pid uuid := (p->>'project_id')::uuid;
  w public.work_items;
  n int;
begin
  select * into resp from public.form_responses where id = p_response for update;
  if resp.id is null then raise exception 'Response not found' using errcode = 'P0002'; end if;
  if me is not null and not app.can_manage_form(resp.form_id) then
    raise exception 'Only the form''s owner or an admin can turn responses into tickets' using errcode = 'WL403';
  end if;
  if me is null and coalesce(app.claims()->>'role', '') <> 'service_role' and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if resp.work_item_id is not null and exists (select 1 from public.work_items x where x.id = resp.work_item_id and x.deleted_at is null) then
    raise exception 'This response already has a ticket' using errcode = 'WL409';
  end if;
  if me is not null then
    perform app.need_project(pid, array['tickets.create'], 'creating tickets in that project');
  else
    perform set_config('app.actor_label', 'form', true);
  end if;
  if not exists (select 1 from public.statuses s where s.id = (p->>'status_id')::uuid and s.project_id = pid)
     or not exists (select 1 from public.work_item_types t where t.id = (p->>'type_id')::uuid and t.project_id = pid) then
    raise exception 'Pick a status and ticket type from that project' using errcode = '22023';
  end if;
  if me is not null then
    n := app.take_ticket_number(pid);
  else
    -- The server has no project role, so take the next number here (same counter as app.take_ticket_number).
    insert into public.project_counters (project_id, next_number) values (pid, 2)
    on conflict (project_id) do update set next_number = public.project_counters.next_number + 1
    returning next_number - 1 into n;
  end if;

  insert into public.work_items (project_id, number, type_id, title, description, description_text, status_id, priority,
    assignee_id, reporter_id, due_date, rank, is_blocked, form_id, form_response_id)
  values (
    pid, n, (p->>'type_id')::uuid, p->>'title', p->'description', p->>'description_text',
    (p->>'status_id')::uuid, coalesce(nullif(p->>'priority', ''), 'none')::public.priority,
    nullif(p->>'assignee_id', '')::uuid,
    coalesce(me, nullif(p->>'reporter_id', '')::uuid),
    nullif(p->>'due_date', '')::date,
    p->>'rank', false, resp.form_id, resp.id
  ) returning * into w;

  update public.form_responses
     set work_item_id = w.id, ticket_created_by = me, ticket_created_at = now()
   where id = resp.id;
  return w;
end $$;
revoke execute on function public.form_ticket_create(uuid, jsonb) from public, anon;
grant execute on function public.form_ticket_create(uuid, jsonb) to authenticated, service_role;

-- What a ticket shows in its "From form" block. Anyone who can see the ticket sees
-- the form's name, who sent it, when and where; only form managers get the link.
create or replace function public.item_form_source(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  w record;
  out jsonb;
begin
  select id, project_id, form_id, form_response_id into w from public.work_items where id = p_item;
  if w.id is null or w.form_id is null or not app.can_view_project(w.project_id) then return null; end if;
  select jsonb_build_object(
    'form_id', w.form_id,
    'form_title', coalesce(f.title, 'Deleted form'),
    'form_deleted', f.id is null or f.deleted_at is not null,
    'response_id', r.id,
    'response_number', r.number,
    'source', coalesce(r.source, 'web'),
    'submitted_at', r.created_at,
    'submitted_by', case when r.submitted_by is null then null else (
      select jsonb_build_object('user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path)
      from public.profiles pr where pr.user_id = r.submitted_by) end,
    'public_visitor', r.id is not null and r.submitted_by is null,
    'automatic', r.id is not null and r.ticket_created_by is null,
    'can_open', f.id is not null and f.deleted_at is null and app.can_manage_form(f.id)
  ) into out
  from (select 1) one
  left join public.forms f on f.id = w.form_id
  left join public.form_responses r on r.id = w.form_response_id;
  return out;
end $$;
revoke execute on function public.item_form_source(uuid) from public, anon;
grant execute on function public.item_form_source(uuid) to authenticated;

-- Forms that made tickets in one project (the Form filter's choices).
create or replace function public.project_forms(p_project uuid) returns table (id uuid, title text, tickets int)
language sql stable security definer set search_path = '' as $$
  select w.form_id, coalesce(max(f.title), 'Deleted form'), count(*)::int
  from public.work_items w
  left join public.forms f on f.id = w.form_id
  where w.project_id = p_project and w.form_id is not null and w.deleted_at is null and app.can_view_project(p_project)
  group by w.form_id
  order by 2
$$;
revoke execute on function public.project_forms(uuid) from public, anon;
grant execute on function public.project_forms(uuid) to authenticated;

-- Summary like Google Forms: per question, how many answered, and counts, averages or recent answers.
create or replace function public.form_summary(p_form uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  f public.forms;
  fld jsonb;
  fid text;
  kind text;
  items jsonb := '[]'::jsonb;
  item jsonb;
  total int;
begin
  if not app.can_manage_form(p_form) then raise exception 'Form not found' using errcode = 'P0002'; end if;
  select * into f from public.forms where id = p_form;
  select count(*) into total from public.form_responses where form_id = p_form;
  for fld in select * from jsonb_array_elements(f.fields) loop
    fid := fld->>'id';
    kind := fld->>'type';
    item := jsonb_build_object('id', fid, 'type', kind, 'label', fld->>'label',
      'answered', (select count(*) from public.form_responses r where r.form_id = p_form
                   and r.answers ? fid and r.answers->fid not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)));
    if kind = 'dropdown' then
      item := item || jsonb_build_object('counts', coalesce((
        select jsonb_agg(jsonb_build_object('value', o.v, 'count',
          (select count(*) from public.form_responses r where r.form_id = p_form and r.answers->>fid = o.v)) order by o.n)
        from jsonb_array_elements_text(coalesce(fld->'options', '[]'::jsonb)) with ordinality o(v, n)), '[]'::jsonb));
    elsif kind = 'checkbox' then
      item := item || jsonb_build_object('counts', coalesce((
        select jsonb_agg(jsonb_build_object('value', o.v, 'count',
          (select count(*) from public.form_responses r where r.form_id = p_form
             and jsonb_typeof(r.answers->fid) = 'array' and (r.answers->fid) ? o.v)) order by o.n)
        from jsonb_array_elements_text(coalesce(fld->'options', '[]'::jsonb)) with ordinality o(v, n)), '[]'::jsonb));
    elsif kind = 'rating' then
      item := item || jsonb_build_object(
        'average', (select round(avg((r.answers->>fid)::numeric), 2) from public.form_responses r
                    where r.form_id = p_form and jsonb_typeof(r.answers->fid) = 'number'),
        'counts', coalesce((
          select jsonb_agg(jsonb_build_object('value', g::text, 'count',
            (select count(*) from public.form_responses r where r.form_id = p_form and jsonb_typeof(r.answers->fid) = 'number'
               and (r.answers->>fid)::numeric = g)) order by g)
          from generate_series(1, least(greatest(coalesce((fld->>'max')::int, 5), 3), 10)) g), '[]'::jsonb));
    elsif kind in ('short_text', 'long_text', 'date') then
      item := item || jsonb_build_object('recent', coalesce((
        select jsonb_agg(x.v) from (
          select r.answers->>fid as v from public.form_responses r
          where r.form_id = p_form and coalesce(r.answers->>fid, '') <> ''
          order by r.number desc limit 5) x), '[]'::jsonb));
    end if;
    items := items || jsonb_build_array(item);
  end loop;
  return jsonb_build_object('total', total, 'tickets',
    (select count(*) from public.form_responses r where r.form_id = p_form and r.work_item_id is not null), 'fields', items);
end $$;
revoke execute on function public.form_summary(uuid) from public, anon;
grant execute on function public.form_summary(uuid) to authenticated;

insert into public.schema_migrations (version) values ('20261224050000') on conflict do nothing;
