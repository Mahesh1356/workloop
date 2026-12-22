-- Read helpers that return the caller's effective role in one query.

create or replace function public.my_project_role(p_project uuid) returns public.project_role
language sql stable security invoker set search_path = '' as $$
  select app.project_role(p_project)
$$;

create or replace function public.my_space_role(p_space uuid) returns public.project_role
language sql stable security invoker set search_path = '' as $$
  select app.space_role(p_space)
$$;

create or replace function public.my_projects(p_include_archived boolean default false)
returns table (
  id uuid, key text, name text, icon text, color text, visibility public.visibility, method public.project_method,
  estimate_type public.estimate_type, point_scale int[], sprint_days int, lead_id uuid, description text,
  archived_at timestamptz, version int, updated_at timestamptz, my_role public.project_role
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.key, p.name, p.icon, p.color, p.visibility, p.method, p.estimate_type, p.point_scale, p.sprint_days,
         p.lead_id, p.description, p.archived_at, p.version, p.updated_at, app.project_role(p.id)
  from public.projects p
  where p.deleted_at is null and (p_include_archived or p.archived_at is null)
  order by p.name
$$;

create or replace function public.my_spaces()
returns table (id uuid, name text, icon text, visibility public.visibility, description text, version int, updated_at timestamptz, my_role public.project_role)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.icon, s.visibility, s.description, s.version, s.updated_at, app.space_role(s.id)
  from public.spaces s where s.deleted_at is null order by s.name
$$;

grant execute on function public.my_project_role(uuid), public.my_space_role(uuid), public.my_projects(boolean), public.my_spaces() to authenticated;

insert into public.schema_migrations (version) values ('20261222000003') on conflict do nothing;
