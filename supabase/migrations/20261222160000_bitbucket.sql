-- Bitbucket Cloud next to GitHub. Both use the same connections, refs and
-- deliveries; a connection now says which code host it is for. Bitbucket
-- deliveries come to /api/v1/integrations/bitbucket/webhook/<id>, signed with
-- the same kind of secret (X-Hub-Signature, HMAC SHA-256).

alter table public.github_connections add column if not exists provider text not null default 'github'
  check (provider in ('github', 'bitbucket'));

drop function if exists public.github_create_connection(uuid, text, boolean, boolean);
create function public.github_create_connection(p_project uuid, p_name text default null,
  p_move_to_done boolean default true, p_done_on_fixes boolean default false, p_provider text default 'github') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.github_connections;
  s text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if app.uid() is null or not app.is_project_admin(p_project) then
    raise exception 'only project admins can connect a repository' using errcode = '42501';
  end if;
  if not exists (select 1 from public.projects where id = p_project and deleted_at is null) then
    raise exception 'project not found' using errcode = '42501';
  end if;
  if (select count(*) from public.github_connections where project_id = p_project) >= 10 then
    raise exception 'A project can have at most 10 repository connections' using errcode = '22023';
  end if;
  if coalesce(p_provider, 'github') not in ('github', 'bitbucket') then
    raise exception 'Unknown code host' using errcode = '22023';
  end if;
  insert into public.github_connections (project_id, name, move_to_done_on_merge, done_on_fixes_commit, created_by, provider)
  values (p_project, nullif(trim(p_name), ''), coalesce(p_move_to_done, true), coalesce(p_done_on_fixes, false), app.uid(), coalesce(p_provider, 'github'))
  returning * into c;
  insert into public.github_connection_secrets (connection_id, secret) values (c.id, s);
  return jsonb_build_object('connection', to_jsonb(c), 'secret', s);
end $$;
revoke execute on function public.github_create_connection(uuid, text, boolean, boolean, text) from public, anon;
grant execute on function public.github_create_connection(uuid, text, boolean, boolean, text) to authenticated;

create or replace function public.github_connections_list(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'provider', c.provider, 'name', c.name, 'repo_full_name', c.repo_full_name,
      'move_to_done_on_merge', c.move_to_done_on_merge, 'done_on_fixes_commit', c.done_on_fixes_commit,
      'last_delivery_at', (select max(d.created_at) from public.github_deliveries d where d.connection_id = c.id), 'created_at', c.created_at, 'version', c.version,
      'refs_count', (select count(*) from public.item_git_refs r where r.connection_id = c.id),
      'deliveries', (select coalesce(jsonb_agg(to_jsonb(d) - 'connection_id' order by d.created_at desc), '[]'::jsonb)
                     from (select * from public.github_deliveries d where d.connection_id = c.id
                           order by d.created_at desc limit 15) d)
    ) order by c.created_at), '[]'::jsonb)
  from public.github_connections c
  where c.project_id = p_project
$$;

create or replace function public.item_git_refs_list(p_item uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when exists (select 1 from public.work_items wi where wi.id = p_item) then ( -- null when the ticket is not visible
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'number', r.number, 'sha', r.sha, 'title', r.title, 'url', r.url, 'state', r.state,
        'author', r.author, 'branch', r.branch, 'repo', r.repo,
        'provider', coalesce((select c.provider from public.github_connections c where c.id = r.connection_id), 'github'), 'created_at', r.created_at, 'updated_at', r.updated_at
      ) order by case r.kind when 'pr' then 0 when 'branch' then 1 else 2 end, r.updated_at desc), '[]'::jsonb)
    from (select * from public.item_git_refs where work_item_id = p_item order by updated_at desc limit 100) r)
  end
$$;

drop function if exists public.github_webhook_secret(uuid);
create function public.github_webhook_secret(p_connection uuid)
returns table (secret text, project_id uuid, provider text)
language sql stable security definer set search_path = '' as $$
  select s.secret, c.project_id, c.provider
  from public.github_connections c
  join public.github_connection_secrets s on s.connection_id = c.id
  join public.projects p on p.id = c.project_id and p.deleted_at is null
  where c.id = p_connection
$$;
revoke execute on function public.github_webhook_secret(uuid) from public, anon, authenticated;
grant execute on function public.github_webhook_secret(uuid) to service_role;

-- History names the code host that made a change.
create or replace function public.github_ingest(p_connection uuid, p_delivery text, p_event text, p_action text,
  p_repo text, p_refs jsonb, p_message text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  prov text := coalesce((select c.provider from public.github_connections c where c.id = p_connection), 'github');
begin
  perform set_config('app.actor_label', prov, true);
  return public.github_ingest_inner(p_connection, p_delivery, p_event, p_action, p_repo, p_refs, p_message);
end $$;

alter table public.activity_log drop constraint if exists activity_log_actor_label_check;
alter table public.activity_log add constraint activity_log_actor_label_check
  check (actor_label is null or actor_label in ('github', 'bitbucket', 'system'));

create or replace function app.label_activity_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lbl text := nullif(current_setting('app.actor_label', true), '');
begin
  if new.actor_id is null and new.actor_label is null and lbl in ('github', 'bitbucket', 'system') then
    new.actor_label := lbl;
  end if;
  -- Code-host link rows obey the history switch (permission rows never come from here).
  if new.action = 'github' then
    new.actor_label := case when lbl = 'bitbucket' then 'bitbucket' else 'github' end;
    if new.actor_label = 'bitbucket' then new.summary := 'Bitbucket'; end if;
    if not app.history_enabled() then return null; end if;
  end if;
  return new;
end $$;

insert into public.schema_migrations (version) values ('20261222160000') on conflict do nothing;
