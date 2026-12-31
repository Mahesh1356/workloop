-- WL-146: forms in the trash are deleted for good after 30 days too, with their
-- responses and uploaded files. Tickets made from them stay as they are: they
-- keep form_id and form_response_id as plain columns, without a foreign key.

-- Files that belong to anything about to be purged. Files sent with a form have
-- no attachments row: their paths are in the response's answers
-- ({ "<question>": [{ "name", "size", "mime", "path" }] }), always under forms/<form id>/.
create or replace function public.trash_purge_files(p_days int default 30)
returns table (path text)
language sql stable security definer set search_path = '' as $$
  with cutoff as (select now() - make_interval(days => greatest(p_days, 1)) as t),
  items as (
    select w.id from public.work_items w, cutoff c
    where (w.deleted_at is not null and w.deleted_at < c.t)
       or w.project_id in (select p.id from public.projects p, cutoff c2 where p.deleted_at is not null and p.deleted_at < c2.t)
  ),
  docs as (
    select d.id from public.docs d, cutoff c
    where (d.deleted_at is not null and d.deleted_at < c.t)
       or d.space_id in (select s.id from public.spaces s, cutoff c2 where s.deleted_at is not null and s.deleted_at < c2.t)
  )
  select x.path from (
    select a.file_path as path from public.attachments a where a.work_item_id in (select id from items) or a.doc_id in (select id from docs)
    union all
    select a.thumb_path from public.attachments a where a.thumb_path is not null and (a.work_item_id in (select id from items) or a.doc_id in (select id from docs))
    union all
    select f.file ->> 'path'
    from public.forms fo
    cross join cutoff c
    join public.form_responses r on r.form_id = fo.id
    cross join lateral jsonb_path_query(r.answers, '$.*[*] ? (@.path.type() == "string")') as f(file)
    where fo.deleted_at is not null and fo.deleted_at < c.t
      and starts_with(f.file ->> 'path', 'forms/' || fo.id::text || '/')
  ) x
  where x.path is not null
$$;

-- Delete the rows. Child rows (comments, links, versions, attachments, form
-- responses) go with them through the existing foreign keys.
create or replace function public.trash_purge(p_days int default 30)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz := now() - make_interval(days => greatest(p_days, 1));
  n_projects int; n_spaces int; n_items int; n_docs int; n_milestones int; n_forms int;
begin
  delete from public.forms where deleted_at is not null and deleted_at < t;
  get diagnostics n_forms = row_count;
  delete from public.work_items where deleted_at is not null and deleted_at < t;
  get diagnostics n_items = row_count;
  delete from public.docs where deleted_at is not null and deleted_at < t;
  get diagnostics n_docs = row_count;
  delete from public.milestones where deleted_at is not null and deleted_at < t;
  get diagnostics n_milestones = row_count;
  delete from public.projects where deleted_at is not null and deleted_at < t;
  get diagnostics n_projects = row_count;
  delete from public.spaces where deleted_at is not null and deleted_at < t;
  get diagnostics n_spaces = row_count;
  update public.workspace_settings set trash_purged_at = now() where id = 1;
  return jsonb_build_object('projects', n_projects, 'spaces', n_spaces, 'items', n_items, 'docs', n_docs, 'milestones', n_milestones, 'forms', n_forms);
end $$;

revoke all on function public.trash_purge_files(int) from public, anon, authenticated;
revoke all on function public.trash_purge(int) from public, anon, authenticated;
grant execute on function public.trash_purge_files(int) to service_role;
grant execute on function public.trash_purge(int) to service_role;

insert into public.schema_migrations (version) values ('20261231210000') on conflict do nothing;
