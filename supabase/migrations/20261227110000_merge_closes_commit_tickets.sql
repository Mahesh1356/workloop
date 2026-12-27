-- A merged pull request also closes tickets named only in its commits.
--
-- Before: merging a PR moved only the tickets named in its title, branch name or
-- description. A ticket named only in a commit message inside the PR (for example
-- "WL-13: newest activity first") was linked but stayed open.
-- Now: when a PR merges (and "Move to Done on merge" is on), tickets linked by commits
-- pushed to the PR's branch since that branch was last merged move to Done too.
-- Works for GitHub and Bitbucket (both use github_ingest_inner).

create table if not exists public.git_branch_merges (
  connection_id uuid not null references public.github_connections(id) on delete cascade,
  repo text not null default '',
  branch text not null,
  merged_at timestamptz not null default now(),
  primary key (connection_id, repo, branch)
);
alter table public.git_branch_merges enable row level security;
-- No policies: only the webhook (security definer functions) reads and writes it.

create or replace function public.github_ingest_inner(p_connection uuid, p_delivery text, p_event text, p_action text,
  p_repo text, p_refs jsonb, p_message text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c record;
  keys text[];
  done_statuses uuid[];
  first_done uuid;
  r jsonb;
  k text;
  m text[];
  item uuid;
  ref_id uuid;
  inserted boolean;
  old_state text;
  fixes text[];
  want_move boolean;
  linked int := 0;
  moved int := 0;
  ignored int := 0;
  st text;
  msg text;
  since timestamptz;
  branch_name text;
  via_commits int := 0;
begin
  select gc.id, gc.project_id, gc.move_to_done_on_merge, gc.done_on_fixes_commit, p.key into c
  from public.github_connections gc join public.projects p on p.id = gc.project_id and p.deleted_at is null
  where gc.id = p_connection;
  if c.id is null then raise exception 'unknown connection' using errcode = 'P0002'; end if;

  keys := array[c.key] || coalesce((select array_agg(a.key) from public.project_key_aliases a where a.project_id = c.project_id), '{}');
  select array_agg(s.id order by s.position, s.created_at) into done_statuses
  from public.statuses s where s.project_id = c.project_id and s.category = 'done';
  first_done := done_statuses[1];

  for r in select x from jsonb_array_elements(case when jsonb_typeof(p_refs) = 'array' then p_refs else '[]'::jsonb end) x limit 200 loop
    if r->>'kind' not in ('commit', 'pr', 'branch') or coalesce(r->>'ref_key', '') = '' then continue; end if;
    select coalesce(array_agg(distinct upper(f)), '{}') into fixes
    from jsonb_array_elements_text(case when jsonb_typeof(r->'fixes') = 'array' then r->'fixes' else '[]'::jsonb end) f;
    for k in select distinct upper(x) from jsonb_array_elements_text(
               case when jsonb_typeof(r->'keys') = 'array' then r->'keys' else '[]'::jsonb end) x limit 20 loop
      m := regexp_match(k, '^([A-Z][A-Z0-9]{1,5})-([0-9]{1,9})$');
      if m is null or not (m[1] = any(keys)) then ignored := ignored + 1; continue; end if;
      item := null;
      select wi.id into item from public.work_items wi
      where wi.project_id = c.project_id and wi.number = m[2]::int and wi.deleted_at is null;
      if item is null then ignored := ignored + 1; continue; end if;

      select ir.state into old_state from public.item_git_refs ir
      where ir.work_item_id = item and ir.kind = (r->>'kind')::public.git_ref_kind and ir.ref_key = left(r->>'ref_key', 255);

      insert into public.item_git_refs as ir (work_item_id, connection_id, kind, ref_key, number, sha, title, url, state, author, branch, repo)
      values (
        item, c.id, (r->>'kind')::public.git_ref_kind, left(r->>'ref_key', 255),
        case when (r->>'number') ~ '^[0-9]{1,9}$' then (r->>'number')::int end,
        case when lower(r->>'sha') ~ '^[0-9a-f]{7,64}$' then lower(r->>'sha') end,
        left(nullif(r->>'title', ''), 300),
        case when (r->>'url') ~ '^https://' and length(r->>'url') <= 2000 then r->>'url' end,
        case when r->>'state' in ('open', 'closed', 'merged') then r->>'state' end,
        left(nullif(r->>'author', ''), 100), left(nullif(r->>'branch', ''), 255), left(nullif(p_repo, ''), 200)
      )
      on conflict (work_item_id, kind, ref_key) do update set
        connection_id = excluded.connection_id,
        title = coalesce(excluded.title, ir.title),
        url = coalesce(excluded.url, ir.url),
        state = case when ir.state = 'merged' then 'merged' else coalesce(excluded.state, ir.state) end,
        author = coalesce(excluded.author, ir.author),
        branch = coalesce(excluded.branch, ir.branch),
        repo = coalesce(excluded.repo, ir.repo),
        updated_at = now()
      returning ir.id, (ir.xmax = 0), ir.state into ref_id, inserted, st;
      linked := linked + 1;

      want_move := first_done is not null and (
        (coalesce((r->>'move_on_merge')::boolean, false) and c.move_to_done_on_merge)
        or (k = any(fixes) and c.done_on_fixes_commit));
      if want_move then
        -- guard_work_item skips its completion stamp when no person is signed in, so set it here.
        update public.work_items wi set status_id = first_done, completed_at = coalesce(wi.completed_at, now())
        where wi.id = item and not (wi.status_id = any(done_statuses));
        if found then moved := moved + 1; else want_move := false; end if;
      end if;

      if inserted or st is distinct from old_state or want_move then
        insert into public.activity_log (actor_id, action, entity_type, entity_id, project_id, work_item_id, summary, after)
        values (null, 'github', 'item_git_refs', ref_id, c.project_id, item, 'GitHub',
          jsonb_build_object('kind', r->>'kind', 'title', left(r->>'title', 300), 'state', st, 'linked', inserted,
                             'moved_to_status', case when want_move then first_done end));
      end if;
    end loop;
  end loop;

  -- A merged pull request also closes tickets named only in its commits: those linked by
  -- commits pushed to its branch since that branch was last merged (so long-lived branches
  -- like develop don't close everything they ever mentioned).
  if first_done is not null and c.move_to_done_on_merge then
    for r in select x from jsonb_array_elements(case when jsonb_typeof(p_refs) = 'array' then p_refs else '[]'::jsonb end) x limit 200 loop
      if r->>'kind' <> 'pr' or not coalesce((r->>'move_on_merge')::boolean, false) then continue; end if;
      branch_name := left(nullif(r->>'branch', ''), 255);
      if branch_name is null then continue; end if;
      select bm.merged_at into since from public.git_branch_merges bm
      where bm.connection_id = c.id and bm.repo = coalesce(left(nullif(p_repo, ''), 200), '') and bm.branch = branch_name;
      for item, ref_id in
        select distinct on (ir.work_item_id) ir.work_item_id, ir.id
        from public.item_git_refs ir
        join public.work_items wi on wi.id = ir.work_item_id and wi.deleted_at is null and wi.project_id = c.project_id
        where ir.kind = 'commit' and ir.branch = branch_name
          and coalesce(ir.repo, '') = coalesce(left(nullif(p_repo, ''), 200), '')
          and (since is null or ir.created_at > since)
          and not (wi.status_id = any(done_statuses))
        order by ir.work_item_id, ir.created_at desc
      loop
        update public.work_items wi set status_id = first_done, completed_at = coalesce(wi.completed_at, now())
        where wi.id = item and not (wi.status_id = any(done_statuses));
        if found then
          moved := moved + 1;
          via_commits := via_commits + 1;
          insert into public.activity_log (actor_id, action, entity_type, entity_id, project_id, work_item_id, summary, after)
          values (null, 'github', 'item_git_refs', ref_id, c.project_id, item, 'GitHub',
            jsonb_build_object('kind', 'pr', 'title', left(r->>'title', 300), 'state', 'merged', 'linked', false,
                               'moved_to_status', first_done, 'via', 'commits'));
        end if;
      end loop;
      insert into public.git_branch_merges (connection_id, repo, branch, merged_at)
      values (c.id, coalesce(left(nullif(p_repo, ''), 200), ''), branch_name, now())
      on conflict (connection_id, repo, branch) do update set merged_at = excluded.merged_at;
    end loop;
  end if;

  st := case when p_message like 'error:%' then 'error' when linked > 0 or moved > 0 or p_event = 'ping' then 'ok' else 'ignored' end;
  msg := coalesce(nullif(regexp_replace(coalesce(p_message, ''), '^error:\s*', ''), ''),
    case when linked > 0 then format('Linked %s ref%s%s', linked, case when linked = 1 then '' else 's' end,
                                     case when moved > 0 then format(', moved %s ticket%s to Done', moved, case when moved = 1 then '' else 's' end) else '' end)
         when via_commits > 0 then format('Moved %s ticket%s named in the pull request''s commits to Done', via_commits, case when via_commits = 1 then '' else 's' end)
         when ignored > 0 then format('No matching tickets (%s key%s ignored)', ignored, case when ignored = 1 then '' else 's' end)
         else format('No ticket keys like %s-12 found', c.key) end);
  insert into public.github_deliveries (connection_id, delivery_id, event, action, status, message, linked, moved)
  values (c.id, left(nullif(p_delivery, ''), 100), left(coalesce(nullif(p_event, ''), 'unknown'), 60), left(nullif(p_action, ''), 60), st, left(msg, 500), linked, moved);
  delete from public.github_deliveries d where d.connection_id = c.id and d.id not in (
    select d2.id from public.github_deliveries d2 where d2.connection_id = c.id order by d2.created_at desc limit 50);
  -- only touch the (versioned) connection row when the repo name changes
  update public.github_connections set repo_full_name = left(p_repo, 200)
  where id = c.id and nullif(p_repo, '') is not null and repo_full_name is distinct from left(p_repo, 200);
  return jsonb_build_object('linked', linked, 'moved', moved, 'ignored', ignored, 'status', st);
end $$;
revoke execute on function public.github_ingest_inner(uuid, text, text, text, text, jsonb, text) from public, anon, authenticated, service_role;

insert into public.schema_migrations (version) values ('20261227110000') on conflict do nothing;
