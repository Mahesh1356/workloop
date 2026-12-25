-- WL-1: the media library says where each file is used clearly enough to
-- decide whether it can go. Doc entries in "used_in" now carry the doc's space
-- name ("Engineering › Release notes"), not just the page title. Same function
-- as in 20261222050000_media.sql apart from the space name.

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
                   jsonb_build_object('type', 'doc', 'via', 'parent', 'id', d.id, 'space_id', d.space_id, 'space_name', s.name,
                     'title', d.title, 'trashed', d.deleted_at is not null)
              from public.docs d left join public.spaces s on s.id = d.space_id
             where d.id = b.doc_id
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
                     'space_name', s.name, 'title', d.title, 'trashed', d.deleted_at is not null)
              from public.attachment_links l join public.docs d on d.id = l.doc_id
              left join public.spaces s on s.id = d.space_id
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

insert into public.schema_migrations (version) values ('20261225010000') on conflict do nothing;
