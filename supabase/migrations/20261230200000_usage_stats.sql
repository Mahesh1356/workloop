-- WL-55: anonymous usage statistics (Settings → Privacy & usage statistics).
-- On by default; an admin can turn it off for the whole workspace. Only daily counts and a
-- daily snapshot of numbers leave the server (see src/lib/server/usage/). Nothing here stores
-- text, and the two tables below stay tiny: counters are deleted once sent (and after 7 days
-- at most), and there is one activity row per person per source.

alter table public.workspace_settings
  add column if not exists usage_stats_enabled boolean not null default true,
  add column if not exists usage_stats_last_sent date,
  add column if not exists usage_stats_next_try_at timestamptz,
  add column if not exists usage_stats_attempts int not null default 0,
  -- This install's signing key from the collector, sealed with WORKLOOP_SECRET (seal.ts).
  -- Lost or wrong? The install simply registers again and gets the same key back.
  add column if not exists usage_stats_key text;

-- ---------------------------------------------------------------------------
-- Who created a ticket: a person in the web app, in the phone app, an AI agent through the
-- AI connection, or an automation (a form response or the portal). Useful in the app too
-- (an "AI-created" badge), and lets statistics tell AI-created, person-finished work apart.
-- ---------------------------------------------------------------------------
alter table public.work_items
  add column if not exists created_via text check (created_via in ('web', 'mobile', 'ai', 'automation'));

-- Tickets made from a form response or the portal are automation unless the caller said otherwise.
create or replace function app.work_items_created_via() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.created_via is null and new.form_id is not null then
    new.created_via := 'automation';
  end if;
  return new;
end $$;

drop trigger if exists work_items_created_via on public.work_items;
create trigger work_items_created_via before insert on public.work_items
  for each row execute function app.work_items_created_via();

-- create_work_item takes created_via from the API (web, mobile or ai, set by the server).
create or replace function public.create_work_item(p jsonb) returns public.work_items
language plpgsql security invoker set search_path = '' as $$
declare
  r public.work_items;
  pid uuid := (p->>'project_id')::uuid;
begin
  insert into public.work_items (project_id, number, type_id, title, description, description_text, status_id, priority, priority_id,
    assignee_id, reporter_id, parent_id, sprint_id, milestone_id, story_points, estimate_hours, start_date, due_date, rank, is_blocked, pr_url,
    created_via)
  values (
    pid, app.take_ticket_number(pid), (p->>'type_id')::uuid, p->>'title', p->'description', p->>'description_text',
    (p->>'status_id')::uuid, coalesce(p->>'priority', 'none')::public.priority, nullif(p->>'priority_id', '')::uuid,
    nullif(p->>'assignee_id', '')::uuid, app.uid(), nullif(p->>'parent_id', '')::uuid,
    nullif(p->>'sprint_id', '')::uuid, nullif(p->>'milestone_id', '')::uuid,
    nullif(p->>'story_points', '')::int, nullif(p->>'estimate_hours', '')::numeric, nullif(p->>'start_date', '')::date, nullif(p->>'due_date', '')::date,
    p->>'rank', coalesce((p->>'is_blocked')::boolean, false), nullif(p->>'pr_url', ''),
    case when p->>'created_via' in ('web', 'mobile', 'ai', 'automation') then p->>'created_via' end
  ) returning * into r;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- Today's and yesterday's counts, waiting to be sent. Deleted after sending.
-- ---------------------------------------------------------------------------
create table if not exists public.usage_counters (
  day    date not null,
  source text not null check (source in ('web', 'mobile', 'ai', 'automation', 'server')),
  event  text not null check (event ~ '^[a-z][a-z0-9_]{0,62}$'),
  detail text not null default '' check (length(detail) <= 40),
  count  bigint not null default 0 check (count >= 0),
  primary key (day, source, event, detail)
);

-- When each person was last active, per source, as a bit pattern of the last 62 days
-- (bit 0 = last_active_day, bit 1 = the day before, ...). One row per person per source,
-- updated in place, so it never grows; it gives exact daily, weekly and monthly active
-- users without keeping a log. It is never sent: only the totals are.
create table if not exists public.usage_active_users (
  user_id         uuid not null references auth.users (id) on delete cascade,
  source          text not null check (source in ('web', 'mobile', 'ai')),
  last_active_day date not null,
  active_days     bigint not null default 1,
  primary key (user_id, source)
);

alter table public.usage_counters enable row level security;
alter table public.usage_active_users enable row level security;
revoke all on public.usage_counters from anon, authenticated;
revoke all on public.usage_active_users from anon, authenticated;

-- Adds counts and marks people active (p_active: [{"user_id": ..., "source": "web"}]).
-- Does nothing while statistics are off. Called by the server only, with the service key;
-- the server batches calls, so this runs about once every 30 seconds per server, not per request.
create or replace function public.usage_track(p_events jsonb, p_active jsonb default '[]'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if not coalesce((select s.usage_stats_enabled from public.workspace_settings s where s.id = 1), false) then
    return;
  end if;

  insert into public.usage_counters as c (day, source, event, detail, count)
  select today, e.source, e.event, coalesce(e.detail, ''), sum(e.count)
  from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as e (source text, event text, detail text, count bigint)
  where e.count > 0
  group by e.source, e.event, coalesce(e.detail, '')
  on conflict (day, source, event, detail) do update set count = c.count + excluded.count;

  insert into public.usage_active_users as a (user_id, source, last_active_day, active_days)
  select distinct x.user_id, x.source, today, 1::bigint
  from jsonb_to_recordset(coalesce(p_active, '[]'::jsonb)) as x (user_id uuid, source text)
  where x.user_id is not null and x.source in ('web', 'mobile', 'ai')
    and exists (select 1 from auth.users u where u.id = x.user_id)
  on conflict (user_id, source) do update set
    active_days = case
      when today - a.last_active_day >= 62 then 1
      else ((a.active_days << (today - a.last_active_day)) | 1) & ((1::bigint << 62) - 1)
    end,
    last_active_day = today
  where a.last_active_day < today;
end $$;

-- People active on p_day, in the 7 and the 30 days ending p_day, per source.
create or replace function public.usage_active_counts(p_day date)
returns table (source text, d1 bigint, d7 bigint, d30 bigint)
language sql
stable
security definer
set search_path = ''
as $$
  -- Line each person's pattern up so bit 0 is p_day (later activity shifts right, earlier left).
  with shifted as (
    select a.source,
      case when a.last_active_day >= p_day then a.active_days >> (a.last_active_day - p_day)
           else a.active_days << (p_day - a.last_active_day) end as bits
    from public.usage_active_users a
    where a.last_active_day - p_day < 32 and p_day - a.last_active_day < 30
  )
  select s.source,
    count(*) filter (where s.bits & 1 <> 0),
    count(*) filter (where s.bits & 127 <> 0),
    count(*) filter (where s.bits & 1073741823 <> 0)
  from shifted s
  group by s.source;
$$;

-- The day's snapshot as plain numbers (the server turns most of them into ranges).
-- Counts only: no names, titles, ids or text.
create or replace function public.usage_snapshot(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'members', (select count(*) from public.profiles where deactivated_at is null),
    'active', coalesce((select jsonb_agg(jsonb_build_object('source', a.source, 'd1', a.d1, 'd7', a.d7, 'd30', a.d30))
                        from public.usage_active_counts(p_day) a), '[]'::jsonb),
    'projects', (select count(*) from public.projects where deleted_at is null and archived_at is null),
    'doc_spaces', (select count(*) from public.spaces where deleted_at is null and archived_at is null),
    'docs', (select count(*) from public.docs where deleted_at is null),
    'forms', (select count(*) from public.forms),
    'dashboards', (select count(*) from public.dashboards),
    'tickets', (select count(*) from public.work_items where deleted_at is null),
    'files', (select count(*) from public.attachments where deleted_at is null),
    'storage_bytes', (select coalesce(sum(size), 0) from public.attachments where deleted_at is null),
    'sprints_active', (select count(*) from public.sprints where state = 'active'),
    'overdue', (select count(*) from public.work_items wi join public.statuses st on st.id = wi.status_id
                where wi.deleted_at is null and st.category <> 'done' and wi.due_date < p_day),
    'backlog', (select count(*) from public.work_items wi join public.statuses st on st.id = wi.status_id
                where wi.deleted_at is null and st.category <> 'done' and wi.sprint_id is null),
    'statuses_per_project', (select coalesce(round(avg(n), 1), 0) from (
                select count(*) as n from public.statuses s join public.projects p on p.id = s.project_id
                where p.deleted_at is null group by s.project_id) x),
    'fields_per_project', (select coalesce(round(avg(coalesce(n, 0)), 1), 0) from public.projects p
                left join (select project_id, count(*) as n from public.custom_fields group by project_id) f on f.project_id = p.id
                where p.deleted_at is null),
    'chat_apps', coalesce((select jsonb_agg(provider) from public.chat_apps where enabled), '[]'::jsonb),
    'channel_kinds', coalesce((select jsonb_agg(distinct kind) from public.notification_channels where enabled), '[]'::jsonb),
    'git_providers', coalesce((select jsonb_agg(distinct provider) from public.github_connections), '[]'::jsonb),
    'email_configured', exists (select 1 from public.email_connection where enabled),
    'push_configured', exists (select 1 from public.push_subscriptions)
                       or exists (select 1 from public.app_sessions where push_token is not null and revoked_at is null),
    'portal_enabled', exists (select 1 from public.projects where client_portal_enabled and deleted_at is null),
    'ai_app_names', coalesce((select jsonb_agg(lower(app_name)) from public.oauth_grants where revoked_at is null), '[]'::jsonb),
    'personal_tokens', (select count(*) from public.personal_access_tokens
                        where revoked_at is null and (expires_at is null or expires_at > now())),
    'mfa_pct', (select coalesce(round(100.0 * count(distinct f.user_id) / nullif((select count(*) from public.profiles where deactivated_at is null), 0)), 0)
                from auth.mfa_factors f join public.profiles p on p.user_id = f.user_id
                where f.status = 'verified' and p.deactivated_at is null),
    'email_on_pct', (select coalesce(round(100.0 * count(*) filter (where coalesce(notification_prefs->>'email', 'true') <> 'false') / nullif(count(*), 0)), 0)
                     from public.profiles where deactivated_at is null),
    'push_on_pct', (select coalesce(round(100.0 * count(distinct u.user_id) / nullif((select count(*) from public.profiles where deactivated_at is null), 0)), 0)
                    from (select user_id from public.push_subscriptions
                          union select user_id from public.app_sessions where push_token is not null and revoked_at is null) u),
    'mobile_versions', coalesce((select jsonb_agg(jsonb_build_object('version', v, 'people', n)) from (
                          select app_version as v, count(distinct user_id) as n from public.app_sessions
                          where revoked_at is null and app_version is not null and last_used_at > now() - interval '30 days'
                          group by app_version) mv), '[]'::jsonb)
  );
$$;

-- Removes counters that were sent (or are too old to send), or all of them.
create or replace function public.usage_clear(p_before date default null)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.usage_counters where p_before is null or day < p_before;
  delete from public.usage_active_users where p_before is null;
$$;

revoke all on function public.usage_track(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.usage_active_counts(date) from public, anon, authenticated;
revoke all on function public.usage_snapshot(date) from public, anon, authenticated;
revoke all on function public.usage_clear(date) from public, anon, authenticated;
grant execute on function public.usage_track(jsonb, jsonb) to service_role;
grant execute on function public.usage_active_counts(date) to service_role;
grant execute on function public.usage_snapshot(date) to service_role;
grant execute on function public.usage_clear(date) to service_role;

insert into public.schema_migrations (version) values ('20261230200000') on conflict do nothing;
