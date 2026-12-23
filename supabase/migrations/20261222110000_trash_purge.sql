-- Trash: tickets, docs, milestones, projects and docs spaces are deleted for good 30 days
-- after they were moved to the trash. A daily Vercel Cron job calls
-- /api/v1/cron/purge-trash; without cron, opening Trash as an admin runs it at
-- most every 12 hours. Stored files are removed by the API (Supabase Storage),
-- then these functions delete the rows. Both run only with the service role.

alter table public.workspace_settings add column if not exists trash_purged_at timestamptz;

-- Files that belong to anything about to be purged: attachments of purged
-- tickets and docs, and of every ticket or doc inside a purged project or space.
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
  ) x
  where x.path is not null
$$;

-- Delete the rows. Child rows (comments, links, versions, attachments) go with
-- them through the existing foreign keys.
create or replace function public.trash_purge(p_days int default 30)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz := now() - make_interval(days => greatest(p_days, 1));
  n_projects int; n_spaces int; n_items int; n_docs int; n_milestones int;
begin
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
  return jsonb_build_object('projects', n_projects, 'spaces', n_spaces, 'items', n_items, 'docs', n_docs, 'milestones', n_milestones);
end $$;

-- Claim a run: true at most once every p_hours (used by the open-Trash fallback).
create or replace function public.trash_purge_claim(p_hours int default 12)
returns boolean
language sql volatile security definer set search_path = '' as $$
  with u as (
    update public.workspace_settings set trash_purged_at = now()
    where id = 1 and (trash_purged_at is null or trash_purged_at < now() - make_interval(hours => p_hours))
    returning 1
  )
  select exists (select 1 from u)
$$;

revoke all on function public.trash_purge_files(int) from public, anon, authenticated;
revoke all on function public.trash_purge(int) from public, anon, authenticated;
revoke all on function public.trash_purge_claim(int) from public, anon, authenticated;
grant execute on function public.trash_purge_files(int) to service_role;
grant execute on function public.trash_purge(int) to service_role;
grant execute on function public.trash_purge_claim(int) to service_role;

insert into public.schema_migrations (version) values ('20261222110000') on conflict do nothing;
