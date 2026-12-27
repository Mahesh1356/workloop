-- WL-22: a weekly email with dashboard highlights for people who see other people's numbers.
--
-- Who: active people whose role has dashboard.view and a people-analytics permission
-- (analytics.people_all, _teams or _projects), with email on and "weekly" not turned off.
-- When: on Mondays from 07:00 UTC, through the scheduler that already runs every 2 minutes.
-- What: last week's numbers, worked out as that person, so they match their own dashboard
-- and never show more than they may see.
--
-- weekly_emails keeps one row per person per week, so it goes out once, with the same retry
-- steps as notification emails (1, 5, 30 min, 2 h). The rows are read by the server only.

-- "weekly" joins the yes/no preferences.
create or replace function public.set_notification_prefs(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  cur jsonb;
  kinds jsonb;
  k text;
  field text;
begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select coalesce(notification_prefs, '{}'::jsonb) into cur from public.profiles where user_id = me;
  foreach field in array array['sounds', 'email', 'weekly'] loop
    if p ? field then
      if jsonb_typeof(p->field) <> 'boolean' then raise exception '% must be true or false', field using errcode = '22023'; end if;
      cur := cur || jsonb_build_object(field, p->field);
    end if;
  end loop;
  foreach field in array array['kinds', 'email_kinds'] loop
    if p ? field then
      if jsonb_typeof(p->field) <> 'object' then raise exception '% must be an object', field using errcode = '22023'; end if;
      kinds := coalesce(cur->field, '{}'::jsonb);
      for k in select jsonb_object_keys(p->field) loop
        if k not in ('assigned', 'mentioned', 'commented', 'watched_changed') or jsonb_typeof(p->field->k) <> 'boolean' then
          raise exception 'unknown notification kind %', k using errcode = '22023';
        end if;
        kinds := kinds || jsonb_build_object(k, p->field->k);
      end loop;
      cur := cur || jsonb_build_object(field, kinds);
    end if;
  end loop;
  update public.profiles set notification_prefs = cur where user_id = me;
  return cur;
end $$;

create table if not exists public.weekly_emails (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  week date not null,
  status text not null default 'sending' check (status in ('sending', 'retry', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  last_error text,
  next_try_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.weekly_emails enable row level security;
-- No policies: only the server's sending job reads and writes these.

-- May this person get the weekly email (role-wise)?
create or replace function app.weekly_email_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    'dashboard.view' = any (app.ws_perms_for(p_user))
    and app.ws_perms_for(p_user) && array['analytics.people_all', 'analytics.people_teams', 'analytics.people_projects'],
    false)
$$;

-- Last week's highlights, worked out as p_user (their projects, their people permissions).
create or replace function app.weekly_highlights(p_user uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  prev text := current_setting('request.jwt.claims', true);
  res jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  begin
    res := jsonb_build_object(
      'from', p_from, 'to', p_to,
      'totals', public.analytics_query('kpis', '[]'::jsonb, p_from, p_to, 5)->'totals',
      'projects', coalesce((select jsonb_agg(h) from (
          select h from jsonb_array_elements(public.analytics_query('health', '[]'::jsonb, p_from, p_to, 50)) h
          where h->>'health' in ('slipping', 'at_risk')
          order by (h->>'health' = 'at_risk'), (h->>'overdue')::int desc
          limit 5) x), '[]'::jsonb),
      'overdue', coalesce(public.analytics_query('overdue', '[]'::jsonb, p_from, p_to, 5)->'items', '[]'::jsonb));
  exception when others then
    perform set_config('request.jwt.claims', coalesce(prev, ''), true);
    raise;
  end;
  perform set_config('request.jwt.claims', coalesce(prev, ''), true);
  return res;
end $$;

-- The emails due now: claims them (status "sending", next try set in case the job dies) and
-- returns who they're for with their highlights. The server sends them and reports back.
create or replace function public.weekly_email_claim(p_limit int default 20)
returns table (user_id uuid, email text, display_name text, week date, highlights jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  wk date := date_trunc('week', now() at time zone 'utc')::date;
  r record;
  h jsonb;
begin
  if now() < (wk::timestamp + interval '7 hours') at time zone 'utc' then return; end if;
  for r in
    select p.user_id as uid, u.email::text as mail, p.display_name as name, w.attempts as tries
    from public.profiles p
    join auth.users u on u.id = p.user_id
    left join public.weekly_emails w on w.user_id = p.user_id and w.week = wk
    where p.deactivated_at is null
      and u.email is not null
      and coalesce(p.notification_prefs->>'email', 'true') <> 'false'
      and coalesce(p.notification_prefs->>'weekly', 'true') <> 'false'
      and app.weekly_email_allowed(p.user_id)
      and (w.user_id is null or (w.status in ('sending', 'retry') and w.attempts < 5 and coalesce(w.next_try_at, now()) <= now()))
    order by p.user_id
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
  loop
    h := app.weekly_highlights(r.uid, wk - 7, wk - 1);
    if coalesce((h->'totals'->>'created')::int, 0) + coalesce((h->'totals'->>'done')::int, 0)
       + coalesce((h->'totals'->>'open')::int, 0) = 0 then
      -- Nothing in view: no email this week.
      insert into public.weekly_emails as w (user_id, week, status) values (r.uid, wk, 'skipped')
      on conflict on constraint weekly_emails_pkey do update set status = 'skipped';
      continue;
    end if;
    insert into public.weekly_emails as w (user_id, week, status, attempts, next_try_at)
    values (r.uid, wk, 'sending', 1, now() + interval '1 minute')
    on conflict on constraint weekly_emails_pkey do update set status = 'sending', attempts = w.attempts + 1,
      next_try_at = now() + case w.attempts when 1 then interval '5 minutes' when 2 then interval '30 minutes' else interval '2 hours' end;
    user_id := r.uid; email := r.mail; display_name := r.name; week := wk; highlights := h;
    return next;
  end loop;
end $$;

-- What happened: sent; a refused address (give up); the connection is broken (put back
-- without using a try); or a passing problem (tried again at next_try_at).
create or replace function public.weekly_email_result(p_user uuid, p_week date, p_ok boolean,
  p_error text default '', p_give_up boolean default false, p_requeue boolean default false) returns void
language sql security definer set search_path = '' as $$
  update public.weekly_emails set
    status = case when p_ok then 'sent' when p_give_up then 'failed' else 'retry' end,
    sent_at = case when p_ok then now() else sent_at end,
    last_error = case when p_ok then null else left(nullif(p_error, ''), 500) end,
    attempts = case when p_requeue then greatest(attempts - 1, 0) else attempts end,
    next_try_at = case when p_requeue then now() else next_try_at end
  where user_id = p_user and week = p_week
$$;

revoke execute on function app.weekly_email_allowed(uuid), app.weekly_highlights(uuid, date, date),
  public.weekly_email_claim(int), public.weekly_email_result(uuid, date, boolean, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.weekly_email_claim(int), public.weekly_email_result(uuid, date, boolean, text, boolean, boolean) to service_role;

insert into public.schema_migrations (version) values ('20261227170000') on conflict do nothing;
