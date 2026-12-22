-- GitHub linking (per-project webhooks), client portal and the admin dashboard.
-- Reads are SQL functions so the API stays thin. Security definer functions set
-- search_path = '' and check access themselves.

-- ===========================================================================
-- 1. GitHub linking
-- ===========================================================================
create type public.git_ref_kind as enum ('commit', 'pr', 'branch');

-- One row per repo webhook a project admin set up. No central GitHub App:
-- each team adds a webhook in its own repo with the secret we generate.
create table public.github_connections (
  id uuid primary key default app.uuid7(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text check (name is null or length(name) between 1 and 120),
  repo_full_name text check (repo_full_name is null or length(repo_full_name) <= 200),
  move_to_done_on_merge boolean not null default true,
  done_on_fixes_commit boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index github_connections_project on public.github_connections (project_id);
create trigger github_connections_version before update on public.github_connections
  for each row execute function app.touch_version();

-- Webhook secrets live apart from the connection so no API select can ever
-- reach them: RLS is on with no policies and no grants. Only the definer
-- functions below (create / rotate, and the service-only lookup the webhook
-- uses to verify the signature) touch this table. Shown once at creation.
create table public.github_connection_secrets (
  connection_id uuid primary key references public.github_connections(id) on delete cascade,
  secret text not null check (length(secret) >= 32),
  created_at timestamptz not null default now()
);

create table public.github_deliveries (
  id uuid primary key default app.uuid7(),
  connection_id uuid not null references public.github_connections(id) on delete cascade,
  delivery_id text check (delivery_id is null or length(delivery_id) <= 100),
  event text not null check (length(event) <= 60),
  action text check (action is null or length(action) <= 60),
  status text not null check (status in ('ok', 'ignored', 'error')),
  message text check (message is null or length(message) <= 500),
  linked int not null default 0,
  moved int not null default 0,
  created_at timestamptz not null default now()
);
create index github_deliveries_connection on public.github_deliveries (connection_id, created_at desc);

-- Commits, pull requests and branches linked to a ticket (unique per item + kind + sha/number/branch).
create table public.item_git_refs (
  id uuid primary key default app.uuid7(),
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  connection_id uuid references public.github_connections(id) on delete set null,
  kind public.git_ref_kind not null,
  ref_key text not null check (length(ref_key) between 1 and 255),
  number int,
  sha text check (sha is null or sha ~ '^[0-9a-f]{7,64}$'),
  title text check (title is null or length(title) <= 300),
  url text check (url is null or (url ~ '^https://' and length(url) <= 2000)),
  state text check (state is null or state in ('open', 'closed', 'merged')),
  author text check (author is null or length(author) <= 100),
  branch text check (branch is null or length(branch) <= 255),
  repo text check (repo is null or length(repo) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (work_item_id, kind, ref_key)
);
create index item_git_refs_item on public.item_git_refs (work_item_id, updated_at desc);

create or replace function app.github_connection_project(p_connection uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select project_id from public.github_connections where id = p_connection
$$;

alter table public.github_connections enable row level security;
alter table public.github_connections force row level security;
alter table public.github_connection_secrets enable row level security;
alter table public.github_connection_secrets force row level security;
alter table public.github_deliveries enable row level security;
alter table public.github_deliveries force row level security;
alter table public.item_git_refs enable row level security;
alter table public.item_git_refs force row level security;

revoke all on public.github_connections, public.github_connection_secrets, public.github_deliveries, public.item_git_refs from anon;
revoke all on public.github_connection_secrets from authenticated;
revoke all on public.github_deliveries from authenticated;
grant select on public.github_deliveries to authenticated;
revoke insert on public.item_git_refs from authenticated;
revoke update on public.item_git_refs from authenticated;
revoke insert on public.github_connections from authenticated; -- created through github_create_connection

create policy ghc_select on public.github_connections for select to authenticated using (app.is_project_admin(project_id));
create policy ghc_update on public.github_connections for update to authenticated
  using (app.is_project_admin(project_id)) with check (app.is_project_admin(project_id));
create policy ghc_delete on public.github_connections for delete to authenticated using (app.is_project_admin(project_id));
create policy ghd_select on public.github_deliveries for select to authenticated
  using (app.is_project_admin(app.github_connection_project(connection_id)));
create policy refs_select on public.item_git_refs for select to authenticated
  using (app.can_view_project(app.item_project(work_item_id)));
create policy refs_delete on public.item_git_refs for delete to authenticated
  using (app.can_edit_project(app.item_project(work_item_id)));

-- Create a connection and return its secret (the only time it is ever returned).
create or replace function public.github_create_connection(p_project uuid, p_name text default null,
  p_move_to_done boolean default true, p_done_on_fixes boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.github_connections;
  s text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if app.uid() is null or not app.is_project_admin(p_project) then
    raise exception 'only project admins can connect GitHub' using errcode = '42501';
  end if;
  if not exists (select 1 from public.projects where id = p_project and deleted_at is null) then
    raise exception 'project not found' using errcode = '42501';
  end if;
  if (select count(*) from public.github_connections where project_id = p_project) >= 10 then
    raise exception 'A project can have at most 10 GitHub connections' using errcode = '22023';
  end if;
  insert into public.github_connections (project_id, name, move_to_done_on_merge, done_on_fixes_commit, created_by)
  values (p_project, nullif(trim(p_name), ''), coalesce(p_move_to_done, true), coalesce(p_done_on_fixes, false), app.uid())
  returning * into c;
  insert into public.github_connection_secrets (connection_id, secret) values (c.id, s);
  return jsonb_build_object('connection', to_jsonb(c), 'secret', s);
end $$;

create or replace function public.github_rotate_secret(p_connection uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  pid uuid := app.github_connection_project(p_connection);
  s text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if pid is null or app.uid() is null or not app.is_project_admin(pid) then
    raise exception 'not found' using errcode = '42501';
  end if;
  insert into public.github_connection_secrets (connection_id, secret) values (p_connection, s)
  on conflict (connection_id) do update set secret = excluded.secret, created_at = now();
  return s;
end $$;

-- Connections of a project with their latest deliveries and linked-ref counts (RLS: project admins).
create or replace function public.github_connections_list(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'repo_full_name', c.repo_full_name,
      'move_to_done_on_merge', c.move_to_done_on_merge, 'done_on_fixes_commit', c.done_on_fixes_commit,
      'last_delivery_at', (select max(d.created_at) from public.github_deliveries d where d.connection_id = c.id), 'created_at', c.created_at, 'version', c.version,
      'refs_count', (select count(*) from public.item_git_refs r where r.connection_id = c.id),
      'deliveries', (select coalesce(jsonb_agg(to_jsonb(d) - 'connection_id' order by d.created_at desc), '[]'::jsonb)
                     from (select * from public.github_deliveries d where d.connection_id = c.id
                           order by d.created_at desc limit 15) d)
    ) order by c.created_at), '[]'::jsonb)
  from public.github_connections c
  where c.project_id = p_project
$$;

-- Service-only: the webhook reads the secret by connection id to verify the
-- X-Hub-Signature-256 HMAC. Never callable by signed-in people or anonymous callers.
create or replace function public.github_webhook_secret(p_connection uuid)
returns table (secret text, project_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.secret, c.project_id
  from public.github_connections c
  join public.github_connection_secrets s on s.connection_id = c.id
  join public.projects p on p.id = c.project_id and p.deleted_at is null
  where c.id = p_connection
$$;

-- Service-only, called by the webhook after the signature check. Accepts only a
-- valid connection id; links refs only to tickets of that connection's project
-- (its key or old keys). p_refs: [{kind, ref_key, number, sha, title, url, state,
-- author, branch, keys: ["WL-12"], fixes: ["WL-12"], move_on_merge: bool}]
create or replace function public.github_ingest(p_connection uuid, p_delivery text, p_event text, p_action text,
  p_repo text, p_refs jsonb, p_message text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c record;
  keys text[];
  done_statuses uuid[];
  first_done uuid;
  r jsonb;
  k text;
  m text[];
  item uuid;
  ref_id uuid;
  inserted boolean;
  old_state text;
  fixes text[];
  want_move boolean;
  linked int := 0;
  moved int := 0;
  ignored int := 0;
  st text;
  msg text;
begin
  select gc.id, gc.project_id, gc.move_to_done_on_merge, gc.done_on_fixes_commit, p.key into c
  from public.github_connections gc join public.projects p on p.id = gc.project_id and p.deleted_at is null
  where gc.id = p_connection;
  if c.id is null then raise exception 'unknown connection' using errcode = 'P0002'; end if;

  keys := array[c.key] || coalesce((select array_agg(a.key) from public.project_key_aliases a where a.project_id = c.project_id), '{}');
  select array_agg(s.id order by s.position, s.created_at) into done_statuses
  from public.statuses s where s.project_id = c.project_id and s.category = 'done';
  first_done := done_statuses[1];

  for r in select x from jsonb_array_elements(case when jsonb_typeof(p_refs) = 'array' then p_refs else '[]'::jsonb end) x limit 200 loop
    if r->>'kind' not in ('commit', 'pr', 'branch') or coalesce(r->>'ref_key', '') = '' then continue; end if;
    select coalesce(array_agg(distinct upper(f)), '{}') into fixes
    from jsonb_array_elements_text(case when jsonb_typeof(r->'fixes') = 'array' then r->'fixes' else '[]'::jsonb end) f;
    for k in select distinct upper(x) from jsonb_array_elements_text(
               case when jsonb_typeof(r->'keys') = 'array' then r->'keys' else '[]'::jsonb end) x limit 20 loop
      m := regexp_match(k, '^([A-Z][A-Z0-9]{1,5})-([0-9]{1,9})$');
      if m is null or not (m[1] = any(keys)) then ignored := ignored + 1; continue; end if;
      item := null;
      select wi.id into item from public.work_items wi
      where wi.project_id = c.project_id and wi.number = m[2]::int and wi.deleted_at is null;
      if item is null then ignored := ignored + 1; continue; end if;

      select ir.state into old_state from public.item_git_refs ir
      where ir.work_item_id = item and ir.kind = (r->>'kind')::public.git_ref_kind and ir.ref_key = left(r->>'ref_key', 255);

      insert into public.item_git_refs as ir (work_item_id, connection_id, kind, ref_key, number, sha, title, url, state, author, branch, repo)
      values (
        item, c.id, (r->>'kind')::public.git_ref_kind, left(r->>'ref_key', 255),
        case when (r->>'number') ~ '^[0-9]{1,9}$' then (r->>'number')::int end,
        case when lower(r->>'sha') ~ '^[0-9a-f]{7,64}$' then lower(r->>'sha') end,
        left(nullif(r->>'title', ''), 300),
        case when (r->>'url') ~ '^https://' and length(r->>'url') <= 2000 then r->>'url' end,
        case when r->>'state' in ('open', 'closed', 'merged') then r->>'state' end,
        left(nullif(r->>'author', ''), 100), left(nullif(r->>'branch', ''), 255), left(nullif(p_repo, ''), 200)
      )
      on conflict (work_item_id, kind, ref_key) do update set
        connection_id = excluded.connection_id,
        title = coalesce(excluded.title, ir.title),
        url = coalesce(excluded.url, ir.url),
        state = case when ir.state = 'merged' then 'merged' else coalesce(excluded.state, ir.state) end,
        author = coalesce(excluded.author, ir.author),
        branch = coalesce(excluded.branch, ir.branch),
        repo = coalesce(excluded.repo, ir.repo),
        updated_at = now()
      returning ir.id, (ir.xmax = 0), ir.state into ref_id, inserted, st;
      linked := linked + 1;

      want_move := first_done is not null and (
        (coalesce((r->>'move_on_merge')::boolean, false) and c.move_to_done_on_merge)
        or (k = any(fixes) and c.done_on_fixes_commit));
      if want_move then
        -- guard_work_item skips its completion stamp when no person is signed in, so set it here.
        update public.work_items wi set status_id = first_done, completed_at = coalesce(wi.completed_at, now())
        where wi.id = item and not (wi.status_id = any(done_statuses));
        if found then moved := moved + 1; else want_move := false; end if;
      end if;

      if inserted or st is distinct from old_state or want_move then
        insert into public.activity_log (actor_id, action, entity_type, entity_id, project_id, work_item_id, summary, after)
        values (null, 'github', 'item_git_refs', ref_id, c.project_id, item, 'GitHub',
          jsonb_build_object('kind', r->>'kind', 'title', left(r->>'title', 300), 'state', st, 'linked', inserted,
                             'moved_to_status', case when want_move then first_done end));
      end if;
    end loop;
  end loop;

  st := case when p_message like 'error:%' then 'error' when linked > 0 or p_event = 'ping' then 'ok' else 'ignored' end;
  msg := coalesce(nullif(regexp_replace(coalesce(p_message, ''), '^error:\s*', ''), ''),
    case when linked > 0 then format('Linked %s ref%s%s', linked, case when linked = 1 then '' else 's' end,
                                     case when moved > 0 then format(', moved %s ticket%s to Done', moved, case when moved = 1 then '' else 's' end) else '' end)
         when ignored > 0 then format('No matching tickets (%s key%s ignored)', ignored, case when ignored = 1 then '' else 's' end)
         else format('No ticket keys like %s-12 found', c.key) end);
  insert into public.github_deliveries (connection_id, delivery_id, event, action, status, message, linked, moved)
  values (c.id, left(nullif(p_delivery, ''), 100), left(coalesce(nullif(p_event, ''), 'unknown'), 60), left(nullif(p_action, ''), 60), st, left(msg, 500), linked, moved);
  delete from public.github_deliveries d where d.connection_id = c.id and d.id not in (
    select d2.id from public.github_deliveries d2 where d2.connection_id = c.id order by d2.created_at desc limit 50);
  -- only touch the (versioned) connection row when the repo name changes
  update public.github_connections set repo_full_name = left(p_repo, 200)
  where id = c.id and nullif(p_repo, '') is not null and repo_full_name is distinct from left(p_repo, 200);
  return jsonb_build_object('linked', linked, 'moved', moved, 'ignored', ignored, 'status', st);
end $$;

-- Refs of one ticket (RLS: anyone who can view the ticket).
create or replace function public.item_git_refs_list(p_item uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when exists (select 1 from public.work_items wi where wi.id = p_item) then ( -- null when the ticket is not visible
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'number', r.number, 'sha', r.sha, 'title', r.title, 'url', r.url, 'state', r.state,
        'author', r.author, 'branch', r.branch, 'repo', r.repo, 'created_at', r.created_at, 'updated_at', r.updated_at
      ) order by case r.kind when 'pr' then 0 when 'branch' then 1 else 2 end, r.updated_at desc), '[]'::jsonb)
    from (select * from public.item_git_refs where work_item_id = p_item order by updated_at desc limit 100) r)
  end
$$;

revoke execute on function public.github_create_connection(uuid, text, boolean, boolean) from public, anon;
revoke execute on function public.github_rotate_secret(uuid) from public, anon;
revoke execute on function public.github_connections_list(uuid) from public, anon;
revoke execute on function public.item_git_refs_list(uuid) from public, anon;
revoke execute on function public.github_webhook_secret(uuid) from public, anon, authenticated;
revoke execute on function public.github_ingest(uuid, text, text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.github_create_connection(uuid, text, boolean, boolean), public.github_rotate_secret(uuid),
  public.github_connections_list(uuid), public.item_git_refs_list(uuid) to authenticated;
grant execute on function public.github_webhook_secret(uuid), public.github_ingest(uuid, text, text, text, text, jsonb, text) to service_role;

-- ===========================================================================
-- 2. Client portal: a read-only progress page for outside clients
-- ===========================================================================
alter table public.projects add column if not exists client_portal_enabled boolean not null default false;

-- Only safe fields: names, titles, types, dates and counts. No people, comments,
-- descriptions, custom fields, ticket keys or ids.
create or replace function public.portal_project(p_key text) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  pid uuid;
  p record;
  sprint record;
  today date := (now() at time zone 'utc')::date;
begin
  select ref.id into pid from public.project_ref(p_key) ref where ref.deleted_at is null;
  if pid is null then return null; end if;
  select pr.id, pr.key, pr.name, pr.icon, pr.color into p
  from public.projects pr where pr.id = pid and pr.client_portal_enabled and pr.deleted_at is null;
  if p.id is null then return null; end if;
  select s.id, s.name, s.end_at into sprint from public.sprints s where s.project_id = pid and s.state = 'active' limit 1;

  return jsonb_build_object(
    'project', jsonb_build_object('key', p.key, 'name', p.name, 'icon', p.icon, 'color', p.color),
    'progress', (
      select jsonb_build_object('total', count(*), 'done', count(*) filter (where st.category = 'done'),
               'in_progress', count(*) filter (where st.category = 'in_progress'),
               'updated_at', max(wi.updated_at))
      from public.work_items wi
      join public.statuses st on st.id = wi.status_id
      join public.work_item_types t on t.id = wi.type_id
      where wi.project_id = pid and wi.deleted_at is null and t.level <> 'epic'),
    'milestones', (
      select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'target_date', x.target_date, 'state', x.state,
               'total', x.total, 'done', x.done, 'overdue', x.state = 'open' and x.target_date < today and x.done < x.total)
             order by x.ord, x.target_date nulls last, x.name), '[]'::jsonb)
      from (select m.name, m.target_date, m.state, case m.state when 'open' then 0 else 1 end as ord,
                   coalesce(mp.total, 0) as total, coalesce(mp.done, 0) as done
            from public.milestones m left join public.milestone_progress mp on mp.milestone_id = m.id
            where m.project_id = pid and m.deleted_at is null and m.state <> 'cancelled'
            order by case m.state when 'open' then 0 else 1 end, m.target_date nulls last
            limit 12) x),
    'shipped', (
      select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'type', x.type_name, 'type_icon', x.icon,
               'type_color', x.color, 'completed_on', x.completed_on) order by x.completed_at desc), '[]'::jsonb)
      from (select wi.title, t.name as type_name, t.icon, t.color, wi.completed_at,
                   (wi.completed_at at time zone 'utc')::date as completed_on
            from public.work_items wi
            join public.statuses st on st.id = wi.status_id and st.category = 'done'
            join public.work_item_types t on t.id = wi.type_id
            where wi.project_id = pid and wi.deleted_at is null and t.level <> 'subtask'
              and wi.completed_at >= now() - interval '30 days'
            order by wi.completed_at desc limit 30) x),
    'next_source', case when sprint.id is not null then 'sprint' else 'backlog' end,
    'sprint', case when sprint.id is null then null
              else jsonb_build_object('name', sprint.name, 'ends_on', (sprint.end_at at time zone 'utc')::date) end,
    'next', (
      select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'type', x.type_name, 'type_icon', x.icon,
               'type_color', x.color, 'started', x.started) order by x.started desc, x.rank), '[]'::jsonb)
      from (select wi.title, t.name as type_name, t.icon, t.color, wi.rank, st.category = 'in_progress' as started
            from public.work_items wi
            join public.statuses st on st.id = wi.status_id and st.category <> 'done'
            join public.work_item_types t on t.id = wi.type_id
            where wi.project_id = pid and wi.deleted_at is null and t.level = 'standard'
              and (case when sprint.id is not null then wi.sprint_id = sprint.id
                        else wi.sprint_id is null or wi.sprint_id not in (select s.id from public.sprints s where s.state = 'closed') end)
            order by (st.category = 'in_progress') desc, wi.rank
            limit 10) x)
  );
end $$;

-- Portal projects of the caller, and whether the caller is a guest whose every
-- project is a portal project (the app sends them to /portal).
create or replace function public.portal_projects() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'projects', (
      select coalesce(jsonb_agg(jsonb_build_object('key', p.key, 'name', p.name, 'icon', p.icon, 'color', p.color,
               'total', coalesce(c.total, 0), 'done', coalesce(c.done, 0)) order by p.name), '[]'::jsonb)
      from public.projects p
      left join lateral (
        select count(*) as total, count(*) filter (where st.category = 'done') as done
        from public.work_items wi join public.statuses st on st.id = wi.status_id
        join public.work_item_types t on t.id = wi.type_id
        where wi.project_id = p.id and wi.deleted_at is null and t.level <> 'epic') c on true
      where p.deleted_at is null and p.client_portal_enabled),
    'portal_only', coalesce(app.workspace_role() = 'guest', false)
      and exists (select 1 from public.projects p where p.deleted_at is null and p.client_portal_enabled)
      and not exists (select 1 from public.projects p where p.deleted_at is null and not p.client_portal_enabled)
  )
$$;

revoke execute on function public.portal_project(text), public.portal_projects() from public, anon;
grant execute on function public.portal_project(text), public.portal_projects() to authenticated;

-- ===========================================================================
-- 3. Admin dashboard. Definer functions: admins see every project; others only
-- what they can view, and only their own workload. All math happens here.
-- ===========================================================================

-- Projects in scope: active, visible to the caller, optionally one project.
create or replace function app.dash_scope(p_project uuid) returns table (id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p
  where p.deleted_at is null and p.archived_at is null
    and (p_project is null or p.id = p_project)
    and app.can_view_project(p.id)
$$;

create or replace function app.dash_require(p_person uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.uid() is null then raise exception 'sign in required' using errcode = '42501'; end if;
  if not app.is_admin() and p_person is distinct from app.uid() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
end $$;

-- Project health. Rule (explained in the UI):
--  * Pace = tickets finished in the last 28 days / 4 (per week).
--  * With an open milestone that has a target date (the nearest one):
--      projected finish = today + open tickets in it / pace (weeks).
--      on track: projected <= target; at risk: within 7 days after target;
--      slipping: later than that, target already passed with open tickets,
--      or no pace with the target 14 days away or less (at risk if further).
--  * Without one: share of open tickets that are overdue:
--      slipping >= 25%, at risk >= 10%, otherwise on track.
create or replace function public.dashboard_health(p_project uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  res jsonb;
begin
  if app.uid() is null then raise exception 'sign in required' using errcode = '42501'; end if;
  with scope as (select id from app.dash_scope(p_project)),
  items as (
    select wi.project_id, wi.milestone_id, wi.story_points, wi.due_date, wi.completed_at, st.category
    from public.work_items wi join public.statuses st on st.id = wi.status_id
    join public.work_item_types t on t.id = wi.type_id
    where wi.project_id in (select id from scope) and wi.deleted_at is null and t.level <> 'epic'),
  agg as (
    select s.id as project_id,
      count(i.project_id) filter (where i.category <> 'done') as open,
      count(i.project_id) filter (where i.category <> 'done' and i.due_date < today) as overdue,
      coalesce(sum(i.story_points) filter (where i.category <> 'done'), 0) as open_points,
      count(i.project_id) filter (where i.category = 'done' and i.completed_at >= now() - interval '28 days') as done_28,
      count(i.project_id) as total,
      count(i.project_id) filter (where i.category = 'done') as done
    from scope s left join items i on i.project_id = s.id
    group by s.id),
  ms as (
    select distinct on (m.project_id) m.project_id, m.name, m.target_date,
      (select count(*) from items i where i.milestone_id = m.id and i.category <> 'done') as remaining,
      (select count(*) from items i where i.milestone_id = m.id) as ms_total
    from public.milestones m
    where m.project_id in (select id from scope) and m.state = 'open' and m.deleted_at is null and m.target_date is not null
    order by m.project_id, m.target_date),
  calc as (
    select a.*, ms.name as ms_name, ms.target_date, ms.remaining, ms.ms_total,
      round(a.done_28 / 4.0, 2) as pace,
      case when ms.remaining > 0 and a.done_28 > 0
           then today + ceil(ms.remaining / (a.done_28 / 4.0) * 7)::int end as projected
    from agg a left join ms on ms.project_id = a.project_id),
  health as (
    select c.*,
      case
        when c.target_date is not null then
          case
            when c.remaining = 0 then 'on_track'
            when c.target_date < today then 'slipping'
            when c.done_28 = 0 then case when c.target_date - today <= 14 then 'slipping' else 'at_risk' end
            when c.projected <= c.target_date then 'on_track'
            when c.projected <= c.target_date + 7 then 'at_risk'
            else 'slipping'
          end
        when c.open = 0 then 'on_track'
        when c.overdue::numeric / c.open >= 0.25 then 'slipping'
        when c.overdue::numeric / c.open >= 0.10 then 'at_risk'
        else 'on_track'
      end as health,
      case
        when c.target_date is not null then
          case
            when c.remaining = 0 then format('Everything in %s is done.', c.ms_name)
            when c.target_date < today then format('%s was due %s and %s ticket%s %s still open.', c.ms_name,
              to_char(c.target_date, 'Mon FMDD'), c.remaining, case when c.remaining = 1 then '' else 's' end,
              case when c.remaining = 1 then 'is' else 'are' end)
            when c.done_28 = 0 then format('No tickets finished in the last 4 weeks; %s open in %s (due %s).',
              c.remaining, c.ms_name, to_char(c.target_date, 'Mon FMDD'))
            else format('At %s tickets/week, the %s open in %s finish around %s (target %s).', c.pace, c.remaining,
              c.ms_name, to_char(c.projected, 'Mon FMDD'), to_char(c.target_date, 'Mon FMDD'))
          end
        when c.open = 0 then 'No open tickets.'
        else format('%s of %s open tickets are overdue (%s%%). No milestone target date to project against.',
          c.overdue, c.open, round(c.overdue * 100.0 / c.open))
      end as reason
    from calc c)
  select coalesce(jsonb_agg(jsonb_build_object(
      'project', jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name, 'icon', p.icon, 'color', p.color),
      'health', h.health, 'basis', case when h.target_date is not null then 'milestone' else 'overdue' end,
      'reason', h.reason, 'pace', h.pace, 'projected', h.projected,
      'open', h.open, 'overdue', h.overdue, 'open_points', h.open_points, 'total', h.total, 'done', h.done,
      'milestone', case when h.target_date is null then null else jsonb_build_object(
        'name', h.ms_name, 'target_date', h.target_date, 'remaining', h.remaining, 'total', h.ms_total) end
    ) order by case h.health when 'slipping' then 0 when 'at_risk' then 1 else 2 end, p.name), '[]'::jsonb)
  into res
  from health h join public.projects p on p.id = h.project_id;
  return res;
end $$;

-- Workload per person (not a scorecard: no ranking, ordered by name).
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
  items as (
    select wi.id, wi.assignee_id, wi.status_id, wi.created_at, wi.due_date, wi.completed_at, wi.story_points,
      st.category, (st.category = 'in_progress' and st.name ~* 'review') as in_review
    from public.work_items wi join public.statuses st on st.id = wi.status_id
    join public.work_item_types ty on ty.id = wi.type_id and ty.level <> 'epic'
    where wi.project_id in (select id from scope) and wi.deleted_at is null and wi.assignee_id is not null
      and (p_person is null or wi.assignee_id = p_person)),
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

-- Done (and new) tickets per week, plus period totals.
create or replace function public.dashboard_throughput(p_project uuid default null, p_person uuid default null,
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
  if t - f > 731 then raise exception 'Pick a range of two years or less' using errcode = '22023'; end if;
  span := t - f + 1;
  with scope as (select id from app.dash_scope(p_project)),
  items as (
    select wi.created_at, wi.completed_at, wi.due_date, st.category,
      (wi.created_at at time zone 'utc')::date as created_on,
      (wi.completed_at at time zone 'utc')::date as done_on
    from public.work_items wi join public.statuses st on st.id = wi.status_id
    join public.work_item_types t2 on t2.id = wi.type_id
    where wi.project_id in (select id from scope) and wi.deleted_at is null and t2.level <> 'epic'
      and (p_person is null or wi.assignee_id = p_person)),
  weeks as (
    select w::date as week_start from generate_series(date_trunc('week', f::timestamp), date_trunc('week', t::timestamp), interval '1 week') w)
  select jsonb_build_object(
    'from', f, 'to', t,
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object(
                'week', w.week_start,
                'done', (select count(*) from items i where i.category = 'done' and i.done_on between greatest(w.week_start, f) and least(w.week_start + 6, t)),
                'created', (select count(*) from items i where i.created_on between greatest(w.week_start, f) and least(w.week_start + 6, t))
              ) order by w.week_start), '[]'::jsonb) from weeks w),
    'totals', (select jsonb_build_object(
                'done', count(*) filter (where i.category = 'done' and i.done_on between f and t),
                'done_prev', count(*) filter (where i.category = 'done' and i.done_on between f - span and f - 1),
                'created', count(*) filter (where i.created_on between f and t),
                'open', count(*) filter (where i.category <> 'done'),
                'overdue', count(*) filter (where i.category <> 'done' and i.due_date < today),
                'avg_cycle_days', round(avg(extract(epoch from i.completed_at - i.created_at) / 86400.0)
                                   filter (where i.category = 'done' and i.done_on between f and t)::numeric, 1))
              from items i)
  ) into res;
  return res;
end $$;

-- Overdue tickets, oldest due date first.
create or replace function public.dashboard_overdue(p_project uuid default null, p_person uuid default null,
  p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  res jsonb;
begin
  perform app.dash_require(p_person);
  select jsonb_build_object(
    'total', (select count(*) from public.work_items wi join public.statuses st on st.id = wi.status_id
              join public.work_item_types ty on ty.id = wi.type_id and ty.level <> 'epic'
              where wi.project_id in (select id from app.dash_scope(p_project)) and wi.deleted_at is null
                and st.category <> 'done' and wi.due_date < today and (p_person is null or wi.assignee_id = p_person)),
    'items', coalesce(jsonb_agg(to_jsonb(x) order by x.due_date, x.key), '[]'::jsonb))
  into res
  from (
    select wi.id, p.key || '-' || wi.number as key, p.key as project_key, wi.number, wi.title, wi.due_date,
      today - wi.due_date as days_overdue, wi.priority, st.name as status_name, st.color as status_color,
      wi.assignee_id, pr.display_name as assignee_name, pr.avatar_path as assignee_avatar
    from public.work_items wi
    join public.statuses st on st.id = wi.status_id
    join public.projects p on p.id = wi.project_id
    join public.work_item_types ty on ty.id = wi.type_id and ty.level <> 'epic'
    left join public.profiles pr on pr.user_id = wi.assignee_id
    where wi.project_id in (select id from app.dash_scope(p_project)) and wi.deleted_at is null
      and st.category <> 'done' and wi.due_date < today and (p_person is null or wi.assignee_id = p_person)
    order by wi.due_date, p.key, wi.number
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
  ) x;
  return res;
end $$;

-- Personal view for anyone signed in: own workload, throughput and overdue in one call.
create or replace function public.dashboard_me(p_from date default null, p_to date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'workload', (public.dashboard_workload(null, app.uid(), p_from, p_to)->'people')->0,
    'throughput', public.dashboard_throughput(null, app.uid(), p_from, p_to),
    'overdue', public.dashboard_overdue(null, app.uid(), 20)
  )
$$;

revoke execute on function app.dash_scope(uuid), app.dash_require(uuid) from public, anon;
revoke execute on function public.dashboard_health(uuid), public.dashboard_workload(uuid, uuid, date, date),
  public.dashboard_throughput(uuid, uuid, date, date), public.dashboard_overdue(uuid, uuid, int),
  public.dashboard_me(date, date) from public, anon;
grant execute on function app.dash_scope(uuid), app.dash_require(uuid) to authenticated;
grant execute on function public.dashboard_health(uuid), public.dashboard_workload(uuid, uuid, date, date),
  public.dashboard_throughput(uuid, uuid, date, date), public.dashboard_overdue(uuid, uuid, int),
  public.dashboard_me(date, date) to authenticated;

-- The dashboard filters by completion date and due date across projects.
create index if not exists work_items_completed on public.work_items (completed_at) where deleted_at is null and completed_at is not null;
create index if not exists work_items_due on public.work_items (due_date) where deleted_at is null and due_date is not null;

insert into public.schema_migrations (version) values ('20261222080000') on conflict do nothing;
