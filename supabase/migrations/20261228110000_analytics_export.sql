-- WL-23: download dashboard widgets as CSV.
-- A new workspace permission, analytics.export ("Export analytics"). Owner and Admin
-- always have it; members can be given it through a custom role, like the other
-- analytics permissions. The export runs the same queries as the dashboard, so the
-- same filters, project access and people permissions apply.

create or replace function app.ws_perms_allowed(p_base text) returns text[]
language sql immutable as $$
  select case p_base
    when 'owner' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage',
                            'analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share','analytics.export']
    when 'admin' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use','people.manage','teams.manage','settings.manage','activity.view','media.manage','ai.manage',
                            'analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share','analytics.export']
    when 'member' then array['projects.create','spaces.create','forms.create','dashboard.view','ai.use',
                             'analytics.people_teams','analytics.people_projects','analytics.people_all','dashboards.share','analytics.export']
    when 'guest' then array['ai.use']
    else array[]::text[] end
$$;

update public.roles
set permissions = array(select distinct x from unnest(permissions || array['analytics.export']) x order by x)
where scope = 'workspace' and is_system and key in ('owner', 'admin');

insert into public.schema_migrations (version) values ('20261228110000') on conflict do nothing;
