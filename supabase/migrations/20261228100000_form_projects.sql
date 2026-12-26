-- WL-30: a form can be filled by the members of several projects, not just one.
-- access_project_ids is the list; access_project_id stays as the first of them so
-- older clients that send or read one project keep working.

alter table public.forms
  add column if not exists access_project_ids uuid[] not null default '{}'
    check (cardinality(access_project_ids) <= 20);

update public.forms set access_project_ids = array[access_project_id]
where access_project_id is not null and access_project_ids = '{}';

alter table public.forms drop constraint if exists forms_projects_check;
alter table public.forms add constraint forms_projects_check check (access <> 'project' or cardinality(access_project_ids) > 0);
create index if not exists forms_access_projects on public.forms using gin (access_project_ids) where access = 'project';

-- Keep the list and the single project in step, and only allow projects you're in.
-- Named so it runs before forms_guard (triggers run in name order).
create or replace function app.form_access_projects() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p uuid;
begin
  if tg_op = 'INSERT' or new.access_project_ids is distinct from old.access_project_ids then
    -- The list changed: no repeats, and the single project follows it.
    new.access_project_ids := coalesce((select array_agg(distinct x) from unnest(new.access_project_ids) x where x is not null), '{}');
    if new.access_project_id is null or not (new.access_project_id = any(new.access_project_ids)) then
      new.access_project_id := new.access_project_ids[1];
    end if;
  elsif new.access_project_id is distinct from old.access_project_id then
    -- An older client changed only the single project.
    new.access_project_ids := case when new.access_project_id is null then '{}' else array[new.access_project_id] end;
  end if;
  if new.access <> 'project' then
    new.access_project_ids := '{}';
    new.access_project_id := null;
  elsif app.uid() is not null then
    for p in select x from unnest(new.access_project_ids) x
             where tg_op = 'INSERT' or not (x = any(old.access_project_ids)) loop
      if not app.can_view_project(p) then
        raise exception 'Pick projects you''re in' using errcode = '22023';
      end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists forms_access_projects on public.forms;
create trigger forms_access_projects before insert or update on public.forms for each row execute function app.form_access_projects();

-- Who can fill a form while signed in: members of any of its projects.
create or replace function app.can_fill_form(p_form uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.forms f
    where f.id = p_form and f.deleted_at is null and (
      f.access = 'public'
      or (f.access = 'workspace' and app.is_member())
      or (f.access = 'project' and exists (select 1 from unnest(f.access_project_ids) x where app.can_view_project(x)))
      or (app.uid() is not null and (f.created_by = app.uid() or app.is_admin()))
    )
  )
$$;

drop policy if exists forms_select on public.forms;
create policy forms_select on public.forms for select to authenticated
  using (created_by = app.uid() or app.is_admin()
         or (deleted_at is null and (access = 'public'
             or (access = 'workspace' and app.is_member())
             or (access = 'project' and exists (select 1 from unnest(access_project_ids) x where app.can_view_project(x))))));

insert into public.schema_migrations (version) values ('20261228100000') on conflict do nothing;
