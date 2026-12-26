-- My work, arranged by each person: its widgets (with each ticket list's own filters).
alter table public.ui_layouts add column if not exists my_work jsonb
  check (my_work is null or (jsonb_typeof(my_work) = 'array' and jsonb_array_length(my_work) <= 24));

insert into public.schema_migrations (version) values ('20261227190000') on conflict do nothing;
