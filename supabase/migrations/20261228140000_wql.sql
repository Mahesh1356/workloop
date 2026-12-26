-- WL-31: WQL search. Small read-only "computed columns" that the API can filter on, so a
-- WQL query runs as one request with the person's own access (row-level security applies
-- inside each one). Plus indexes for searching comment text.

-- Words in a ticket's comments (deleted comments left out).
create or replace function public.wql_comments(r public.work_item_list) returns tsvector
language sql stable set search_path = '' as $$
  select to_tsvector('simple', coalesce(string_agg(c.body_text, ' '), ''))
  from public.comments c where c.work_item_id = r.id and c.deleted_at is null
$$;

-- A ticket's description as plain text.
create or replace function public.wql_description(r public.work_item_list) returns text
language sql stable set search_path = '' as $$
  select wi.description_text from public.work_items wi where wi.id = r.id
$$;

-- Who watches a ticket.
create or replace function public.wql_watchers(r public.work_item_list) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(w.user_id), '{}'::uuid[]) from public.watchers w where w.work_item_id = r.id
$$;

-- The parent ticket's key, like WL-12.
create or replace function public.wql_parent_key(r public.work_item_list) returns text
language sql stable set search_path = '' as $$
  select p.key || '-' || pw.number from public.work_items pw join public.projects p on p.id = pw.project_id where pw.id = r.parent_id
$$;

-- Custom field values as "|name=value|name=value|" (lower case; lists and people joined with ";").
create or replace function public.wql_custom(r public.work_item_list) returns text
language sql stable set search_path = '' as $$
  select '|' || coalesce(string_agg(lower(f.name) || '=' || lower(
    case jsonb_typeof(v.value)
      when 'array' then (select string_agg(x, ';') from jsonb_array_elements_text(v.value) as x)
      when 'string' then v.value #>> '{}'
      else v.value::text
    end), '|'), '') || '|'
  from public.custom_field_values v join public.custom_fields f on f.id = v.field_id
  where v.work_item_id = r.id and v.value is not null and v.value <> 'null'::jsonb
$$;

-- A form's searchable text: title, description and its questions.
create or replace function public.wql_text(r public.forms) returns text
language sql stable set search_path = '' as $$
  select r.title || ' ' || r.description || ' ' || coalesce((select string_agg(q->>'label', ' ') from jsonb_array_elements(r.fields) q), '')
$$;

grant execute on function public.wql_comments(public.work_item_list), public.wql_description(public.work_item_list),
  public.wql_watchers(public.work_item_list), public.wql_parent_key(public.work_item_list),
  public.wql_custom(public.work_item_list), public.wql_text(public.forms) to authenticated;

create index if not exists comments_body_fts on public.comments using gin (to_tsvector('simple', coalesce(body_text, ''))) where deleted_at is null;

insert into public.schema_migrations (version) values ('20261228140000') on conflict do nothing;
