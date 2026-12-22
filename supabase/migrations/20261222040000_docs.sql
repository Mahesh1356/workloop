-- Docs area: spaces (create, archive, trash), page tree, live-doc saves with
-- version snapshots, restore, links to tickets and public links.
-- Read functions are security invoker (RLS applies); write functions that
-- must run before the caller has a membership row are definer and check
-- access themselves.

-- ---------------------------------------------------------------------------
-- Columns (add-first)
-- ---------------------------------------------------------------------------
alter table public.spaces add column if not exists archived_at timestamptz;
alter table public.doc_versions add column if not exists updated_at timestamptz not null default now();
alter table public.doc_versions add column if not exists restored_from uuid references public.doc_versions(id) on delete set null;
create index if not exists docs_recent on public.docs (updated_at desc) where deleted_at is null;
create index if not exists doc_links_item on public.doc_links (work_item_id);

-- ---------------------------------------------------------------------------
-- Fix: creating a private space failed for its creator, because
-- INSERT ... RETURNING must pass the SELECT policy before the creator is a
-- member. Same fix as create_project: run as definer, check access here.
-- ---------------------------------------------------------------------------
create or replace function public.create_space(p jsonb) returns public.spaces
language plpgsql security definer set search_path = '' as $$
declare
  r public.spaces;
  me uuid := app.uid();
  nm text := btrim(coalesce(p->>'name', ''));
begin
  if me is null or not app.is_member() then
    raise exception 'only workspace members can create spaces' using errcode = '42501';
  end if;
  if length(nm) < 1 or length(nm) > 120 then
    raise exception 'Enter a name (up to 120 characters)' using errcode = '22023';
  end if;
  insert into public.spaces (name, description, icon, visibility, created_by)
  values (
    nm,
    nullif(btrim(coalesce(p->>'description', '')), ''),
    nullif(p->>'icon', ''),
    coalesce(nullif(p->>'visibility', ''), 'workspace')::public.visibility,
    me
  ) returning * into r;
  insert into public.space_members (space_id, user_id, role) values (r.id, me, 'admin');
  return r;
end $$;
revoke execute on function public.create_space(jsonb) from public, anon;
grant execute on function public.create_space(jsonb) to authenticated;

-- Archived spaces leave the sidebar (same columns as before).
create or replace function public.my_spaces()
returns table (id uuid, name text, icon text, visibility public.visibility, description text, version int, updated_at timestamptz, my_role public.project_role)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.icon, s.visibility, s.description, s.version, s.updated_at, app.space_role(s.id)
  from public.spaces s where s.deleted_at is null and s.archived_at is null order by s.name
$$;

-- ---------------------------------------------------------------------------
-- Spaces overview (cards on /docs). Trashed spaces only for their admins.
-- ---------------------------------------------------------------------------
create or replace function public.spaces_overview()
returns table (
  id uuid, name text, icon text, description text, visibility public.visibility, archived_at timestamptz,
  deleted_at timestamptz, version int, updated_at timestamptz, my_role public.project_role,
  doc_count bigint, member_count bigint, last_edited_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.icon, s.description, s.visibility, s.archived_at, s.deleted_at, s.version, s.updated_at,
         app.space_role(s.id),
         (select count(*) from public.docs d where d.space_id = s.id and d.deleted_at is null),
         (select count(*) from public.space_members m where m.space_id = s.id),
         (select max(d.updated_at) from public.docs d where d.space_id = s.id and d.deleted_at is null)
  from public.spaces s
  where s.deleted_at is null or app.is_space_admin(s.id)
  order by s.deleted_at nulls first, s.archived_at nulls first, s.name
$$;

-- ---------------------------------------------------------------------------
-- One space screen in one round trip: space, my role, members, page tree, trash.
-- ---------------------------------------------------------------------------
create or replace function public.space_detail(p_space uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  role public.project_role := app.space_role(p_space);
  res jsonb;
begin
  if role is null then return null; end if;
  select jsonb_build_object(
    'space', jsonb_build_object('id', s.id, 'name', s.name, 'icon', s.icon, 'description', s.description,
                                'visibility', s.visibility, 'archived_at', s.archived_at, 'deleted_at', s.deleted_at,
                                'version', s.version, 'created_by', s.created_by, 'updated_at', s.updated_at),
    'my_role', role,
    'members', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', m.id, 'role', m.role, 'version', m.version, 'user_id', m.user_id, 'team_id', m.team_id,
                  'user', case when m.user_id is null then null else jsonb_build_object(
                     'user_id', m.user_id, 'display_name', coalesce(pr.display_name, 'Unknown person'), 'email', pr.email,
                     'avatar_path', pr.avatar_path, 'workspace_role', pr.workspace_role) end,
                  'team', case when m.team_id is null then null else jsonb_build_object('id', m.team_id, 'name', coalesce(t.name, 'Team')) end
                ) order by app.role_rank(m.role) desc, coalesce(pr.display_name, t.name)), '[]'::jsonb)
                from public.space_members m
                left join public.profiles pr on pr.user_id = m.user_id
                left join public.teams t on t.id = m.team_id
                where m.space_id = s.id),
    'docs', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', d.id, 'parent_id', d.parent_id, 'title', d.title, 'icon', d.icon, 'position', d.position,
               'version', d.version, 'updated_at', d.updated_at, 'is_public', d.public_enabled_at is not null
             ) order by d.position collate "C", d.created_at), '[]'::jsonb)
             from public.docs d where d.space_id = s.id and d.deleted_at is null),
    'trash', case when role in ('admin', 'member') then
             (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'icon', x.icon, 'deleted_at', x.deleted_at, 'version', x.version)
                order by x.deleted_at desc), '[]'::jsonb)
              from (select d.id, d.title, d.icon, d.deleted_at, d.version from public.docs d
                    where d.space_id = s.id and d.deleted_at is not null order by d.deleted_at desc limit 100) x)
             else '[]'::jsonb end
  ) into res
  from public.spaces s where s.id = p_space;
  return res;
end $$;

-- ---------------------------------------------------------------------------
-- One doc screen in one round trip. ydoc_state comes as base64 text.
-- ---------------------------------------------------------------------------
create or replace function public.doc_detail(p_doc uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  d public.docs;
  role public.project_role;
begin
  select * into d from public.docs where id = p_doc;
  if d.id is null then return null; end if;
  role := app.space_role(d.space_id);
  if role is null then return null; end if;
  return jsonb_build_object(
    'doc', jsonb_build_object('id', d.id, 'space_id', d.space_id, 'parent_id', d.parent_id, 'title', d.title, 'icon', d.icon,
                              'content', d.content, 'position', d.position, 'version', d.version, 'deleted_at', d.deleted_at,
                              'created_at', d.created_at, 'updated_at', d.updated_at, 'created_by', d.created_by, 'updated_by', d.updated_by),
    'ydoc_state', case when d.ydoc_state is null then null else replace(encode(d.ydoc_state, 'base64'), E'\n', '') end,
    'my_role', role,
    'space', (select jsonb_build_object('id', s.id, 'name', s.name, 'icon', s.icon, 'archived_at', s.archived_at)
              from public.spaces s where s.id = d.space_id),
    'path', (with recursive up as (
               select x.id, x.parent_id, x.title, x.icon, 1 as depth from public.docs x where x.id = d.parent_id
               union all
               select x.id, x.parent_id, x.title, x.icon, up.depth + 1 from public.docs x join up on x.id = up.parent_id where up.depth < 50)
             select coalesce(jsonb_agg(jsonb_build_object('id', up.id, 'title', up.title, 'icon', up.icon) order by up.depth desc), '[]'::jsonb) from up),
    'updated_by_user', (select jsonb_build_object('user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path)
                        from public.profiles pr where pr.user_id = d.updated_by),
    'public', jsonb_build_object('enabled', d.public_enabled_at is not null and d.public_token_hash is not null,
                                 'enabled_at', d.public_enabled_at, 'expires_at', d.public_expires_at,
                                 'expired', d.public_expires_at is not null and d.public_expires_at <= now()),
    'links', (select coalesce(jsonb_agg(jsonb_build_object(
                'work_item_id', wi.id, 'key', p.key || '-' || wi.number, 'title', wi.title, 'project_key', p.key, 'number', wi.number,
                'status', jsonb_build_object('name', st.name, 'color', st.color, 'category', st.category),
                'priority', wi.priority, 'linked_at', l.created_at
              ) order by l.created_at), '[]'::jsonb)
              from public.doc_links l
              join public.work_items wi on wi.id = l.work_item_id and wi.deleted_at is null
              join public.projects p on p.id = wi.project_id
              left join public.statuses st on st.id = wi.status_id
              where l.doc_id = d.id)
  );
end $$;

-- State needed for a save (small: no content).
create or replace function public.doc_state(p_doc uuid)
returns table (version int, state text, my_role public.project_role, deleted boolean)
language sql stable security invoker set search_path = '' as $$
  select d.version, case when d.ydoc_state is null then null else replace(encode(d.ydoc_state, 'base64'), E'\n', '') end,
         app.space_role(d.space_id), d.deleted_at is not null
  from public.docs d where d.id = p_doc
$$;

-- ---------------------------------------------------------------------------
-- Save: one round trip writes the merged Yjs state + content, keeps one
-- auto snapshot per person per 5 minutes (updated in place inside that
-- window), and notifies people newly @mentioned. Returns null when the
-- version moved on (the API re-merges and retries).
-- p_snapshot: 'auto' (default), 'restore' (always a new snapshot), 'none'.
-- ---------------------------------------------------------------------------
create or replace function public.save_doc(
  p_doc uuid, p_version int, p_title text, p_content jsonb, p_text text, p_state text,
  p_snapshot text default 'auto', p_restored_from uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  d public.docs;
  newv int;
  snap uuid;
  snap_kind text := 'none';
  old_m text[];
  new_m uuid[];
  notified int := 0;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select * into d from public.docs where id = p_doc;
  if d.id is null or not app.can_view_space(d.space_id) then raise exception 'not found' using errcode = '42501'; end if;
  if not app.can_edit_space(d.space_id) then raise exception 'You can only read this page' using errcode = '42501'; end if;
  if d.deleted_at is not null then raise exception 'This page is in the trash. Restore it to edit.' using errcode = '22023'; end if;
  if p_title is not null and length(p_title) > 300 then raise exception 'Title is too long' using errcode = '22023'; end if;

  old_m := array(select x #>> '{}' from jsonb_path_query(coalesce(d.content, '{}'::jsonb),
                 'strict $.** ? (@.type == "mention" && !(@.attrs.kind == "item")).attrs.id') x);

  update public.docs set
    content = p_content,
    content_text = left(coalesce(p_text, ''), 100000),
    title = coalesce(nullif(btrim(p_title), ''), title),
    ydoc_state = case when p_state is null then ydoc_state else decode(p_state, 'base64') end,
    updated_by = me
  where id = p_doc and version = p_version
  returning version into newv;
  if newv is null then return null; end if;

  if p_snapshot = 'restore' then
    insert into public.doc_versions (doc_id, title, content, author_id, restored_from)
    select p_doc, x.title, p_content, me, p_restored_from from public.docs x where x.id = p_doc
    returning id into snap;
    snap_kind := 'new';
  elsif p_snapshot = 'auto' then
    update public.doc_versions v set content = p_content, title = coalesce(nullif(btrim(p_title), ''), d.title), updated_at = now()
    where v.id = (select v2.id from public.doc_versions v2
                  where v2.doc_id = p_doc and v2.author_id = me and v2.name is null and v2.restored_from is null
                    and v2.created_at > now() - interval '5 minutes'
                  order by v2.created_at desc limit 1)
    returning v.id into snap;
    if snap is null then
      insert into public.doc_versions (doc_id, title, content, author_id)
      values (p_doc, coalesce(nullif(btrim(p_title), ''), d.title), p_content, me)
      returning id into snap;
      snap_kind := 'new';
    else
      snap_kind := 'updated';
    end if;
  end if;

  new_m := array(select distinct (x #>> '{}')::uuid from jsonb_path_query(coalesce(p_content, '{}'::jsonb),
                 'strict $.** ? (@.type == "mention" && !(@.attrs.kind == "item")).attrs.id') x
                 where (x #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   and not ((x #>> '{}') = any(old_m)) and (x #>> '{}')::uuid <> me
                 limit 50);
  if coalesce(array_length(new_m, 1), 0) > 0 then
    notified := public.notify_mentions('doc', p_doc, new_m);
  end if;

  return jsonb_build_object('version', newv, 'snapshot', snap_kind, 'snapshot_id', snap, 'notified', notified, 'updated_at', now());
end $$;
revoke execute on function public.save_doc(uuid, int, text, jsonb, text, text, text, uuid) from public, anon;
grant execute on function public.save_doc(uuid, int, text, jsonb, text, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Trash / restore a page together with its sub-pages.
-- ---------------------------------------------------------------------------
create or replace function public.trash_doc(p_doc uuid, p_trash boolean) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  d public.docs;
  n int;
begin
  select * into d from public.docs where id = p_doc;
  if d.id is null then raise exception 'not found' using errcode = '42501'; end if;
  if not app.can_edit_space(d.space_id) then raise exception 'no access' using errcode = '42501'; end if;
  if p_trash then
    with recursive t as (
      select x.id, 1 as depth from public.docs x where x.id = p_doc
      union all
      select x.id, t.depth + 1 from public.docs x join t on x.parent_id = t.id where x.deleted_at is null and t.depth < 50)
    update public.docs x set deleted_at = now() from t where x.id = t.id and x.deleted_at is null;
    get diagnostics n = row_count;
  else
    -- Bring back the page and the sub-pages that were trashed with it.
    with recursive t as (
      select x.id, 1 as depth from public.docs x where x.id = p_doc
      union all
      select x.id, t.depth + 1 from public.docs x join t on x.parent_id = t.id
      where x.deleted_at is not null and x.deleted_at >= d.deleted_at - interval '5 seconds' and t.depth < 50)
    update public.docs x set deleted_at = null from t where x.id = t.id and x.deleted_at is not null;
    get diagnostics n = row_count;
    -- A parent that is still in the trash: move the page to the top level.
    update public.docs x set parent_id = null
    where x.id = p_doc and x.parent_id is not null
      and exists (select 1 from public.docs pp where pp.id = x.parent_id and pp.deleted_at is not null);
  end if;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Tree guard: parent in the same space, no cycles, pages stay in their space.
-- ---------------------------------------------------------------------------
create or replace function app.check_doc_parent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cur uuid := new.parent_id;
  sp uuid;
  depth int := 0;
begin
  if tg_op = 'UPDATE' and new.space_id is distinct from old.space_id then
    raise exception 'Pages cannot move to another space' using errcode = '22023';
  end if;
  if new.parent_id is null then return new; end if;
  if new.parent_id = new.id then raise exception 'A page cannot be inside itself' using errcode = '22023'; end if;
  select space_id into sp from public.docs where id = new.parent_id;
  if sp is null or sp <> new.space_id then raise exception 'The parent page is not in this space' using errcode = '22023'; end if;
  while cur is not null and depth < 60 loop
    if cur = new.id then raise exception 'A page cannot be moved inside its own sub-page' using errcode = '22023'; end if;
    select parent_id into cur from public.docs where id = cur;
    depth := depth + 1;
  end loop;
  if depth >= 60 then raise exception 'Pages can be nested at most 60 levels deep' using errcode = '22023'; end if;
  return new;
end $$;
drop trigger if exists docs_parent_guard on public.docs;
create trigger docs_parent_guard before insert or update of parent_id, space_id on public.docs
  for each row execute function app.check_doc_parent();

-- ---------------------------------------------------------------------------
-- Versions: editors may rename (only the name column).
-- ---------------------------------------------------------------------------
drop policy if exists doc_versions_update on public.doc_versions;
create policy doc_versions_update on public.doc_versions for update to authenticated
  using (app.can_edit_space(app.doc_space(doc_id))) with check (app.can_edit_space(app.doc_space(doc_id)));
revoke update on public.doc_versions from authenticated;
grant update (name) on public.doc_versions to authenticated;

revoke execute on function public.spaces_overview(), public.space_detail(uuid), public.doc_detail(uuid), public.doc_state(uuid),
  public.trash_doc(uuid, boolean) from public, anon;
grant execute on function public.spaces_overview(), public.space_detail(uuid), public.doc_detail(uuid), public.doc_state(uuid),
  public.trash_doc(uuid, boolean) to authenticated;

insert into public.schema_migrations (version) values ('20261222040000') on conflict do nothing;
