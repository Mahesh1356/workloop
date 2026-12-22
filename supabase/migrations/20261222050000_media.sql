-- Files, media library and storage awareness.
--  * attachments get an optional note (kept as a tombstone when the file is removed)
--  * attachment_links: reuse one stored file on other tickets / docs
--  * media_list(): the media library query (filters, sort, totals, where used)
--  * storage_stats(): database + file storage usage for admins
-- Custom SQLSTATEs: WL404 -> 404, WL400 -> 400, WL409 -> 409, 42501 -> 403.

-- ---------------------------------------------------------------------------
-- Attachments: note + who removed it
-- ---------------------------------------------------------------------------
alter table public.attachments add column if not exists note text check (note is null or length(note) <= 500);
alter table public.attachments add column if not exists deleted_by uuid references public.profiles(user_id) on delete set null;

create index if not exists attachments_uploader on public.attachments (uploaded_by, created_at desc);
create index if not exists attachments_pending on public.attachments (created_at) where status = 'pending';
create index if not exists attachments_created on public.attachments (created_at desc);

-- What kind of file this is (used by filters). Mirrors src/lib/shared/file-rules.ts.
create or replace function app.media_kind(p_mime text, p_name text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_mime like 'image/%' then 'image'
    when p_mime like 'video/%' then 'video'
    when p_mime = 'application/pdf' then 'pdf'
    when lower(p_name) ~ '\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$' then 'archive'
    when lower(p_name) ~ '\.(fig|sketch|psd|ai|xd|eps|indd|afdesign|afphoto|blend|dwg|dxf|cdr|procreate)$' then 'design'
    when p_mime like 'text/%'
      or lower(p_name) ~ '\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf|txt|md|csv|tsv|pages|numbers|key|json)$' then 'document'
    else 'other'
  end
$$;

-- ---------------------------------------------------------------------------
-- Reuse: link a stored file to other tickets / docs
-- ---------------------------------------------------------------------------
create table if not exists public.attachment_links (
  id uuid primary key default app.uuid7(),
  attachment_id uuid not null references public.attachments(id) on delete cascade,
  work_item_id uuid references public.work_items(id) on delete cascade,
  doc_id uuid references public.docs(id) on delete cascade,
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(work_item_id, doc_id) = 1)
);
create unique index if not exists attachment_links_item_uq on public.attachment_links (attachment_id, work_item_id) where work_item_id is not null;
create unique index if not exists attachment_links_doc_uq on public.attachment_links (attachment_id, doc_id) where doc_id is not null;
create index if not exists attachment_links_item on public.attachment_links (work_item_id) where work_item_id is not null;
create index if not exists attachment_links_doc on public.attachment_links (doc_id) where doc_id is not null;

alter table public.attachment_links enable row level security;
revoke all on public.attachment_links from anon;
grant select, insert, delete on public.attachment_links to authenticated;

-- Can the caller see this attachment through one of its links?
create or replace function app.attachment_link_visible(p_att uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attachment_links l
                 where l.attachment_id = p_att and app.can_view_attachment_parent(l.work_item_id, l.doc_id))
$$;

-- Can the caller see this attachment at all (parent, link, own upload or admin)?
create or replace function app.can_view_attachment(p_att uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and exists (
    select 1 from public.attachments a
    where a.id = p_att
      and (app.is_admin() or a.uploaded_by = app.uid()
           or app.can_view_attachment_parent(a.work_item_id, a.doc_id) or app.attachment_link_visible(a.id))
  )
$$;

-- Can the caller remove this attachment (uploader, workspace admin, admin of the parent project / space)?
create or replace function app.can_manage_attachment(p_att uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and exists (
    select 1 from public.attachments a
    where a.id = p_att
      and (a.uploaded_by = app.uid() or app.is_admin()
           or (a.work_item_id is not null and app.is_project_admin(app.item_project(a.work_item_id)))
           or (a.doc_id is not null and app.is_space_admin(app.doc_space(a.doc_id))))
  )
$$;

-- A link may point only at a live, ready file the caller can see, and not at the file's own parent.
create or replace function app.can_link_attachment(p_att uuid, p_item uuid, p_doc uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.can_view_attachment(p_att)
     and app.can_edit_attachment_parent(p_item, p_doc)
     and exists (select 1 from public.attachments a
                 where a.id = p_att and a.status = 'ready' and a.deleted_at is null
                   and (p_item is null or a.work_item_id is distinct from p_item)
                   and (p_doc is null or a.doc_id is distinct from p_doc))
$$;

grant execute on function app.attachment_link_visible(uuid), app.can_view_attachment(uuid), app.can_manage_attachment(uuid),
  app.can_link_attachment(uuid, uuid, uuid), app.media_kind(text, text) to authenticated;

drop policy if exists att_links_select on public.attachment_links;
drop policy if exists att_links_insert on public.attachment_links;
drop policy if exists att_links_delete on public.attachment_links;
create policy att_links_select on public.attachment_links for select to authenticated
  using (app.is_admin() or app.can_view_attachment_parent(work_item_id, doc_id));
create policy att_links_insert on public.attachment_links for insert to authenticated
  with check (created_by = app.uid() and app.can_link_attachment(attachment_id, work_item_id, doc_id));
create policy att_links_delete on public.attachment_links for delete to authenticated
  using (app.is_admin() or created_by = app.uid() or app.can_edit_attachment_parent(work_item_id, doc_id));

-- Attachments are visible through their parent, their links, or to the person who uploaded them.
drop policy if exists att_select on public.attachments;
create policy att_select on public.attachments for select to authenticated
  using (app.is_admin() or uploaded_by = app.uid()
         or app.can_view_attachment_parent(work_item_id, doc_id) or app.attachment_link_visible(id));

-- ---------------------------------------------------------------------------
-- Storage policies: linked files are readable; parent admins may delete.
-- ---------------------------------------------------------------------------
create or replace function app.storage_can_read(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and (
    p_name like 'pub/%'
    or exists (select 1 from public.attachments a
               where (a.file_path = p_name or a.thumb_path = p_name) and a.deleted_at is null
                 and (app.is_admin() or a.uploaded_by = app.uid()
                      or app.can_view_attachment_parent(a.work_item_id, a.doc_id) or app.attachment_link_visible(a.id)))
  )
$$;
create or replace function app.storage_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.uid() is not null and (
    app.is_admin()
    or (p_name like 'pub/avatars/' || app.uid()::text || '/%')
    or exists (select 1 from public.attachments a
               where (a.file_path = p_name or a.thumb_path = p_name) and app.can_manage_attachment(a.id))
  )
$$;

-- ---------------------------------------------------------------------------
-- Activity: no history for pending uploads; "attached" is logged when the
-- upload completes, and removal keeps the file name and note.
-- ---------------------------------------------------------------------------
create or replace function app.log_attachment_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  act text;
  b jsonb;
  a jsonb;
begin
  if not app.history_enabled() then return null; end if;
  if old.status = 'pending' and new.status = 'ready' then
    act := 'insert';
    a := app.strip_heavy(to_jsonb(new));
  else
    act := 'trash';
    b := jsonb_build_object('file_name', old.file_name, 'mime', old.mime, 'size', old.size, 'deleted_at', null, 'note', old.note);
    a := jsonb_build_object('file_name', new.file_name, 'mime', new.mime, 'size', new.size, 'deleted_at', new.deleted_at,
                            'note', new.note, 'deleted_by', new.deleted_by);
  end if;
  insert into public.activity_log (actor_id, action, entity_type, entity_id, project_id, space_id, work_item_id, summary, before, after)
  values (coalesce(app.uid(), nullif(app.claims()->>'sub', '')::uuid), act, 'attachments', new.id,
          case when new.work_item_id is not null then app.item_project(new.work_item_id) end,
          case when new.doc_id is not null then app.doc_space(new.doc_id) end,
          new.work_item_id, case when act = 'trash' then 'deleted_at,note' else null end, b, a);
  return null;
end $$;

drop trigger if exists attachments_activity on public.attachments;
drop trigger if exists attachments_activity_ins on public.attachments;
drop trigger if exists attachments_activity_upd on public.attachments;
drop trigger if exists attachments_activity_del on public.attachments;
drop trigger if exists attachments_activity_event on public.attachments;
create trigger attachments_activity_ins after insert on public.attachments
  for each row when (new.status = 'ready') execute function app.log_change();
create trigger attachments_activity_upd after update on public.attachments
  for each row when (old.status = 'ready' and not (old.deleted_at is null and new.deleted_at is not null))
  execute function app.log_change();
create trigger attachments_activity_del after delete on public.attachments
  for each row when (old.status = 'ready') execute function app.log_change();
create trigger attachments_activity_event after update on public.attachments
  for each row when ((old.status = 'pending' and new.status = 'ready') or (old.status = 'ready' and old.deleted_at is null and new.deleted_at is not null))
  execute function app.log_attachment_event();

drop trigger if exists attachment_links_activity on public.attachment_links;
create trigger attachment_links_activity after insert or delete on public.attachment_links
  for each row execute function app.log_change();

-- ---------------------------------------------------------------------------
-- Upload lifecycle
-- ---------------------------------------------------------------------------
-- Finish an upload: the object must exist in Storage with the declared size
-- and content type. Missing thumbnails are dropped (they are optional).
create or replace function public.attachment_complete(p_id uuid, p_content_type text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.attachments;
  m jsonb;
begin
  select * into a from public.attachments where id = p_id for update;
  if a.id is null or a.uploaded_by is distinct from app.uid() then
    raise exception 'Upload not found' using errcode = 'WL404';
  end if;
  if a.status = 'ready' then
    return to_jsonb(a);
  end if;
  if not app.can_edit_attachment_parent(a.work_item_id, a.doc_id) then
    raise exception 'You can''t add files here' using errcode = '42501';
  end if;
  select o.metadata into m from storage.objects o
   where o.bucket_id = 'workloop' and o.name = a.file_path
   order by o.created_at desc limit 1;
  if m is null then
    raise exception 'The file did not arrive. Please try again.' using errcode = 'WL400';
  end if;
  if coalesce((m->>'size')::bigint, -1) <> a.size then
    raise exception 'The uploaded file does not match its declared size.' using errcode = 'WL409';
  end if;
  if p_content_type is not null and split_part(coalesce(m->>'mimetype', ''), ';', 1) <> p_content_type then
    raise exception 'The uploaded file does not match its declared type.' using errcode = 'WL409';
  end if;
  if a.thumb_path is not null and not exists (
       select 1 from storage.objects o where o.bucket_id = 'workloop' and o.name = a.thumb_path) then
    a.thumb_path := null;
  end if;
  update public.attachments set status = 'ready', thumb_path = a.thumb_path where id = a.id returning * into a;
  return to_jsonb(a);
end $$;

-- Remove pending (never finished) uploads: the caller's own, or anyone's for admins.
-- Storage objects are removed by the API first (Storage forbids SQL deletes).
create or replace function public.attachments_discard(p_ids uuid[]) returns setof uuid
language sql security definer set search_path = '' as $$
  delete from public.attachments a
   where a.id = any(p_ids) and a.status = 'pending'
     and app.uid() is not null and (a.uploaded_by = app.uid() or app.is_admin())
  returning a.id
$$;

-- Files the caller may remove (for the bulk delete flow), with their storage paths.
create or replace function public.media_deletable(p_ids uuid[]) returns table (id uuid, file_path text, thumb_path text, size bigint)
language sql stable security definer set search_path = '' as $$
  select a.id, a.file_path, a.thumb_path, a.size from public.attachments a
   where a.id = any(p_ids) and a.status = 'ready' and a.deleted_at is null and app.can_manage_attachment(a.id)
$$;

revoke execute on function public.attachment_complete(uuid, text), public.attachments_discard(uuid[]), public.media_deletable(uuid[]) from public, anon;
grant execute on function public.attachment_complete(uuid, text), public.attachments_discard(uuid[]), public.media_deletable(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Media library query. security invoker: the caller's RLS applies.
-- ---------------------------------------------------------------------------
create or replace function public.media_list(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_scope text := coalesce(nullif(p->>'scope', ''), 'mine');
  v_kind text := nullif(p->>'kind', '');
  v_min bigint := nullif(p->>'min_size', '')::bigint;
  v_max bigint := nullif(p->>'max_size', '')::bigint;
  v_project uuid := nullif(p->>'project_id', '')::uuid;
  v_unused boolean := coalesce(nullif(p->>'unused', '')::boolean, false);
  v_from timestamptz := nullif(p->>'from', '')::timestamptz;
  v_to timestamptz := nullif(p->>'to', '')::timestamptz;
  v_q text := nullif(trim(coalesce(p->>'q', '')), '');
  v_status text := coalesce(nullif(p->>'status', ''), 'active');
  v_sort text := coalesce(nullif(p->>'sort', ''), 'created_at');
  v_desc boolean := coalesce(nullif(p->>'dir', ''), 'desc') = 'desc';
  v_limit int := least(greatest(coalesce(nullif(p->>'limit', '')::int, 50), 1), 200);
  v_offset int := greatest(coalesce(nullif(p->>'offset', '')::int, 0), 0);
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_uid uuid := app.uid();
  res jsonb;
begin
  if v_uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if v_scope <> 'mine' and not app.is_admin() then v_scope := 'mine'; end if;

  with base as (
    select a.id, a.work_item_id, a.doc_id, a.file_name, a.size, a.mime, a.width, a.height, a.thumb_path, a.note,
           a.deleted_at, a.deleted_by, a.uploaded_by, a.created_at, app.media_kind(a.mime, a.file_name) as kind
      from public.attachments a
     where a.status = 'ready'
       and (v_id is null or a.id = v_id)
       and (v_scope <> 'mine' or a.uploaded_by = v_uid)
       and (v_status = 'all' or (v_status = 'active' and a.deleted_at is null) or (v_status = 'deleted' and a.deleted_at is not null))
       and (v_min is null or a.size >= v_min)
       and (v_max is null or a.size <= v_max)
       and (v_from is null or a.created_at >= v_from)
       and (v_to is null or a.created_at < v_to)
       and (v_q is null or a.file_name ilike '%' || v_q || '%' or coalesce(a.note, '') ilike '%' || v_q || '%')
       and (v_kind is null or app.media_kind(a.mime, a.file_name) = v_kind)
  ),
  used as (
    select b.*, u.used_in, coalesce(u.in_use, false) as in_use, coalesce(u.project_ids, '{}'::uuid[]) as project_ids
      from base b
      left join lateral (
        select jsonb_agg(x.j order by x.ord, x.j->>'title') as used_in,
               bool_or(x.live) as in_use,
               array_agg(x.project_id) filter (where x.project_id is not null) as project_ids
          from (
            select 0 as ord, wi.project_id, (wi.deleted_at is null and pr.deleted_at is null) as live,
                   jsonb_build_object('type', 'ticket', 'via', 'parent', 'id', wi.id, 'key', pr.key || '-' || wi.number,
                     'project_key', pr.key, 'number', wi.number, 'title', wi.title, 'trashed', wi.deleted_at is not null) as j
              from public.work_items wi join public.projects pr on pr.id = wi.project_id
             where wi.id = b.work_item_id
            union all
            select 0, null, d.deleted_at is null,
                   jsonb_build_object('type', 'doc', 'via', 'parent', 'id', d.id, 'space_id', d.space_id, 'title', d.title,
                     'trashed', d.deleted_at is not null)
              from public.docs d where d.id = b.doc_id
            union all
            select 1, wi.project_id, (wi.deleted_at is null and pr.deleted_at is null),
                   jsonb_build_object('type', 'ticket', 'via', 'link', 'link_id', l.id, 'id', wi.id, 'key', pr.key || '-' || wi.number,
                     'project_key', pr.key, 'number', wi.number, 'title', wi.title, 'trashed', wi.deleted_at is not null)
              from public.attachment_links l
              join public.work_items wi on wi.id = l.work_item_id
              join public.projects pr on pr.id = wi.project_id
             where l.attachment_id = b.id
            union all
            select 1, null, d.deleted_at is null,
                   jsonb_build_object('type', 'doc', 'via', 'link', 'link_id', l.id, 'id', d.id, 'space_id', d.space_id,
                     'title', d.title, 'trashed', d.deleted_at is not null)
              from public.attachment_links l join public.docs d on d.id = l.doc_id
             where l.attachment_id = b.id
          ) x
      ) u on true
  ),
  filtered as (
    select * from used f
     where (not v_unused or not f.in_use)
       and (v_project is null or v_project = any(f.project_ids))
  ),
  page as (
    select f.*, row_number() over (order by
       case when v_sort = 'size' and v_desc then f.size end desc nulls last,
       case when v_sort = 'size' and not v_desc then f.size end asc nulls last,
       case when v_sort = 'name' and v_desc then lower(f.file_name) end desc nulls last,
       case when v_sort = 'name' and not v_desc then lower(f.file_name) end asc nulls last,
       case when v_desc then f.created_at end desc nulls last,
       case when not v_desc then f.created_at end asc nulls last,
       f.id) as ord
      from filtered f
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', pg.id, 'file_name', pg.file_name, 'size', pg.size, 'mime', pg.mime, 'kind', pg.kind,
          'width', pg.width, 'height', pg.height, 'has_thumb', pg.thumb_path is not null, 'note', pg.note,
          'deleted_at', pg.deleted_at, 'created_at', pg.created_at, 'uploaded_by', pg.uploaded_by,
          'uploader_name', up.display_name, 'uploader_avatar', up.avatar_path, 'deleted_by_name', dp.display_name,
          'used_in', coalesce(pg.used_in, '[]'::jsonb), 'in_use', pg.in_use,
          'work_item_id', pg.work_item_id, 'doc_id', pg.doc_id
        ) order by pg.ord)
        from page pg
        left join public.profiles up on up.user_id = pg.uploaded_by
        left join public.profiles dp on dp.user_id = pg.deleted_by
       where pg.ord > v_offset and pg.ord <= v_offset + v_limit), '[]'::jsonb),
    'total', (select count(*) from filtered),
    'total_bytes', (select coalesce(sum(size), 0) from filtered)
  ) into res;
  return res;
end $$;

revoke execute on function public.media_list(jsonb) from public, anon;
grant execute on function public.media_list(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage usage (admins only). Supabase Free: 500 MB database, 1 GB files.
-- ---------------------------------------------------------------------------
create or replace function public.storage_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  res jsonb;
begin
  if not app.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.relname, 'bytes', t.bytes, 'rows', t.rows) order by t.bytes desc)
        from (select c.relname::text as relname, pg_total_relation_size(c.oid) as bytes,
                     coalesce(s.n_live_tup, 0)::bigint as rows
                from pg_catalog.pg_class c
                join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                left join pg_catalog.pg_stat_user_tables s on s.relid = c.oid
               where n.nspname = 'public' and c.relkind in ('r', 'p')
               order by pg_total_relation_size(c.oid) desc
               limit 14) t), '[]'::jsonb),
    'storage_bytes', (select coalesce(sum(nullif(o.metadata->>'size', '')::bigint), 0)
                        from storage.objects o where o.bucket_id = 'workloop'),
    'storage_objects', (select count(*) from storage.objects o where o.bucket_id = 'workloop'),
    'attachments', (select jsonb_build_object(
        'ready', count(*) filter (where a.status = 'ready' and a.deleted_at is null),
        'pending', count(*) filter (where a.status = 'pending'),
        'removed', count(*) filter (where a.deleted_at is not null),
        'image_bytes', coalesce(sum(a.size) filter (where a.status = 'ready' and a.deleted_at is null and a.mime like 'image/%'), 0),
        'file_bytes', coalesce(sum(a.size) filter (where a.status = 'ready' and a.deleted_at is null and a.mime not like 'image/%'), 0),
        'images', count(*) filter (where a.status = 'ready' and a.deleted_at is null and a.mime like 'image/%'),
        'avg_image_bytes', coalesce(avg(a.size) filter (where a.status = 'ready' and a.deleted_at is null and a.mime like 'image/%'), 0)::bigint
      ) from public.attachments a)
  ) into res;
  return res;
end $$;

revoke execute on function public.storage_stats() from public, anon;
grant execute on function public.storage_stats() to authenticated;

insert into public.schema_migrations (version) values ('20261222050000') on conflict do nothing;
