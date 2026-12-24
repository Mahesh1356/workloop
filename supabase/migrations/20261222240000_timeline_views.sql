-- Saved views can also belong to the Timeline view.
alter table public.saved_views drop constraint if exists saved_views_view_type_check;
alter table public.saved_views add constraint saved_views_view_type_check check (view_type in ('list', 'board', 'timeline'));

insert into public.schema_migrations (version) values ('20261222240000') on conflict do nothing;
