-- When a doc mentions a ticket (#KEY-12), link them automatically so the ticket
-- page lists the doc. Links made by hand stay as they are; links that came from
-- a mention go away when the mention is removed from the doc.

alter table public.doc_links add column if not exists source text not null default 'manual'
  check (source in ('manual', 'mention'));

create or replace function app.doc_mentioned_items(p_content jsonb) returns uuid[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct (v #>> '{}')::uuid), '{}')
  from jsonb_path_query(coalesce(p_content, '{}'::jsonb),
         'lax $.** ? (@.type == "mention" && @.attrs.kind == "item").attrs.id') v
  where (v #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$$;

create or replace function app.sync_doc_mentions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ids uuid[] := app.doc_mentioned_items(new.content);
begin
  if tg_op = 'UPDATE' and new.content is not distinct from old.content then return null; end if;
  delete from public.doc_links
   where doc_id = new.id and source = 'mention' and not (work_item_id = any(ids));
  if cardinality(ids) > 0 then
    insert into public.doc_links (doc_id, work_item_id, created_by, source)
    select new.id, w.id, app.uid(), 'mention'
      from public.work_items w
     where w.id = any(ids)
       and (app.uid() is null or app.can_view_project(w.project_id))
    on conflict (doc_id, work_item_id) do nothing;
  end if;
  return null;
end $$;

drop trigger if exists docs_sync_mentions on public.docs;
create trigger docs_sync_mentions after insert or update of content on public.docs
  for each row execute function app.sync_doc_mentions();

-- Link tickets already mentioned in existing docs.
insert into public.doc_links (doc_id, work_item_id, created_by, source)
select d.id, w.id, d.created_by, 'mention'
  from public.docs d
  cross join lateral unnest(app.doc_mentioned_items(d.content)) m(id)
  join public.work_items w on w.id = m.id
 where d.content::text like '%"item"%'
on conflict (doc_id, work_item_id) do nothing;

insert into public.schema_migrations (version) values ('20261222120000') on conflict do nothing;
